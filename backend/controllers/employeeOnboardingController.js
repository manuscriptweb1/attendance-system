const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const pool = require('../config/database');
const { sendEmail } = require('../services/emailService');
const { getNextEmployeeId } = require('../utils/employeeIdGenerator');
const {
  validateFileSize,
  ensureEmployeeFolder,
  uploadOnboardingFile,
  moveOnboardingFileToEmployee,
  deleteOnboardingFolder
} = require('../services/s3StorageService');

const TEMP_ONBOARD_DIR = path.join(__dirname, '..', 'uploads', 'onboarding-temp');
if (!fs.existsSync(TEMP_ONBOARD_DIR)) {
  fs.mkdirSync(TEMP_ONBOARD_DIR, { recursive: true });
}

function formatDobForPassword(dob) {
  if (!dob) return '01012000';
  const ymd = String(dob).slice(0, 10); // YYYY-MM-DD
  const parts = ymd.split('-');
  if (parts.length === 3) {
    return `${parts[2]}${parts[1]}${parts[0]}`; // DDMMYYYY
  }
  return ymd.replace(/\D/g, '') || '01012000';
}

async function sendOnboardingEmail({ toEmail, subject, html, text }) {
  try {
    await sendEmail({
      toEmail,
      subject,
      html,
      text
    });
    return { sent: true, error: null };
  } catch (err) {
    console.warn('sendOnboardingEmail warning:', err.message);
    return { sent: false, error: err.message || 'Email delivery failed' };
  }
}

async function ensureOnboardingNumberColumn() {
  await pool.query(`
    ALTER TABLE employee_onboarding_applications
      ADD COLUMN IF NOT EXISTS onboarding_number VARCHAR(40),
      ADD COLUMN IF NOT EXISTS qualification TEXT,
      ADD COLUMN IF NOT EXISTS experience_years VARCHAR(30),
      ADD COLUMN IF NOT EXISTS previous_company TEXT,
      ADD COLUMN IF NOT EXISTS upi_id VARCHAR(120)
  `).catch(() => {});
}

function buildBrandedEmailHtml({ title, bodyHtml, frontendBase = 'https://hr.mstm.app' }) {
  const logoUrl = `${frontendBase.replace(/\/$/, '')}/favicon/web-app-manifest-192x192.png`;
  return `
    <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; background: #ffffff;">
      <div style="display: flex; align-items: center; gap: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px;">
        <img src="${logoUrl}" alt="Manuscript Technomedia LLP" style="height: 40px; width: 40px; border-radius: 10px; object-fit: contain;" />
        <div>
          <div style="font-size: 16px; font-weight: bold; color: #0f172a;">Manuscript Technomedia LLP</div>
          <div style="font-size: 11px; color: #64748b;">MTM Attendance &amp; HR Portal</div>
        </div>
      </div>
      <h2 style="color: #0f172a; margin-top: 0;">${title}</h2>
      ${bodyHtml}
      <div style="border-top: 1px solid #e2e8f0; margin-top: 24px; padding-top: 14px; font-size: 12px; color: #64748b;">
        For any queries, please send an email to
        <a href="mailto:sales@mstechnomedia.com" style="color: #2563eb; font-weight: bold; text-decoration: none;">sales@mstechnomedia.com</a>.
        <br />
        &copy; ${new Date().getFullYear()} Manuscript Technomedia LLP
      </div>
    </div>
  `;
}

