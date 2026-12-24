const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const pool = require('../config/database');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { computeEffectiveAttendanceAccess, computeEffectiveSelfieRequired } = require('../utils/attendanceAccessHelper');
const { checkEmployeeProfileCompleteness } = require('../utils/profileCompletenessHelper');
const { uploadEmployeeFile } = require('../services/s3StorageService');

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

    const faceRes = await pool.query(
      `SELECT card_photo, photo_data FROM employee_face_profiles WHERE employee_id = $1 LIMIT 1`,
      [employeeId]
    ).catch(() => ({ rows: [] }));
    const face = faceRes.rows[0] || {};
    const completeness = checkEmployeeProfileCompleteness(emp, {
      hasFacePhoto: Boolean(face.card_photo || face.photo_data)
    });
    emp.is_profile_incomplete = !completeness.isComplete;
    emp.missing_fields = completeness.missingFields || [];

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

    const uploaded = await uploadEmployeeFile({
      employeeId,
      subFolder: 'photo',
      filename: req.file.originalname || 'photo.jpg',
      buffer: req.file.buffer,
      contentType: req.file.mimetype || 'image/jpeg'
    });
    const relativeUrl = uploaded.url;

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

    const { getSettingsFromDB } = require('../utils/settingsHelper');
    const [empRes, brandRes, faceRes, appSettings] = await Promise.all([
      pool.query(
        `SELECT e.*, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE e.employee_id = $1
         LIMIT 1`,
        [employeeId]
      ),
      pool.query(`SELECT * FROM pdf_template_settings WHERE id = 1 LIMIT 1`).catch(() => ({ rows: [] })),
      pool.query(`SELECT card_photo, photo_data FROM employee_face_profiles WHERE employee_id = $1 LIMIT 1`, [employeeId]).catch(() => ({ rows: [] })),
      getSettingsFromDB().catch(() => ({}))
    ]);

    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const emp = empRes.rows[0];
    const brand = brandRes.rows[0] || {};
    const face = faceRes.rows[0] || {};
    const resolvedPhoto = emp.photo_url || emp.profile_photo || face.card_photo || face.photo_data || null;

    const completeness = checkEmployeeProfileCompleteness(emp, {
      hasFacePhoto: Boolean(face.card_photo || face.photo_data)
    });

    if (!completeness.isComplete) {
      return res.json({
        success: true,
        idCard: {
          eligible: false,
          status: 'pending',
          is_profile_incomplete: true,
          pending_badge: 'Profile Incomplete',
          missing_fields: completeness.missingFields,
          error_message: 'You have not completed the profile details. Please contact the HR department.'
        }
      });
    }

    const { getOrCreateBadge, badgePayload, renderBadgeImages } = require('../services/scanAttendanceService');
    const badge = await getOrCreateBadge(emp.employee_id);
    const qrPayload = badgePayload(badge.badge_code);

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

    let barcodeDataUri = null;
    try {
      const { barcodePng } = await renderBadgeImages(badge.badge_code, { scale: 4 });
      if (barcodePng) {
        barcodeDataUri = `data:image/png;base64,${barcodePng.toString('base64')}`;
      }
    } catch (barErr) {
      console.error('getMyIdCard barcode render error:', barErr.message);
    }

    const companyName = brand.company_name || appSettings?.companyLocation?.name || 'Manuscript Technomedia LLP';
    const rawAddr = appSettings?.companyLocation?.address || brand.registered_office_address || '';
    const escapedCoName = String(companyName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleanAddress = (escapedCoName
      ? String(rawAddr).trim().replace(new RegExp(`^${escapedCoName}[\\s,;:-]+`, 'i'), '').trim()
      : String(rawAddr).trim()) || '22, (New No. 40), 3rd Cross, Vivekananda Nagar, Bengaluru, 560 033, INDIA';
    const companyPhone = String(appSettings?.companyLocation?.phone || '').trim();

    return res.json({
      success: true,
      idCard: {
        eligible: true,
        status: 'issued',
        issued_at: emp.joining_date || emp.created_at || new Date().toISOString(),
        company: {
          name: companyName,
          logo_url: brand.logo_path || '/favicon/apple-touch-icon.png',
          address: cleanAddress,
          phone: companyPhone,
          primary_color: '#DC2626'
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
          profile_photo_url: resolvedPhoto,
          status: emp.status || 'Active'
        },
        qr_modules: { size, rows },
        barcode_data_uri: barcodeDataUri,
        barcode_value: badge.badge_code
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
 * 2-state ON/OFF attendance privilege ('allowed' | 'disabled', or explicit 'inherit').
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
    const settings = await getSettingsFromDB().catch(() => ({}));
    const currentAccess = computeEffectiveAttendanceAccess(emp, settings);

    let nextMode;
    if (mode && ['inherit', 'allowed', 'disabled'].includes(String(mode).toLowerCase())) {
      nextMode = String(mode).toLowerCase();
    } else {
      nextMode = currentAccess.checkinCheckoutAllowed ? 'disabled' : 'allowed';
    }

    const allowedFlag = nextMode !== 'disabled';
    await pool.query(
      `UPDATE employees
       SET checkin_checkout_mode = $1,
           checkin_checkout_allowed = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [nextMode, allowedFlag, emp.id]
    );

    const access = computeEffectiveAttendanceAccess(
      { checkin_checkout_mode: nextMode, checkin_checkout_allowed: allowedFlag },
      settings
    );

    return res.json({
      success: true,
      message: `Check-in/out turned ${access.checkinCheckoutAllowed ? 'ON' : 'OFF'}.`,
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
 * Ensure selfie & freelancer columns exist on employees table (idempotent).
 */
async function ensureEmployeeControlColumns() {
  await pool.query(`
    ALTER TABLE employees
      ADD COLUMN IF NOT EXISTS selfie_mode VARCHAR(20) DEFAULT 'inherit',
      ADD COLUMN IF NOT EXISTS selfie_required BOOLEAN DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS freelancer_enabled BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS freelancer_start_date DATE
  `).catch(() => {});
}

/**
 * PUT /api/employees/:id/selfie-privilege
 * 2-state ON/OFF per-employee selfie requirement ('allowed' | 'disabled').
 */
const toggleEmployeeSelfiePrivilege = async (req, res) => {
  try {
    await ensureEmployeeControlColumns();
    const { id } = req.params;
    const { mode } = req.body || {};

    const empRes = await pool.query(
      `SELECT id, employee_id, selfie_mode, selfie_required
       FROM employees
       WHERE id::text = $1 OR UPPER(employee_id) = UPPER($1)
       LIMIT 1`,
      [id]
    );
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];
    const settings = await getSettingsFromDB().catch(() => ({}));
    const current = computeEffectiveSelfieRequired(emp, settings);

    let nextMode;
    if (mode && ['inherit', 'allowed', 'disabled'].includes(String(mode).toLowerCase())) {
      nextMode = String(mode).toLowerCase();
    } else {
      nextMode = current.selfieRequired ? 'disabled' : 'allowed';
    }

    const requiredFlag = nextMode !== 'disabled';
    await pool.query(
      `UPDATE employees
       SET selfie_mode = $1,
           selfie_required = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [nextMode, requiredFlag, emp.id]
    );

    const updated = computeEffectiveSelfieRequired(
      { selfie_mode: nextMode, selfie_required: requiredFlag },
      settings
    );

    return res.json({
      success: true,
      message: `Selfie requirement turned ${updated.selfieRequired ? 'ON' : 'OFF'}.`,
      selfie_mode: nextMode,
      selfie_required: requiredFlag,
      effective_selfie_required: updated.selfieRequired
    });
  } catch (error) {
    console.error('toggleEmployeeSelfiePrivilege error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update selfie setting.' });
  }
};

/**
 * PUT /api/employees/:id/freelancer
 * 2-state ON/OFF freelancer auto check-in toggle (takes effect from tomorrow IST when enabled).
 */
const toggleEmployeeFreelancer = async (req, res) => {
  try {
    await ensureEmployeeControlColumns();
    const { id } = req.params;
    const empRes = await pool.query(
      `SELECT id, employee_id, freelancer_enabled, freelancer_start_date
       FROM employees
       WHERE id::text = $1 OR UPPER(employee_id) = UPPER($1)
       LIMIT 1`,
      [id]
    );
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];
    const nextEnabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !Boolean(emp.freelancer_enabled);

    // Compute tomorrow's date in IST (Asia/Kolkata)
    const nowUtc = new Date();
    const istNow = new Date(nowUtc.getTime() + 5.5 * 60 * 60 * 1000);
    const istTomorrow = new Date(istNow.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowYmd = `${istTomorrow.getUTCFullYear()}-${String(istTomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(istTomorrow.getUTCDate()).padStart(2, '0')}`;
    const nextStartDate = nextEnabled ? tomorrowYmd : null;

    await pool.query(
      `UPDATE employees
       SET freelancer_enabled = $1,
           freelancer_start_date = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [nextEnabled, nextStartDate, emp.id]
    );

    return res.json({
      success: true,
      message: nextEnabled
        ? `Freelancer auto check-in enabled (starts tomorrow, ${tomorrowYmd}).`
        : 'Freelancer auto check-in disabled.',
      freelancer_enabled: nextEnabled,
      freelancer_start_date: nextStartDate
    });
  } catch (error) {
    console.error('toggleEmployeeFreelancer error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update freelancer setting.' });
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

/**
 * POST /api/employees/:id/send-profile-completion
 * Sends an OTP-protected profile completion link to the employee's office email.
 * Once completed & submitted by the employee, HR reviews and approves in one click.
 */
const sendProfileCompletionLink = async (req, res) => {
  try {
    const { id } = req.params;
    const empRes = await pool.query(
      `SELECT e.*, d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON e.department_id = d.id
       WHERE e.id::text = $1 OR UPPER(e.employee_id) = UPPER($1)
       LIMIT 1`,
      [id]
    );
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];
    if (!emp.email) {
      return res.status(400).json({ success: false, message: 'Employee does not have an office email configured.' });
    }

    const shareToken = crypto.randomBytes(24).toString('hex');
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const requestNumber = `PUR-${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const hrCheck = await pool.query(
      `SELECT EXISTS(SELECT 1 FROM admins WHERE LOWER(role) IN ('hr', 'hr scanner') AND (status IS NULL OR LOWER(status) = 'active')) AS has_hr`
    );
    const assignedRole = hrCheck.rows[0]?.has_hr ? 'hr' : 'admin';

    const ins = await pool.query(
      `INSERT INTO profile_update_requests
       (request_number, employee_id, employee_name, card_type, card_label, category, reason, status, assigned_to_role,
        share_token, share_token_expires_at, share_otp_hash, share_otp_expires_at, share_verified, shared_at, shared_by_admin_id, shared_by_name)
       VALUES ($1, $2, $3, 'completion', 'Profile Completion', 'Profile Completion',
               'HR requested completion of pending employee profile details', 'Shared', $4,
               $5, NOW() + INTERVAL '48 hours', $6, NOW() + INTERVAL '15 minutes', FALSE, NOW(), $7, $8)
       RETURNING id, request_number`,
      [
        requestNumber,
        emp.employee_id,
        emp.name,
        assignedRole,
        shareToken,
        otpHash,
        req.user?.id || null,
        req.user?.username || req.user?.role || 'HR'
      ]
    );

    const frontendBase = (process.env.FRONTEND_URL || 'https://hr.mstm.app').replace(/\/$/, '');
    const shareUrl = `${frontendBase}/employee/profile-edit/${shareToken}`;

    let emailSent = false;
    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      });
      await transporter.sendMail({
        from: `"${process.env.MAIL_FROM_NAME || 'MTM Attendance'}" <${process.env.SMTP_USER || process.env.MAIL_FROM_EMAIL}>`,
        to: emp.email,
        subject: `Action Required: Complete Your Employee Profile (${emp.employee_id})`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
            <h2 style="color: #0f172a; margin-top: 0;">Complete Your Employee Profile</h2>
            <p>Hello <strong>${emp.name}</strong>,</p>
            <p>HR has requested you to complete your pending profile details. Use the OTP below to unlock the secure form:</p>
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
              <div style="font-size: 12px; color: #64748b; text-transform: uppercase;">Your One-Time Password (OTP)</div>
              <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2563eb; margin-top: 6px;">${otp}</div>
              <div style="font-size: 12px; color: #64748b; margin-top: 6px;">Valid for 15 minutes</div>
            </div>
            <p style="text-align: center; margin: 24px 0;">
              <a href="${shareUrl}" style="background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Complete Profile Form</a>
            </p>
            <p style="font-size: 12px; color: #64748b;">Or copy link: ${shareUrl}</p>
          </div>
        `
      });
      emailSent = true;
    } catch (mailErr) {
      console.warn('sendProfileCompletionLink mail warning:', mailErr.message);
    }

    await pool.query(
      `INSERT INTO profile_update_request_logs
       (request_id, request_number, employee_id, action, actor_type, actor_id, actor_name, notes)
       VALUES ($1, $2, $3, 'PROFILE_COMPLETION_SHARED', 'hr', $4, $5, $6)`,
      [
        ins.rows[0].id,
        requestNumber,
        emp.employee_id,
        req.user?.id ? String(req.user.id) : null,
        req.user?.username || 'HR',
        `Sent OTP-protected profile completion link to ${emp.email}`
      ]
    ).catch(() => {});

    return res.status(201).json({
      success: true,
      message: emailSent
        ? `OTP-protected profile completion link sent to ${emp.email}`
        : `Completion link generated for ${emp.email} (email failed; copy link manually).`,
      shareUrl,
      officeEmail: emp.email,
      emailSent
    });
  } catch (error) {
    console.error('sendProfileCompletionLink error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send profile completion link.' });
  }
};

module.exports = {
  getMyProfile,
  uploadMyPhoto,
  getMyIdCard,
  toggleEmployeeAttendancePrivilege,
  toggleEmployeeSelfiePrivilege,
  toggleEmployeeFreelancer,
  shareEmployeeProfile,
  getSharedEmployeeProfile,
  sendProfileCompletionLink
};
