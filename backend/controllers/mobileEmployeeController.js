const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const pool = require('../config/database');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { computeEffectiveAttendanceAccess } = require('../utils/attendanceAccessHelper');

const EMPLOYEE_PHOTOS_DIR = path.join(__dirname, '..', 'uploads', 'employees');
if (!fs.existsSync(EMPLOYEE_PHOTOS_DIR)) {
  fs.mkdirSync(EMPLOYEE_PHOTOS_DIR, { recursive: true });
}

/**
 * GET /api/employees/my-profile
 * Returns the authenticated employee's full profile.
 */
const getMyProfile = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const result = await pool.query(
      `SELECT e.*, d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON e.department_id = d.id
       WHERE e.employee_id = $1
       LIMIT 1`,
      [employeeId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee profile not found.' });
    }

    const emp = { ...result.rows[0] };
    delete emp.password;
    emp.department = emp.department_name || emp.department || null;

    return res.json({
      success: true,
      employee: emp,
      user: emp
    });
  } catch (error) {
    console.error('getMyProfile error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load profile.' });
  }
};

/**
 * POST /api/employees/photo
 * Uploads or updates the authenticated employee's profile photo.
 */
const uploadMyPhoto = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No photo file provided.' });
    }

    const ext = path.extname(req.file.originalname || '.jpg') || '.jpg';
    const safeEmpId = String(employeeId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${safeEmpId}_${Date.now()}${ext}`;
    const destPath = path.join(EMPLOYEE_PHOTOS_DIR, filename);

    fs.writeFileSync(destPath, req.file.buffer);
    const relativeUrl = `/uploads/employees/${filename}`;

    // Update whichever photo column exists in employees table
    const colCheck = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'employees' AND column_name IN ('photo_url', 'profile_photo')`
    );
    const cols = colCheck.rows.map((r) => r.column_name);
    if (cols.includes('photo_url') && cols.includes('profile_photo')) {
      await pool.query(
        `UPDATE employees SET photo_url = $1, profile_photo = $1, updated_at = NOW() WHERE employee_id = $2`,
        [relativeUrl, employeeId]
      );
    } else if (cols.includes('photo_url')) {
      await pool.query(
        `UPDATE employees SET photo_url = $1, updated_at = NOW() WHERE employee_id = $2`,
        [relativeUrl, employeeId]
      );
    } else if (cols.includes('profile_photo')) {
      await pool.query(
        `UPDATE employees SET profile_photo = $1, updated_at = NOW() WHERE employee_id = $2`,
        [relativeUrl, employeeId]
      );
    } else {
      await pool.query(`ALTER TABLE employees ADD COLUMN IF NOT EXISTS photo_url TEXT`);
      await pool.query(
        `UPDATE employees SET photo_url = $1, updated_at = NOW() WHERE employee_id = $2`,
        [relativeUrl, employeeId]
      );
    }

    return res.json({
      success: true,
      message: 'Profile photo updated successfully.',
      photo_url: relativeUrl
    });
  } catch (error) {
    console.error('uploadMyPhoto error:', error);
    return res.status(500).json({ success: false, message: 'Failed to upload profile photo.' });
  }
};

/**
 * GET /api/mobile/id-card
 * Returns employee digital ID card data + QR matrix for MatrixQrSvg.
 */