function validateOnboardingFields(b, { requireAll = true, hasPhoto = false } = {}) {
  const errors = {};
  const str = (v) => String(v ?? '').trim();

  if (requireAll || b.name !== undefined) {
    if (!str(b.name)) errors.name = 'Full Name is required.';
  }
  if (requireAll || b.mobile !== undefined) {
    const mob = str(b.mobile).replace(/\D/g, '');
    if (!mob) errors.mobile = 'Mobile Number is required.';
    else if (!/^\d{10}$/.test(mob)) errors.mobile = 'Mobile Number must be 10 digits.';
  }
  if (b.alternate_phone_number && str(b.alternate_phone_number)) {
    const alt = str(b.alternate_phone_number).replace(/\D/g, '');
    if (!/^\d{10}$/.test(alt)) errors.alternate_phone_number = 'Alternate Phone must be 10 digits.';
  }
  if (requireAll || b.date_of_birth !== undefined) {
    const dob = str(b.date_of_birth);
    if (!dob) errors.date_of_birth = 'Date of Birth is required.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) errors.date_of_birth = 'Date of Birth must be YYYY-MM-DD.';
    else if (new Date(dob) > new Date()) errors.date_of_birth = 'Date of Birth cannot be in the future.';
  }
  if (requireAll && !str(b.gender)) {
    errors.gender = 'Gender is required.';
  }
  if (requireAll && !str(b.marital_status)) {
    errors.marital_status = 'Marital Status is required.';
  }
  if (requireAll && !str(b.blood_group)) {
    errors.blood_group = 'Blood Group is required.';
  }
  if (requireAll && !str(b.emergency_contact_name)) {
    errors.emergency_contact_name = 'Emergency Contact Name is required.';
  }
  if (requireAll && !str(b.emergency_contact_relation)) {
    errors.emergency_contact_relation = 'Relationship is required.';
  }
  if (requireAll && !str(b.current_address)) {
    errors.current_address = 'Current Address is required.';
  }
  if (requireAll && !str(b.permanent_address)) {
    errors.permanent_address = 'Permanent Address is required.';
  }
  if (requireAll && !str(b.qualification)) {
    errors.qualification = 'Highest Qualification is required.';
  }
  if (requireAll && (str(b.experience_years) === '' || Number.isNaN(Number(b.experience_years)) || Number(b.experience_years) < 0)) {
    errors.experience_years = 'Years of Experience is required.';
  }
  if (requireAll && !str(b.emergency_contact_phone)) {
    errors.emergency_contact_phone = 'Emergency Contact Phone is required.';
  } else if (b.emergency_contact_phone && str(b.emergency_contact_phone)) {
    const em = str(b.emergency_contact_phone).replace(/\D/g, '');
    if (!/^\d{10}$/.test(em)) errors.emergency_contact_phone = 'Emergency Phone must be 10 digits.';
  }
  if (requireAll && !str(b.pan_card_number)) {
    errors.pan_card_number = 'PAN Number is required.';
  } else if (b.pan_card_number && str(b.pan_card_number)) {
    const pan = str(b.pan_card_number).toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) errors.pan_card_number = 'PAN must be 10 characters (e.g., ABCDE1234F).';
  }
  if (requireAll && !str(b.aadhar_card_number)) {
    errors.aadhar_card_number = 'Aadhaar Number is required.';
  } else if (b.aadhar_card_number && str(b.aadhar_card_number)) {
    const a = str(b.aadhar_card_number).replace(/\s/g, '');
    if (!/^\d{12}$/.test(a)) errors.aadhar_card_number = 'Aadhaar must be exactly 12 digits.';
  }
  if (requireAll && !str(b.bank_name)) {
    errors.bank_name = 'Bank Name is required.';
  }
  if (requireAll && !str(b.account_holder_name)) {
    errors.account_holder_name = 'Account Holder Name is required.';
  }
  if (requireAll && !str(b.account_number)) {
    errors.account_number = 'Account Number is required.';
  } else if (b.account_number && str(b.account_number)) {
    const ac = str(b.account_number);
    if (!/^\d{6,20}$/.test(ac)) errors.account_number = 'Account Number must be 6 to 20 digits.';
  }
  if (requireAll && !str(b.ifsc_code)) {
    errors.ifsc_code = 'IFSC Code is required.';
  } else if (b.ifsc_code && str(b.ifsc_code)) {
    const ifsc = str(b.ifsc_code).toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) errors.ifsc_code = 'IFSC must be 11 characters (e.g., SBIN0001234).';
  }
  if (requireAll && !str(b.bank_address)) {
    errors.bank_address = 'Bank Branch Address is required.';
  }
  if (requireAll && !hasPhoto) {
    errors.photo = 'Passport Photo is required.';
  }
  return errors;
}

/**
 * POST /api/employee-onboarding/invite (Admin / HR)
 * Sends locked Department & Job Role onboarding form link to personal_email.
 */
const sendOnboardingInvite = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const { personal_email, department_id, job_role } = req.body || {};

    if (!personal_email || !String(personal_email).includes('@')) {
      return res.status(400).json({ success: false, message: 'Valid personal email is required.' });
    }
    if (!department_id) {
      return res.status(400).json({ success: false, message: 'Department is mandatory.' });
    }
    if (!job_role || !String(job_role).trim()) {
      return res.status(400).json({ success: false, message: 'Job Role is mandatory.' });
    }

    const deptRes = await pool.query(`SELECT id, name FROM departments WHERE id = $1 LIMIT 1`, [department_id]);
    if (deptRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Selected department not found.' });
    }
    const dept = deptRes.rows[0];

    const inviteToken = crypto.randomBytes(24).toString('hex');
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
    const onboardingNumber = `ONB-${datePart}-${randPart}`;
    const cleanEmail = String(personal_email).trim().toLowerCase();
    const cleanRole = String(job_role).trim();

    const ins = await pool.query(
      `INSERT INTO employee_onboarding_applications
       (onboarding_number, invite_token, personal_email, department_id, department_name, job_role, status, invited_by_id, invited_by_name, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'Invited', $7, $8, NOW() + INTERVAL '7 days')
       RETURNING *`,
      [
        onboardingNumber,
        inviteToken,
        cleanEmail,
        dept.id,
        dept.name,
        cleanRole,
        req.user?.id || null,
        req.user?.username || req.user?.role || 'HR'
      ]
    );

    const frontendBase = (process.env.FRONTEND_URL || 'https://hr.mstm.app').replace(/\/$/, '');
    const onboardingUrl = `${frontendBase}/onboarding/${inviteToken}`;

    const emailResult = await sendOnboardingEmail({
      toEmail: cleanEmail,
      subject: `Manuscript Technomedia LLP — Complete Your Employee Onboarding (${dept.name})`,
      text: `Welcome to Manuscript Technomedia LLP!\n\nYou have been invited to complete your employee onboarding profile.\nOnboarding #: ${onboardingNumber}\nDepartment (Locked): ${dept.name}\nJob Role (Locked): ${cleanRole}\n\nOpen this link to fill your onboarding form:\n${onboardingUrl}\n\nFor any queries, please email sales@mstechnomedia.com.`,
      html: buildBrandedEmailHtml({
        title: 'Welcome to Manuscript Technomedia LLP',
        frontendBase,
        bodyHtml: `
          <p style="color: #334155;">You have been invited to complete your employee onboarding profile.</p>
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px;">
            <div><strong>Onboarding Number:</strong> ${onboardingNumber}</div>
            <div style="margin-top: 4px;"><strong>Department (Locked):</strong> ${dept.name}</div>
            <div style="margin-top: 4px;"><strong>Job Role (Locked):</strong> ${cleanRole}</div>
          </div>
          <p style="text-align: center; margin: 24px 0;">
            <a href="${onboardingUrl}" style="background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Fill Onboarding Form</a>
          </p>
        `
      })
    });
    const emailSent = emailResult.sent;

    return res.status(201).json({
      success: true,
      message: emailSent
        ? `Onboarding invite sent to ${cleanEmail}`
        : `Onboarding link created (email failed: ${emailResult.error || 'SMTP error'}; copy link manually).`,
      onboardingUrl,
      emailSent,
      emailError: emailResult.error,
      application: ins.rows[0]
    });
  } catch (error) {
    console.error('sendOnboardingInvite error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send onboarding invite.' });
  }
};

