const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../config/database');
const { logAdminActivity, ADMIN_ACTION_TYPES, MODULE_NAMES } = require('../services/adminActivityService');
const { validateTrustedDevice } = require('../services/deviceFingerprintService');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { isElectronRequest, verifyElectronSignature } = require('../utils/electronDeviceVerifier');
const {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit
} = require('../services/loginRateLimitService');

const UNIFORM_LOGIN_ERROR = 'Invalid username or password';

// Admin Login
const adminLogin = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username and password are required' 
      });
    }

    const identifier = String(req.body.username || req.body.email || req.body.identifier || "").trim();
    const enteredPassword = String(password || "");

    const lockCheck = await checkLoginRateLimit(identifier, 'admin');
    if (lockCheck.blocked) {
      return res.status(429).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        lockedUntil: lockCheck.lockedUntil,
        message: `Too many failed login attempts. Your account is locked for ${lockCheck.remainingText}. Please try again later.`
      });
    }

    async function tryEmergencyAdminLogin(ident, pass) {
      if (process.env.EMERGENCY_ADMIN_ENABLED !== "true") {
        return null;
      }
      const enteredIdentifier = String(ident || "").trim();
      const emergencyUsername = String(process.env.EMERGENCY_ADMIN_USERNAME || "").trim();
      if (!emergencyUsername || enteredIdentifier !== emergencyUsername) {
        return null;
      }
      let passwordMatches = false;
      if (process.env.EMERGENCY_ADMIN_PASSWORD_HASH) {
        passwordMatches = await bcrypt.compare(pass, process.env.EMERGENCY_ADMIN_PASSWORD_HASH);
      } else if (process.env.EMERGENCY_ADMIN_PASSWORD) {
        passwordMatches = pass === process.env.EMERGENCY_ADMIN_PASSWORD;
      }
      if (!passwordMatches) return null;
      return {
        id: "emergency-super-admin",
        username: process.env.EMERGENCY_ADMIN_USERNAME,
        email: process.env.EMERGENCY_ADMIN_EMAIL,
        role: "Super Admin",
        is_super_admin: true,
        emergency_admin: true,
        permissions: {}
      };
    }

    const sendEmergencyAdminLoginResponse = (res, emergencyAdmin) => {
      const token = jwt.sign(
        { 
          id: emergencyAdmin.id, 
          username: emergencyAdmin.username,
          email: emergencyAdmin.email,
          role: emergencyAdmin.role,
          is_super_admin: true,
          emergency_admin: true
        },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRE }
      );
      
      return res.json({
        success: true,
        message: 'Emergency Login successful',
        token,
        user: emergencyAdmin
      });
    };

    let result;
    try {
      result = await pool.query(
        'SELECT * FROM admins WHERE username = $1 OR email = $1',
        [username]
      );
    } catch (err) {
      console.error('Admin query failed:', err.message);
    }

    if (!result || !result.rows || result.rows.length === 0) {
      const emergencyAdmin = await tryEmergencyAdminLogin(identifier, enteredPassword);
      if (emergencyAdmin) {
        await resetLoginRateLimit(identifier, 'admin');
        return sendEmergencyAdminLoginResponse(res, emergencyAdmin);
      }
      const failState = await recordLoginFailure(identifier, 'admin');
      if (failState.blocked) {
        return res.status(429).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: failState.lockedUntil,
          message: `Too many failed login attempts. Your account is locked for ${failState.remainingText}. Please try again later.`
        });
      }
      return res.status(401).json({ 
        success: false, 
        message: UNIFORM_LOGIN_ERROR
      });
    }

    const admin = result.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(enteredPassword, admin.password);

    if (!isValidPassword) {
      const emergencyAdmin = await tryEmergencyAdminLogin(identifier, enteredPassword);
      if (emergencyAdmin) {
        await resetLoginRateLimit(identifier, 'admin');
        return sendEmergencyAdminLoginResponse(res, emergencyAdmin);
      }
      const failState = await recordLoginFailure(identifier, 'admin');
      if (failState.blocked) {
        return res.status(429).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: failState.lockedUntil,
          message: `Too many failed login attempts. Your account is locked for ${failState.remainingText}. Please try again later.`
        });
      }
      return res.status(401).json({ 
        success: false, 
        message: UNIFORM_LOGIN_ERROR
      });
    }

    await resetLoginRateLimit(identifier, 'admin');

    // Generate JWT token
    const token = jwt.sign(
      { 
        id: admin.id, 
        username: admin.username, 
        role: admin.role || 'admin',
        is_super_admin: admin.is_super_admin 
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRE }
    );

    // Fetch permissions
    const permissionsResult = await pool.query(
      'SELECT * FROM admin_permissions WHERE admin_id = $1',
      [admin.id]
    );

    const permissions = {};
    permissionsResult.rows.forEach(p => {
      permissions[p.page_key] = {
        can_view: p.can_view,
        can_create: p.can_create,
        can_edit: p.can_edit,
        can_delete: p.can_delete,
        can_export: p.can_export,
        can_clear: p.can_clear,
        can_calculate: p.can_calculate,
        can_approve: p.can_approve
      };
    });

    // Log admin login
    try {
      await pool.query(
        `INSERT INTO admin_login_logs (admin_id, username, ip_address, browser_info, device_info, login_time)
         VALUES ($1, $2, $3, $4, $5, NOW() AT TIME ZONE 'UTC')`,
        [
          admin.id,
          admin.username,
          req.body.ip_address || req.ip || 'Unknown',
          req.body.browser_info || req.headers['user-agent'] || 'Unknown',
          req.body.device_info || 'Unknown'
        ]
      );

      // Log admin activity
      await logAdminActivity({
        adminId: admin.id,
        adminName: admin.username,
        adminEmail: admin.email,
        actionType: ADMIN_ACTION_TYPES.ADMIN_LOGIN,
        moduleName: MODULE_NAMES.ADMIN,
        description: `Admin ${admin.username} logged in successfully`,
        ipAddress: req.body.ip_address || req.ip || 'Unknown',
        deviceInfo: req.body.device_info || 'Unknown',
        browserInfo: req.body.browser_info || req.headers['user-agent'] || 'Unknown'
      });
    } catch (logError) {
      console.error('Error logging admin login:', logError);
      // Continue even if logging fails
    }

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: admin.id,
        username: admin.username,
        email: admin.email,
        role: admin.role || 'admin',
        is_super_admin: admin.is_super_admin,
        theme_preference: admin.theme_preference || 'dark',
        permissions: permissions
      }
    });

  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// Employee Login