const getMyIdCard = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const [empRes, brandRes] = await Promise.all([
      pool.query(
        `SELECT e.*, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE e.employee_id = $1
         LIMIT 1`,
        [employeeId]
      ),
      pool.query(`SELECT * FROM pdf_template_settings WHERE id = 1 LIMIT 1`).catch(() => ({ rows: [] }))
    ]);

    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const emp = empRes.rows[0];
    const brand = brandRes.rows[0] || {};

    const qrPayload = JSON.stringify({
      type: 'MTM_EMPLOYEE_ID',
      employee_id: emp.employee_id,
      name: emp.name
    });

    const qrRaw = QRCode.create(qrPayload, { errorCorrectionLevel: 'M' });
    const size = qrRaw.modules.size;
    const rows = [];
    for (let r = 0; r < size; r += 1) {
      let rowStr = '';
      for (let c = 0; c < size; c += 1) {
        rowStr += qrRaw.modules.get(r, c) ? '1' : '0';
      }
      rows.push(rowStr);
    }

    return res.json({
      success: true,
      idCard: {
        eligible: true,
        status: 'issued',
        issued_at: emp.joining_date || emp.created_at || new Date().toISOString(),
        company: {
          name: brand.company_name || 'Manuscript Technomedia LLP',
          logo_url: brand.logo_path || '/favicon/apple-touch-icon.png',
          address:
            brand.registered_office_address ||
            'Manuscript Technomedia LLP, Reg. Office. No. 22, 3rd Cross, Vivekananda Nagar, Bangalore-33, Karnataka, India.',
          primary_color: '#0F172A'
        },
        employee: {
          employee_id: emp.employee_id,
          name: emp.name,
          job_role: emp.job_role,
          department_name: emp.department_name || emp.department || 'General',
          email: emp.email,
          mobile: emp.mobile,
          blood_group: emp.blood_group || null,
          joining_date: emp.joining_date || null,
          date_of_birth: emp.date_of_birth || null,
          emergency_contact_name: emp.emergency_contact_name || null,
          emergency_contact_phone: emp.emergency_contact_phone || null,
          profile_photo_url: emp.photo_url || emp.profile_photo || null,
          status: emp.status || 'Active'
        },
        qr_modules: { size, rows }
      }
    });
  } catch (error) {
    console.error('getMyIdCard error:', error);
    return res.status(500).json({ success: false, message: 'Failed to generate digital ID card.' });
  }
};

function maskLast4(val) {
  const s = String(val || '').trim();
  if (!s) return null;
  if (s.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, s.length - 4))}${s.slice(-4)}`;
}

/**
 * PUT /api/employees/:id/attendance-privilege
 * Cycles or sets 3-state attendance privilege ('inherit' | 'allowed' | 'disabled').
 */
const toggleEmployeeAttendancePrivilege = async (req, res) => {
  try {
    const { id } = req.params;
    const { mode } = req.body || {};

    const empRes = await pool.query(
      `SELECT id, employee_id, checkin_checkout_allowed, checkin_checkout_mode
       FROM employees
       WHERE id::text = $1 OR UPPER(employee_id) = UPPER($1)
       LIMIT 1`,
      [id]
    );
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];
    const currentMode = ['inherit', 'allowed', 'disabled'].includes(String(emp.checkin_checkout_mode || '').toLowerCase())
      ? String(emp.checkin_checkout_mode).toLowerCase()
      : emp.checkin_checkout_allowed === false
      ? 'disabled'
      : 'inherit';

    // Cycle: inherit -> allowed -> disabled -> inherit (unless explicit mode provided)
    const nextMode = ['inherit', 'allowed', 'disabled'].includes(String(mode || '').toLowerCase())
      ? String(mode).toLowerCase()
      : currentMode === 'inherit'
      ? 'allowed'
      : currentMode === 'allowed'
      ? 'disabled'
      : 'inherit';

    const allowedFlag = nextMode !== 'disabled';
    await pool.query(
      `UPDATE employees
       SET checkin_checkout_mode = $1,
           checkin_checkout_allowed = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [nextMode, allowedFlag, emp.id]
    );

    const settings = await getSettingsFromDB().catch(() => ({}));
    const access = computeEffectiveAttendanceAccess(
      { checkin_checkout_mode: nextMode, checkin_checkout_allowed: allowedFlag },
      settings
    );

    return res.json({
      success: true,
      message: `Check-in/out privilege updated to ${nextMode.toUpperCase()}.`,
      checkin_checkout_mode: nextMode,
      checkin_checkout_allowed: allowedFlag,
      effective_checkin_checkout_allowed: access.checkinCheckoutAllowed
    });
  } catch (error) {
    console.error('toggleEmployeeAttendancePrivilege error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update attendance privilege.' });
  }
};

/**
 * POST /api/employees/:id/share-profile
 * Generates a 15-minute read-only profile share link.
 */
const shareEmployeeProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const empRes = await pool.query(
      `SELECT employee_id, name FROM employees WHERE id::text = $1 OR UPPER(employee_id) = UPPER($1) LIMIT 1`,
      [id]
    );
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];
    const token = crypto.randomBytes(24).toString('hex');

    const ins = await pool.query(
      `INSERT INTO employee_profile_shares (token, employee_id, created_by_id, created_by_name, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '15 minutes')
       RETURNING (EXTRACT(EPOCH FROM expires_at) * 1000)::bigint AS expires_epoch_ms`,
      [token, emp.employee_id, req.user?.id || null, req.user?.username || req.user?.role || 'Admin']
    );

    const frontendBase = (process.env.FRONTEND_URL || 'https://hr.mstm.app').replace(/\/$/, '');
    const shareUrl = `${frontendBase}/shared/employee-profile/${token}`;
    const expiresAtIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    return res.status(201).json({
      success: true,
      shareUrl,
      token,
      expiresAt: expiresAtIso,
      employeeName: emp.name
    });
  } catch (error) {
    console.error('shareEmployeeProfile error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create share link.' });
  }
};

/**
 * GET /api/public/shared-profile/:token
 * Public 15-minute read-only employee profile with masked ID proof & bank numbers.
 */
const getSharedEmployeeProfile = async (req, res) => {
  try {
    const { token } = req.params;
    const shareRes = await pool.query(
      `SELECT *,
              (expires_at < NOW()) AS is_expired,
              (EXTRACT(EPOCH FROM (expires_at - NOW())))::int AS remaining_seconds
       FROM employee_profile_shares
       WHERE token = $1
       LIMIT 1`,
      [token]
    );
    if (shareRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid share link.' });
    }
    const share = shareRes.rows[0];
    if (share.is_expired) {
      return res.status(410).json({
        success: false,
        expired: true,
        message: 'This shared profile link has expired (15-minute limit).'
      });
    }

    const [empRes, brandRes] = await Promise.all([
      pool.query(
        `SELECT e.*, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE e.employee_id = $1
         LIMIT 1`,
        [share.employee_id]
      ),
      pool.query(`SELECT company_name, logo_path FROM pdf_template_settings WHERE id = 1 LIMIT 1`).catch(() => ({ rows: [] }))
    ]);

    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const e = { ...empRes.rows[0] };
    // Never expose password hash or full sensitive ID/bank numbers
    delete e.password;
    delete e.push_token;

    const maskedProfile = {
      employee_id: e.employee_id,
      name: e.name,
      job_role: e.job_role,
      department_name: e.department_name || e.department || 'General',
      status: e.status,
      email: e.email,
      personal_email: e.personal_email,
      mobile: e.mobile,
      alternate_phone_number: e.alternate_phone_number,
      date_of_birth: e.date_of_birth,
      joining_date: e.joining_date,
      gender: e.gender,
      blood_group: e.blood_group,
      marital_status: e.marital_status,
      current_address: e.current_address,
      permanent_address: e.permanent_address,
      emergency_contact_name: e.emergency_contact_name,
      emergency_contact_phone: e.emergency_contact_phone,
      emergency_contact_relation: e.emergency_contact_relation,
      photo_url: e.photo_url || e.profile_photo || null,
      bank_name: e.bank_name,
      account_holder_name: e.account_holder_name,
      // Masked ID & Bank numbers (** + last 4 digits only)
      account_number_masked: maskLast4(e.account_number),
      ifsc_code: e.ifsc_code,
      pan_card_number_masked: maskLast4(e.pan_card_number),
      aadhar_card_number_masked: maskLast4(e.aadhar_card_number),
      uan_number_masked: maskLast4(e.uan_number),
      esic_number_masked: maskLast4(e.esic_number),
      monthly_ctc: e.monthly_ctc || e.salary || null,
    };

    const remainingMs = Math.max(0, Number(share.remaining_seconds || 0)) * 1000;
    return res.json({
      success: true,
      expiresAt: new Date(Date.now() + remainingMs).toISOString(),
      sharedBy: share.created_by_name,
      company: brandRes.rows[0] || { company_name: 'Manuscript Technomedia LLP' },
      employee: maskedProfile
    });
  } catch (error) {
    console.error('getSharedEmployeeProfile error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load shared profile.' });
  }
};

module.exports = {
  getMyProfile,
  uploadMyPhoto,
  getMyIdCard,
  toggleEmployeeAttendancePrivilege,
  shareEmployeeProfile,
  getSharedEmployeeProfile
};