/**
 * GET /api/employee-onboarding/public/:token
 */
const getPublicOnboardingInfo = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const { token } = req.params;
    const r = await pool.query(
      `SELECT id, onboarding_number, personal_email, department_id, department_name, job_role, status, expires_at,
              review_notes,
              name, mobile, alternate_phone_number, date_of_birth, gender, blood_group, marital_status,
              current_address, permanent_address, emergency_contact_name, emergency_contact_phone, emergency_contact_relation,
              qualification, experience_years, previous_company,
              bank_name, bank_address, account_holder_name, account_number, ifsc_code, upi_id,
              pan_card_number, aadhar_card_number, uan_number, esic_number,
              photo_temp_path, documents_temp_json,
              (expires_at < NOW()) AS is_expired
       FROM employee_onboarding_applications WHERE invite_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid onboarding link.' });
    }
    const app = r.rows[0];
    if (app.status === 'Revoked') {
      return res.status(410).json({ success: false, revoked: true, message: 'This onboarding link has been revoked by HR/Admin.' });
    }
    if (['Rejected', 'Activated'].includes(app.status)) {
      return res.status(410).json({ success: false, message: 'This onboarding link is no longer valid.' });
    }
    if (app.is_expired) {
      return res.status(410).json({ success: false, message: 'This onboarding link has expired.' });
    }
    return res.json({ success: true, application: app });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load onboarding form.' });
  }
};

/**
 * POST /api/employee-onboarding/public/:token/save-draft
 * Auto-saves step-by-step progress and uploads files into onboarding/<onboarding_number>/
 */
const saveOnboardingDraft = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const { token } = req.params;
    const appRes = await pool.query(
      `SELECT * FROM employee_onboarding_applications WHERE invite_token = $1 LIMIT 1`,
      [token]
    );
    if (appRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid onboarding link.' });
    }
    const app = appRes.rows[0];
    if (app.status === 'Revoked') {
      return res.status(410).json({ success: false, revoked: true, message: 'This onboarding link has been revoked by HR/Admin.' });
    }
    if (!['Invited', 'Send Correction'].includes(app.status)) {
      return res.status(400).json({ success: false, message: 'This onboarding form has already been submitted.' });
    }

    const b = req.body || {};
    const stepErrors = validateOnboardingFields(b, { requireAll: false });
    if (Object.keys(stepErrors).length > 0) {
      const firstErr = Object.values(stepErrors)[0];
      return res.status(400).json({ success: false, message: firstErr, errors: stepErrors });
    }

    const folderKey = app.onboarding_number || `APP-${app.id}`;
    let photoTempPath = app.photo_temp_path || null;
    const docsTemp = Array.isArray(app.documents_temp_json) ? [...app.documents_temp_json] : [];
    const files = req.files || {};

    if (Array.isArray(files.photo) && files.photo[0]) {
      const f = files.photo[0];
      validateFileSize({ mimetype: f.mimetype, size: f.size || f.buffer?.length || 0, originalname: f.originalname });
      const uploadedPhoto = await uploadOnboardingFile({
        applicationId: folderKey,
        prefix: 'photo',
        filename: f.originalname || 'photo.jpg',
        buffer: f.buffer,
        contentType: f.mimetype || 'image/jpeg'
      });
      photoTempPath = uploadedPhoto.url;
    }
    if (Array.isArray(files.documents)) {
      for (const f of files.documents) {
        validateFileSize({ mimetype: f.mimetype, size: f.size || f.buffer?.length || 0, originalname: f.originalname });
        const uploadedDoc = await uploadOnboardingFile({
          applicationId: folderKey,
          prefix: 'doc',
          filename: f.originalname || 'document.pdf',
          buffer: f.buffer,
          contentType: f.mimetype || 'application/pdf'
        });
        const prefixMatch = String(f.originalname || '').match(/^(PAN_Card_|Aadhaar_Card_|Bank_Passbook_)/i);
        if (prefixMatch) {
          const pfx = prefixMatch[1].toLowerCase();
          for (let i = docsTemp.length - 1; i >= 0; i -= 1) {
            if (String(docsTemp[i]?.name || '').toLowerCase().startsWith(pfx)) {
              docsTemp.splice(i, 1);
            }
          }
        }
        docsTemp.push({
          name: f.originalname,
          mimetype: f.mimetype,
          tempUrl: uploadedDoc.url
        });
      }
    }

    const upd = await pool.query(
      `UPDATE employee_onboarding_applications
       SET name = COALESCE(NULLIF($1, ''), name),
           mobile = COALESCE(NULLIF($2, ''), mobile),
           alternate_phone_number = COALESCE($3, alternate_phone_number),
           date_of_birth = COALESCE($4, date_of_birth),
           gender = COALESCE($5, gender),
           blood_group = COALESCE($6, blood_group),
           marital_status = COALESCE($7, marital_status),
           current_address = COALESCE($8, current_address),
           permanent_address = COALESCE($9, permanent_address),
           emergency_contact_name = COALESCE($10, emergency_contact_name),
           emergency_contact_phone = COALESCE($11, emergency_contact_phone),
           emergency_contact_relation = COALESCE($12, emergency_contact_relation),
           bank_name = COALESCE($13, bank_name),
           bank_address = COALESCE($14, bank_address),
           account_holder_name = COALESCE($15, account_holder_name),
           account_number = COALESCE($16, account_number),
           ifsc_code = COALESCE($17, ifsc_code),
           pan_card_number = COALESCE($18, pan_card_number),
           aadhar_card_number = COALESCE($19, aadhar_card_number),
           uan_number = COALESCE($20, uan_number),
           esic_number = COALESCE($21, esic_number),
           photo_temp_path = COALESCE($22, photo_temp_path),
           documents_temp_json = $23::jsonb,
           qualification = COALESCE($24, qualification),
           experience_years = COALESCE($25, experience_years),
           previous_company = COALESCE($26, previous_company),
           upi_id = COALESCE($27, upi_id)
       WHERE id = $28
       RETURNING photo_temp_path, documents_temp_json, onboarding_number`,
      [
        b.name !== undefined ? String(b.name).trim() : null,
        b.mobile !== undefined ? String(b.mobile).trim() : null,
        b.alternate_phone_number !== undefined ? (String(b.alternate_phone_number).trim() || null) : null,
        b.date_of_birth || null,
        b.gender !== undefined ? (String(b.gender).trim() || null) : null,
        b.blood_group !== undefined ? (String(b.blood_group).trim() || null) : null,
        b.marital_status !== undefined ? (String(b.marital_status).trim() || null) : null,
        b.current_address !== undefined ? (String(b.current_address).trim() || null) : null,
        b.permanent_address !== undefined ? (String(b.permanent_address).trim() || null) : null,
        b.emergency_contact_name !== undefined ? (String(b.emergency_contact_name).trim() || null) : null,
        b.emergency_contact_phone !== undefined ? (String(b.emergency_contact_phone).trim() || null) : null,
        b.emergency_contact_relation !== undefined ? (String(b.emergency_contact_relation).trim() || null) : null,
        b.bank_name !== undefined ? (String(b.bank_name).trim() || null) : null,
        b.bank_address !== undefined ? (String(b.bank_address).trim() || null) : null,
        b.account_holder_name !== undefined ? (String(b.account_holder_name).trim() || null) : null,
        b.account_number !== undefined ? (String(b.account_number).trim() || null) : null,
        b.ifsc_code !== undefined ? (String(b.ifsc_code).trim().toUpperCase() || null) : null,
        b.pan_card_number !== undefined ? (String(b.pan_card_number).trim().toUpperCase() || null) : null,
        b.aadhar_card_number !== undefined ? (String(b.aadhar_card_number).trim() || null) : null,
        b.uan_number !== undefined ? (String(b.uan_number).trim() || null) : null,
        b.esic_number !== undefined ? (String(b.esic_number).trim() || null) : null,
        photoTempPath,
        JSON.stringify(docsTemp),
        b.qualification !== undefined ? (String(b.qualification).trim() || null) : null,
        b.experience_years !== undefined ? (String(b.experience_years).trim() || null) : null,
        b.previous_company !== undefined ? (String(b.previous_company).trim() || null) : null,
        b.upi_id !== undefined ? (String(b.upi_id).trim() || null) : null,
        app.id
      ]
    );

    return res.json({
      success: true,
      message: 'Draft saved.',
      photo_temp_path: upd.rows[0]?.photo_temp_path || photoTempPath,
      documents_temp_json: upd.rows[0]?.documents_temp_json || docsTemp,
      onboarding_number: upd.rows[0]?.onboarding_number || folderKey
    });
  } catch (error) {
    console.error('saveOnboardingDraft error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Failed to save draft.' });
  }
};

/**
 * POST /api/employee-onboarding/public/:token/remove-document
 * Removes an uploaded document from documents_temp_json.
 */
const removePublicOnboardingDocument = async (req, res) => {
  try {
    const { token } = req.params;
    const { name, tempUrl } = req.body || {};
    const appRes = await pool.query(
      `SELECT id, status, documents_temp_json FROM employee_onboarding_applications WHERE invite_token = $1 LIMIT 1`,
      [token]
    );
    if (appRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid onboarding link.' });
    }
    const app = appRes.rows[0];
    if (app.status === 'Revoked') {
      return res.status(410).json({ success: false, revoked: true, message: 'This onboarding link has been revoked by HR/Admin.' });
    }
    if (!['Invited', 'Send Correction'].includes(app.status)) {
      return res.status(400).json({ success: false, message: 'This onboarding form has already been submitted.' });
    }
    const currentDocs = Array.isArray(app.documents_temp_json) ? app.documents_temp_json : [];
    const nextDocs = currentDocs.filter((d) => {
      if (tempUrl && d.tempUrl === tempUrl) return false;
      if (name && d.name === name && !tempUrl) return false;
      return true;
    });
    await pool.query(
      `UPDATE employee_onboarding_applications SET documents_temp_json = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextDocs), app.id]
    );
    return res.json({ success: true, documents_temp_json: nextDocs });
  } catch (error) {
    console.error('removePublicOnboardingDocument error:', error);
    return res.status(500).json({ success: false, message: 'Failed to remove document.' });
  }
};