const employeeLogin = async (req, res) => {
  try {
    const { employee_id, password } = req.body;

    if (!employee_id || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Employee ID and password are required' 
      });
    }

    const cleanEmployeeId = String(employee_id || '').trim();

    const empLockCheck = await checkLoginRateLimit(cleanEmployeeId, 'employee');
    if (empLockCheck.blocked) {
      return res.status(429).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        lockedUntil: empLockCheck.lockedUntil,
        message: `Too many failed login attempts. Your account is locked for ${empLockCheck.remainingText}. Please try again later.`
      });
    }

    // Find employee with department info
    const result = await pool.query(
      `SELECT e.*, d.name as department_name 
       FROM employees e 
       LEFT JOIN departments d ON e.department_id = d.id 
       WHERE LOWER(e.employee_id) = LOWER($1)`,
      [cleanEmployeeId]
    );

    if (result.rows.length === 0) {
      const failState = await recordLoginFailure(cleanEmployeeId, 'employee');
      if (failState.blocked) {
        return res.status(429).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: failState.lockedUntil,
          message: `Too many failed login attempts. Your account is locked for ${failState.remainingText}. Please try again later.`
        });
      }
      return res.status(401).json({ 
        success: false, 
        message: UNIFORM_LOGIN_ERROR
      });
    }

    const employee = result.rows[0];

    // Check if employee is active (only Active accounts can log in; show uniform error)
    if (employee.status !== 'Active') {
      const failState = await recordLoginFailure(cleanEmployeeId, 'employee');
      if (failState.blocked) {
        return res.status(429).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: failState.lockedUntil,
          message: `Too many failed login attempts. Your account is locked for ${failState.remainingText}. Please try again later.`
        });
      }
      return res.status(401).json({ 
        success: false, 
        message: UNIFORM_LOGIN_ERROR
      });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, employee.password);

    if (!isValidPassword) {
      const failState = await recordLoginFailure(cleanEmployeeId, 'employee');
      if (failState.blocked) {
        return res.status(429).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: failState.lockedUntil,
          message: `Too many failed login attempts. Your account is locked for ${failState.remainingText}. Please try again later.`
        });
      }
      return res.status(401).json({ 
        success: false, 
        message: UNIFORM_LOGIN_ERROR
      });
    }

    await resetLoginRateLimit(cleanEmployeeId, 'employee');

    // === TRUSTED DEVICE VALIDATION ===
    const isElectron = isElectronRequest(req);
    
    if (isElectron) {
      // ELECTRON DESKTOP LOGIN FLOW
      const verificationResult = verifyElectronSignature(req);
      
      if (!verificationResult.valid) {
        return res.status(403).json({
          success: false,
          errorCode: 'INVALID_SIGNATURE',
          title: 'Desktop Device Verification Failed',
          message: verificationResult.message || 'We could not verify this desktop device. Please use the official Attendance Desktop App.'
        });
      }

      // Check trusted_devices table for Electron device
      const { publicKey, publicKeyHash, hostname, platform, appVersion } = verificationResult;
      
      const deviceResult = await pool.query(
        `SELECT * FROM trusted_devices 
         WHERE employee_id = $1 AND desktop_public_key_hash = $2 AND device_source = 'electron-desktop'`,
        [employee.employee_id, publicKeyHash]
      );

      if (deviceResult.rows.length === 0) {
        // Create new Pending request
        await pool.query(
          `INSERT INTO trusted_devices 
           (employee_id, employee_name, device_fingerprint, device_source, desktop_public_key, desktop_public_key_hash, desktop_hostname, desktop_platform, electron_app_version, approved_status) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Pending')`,
          [
            employee.employee_id, 
            employee.name, 
            `electron-${publicKeyHash}`,
            'electron-desktop',
            publicKey,
            publicKeyHash,
            hostname,
            platform,
            appVersion
          ]
        );
        
        return res.status(403).json({
          success: false,
          errorCode: 'DEVICE_APPROVAL_REQUIRED',
          message: 'This desktop device is not approved yet. Please wait for administrator approval before signing in.'
        });
      }

      const device = deviceResult.rows[0];

      if (device.approved_status === 'Pending') {
        return res.status(403).json({
          success: false,
          errorCode: 'DEVICE_APPROVAL_PENDING',
          message: 'Your desktop device approval request is still pending. Please contact your administrator.'
        });
      }

      if (device.approved_status === 'Rejected') {
        return res.status(403).json({
          success: false,
          errorCode: 'DEVICE_REJECTED',
          message: 'This desktop device was rejected by your administrator. Please contact your administrator.'
        });
      }

      if (device.approved_status === 'Blocked') {
        return res.status(403).json({
          success: false,
          errorCode: 'DEVICE_BLOCKED',
          message: 'This desktop device has been blocked by your administrator. Please contact your administrator.'
        });
      }

      // Approved! Update last_used
      await pool.query(
        `UPDATE trusted_devices 
         SET last_used = CURRENT_TIMESTAMP, desktop_signature_verified_at = CURRENT_TIMESTAMP 
         WHERE id = $1`,
        [device.id]
      );

    } else {
      // NORMAL BROWSER LOGIN FLOW
      // Always check for Blocked status, even during login
      const settings = await getSettingsFromDB();
      const validationEnabled = settings.trustedDevice ? settings.trustedDevice.validationEnabled : false;
      
      const deviceValidation = await validateTrustedDevice(employee.employee_id, employee.name, req, validationEnabled, {});

      if (!deviceValidation.valid) {
        // If validation fails (either explicitly blocked, or it's enabled and not approved)
        return res.status(403).json(deviceValidation);
      }
    }


    // Generate JWT token
    const token = jwt.sign(
      { 
        id: employee.id, 
        employee_id: employee.employee_id, 
        role: 'employee' 
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRE || '7d' }
    );

    // Issue refresh token for mobile/persistent sessions
    let refreshToken = null;
    try {
      refreshToken = crypto.randomBytes(40).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      const deviceId = req.headers['x-mobile-device-id'] || req.body?.device_id || null;
      await pool.query(
        `INSERT INTO refresh_tokens (employee_id, user_id, token_hash, device_id, expires_at)
         VALUES ($1, $2, $3, $4, NOW() + INTERVAL '30 days')`,
        [employee.employee_id, employee.id, tokenHash, deviceId]
      );
    } catch (rtErr) {
      console.warn('Refresh token issue warning:', rtErr.message);
      refreshToken = null;
    }

    res.json({
      success: true,
      message: 'Login successful',
      token,
      accessToken: token,
      ...(refreshToken ? { refreshToken } : {}),
      user: {
        id: employee.id,
        employee_id: employee.employee_id,
        name: employee.name,
        email: employee.email,
        department: employee.department_name,
        job_role: employee.job_role,
        mobile: employee.mobile,
        date_of_birth: employee.date_of_birth,
        joining_date: employee.joining_date || null,
        photo_url: employee.photo_url || employee.profile_photo || null,
        role: 'employee'
      }
    });

  } catch (error) {
    console.error('Employee login error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

const handleRefreshToken = async (req, res) => {
  try {
    const rawToken = req.body?.refreshToken;
    if (!rawToken) {
      return res.status(400).json({ success: false, message: 'Refresh token is required.' });
    }
    const tokenHash = crypto.createHash('sha256').update(String(rawToken)).digest('hex');
    const rtRes = await pool.query(
      `SELECT rt.*, e.id as emp_db_id, e.employee_id, e.name, e.email, e.status, e.job_role, e.mobile, e.date_of_birth, d.name as department_name
       FROM refresh_tokens rt
       JOIN employees e ON e.employee_id = rt.employee_id
       LEFT JOIN departments d ON e.department_id = d.id
       WHERE rt.token_hash = $1 AND rt.is_revoked = FALSE AND rt.expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );
    if (rtRes.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
    }
    const row = rtRes.rows[0];
    if (row.status !== 'Active') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_DEACTIVATED',
        message: 'Your account is inactive. Please contact admin.'
      });
    }

    const newAccessToken = jwt.sign(
      { id: row.emp_db_id, employee_id: row.employee_id, role: 'employee' },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRE || '7d' }
    );
    const newRefreshToken = crypto.randomBytes(40).toString('hex');
    const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');

    await pool.query('UPDATE refresh_tokens SET is_revoked = TRUE WHERE id = $1', [row.id]);
    await pool.query(
      `INSERT INTO refresh_tokens (employee_id, user_id, token_hash, device_id, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '30 days')`,
      [row.employee_id, row.emp_db_id, newHash, row.device_id]
    );

    return res.json({
      success: true,
      token: newAccessToken,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken
    });
  } catch (error) {
    console.error('Refresh token error:', error);
    return res.status(500).json({ success: false, message: 'Failed to refresh token.' });
  }
};

const handleLogout = async (req, res) => {
  try {
    const rawToken = req.body?.refreshToken;
    if (rawToken) {
      const tokenHash = crypto.createHash('sha256').update(String(rawToken)).digest('hex');
      await pool.query('UPDATE refresh_tokens SET is_revoked = TRUE WHERE token_hash = $1', [tokenHash]);
    }
    return res.json({ success: true, message: 'Logged out successfully.' });
  } catch (error) {
    return res.json({ success: true, message: 'Logged out.' });
  }
};

module.exports = { adminLogin, employeeLogin, handleRefreshToken, handleLogout };
