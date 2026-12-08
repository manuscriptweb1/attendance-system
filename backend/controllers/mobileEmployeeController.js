const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const pool = require('../config/database');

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

module.exports = { getMyProfile, uploadMyPhoto, getMyIdCard };