/**
 * POST /api/employee-onboarding/public/:token/submit
 */
const submitPublicOnboardingForm = async (req, res) => {
  try {
    const { token } = req.params;
    const appRes = await pool.query(
      `SELECT * FROM employee_onboarding_applications WHERE invite_token = $1 LIMIT 1`,
      [token]
    );
    if (appRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid onboarding link.' });
    }
    const app = appRes.rows[0];
    if (app.status === 'Revoked') {
      return res.status(410).json({ success: false, revoked: true, message: 'This onboarding link has been revoked by HR/Admin.' });
    }
    if (!['Invited', 'Send Correction'].includes(app.status)) {
      return res.status(400).json({ success: false, message: 'This onboarding form has already been submitted.' });
    }

    const b = req.body || {};
    const files = req.files || {};
    const hasPhoto = Boolean((Array.isArray(files.photo) && files.photo[0]) || app.photo_temp_path);
    const valErrors = validateOnboardingFields(b, { requireAll: true, hasPhoto });
    if (Object.keys(valErrors).length > 0) {
      const firstMsg = Object.values(valErrors)[0];
      return res.status(400).json({ success: false, message: firstMsg, errors: valErrors });
    }

    const folderKey = app.onboarding_number || `APP-${app.id}`;
    let photoTempPath = app.photo_temp_path || null;
    const docsTemp = Array.isArray(app.documents_temp_json) ? [...app.documents_temp_json] : [];

    if (Array.isArray(files.photo) && files.photo[0]) {
      const f = files.photo[0];
      validateFileSize({ mimetype: f.mimetype, size: f.size || f.buffer?.length || 0, originalname: f.originalname });
      const uploadedPhoto = await uploadOnboardingFile({
        applicationId: folderKey,
        prefix: 'photo',
        filename: f.originalname || 'photo.jpg',
        buffer: f.buffer,
        contentType: f.mimetype || 'image/jpeg'
      });
      photoTempPath = uploadedPhoto.url;
    }
    if (Array.isArray(files.documents)) {
      for (const f of files.documents) {
        validateFileSize({ mimetype: f.mimetype, size: f.size || f.buffer?.length || 0, originalname: f.originalname });
        const uploadedDoc = await uploadOnboardingFile({
          applicationId: folderKey,
          prefix: 'doc',
          filename: f.originalname || 'document.pdf',
          buffer: f.buffer,
          contentType: f.mimetype || 'application/pdf'
        });
        const prefixMatch = String(f.originalname || '').match(/^(PAN_Card_|Aadhaar_Card_|Bank_Passbook_)/i);
        if (prefixMatch) {
          const pfx = prefixMatch[1].toLowerCase();
          for (let i = docsTemp.length - 1; i >= 0; i -= 1) {
            if (String(docsTemp[i]?.name || '').toLowerCase().startsWith(pfx)) {
              docsTemp.splice(i, 1);
            }
          }
        }
        docsTemp.push({
          name: f.originalname,
          mimetype: f.mimetype,
          tempUrl: uploadedDoc.url
        });
      }
    }

    await pool.query(
      `UPDATE employee_onboarding_applications
       SET name = $1, mobile = $2, alternate_phone_number = $3, date_of_birth = $4,
           gender = $5, blood_group = $6, marital_status = $7,
           current_address = $8, permanent_address = $9,
           emergency_contact_name = $10, emergency_contact_phone = $11, emergency_contact_relation = $12,
           bank_name = $13, bank_address = $14, account_holder_name = $15, account_number = $16, ifsc_code = $17,
           pan_card_number = $18, aadhar_card_number = $19, uan_number = $20, esic_number = $21,
           photo_temp_path = COALESCE($22, photo_temp_path),
           documents_temp_json = $23::jsonb,
           qualification = COALESCE($24, qualification),
           experience_years = COALESCE($25, experience_years),
           previous_company = COALESCE($26, previous_company),
           upi_id = COALESCE($27, upi_id),
           status = 'Submitted',
           submitted_at = NOW()
       WHERE id = $28`,
      [
        String(b.name).trim(),
        String(b.mobile).trim(),
        b.alternate_phone_number || null,
        b.date_of_birth,
        b.gender || null,
        b.blood_group || null,
        b.marital_status || null,
        b.current_address || null,
        b.permanent_address || null,
        b.emergency_contact_name || null,
        b.emergency_contact_phone || null,
        b.emergency_contact_relation || null,
        b.bank_name || null,
        b.bank_address || null,
        b.account_holder_name || null,
        b.account_number || null,
        b.ifsc_code ? String(b.ifsc_code).toUpperCase() : null,
        b.pan_card_number ? String(b.pan_card_number).toUpperCase() : null,
        b.aadhar_card_number || null,
        b.uan_number || null,
        b.esic_number || null,
        photoTempPath,
        JSON.stringify(docsTemp),
        b.qualification || null,
        b.experience_years || null,
        b.previous_company || null,
        b.upi_id || null,
        app.id
      ]
    );

    const { notifyHrAccounts } = require('../services/emailService');
    void notifyHrAccounts({
      subject: `Onboarding Form Submitted: ${b.name || app.personal_email}`,
      message: `${b.name || app.personal_email} (Application #${app.application_id || app.id}) submitted their onboarding form for HR verification.`
    });

    if (app.personal_email) {
      void sendOnboardingEmail({
        toEmail: app.personal_email,
        subject: 'Onboarding Form Submitted',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 22px; border: 1px solid #e2e8f0; border-radius: 12px;">
            <h2 style="color: #059669; margin-top: 0;">Onboarding Form Submitted</h2>
            <p>Hello <strong>${String(b.name).trim()}</strong>,</p>
            <p>Your onboarding form has been submitted successfully for HR verification.</p>
            <p style="font-size: 12px; color: #64748b;">You will receive your login credentials once HR reviews and activates your account.</p>
          </div>
        `
      });
    }

    return res.json({
      success: true,
      message: 'Onboarding details submitted! HR/Admin will review and activate your account.'
    });
  } catch (error) {
    console.error('submitPublicOnboardingForm error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit onboarding form.' });
  }
};

/**
 * GET /api/employee-onboarding (Admin / HR)
 */
const getOnboardingApplications = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const [r, nextEmployeeId] = await Promise.all([
      pool.query(
        `SELECT * FROM employee_onboarding_applications
         ORDER BY
           CASE WHEN status = 'Submitted' THEN 0 WHEN status = 'Invited' THEN 1 ELSE 2 END,
           COALESCE(submitted_at, invited_at) DESC
         LIMIT 200`
      ),
      getNextEmployeeId().catch(() => null)
    ]);
    return res.json({ success: true, applications: r.rows, nextEmployeeId });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load onboarding applications.' });
  }
};

/**
 * POST /api/employee-onboarding/:id/activate (Admin / HR)
 * HR/Admin enters office_email + salary details -> creates employee_id (MTM-XXXX),
 * password = employee_id + dob, uploads files to AWS S3 folder `employees/<employee_id>/`,
 * and emails credentials to office_email.
 */
const activateOnboardingEmployee = async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      office_email,
      monthly_salary,
      basic_salary,
      hra,
      special_allowance,
      professional_tax,
      tds,
      staff_advance,
      joining_date,
      review_notes
    } = req.body || {};

    if (!office_email || !String(office_email).includes('@')) {
      return res.status(400).json({ success: false, message: 'Official Office Email is required before activation.' });
    }
    const salaryNum = Number(monthly_salary || 0);
    if (!salaryNum || salaryNum <= 0) {
      return res.status(400).json({ success: false, message: 'Monthly Salary is required before activation.' });
    }

    const appRes = await client.query(
      `SELECT * FROM employee_onboarding_applications WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (appRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Onboarding application not found.' });
    }
    const app = appRes.rows[0];
    if (app.status !== 'Submitted') {
      return res.status(400).json({ success: false, message: `Application status is '${app.status}' and cannot be activated.` });
    }

    const cleanOfficeEmail = String(office_email).trim().toLowerCase();
    if (cleanOfficeEmail === String(app.personal_email || '').trim().toLowerCase()) {
      return res.status(400).json({ success: false, message: 'Office email must be different from personal email.' });
    }

    const dupEmail = await client.query(
      `SELECT id FROM employees WHERE LOWER(email) = $1 LIMIT 1`,
      [cleanOfficeEmail]
    );
    if (dupEmail.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'An employee with this office email already exists.' });
    }

    await client.query('BEGIN');

    const employeeId = await getNextEmployeeId(client, 'MTM-');
    const dobPart = formatDobForPassword(app.date_of_birth);
    const rawPassword = `${employeeId}@${dobPart}`;
    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const calcBasic = basic_salary ? Number(basic_salary) : Number((salaryNum * 0.5).toFixed(2));
    const calcHra = hra ? Number(hra) : Number((salaryNum * 0.2).toFixed(2));
    const calcSpecial = special_allowance
      ? Number(special_allowance)
      : Number((salaryNum - calcBasic - calcHra).toFixed(2));

    // Ensure flat employee folder `employees/<employee_id>/` exists in Supabase Storage
    await ensureEmployeeFolder(employeeId).catch(() => {});

    // Move photo & documents from `onboarding/<id>/` into `employees/<employee_id>/` and delete `onboarding/<id>/`
    const finalPhotoUrl = await moveOnboardingFileToEmployee({
      sourceKeyOrUrl: app.photo_temp_path,
      employeeId,
      prefix: 'photo',
      contentType: 'image/jpeg'
    });

    const docsArr = Array.isArray(app.documents_temp_json) ? app.documents_temp_json : [];
    for (const d of docsArr) {
      await moveOnboardingFileToEmployee({
        sourceKeyOrUrl: d.tempUrl,
        employeeId,
        prefix: 'doc',
        fallbackName: d.name || 'document.pdf',
        contentType: d.mimetype || 'application/pdf'
      });
    }
    await deleteOnboardingFolder(app.onboarding_number || app.id).catch(() => {});

    // Check which optional columns exist in employees table
    const colRes = await client.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'employees'`
    );
    const cols = new Set(colRes.rows.map((c) => c.column_name));

    const insertCols = [
      'employee_id', 'name', 'department_id', 'job_role', 'mobile',
      'email', 'personal_email', 'password', 'status', 'date_of_birth'
    ];
    const insertVals = [
      employeeId, app.name, app.department_id, app.job_role, app.mobile,
      cleanOfficeEmail, app.personal_email, hashedPassword, 'Active', app.date_of_birth
    ];

    const optionalFields = {
      joining_date: joining_date || new Date().toISOString().slice(0, 10),
      monthly_salary: salaryNum,
      base_salary: salaryNum,
      basic_salary: calcBasic,
      hra: calcHra,
      special_allowance: calcSpecial,
      professional_tax: Number(professional_tax || 0),
      tds: Number(tds || 0),
      staff_advance: Number(staff_advance || 0),
      qualification: app.qualification,
      experience_years: app.experience_years,
      previous_company: app.previous_company,
      upi_id: app.upi_id,
      alternate_phone_number: app.alternate_phone_number,
      gender: app.gender,
      blood_group: app.blood_group,
      marital_status: app.marital_status,
      current_address: app.current_address,
      permanent_address: app.permanent_address,
      emergency_contact_name: app.emergency_contact_name,
      emergency_contact_phone: app.emergency_contact_phone,
      emergency_contact_relation: app.emergency_contact_relation,
      bank_name: app.bank_name,
      bank_address: app.bank_address,
      account_holder_name: app.account_holder_name,
      account_number: app.account_number,
      ifsc_code: app.ifsc_code,
      pan_card_number: app.pan_card_number,
      aadhar_card_number: app.aadhar_card_number,
      uan_number: app.uan_number,
      esic_number: app.esic_number,
      photo_url: finalPhotoUrl,
      profile_photo: finalPhotoUrl
    };

    Object.entries(optionalFields).forEach(([k, v]) => {
      if (cols.has(k) && v !== undefined && v !== null) {
        insertCols.push(k);
        insertVals.push(v);
      }
    });

    const placeholders = insertVals.map((_, idx) => `$${idx + 1}`).join(', ');
    await client.query(
      `INSERT INTO employees (${insertCols.join(', ')}) VALUES (${placeholders})`,
      insertVals
    );

    await client.query(
      `UPDATE employee_onboarding_applications
       SET status = 'Activated',
           created_employee_id = $1,
           office_email = $2,
           monthly_salary = $3,
           reviewed_by_id = $4,
           reviewed_by_name = $5,
           review_notes = $6,
           activated_at = NOW()
       WHERE id = $7`,
      [
        employeeId,
        cleanOfficeEmail,
        salaryNum,
        req.user?.id || null,
        req.user?.username || req.user?.role || 'HR',
        review_notes || 'Activated by HR/Admin',
        app.id
      ]
    );

    await client.query('COMMIT');

    const activationEmailRes = await sendOnboardingEmail({
      toEmail: cleanOfficeEmail,
      subject: `Your MTM Attendance Account Is Active — ${employeeId}`,
      text: `Hello ${app.name},\n\nYour onboarding has been approved and your employee account is now active.\nEmployee ID: ${employeeId}\nOffice Email: ${cleanOfficeEmail}\nInitial Password: ${rawPassword}\n(Format: EmployeeID@DDMMYYYY)\n\nPlease change your password after your first login.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">Account Activated</h2>
          <p>Hello <strong>${app.name}</strong>,</p>
          <p>Your onboarding has been approved and your employee account is now active.</p>
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin: 16px 0;">
            <div><strong>Employee ID:</strong> ${employeeId}</div>
            <div style="margin-top: 6px;"><strong>Office Email:</strong> ${cleanOfficeEmail}</div>
            <div style="margin-top: 6px;"><strong>Initial Password:</strong> <code style="font-size: 15px; color: #2563eb;">${rawPassword}</code></div>
            <div style="margin-top: 6px; font-size: 12px; color: #64748b;">(Format: EmployeeID@DDMMYYYY)</div>
          </div>
          <p style="font-size: 13px; color: #475569;">Please change your password after your first login.</p>
        </div>
      `
    });
    const emailSent = activationEmailRes.sent;

    return res.json({
      success: true,
      message: `Employee ${employeeId} activated${emailSent ? ` and credentials sent to ${cleanOfficeEmail}` : ''}.`,
      employeeId,
      officeEmail: cleanOfficeEmail,
      emailSent
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('activateOnboardingEmployee error:', error);
    return res.status(500).json({ success: false, message: 'Failed to activate employee.' });
  } finally {
    client.release();
  }
};

/**
 * POST /api/employee-onboarding/:id/reject (Admin / HR)
 */
const rejectOnboardingApplication = async (req, res) => {
  try {
    const { id } = req.params;
    const { review_notes } = req.body || {};
    const upd = await pool.query(
      `UPDATE employee_onboarding_applications
       SET status = 'Rejected',
           expires_at = NOW(),
           reviewed_by_id = $1,
           reviewed_by_name = $2,
           review_notes = $3
       WHERE id = $4
       RETURNING personal_email, name`,
      [req.user?.id || null, req.user?.username || req.user?.role || 'HR', review_notes || 'Rejected', id]
    );
    const rejected = upd.rows[0];
    if (rejected?.personal_email) {
      void sendOnboardingEmail({
        toEmail: rejected.personal_email,
        subject: 'Onboarding Application Update',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
            <h2 style="color: #e11d48; margin-top: 0;">Onboarding Application Rejected</h2>
            <p>Hello <strong>${rejected.name || 'Applicant'}</strong>,</p>
            <p>Your onboarding application was rejected by HR/Admin.</p>
            ${review_notes ? `<p style="color: #475569; font-size: 13px;"><strong>Reason:</strong> ${review_notes}</p>` : ''}
          </div>
        `
      });
    }
    return res.json({ success: true, message: 'Onboarding application rejected.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to reject application.' });
  }
};

/**
 * POST /api/employee-onboarding/:id/revoke (Admin / HR)
 */
const revokeOnboardingInvite = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const { id } = req.params;
    const { review_notes } = req.body || {};
    const upd = await pool.query(
      `UPDATE employee_onboarding_applications
       SET status = 'Revoked',
           expires_at = NOW(),
           reviewed_by_id = $1,
           reviewed_by_name = $2,
           review_notes = $3
       WHERE id = $4
       RETURNING id, onboarding_number, personal_email, name`,
      [req.user?.id || null, req.user?.username || req.user?.role || 'HR', review_notes || 'Revoked by HR/Admin', id]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Onboarding invite not found.' });
    }
    const revoked = upd.rows[0];
    await deleteOnboardingFolder(revoked.onboarding_number || revoked.id).catch(() => {});
    return res.json({ success: true, message: 'Onboarding link has been revoked.' });
  } catch (error) {
    console.error('revokeOnboardingInvite error:', error);
    return res.status(500).json({ success: false, message: 'Failed to revoke onboarding link.' });
  }
};

/**
 * POST /api/employee-onboarding/:id/send-correction (Admin / HR)
 * Sends the onboarding form back to the candidate's personal email with HR's reason for correction.
 */
const sendCorrectionOnboarding = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const { id } = req.params;
    const reason = String(req.body?.correction_reason || req.body?.review_notes || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Please provide a reason for sending correction.' });
    }
    const upd = await pool.query(
      `UPDATE employee_onboarding_applications
       SET status = 'Send Correction',
           expires_at = NOW() + INTERVAL '7 days',
           reviewed_by_id = $1,
           reviewed_by_name = $2,
           review_notes = $3
       WHERE id = $4
       RETURNING id, onboarding_number, invite_token, personal_email, name, department_name, job_role`,
      [req.user?.id || null, req.user?.username || req.user?.role || 'HR', reason, id]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Onboarding application not found.' });
    }
    const app = upd.rows[0];
    const frontendBase = process.env.FRONTEND_URL || 'https://hr.mstm.app';
    const inviteUrl = `${frontendBase.replace(/\/$/, '')}/onboarding/${app.invite_token}`;

    let emailSent = false;
    let emailError = null;
    if (app.personal_email) {
      const emailRes = await sendOnboardingEmail({
        toEmail: app.personal_email,
        subject: `Action Required: Update & Resubmit Your Onboarding Form — ${app.onboarding_number || ''}`,
        text: `Hello ${app.name || 'Candidate'},\n\nHR has requested corrections to your onboarding form.\nReason: ${reason}\n\nPlease open the link below to update and resubmit your form:\n${inviteUrl}\n\nFor any queries, email sales@mstechnomedia.com.`,
        html: buildBrandedEmailHtml({
          title: 'Onboarding Form — Correction Requested',
          frontendBase,
          bodyHtml: `
            <p style="font-size: 14px; color: #334155;">Hello <strong>${app.name || 'Candidate'}</strong>,</p>
            <p style="font-size: 14px; color: #334155;">HR has reviewed your onboarding application (${app.department_name || ''} • ${app.job_role || ''}) and requested corrections before approval.</p>
            <div style="background: #fffbeb; border: 1px solid #fcd34d; border-radius: 10px; padding: 14px; margin: 16px 0;">
              <div style="font-size: 12px; font-weight: bold; color: #b45309; text-transform: uppercase; margin-bottom: 4px;">Correction Reason from HR</div>
              <div style="font-size: 14px; color: #78350f;">${reason}</div>
            </div>
            <div style="margin: 22px 0; text-align: center;">
              <a href="${inviteUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-weight: bold; font-size: 14px;">Update &amp; Resubmit Form</a>
            </div>
          `
        })
      });
      emailSent = emailRes.sent;
      emailError = emailRes.error;
    }

    return res.json({
      success: true,
      emailSent,
      message: emailSent
        ? `Correction request sent to ${app.personal_email}.`
        : `Status updated to Send Correction${emailError ? ` (Email failed: ${emailError})` : ''}.`
    });
  } catch (error) {
    console.error('sendCorrectionOnboarding error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send correction request.' });
  }
};

/**
 * DELETE /api/employee-onboarding/:id (Admin / HR)
 * Permanently deletes a revoked (or rejected) onboarding application.
 */
const deleteOnboardingApplication = async (req, res) => {
  try {
    await ensureOnboardingNumberColumn();
    const { id } = req.params;
    const existing = await pool.query(
      `SELECT id, status, onboarding_number FROM employee_onboarding_applications WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Onboarding application not found.' });
    }
    const app = existing.rows[0];
    if (app.status !== 'Revoked') {
      return res.status(400).json({ success: false, message: 'Only revoked onboarding forms can be deleted.' });
    }
    await deleteOnboardingFolder(app.onboarding_number || app.id).catch(() => {});
    await pool.query(`DELETE FROM employee_onboarding_applications WHERE id = $1`, [id]);
    return res.json({ success: true, message: 'Revoked onboarding application deleted.' });
  } catch (error) {
    console.error('deleteOnboardingApplication error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete onboarding application.' });
  }
};

module.exports = {
  sendOnboardingInvite,
  getPublicOnboardingInfo,
  saveOnboardingDraft,
  removePublicOnboardingDocument,
  submitPublicOnboardingForm,
  getOnboardingApplications,
  activateOnboardingEmployee,
  rejectOnboardingApplication,
  revokeOnboardingInvite,
  sendCorrectionOnboarding,
  deleteOnboardingApplication
};
