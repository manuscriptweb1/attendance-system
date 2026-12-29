const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const pool = require('../config/database');
const { isHrRole } = require('../middleware/auth');
const { createMobileNotification } = require('./mobileNotificationController');
const { uploadEmployeeFile, uploadProfileRequestFile, moveProfileRequestFileToEmployee, deleteStorageFileByUrl } = require('../services/s3StorageService');
const { checkEmployeeProfileCompleteness } = require('../utils/profileCompletenessHelper');

const PROOF_UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'profile-requests');
if (!fs.existsSync(PROOF_UPLOAD_DIR)) {
  fs.mkdirSync(PROOF_UPLOAD_DIR, { recursive: true });
}

// Whitelist of employee columns that can be updated via one-click approval
const ALLOWED_EMPLOYEE_UPDATE_FIELDS = [
  'name',
  'mobile',
  'personal_email',
  'date_of_birth',
  'gender',
  'blood_group',
  'marital_status',
  'emergency_contact_name',
  'emergency_contact_phone',
  'emergency_contact_relation',
  'current_address',
  'permanent_address',
  'alternate_phone_number',
  'qualification',
  'experience_years',
  'previous_company',
  'bank_name',
  'bank_address',
  'account_holder_name',
  'account_number',
  'ifsc_code',
  'upi_id',
  'pan_card_number',
  'aadhar_card_number',
  'uan_number',
  'esic_number',
  'photo_url',
  'pan_card_url',
  'aadhar_card_url',
  'aadhar_front_url',
  'aadhar_back_url',
  'bank_passbook_url'
];

function maskEmail(email) {
  if (!email || !email.includes('@')) return '';
  const [u, d] = email.split('@');
  if (u.length <= 2) return `${u[0] || '*'}***@${d}`;
  return `${u.slice(0, 2)}***${u.slice(-1)}@${d}`;
}

async function hasActiveHrAccount() {
  const res = await pool.query(
    `SELECT EXISTS(
       SELECT 1 FROM admins
       WHERE LOWER(role) IN ('hr', 'hr scanner')
         AND (status IS NULL OR LOWER(status) = 'active')
     ) AS has_hr`
  );
  return Boolean(res.rows[0]?.has_hr);
}

async function addRequestLog({
  requestId,
  requestNumber,
  employeeId,
  action,
  actorType,
  actorId,
  actorName,
  oldData = null,
  newData = null,
  notes = null
}) {
  try {
    await pool.query(
      `INSERT INTO profile_update_request_logs
       (request_id, request_number, employee_id, action, actor_type, actor_id, actor_name, old_data, new_data, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)`,
      [
        requestId,
        requestNumber || null,
        String(employeeId),
        action,
        actorType,
        actorId ? String(actorId) : null,
        actorName || null,
        oldData ? JSON.stringify(oldData) : null,
        newData ? JSON.stringify(newData) : null,
        notes || null
      ]
    );
  } catch (err) {
    console.warn('addRequestLog warning:', err.message);
  }
}

async function sendShareOtpEmail({ toEmail, employeeName, otp, shareUrl, requestNumber }) {
  try {
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    });

    const fromName = process.env.MAIL_FROM_NAME || 'MTM Attendance';
    const fromEmail = process.env.SMTP_USER || process.env.MAIL_FROM_EMAIL;

    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: toEmail,
      subject: `Profile Update Verification Link & OTP (${requestNumber})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">Profile Update Verification</h2>
          <p>Hello <strong>${employeeName || 'Employee'}</strong>,</p>
          <p>HR has shared a secure link for you to update your profile details for request <strong>${requestNumber}</strong>.</p>
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <div style="font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Your One-Time Password (OTP)</div>
            <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2563eb; margin-top: 6px;">${otp}</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 6px;">Valid for 15 minutes</div>
          </div>
          <p style="text-align: center; margin: 24px 0;">
            <a href="${shareUrl}" style="background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Open Profile Update Form</a>
          </p>
        </div>
      `
    });
    return true;
  } catch (err) {
    console.warn('sendShareOtpEmail warning:', err.message);
    return false;
  }
}

async function sendSaveContinueEmail({ toEmail, employeeName, shareUrl, requestNumber }) {
  try {
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    });

    const fromName = process.env.MAIL_FROM_NAME || 'MTM Attendance';
    const fromEmail = process.env.SMTP_USER || process.env.MAIL_FROM_EMAIL;

    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: toEmail,
      subject: `Profile Update Saved — Continue Your Form (${requestNumber})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">Your Progress Has Been Saved</h2>
          <p>Hello <strong>${employeeName || 'Employee'}</strong>,</p>
          <p>Your profile update details for request <strong>${requestNumber}</strong> have been safely saved.</p>
          <p>To continue completing and submitting your form later, click the button below and verify with an OTP:</p>
          <p style="text-align: center; margin: 24px 0;">
            <a href="${shareUrl}" style="background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">Continue Profile Form</a>
          </p>
          <p style="font-size: 12px; color: #64748b;"><strong>Note:</strong> Click "Send New OTP" on the verification page to receive a new 6-digit OTP and continue your form.</p>
        </div>
      `
    });
    return true;
  } catch (err) {
    console.warn('sendSaveContinueEmail warning:', err.message);
    return false;
  }
}

async function sendProfileSubmittedUserEmail({ toEmail, employeeName, requestNumber }) {
  try {
    if (!toEmail) return false;
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    });
    const fromName = process.env.MAIL_FROM_NAME || 'MTM Attendance';
    const fromEmail = process.env.SMTP_USER || process.env.MAIL_FROM_EMAIL;
    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: toEmail,
      subject: `Profile Form Submitted (${requestNumber})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 22px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #059669; margin-top: 0;">Form Submitted</h2>
          <p>Hello <strong>${employeeName || 'Employee'}</strong>,</p>
          <p>Your profile update form (<strong>${requestNumber}</strong>) has been submitted successfully for HR verification.</p>
          <p style="font-size: 12px; color: #64748b;">You will be notified once HR reviews your details.</p>
        </div>
      `
    });
    return true;
  } catch (err) {
    console.warn('sendProfileSubmittedUserEmail warning:', err.message);
    return false;
  }
}

async function sendProfileDecisionEmail({ toEmail, employeeName, requestNumber, approved, reviewNotes }) {
  try {
    if (!toEmail) return false;
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    });
    const fromName = process.env.MAIL_FROM_NAME || 'MTM Attendance';
    const fromEmail = process.env.SMTP_USER || process.env.MAIL_FROM_EMAIL;
    const subject = approved
      ? `Profile Update Approved (${requestNumber})`
      : `Profile Update Rejected (${requestNumber})`;
    const html = approved
      ? `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #059669; margin-top: 0;">Profile Update Verified & Approved</h2>
          <p>Hello <strong>${employeeName || 'Employee'}</strong>,</p>
          <p>Your profile update request <strong>${requestNumber}</strong> has been verified and applied to your employee profile.</p>
        </div>
      `
      : `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #e11d48; margin-top: 0;">Profile Update Rejected</h2>
          <p>Hello <strong>${employeeName || 'Employee'}</strong>,</p>
          <p>Your profile update request <strong>${requestNumber}</strong> was rejected.</p>
          ${reviewNotes ? `<p style="color: #475569; font-size: 13px;"><strong>Reason:</strong> ${reviewNotes}</p>` : ''}
        </div>
      `;
    await transporter.sendMail({ from: `"${fromName}" <${fromEmail}>`, to: toEmail, subject, html });
    return true;
  } catch (err) {
    console.warn('sendProfileDecisionEmail warning:', err.message);
    return false;
  }
}

/**
 * POST /api/profile-update-requests (Employee)
 */
const createUpdateRequest = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const empRes = await pool.query(`SELECT * FROM employees WHERE employee_id = $1 LIMIT 1`, [employeeId]);
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];

    const faceRes = await pool.query(
      `SELECT card_photo, photo_data FROM employee_face_profiles WHERE employee_id = $1 LIMIT 1`,
      [employeeId]
    ).catch(() => ({ rows: [] }));
    const face = faceRes.rows[0] || {};
    const completeness = checkEmployeeProfileCompleteness(emp, {
      hasFacePhoto: Boolean(face.card_photo || face.photo_data)
    });
    const isProfileIncomplete = !completeness.isComplete;

    let requestedChanges = req.body?.requested_changes || req.body?.requestedChanges || req.body?.changes || {};
    if (typeof requestedChanges === 'string') {
      try {
        requestedChanges = JSON.parse(requestedChanges);
      } catch {
        requestedChanges = { note: requestedChanges };
      }
    }

    const cardType = req.body?.card_type || 'general';
    const cardLabel = req.body?.card_label || 'Profile Update';
    const category = req.body?.category || cardLabel;
    const reason = String(req.body?.reason || '').trim();
    const isLinkRequestOnly = Boolean(requestedChanges?.link_request_only);

    if (!isProfileIncomplete) {
      if (!reason) {
        return res.status(400).json({
          success: false,
          message: 'Please select or enter a reason for your profile update request.',
        });
      }
      if (!isLinkRequestOnly) {
        const hasFieldChanges =
          requestedChanges &&
          typeof requestedChanges === 'object' &&
          Object.keys(requestedChanges).length > 0;
        const hasAnyUpload = Boolean(
          req.file ||
          req.body?.document_proof_base64 ||
          req.body?.pan_proof_base64 ||
          req.body?.aadhar_proof_base64 ||
          req.body?.aadhar_front_base64 ||
          req.body?.aadhar_back_base64 ||
          req.body?.bank_proof_base64
        );
        if (!hasFieldChanges && !hasAnyUpload) {
          return res.status(400).json({
            success: false,
            message: 'Please provide the new field value or document to update.',
          });
        }
        const changingKeys = Object.keys(requestedChanges || {});
        if (
          (changingKeys.includes('pan_card_number') || changingKeys.includes('pan_card_url')) &&
          !req.body?.pan_proof_base64 && !req.body?.document_proof_base64 && !req.file
        ) {
          return res.status(400).json({
            success: false,
            message: 'PAN Card proof document is required when updating PAN details.',
          });
        }
        if (
          (changingKeys.includes('aadhar_card_number') || changingKeys.includes('aadhar_card_url')) &&
          !req.body?.aadhar_proof_base64 &&
          !(req.body?.aadhar_front_base64 && req.body?.aadhar_back_base64) &&
          !req.body?.document_proof_base64 && !req.file
        ) {
          return res.status(400).json({
            success: false,
            message: 'Aadhaar Card proof (PDF or Front & Back images) is required when updating Aadhaar details.',
          });
        }
        const isBankSensitive =
          changingKeys.includes('account_number') ||
          changingKeys.includes('bank_passbook_url') ||
          (changingKeys.includes('bank_name') && changingKeys.includes('ifsc_code'));
        if (
          isBankSensitive &&
          !req.body?.bank_proof_base64 && !req.body?.document_proof_base64 && !req.file
        ) {
          return res.status(400).json({
            success: false,
            message: 'Bank Passbook or Cancelled Cheque proof is required when updating bank account details.',
          });
        }
        if (
          (changingKeys.includes('photo_update') || changingKeys.includes('photo_url')) &&
          !req.body?.document_proof_base64 && !req.file
        ) {
          return res.status(400).json({
            success: false,
            message: 'Please attach the new profile photo.',
          });
        }
      }
    }

    const decodeBase64File = (rawB64, fallbackName, fallbackMime) => {
      if (typeof rawB64 !== 'string' || !rawB64.trim()) return null;
      const trimmed = rawB64.trim();
      const match = /^data:([^;]+);base64,(.+)$/i.exec(trimmed);
      const mime = match ? match[1] : (fallbackMime || 'image/jpeg');
      const b64Body = match ? match[2] : trimmed;
      return {
        filename: fallbackName || 'proof.jpg',
        buffer: Buffer.from(b64Body, 'base64'),
        contentType: mime,
      };
    };

    let filePayload = null;
    if (req.file) {
      filePayload = {
        filename: req.file.originalname || 'proof.pdf',
        buffer: req.file.buffer,
        contentType: req.file.mimetype || 'application/pdf'
      };
    } else if (req.body?.document_proof_base64) {
      filePayload = decodeBase64File(
        req.body.document_proof_base64,
        req.body.document_proof_name || 'proof.jpg',
        req.body.document_proof_mime
      );
    }

    // If profile is incomplete, also check employee_profile_drafts for any earlier-step base64 proofs
    let existingDraftData = {};
    if (isProfileIncomplete && !isLinkRequestOnly) {
      try {
        const draftRow = await pool.query(
          `SELECT draft_data FROM employee_profile_drafts WHERE employee_id = $1 LIMIT 1`,
          [emp.employee_id]
        );
        if (draftRow.rows[0]?.draft_data && typeof draftRow.rows[0].draft_data === 'object') {
          existingDraftData = draftRow.rows[0].draft_data;
        }
      } catch (_e) {
        // Safe to ignore if table does not exist yet
      }
    }

    const panFilePayload = decodeBase64File(
      req.body?.pan_proof_base64 || existingDraftData.pan_proof_base64,
      req.body?.pan_proof_name || existingDraftData.pan_proof_name || 'pan_card.jpg',
      req.body?.pan_proof_mime || existingDraftData.pan_proof_mime
    );
    const aadharPdfPayload = decodeBase64File(
      req.body?.aadhar_proof_base64 || existingDraftData.aadhar_proof_base64,
      req.body?.aadhar_proof_name || existingDraftData.aadhar_proof_name || 'aadhar_card.pdf',
      req.body?.aadhar_proof_mime || existingDraftData.aadhar_proof_mime
    );
    const aadharFrontPayload = decodeBase64File(
      req.body?.aadhar_front_base64 || existingDraftData.aadhar_front_base64,
      req.body?.aadhar_front_name || existingDraftData.aadhar_front_name || 'aadhar_front.jpg',
      req.body?.aadhar_front_mime || existingDraftData.aadhar_front_mime
    );
    const aadharBackPayload = decodeBase64File(
      req.body?.aadhar_back_base64 || existingDraftData.aadhar_back_base64,
      req.body?.aadhar_back_name || existingDraftData.aadhar_back_name || 'aadhar_back.jpg',
      req.body?.aadhar_back_mime || existingDraftData.aadhar_back_mime
    );
    const bankPassbookPayload = decodeBase64File(
      req.body?.bank_proof_base64 || existingDraftData.bank_proof_base64,
      req.body?.bank_proof_name || existingDraftData.bank_proof_name || 'bank_passbook.jpg',
      req.body?.bank_proof_mime || existingDraftData.bank_proof_mime
    );

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
    const requestNumber = `PUR-${datePart}-${randPart}`;

    const uploadTargetFn = (!isProfileIncomplete && !isLinkRequestOnly)
      ? ({ subFolder, filename, buffer, contentType }) =>
          uploadProfileRequestFile({ requestNumber, subFolder, filename, buffer, contentType })
      : ({ subFolder, filename, buffer, contentType }) =>
          uploadEmployeeFile({ employeeId: emp.employee_id, subFolder, filename, buffer, contentType });

    let proofUrl = null;
    let proofName = null;
    const [uploadedProof, uploadedPan, uploadedAadharPdf, uploadedAadharFront, uploadedAadharBack, uploadedBankPassbook, hasHr] = await Promise.all([
      filePayload
        ? uploadTargetFn({
            subFolder: 'proof',
            filename: filePayload.filename,
            buffer: filePayload.buffer,
            contentType: filePayload.contentType
          })
        : Promise.resolve(null),
      panFilePayload
        ? uploadTargetFn({
            subFolder: 'pan',
            filename: panFilePayload.filename,
            buffer: panFilePayload.buffer,
            contentType: panFilePayload.contentType
          })
        : Promise.resolve(null),
      aadharPdfPayload
        ? uploadTargetFn({
            subFolder: 'aadhaar',
            filename: aadharPdfPayload.filename,
            buffer: aadharPdfPayload.buffer,
            contentType: aadharPdfPayload.contentType
          })
        : Promise.resolve(null),
      aadharFrontPayload
        ? uploadTargetFn({
            subFolder: 'aadhaar_front',
            filename: aadharFrontPayload.filename,
            buffer: aadharFrontPayload.buffer,
            contentType: aadharFrontPayload.contentType
          })
        : Promise.resolve(null),
      aadharBackPayload
        ? uploadTargetFn({
            subFolder: 'aadhaar_back',
            filename: aadharBackPayload.filename,
            buffer: aadharBackPayload.buffer,
            contentType: aadharBackPayload.contentType
          })
        : Promise.resolve(null),
      bankPassbookPayload
        ? uploadTargetFn({
            subFolder: 'bank',
            filename: bankPassbookPayload.filename,
            buffer: bankPassbookPayload.buffer,
            contentType: bankPassbookPayload.contentType
          })
        : Promise.resolve(null),
      hasActiveHrAccount()
    ]);

    if (uploadedBankPassbook) {
      requestedChanges.bank_passbook_url = uploadedBankPassbook.url;
    }

    if (uploadedProof) {
      proofUrl = uploadedProof.url;
      proofName = filePayload.filename;
      if (cardType === 'card_9' || String(category).toLowerCase().includes('profile photo')) {
        requestedChanges.photo_url = proofUrl;
        delete requestedChanges.photo_update;
      }
    }
    if (uploadedPan) {
      requestedChanges.pan_card_url = uploadedPan.url;
      if (!proofUrl) { proofUrl = uploadedPan.url; proofName = panFilePayload.filename; }
    }
    if (uploadedAadharPdf) {
      requestedChanges.aadhar_card_url = uploadedAadharPdf.url;
      if (!proofUrl) { proofUrl = uploadedAadharPdf.url; proofName = aadharPdfPayload.filename; }
    }
    if (uploadedAadharFront) {
      requestedChanges.aadhar_front_url = uploadedAadharFront.url;
      if (!proofUrl) { proofUrl = uploadedAadharFront.url; proofName = aadharFrontPayload.filename; }
    }
    if (uploadedAadharBack) {
      requestedChanges.aadhar_back_url = uploadedAadharBack.url;
    }

    // If employee has Pending Profile badge (incomplete profile), apply direct edit straight to employees table!
    if (isProfileIncomplete && !isLinkRequestOnly) {
      const DIRECT_ALLOWED_FIELDS = [
        'name', 'date_of_birth', 'gender', 'marital_status', 'blood_group',
        'personal_email', 'mobile', 'alternate_phone_number',
        'emergency_contact_name', 'emergency_contact_relation', 'emergency_contact_phone',
        'current_address', 'permanent_address',
        'qualification', 'experience_years', 'previous_company',
        'pan_card_number', 'aadhar_card_number',
        'bank_name', 'account_holder_name', 'account_number', 'ifsc_code', 'upi_id', 'bank_address',
        'photo_url', 'pan_card_url', 'aadhar_card_url', 'aadhar_front_url', 'aadhar_back_url'
      ];
      await pool.query(`
        ALTER TABLE employees
          ADD COLUMN IF NOT EXISTS qualification TEXT,
          ADD COLUMN IF NOT EXISTS experience_years VARCHAR(30),
          ADD COLUMN IF NOT EXISTS previous_company TEXT,
          ADD COLUMN IF NOT EXISTS upi_id VARCHAR(120),
          ADD COLUMN IF NOT EXISTS aadhar_front_url TEXT,
          ADD COLUMN IF NOT EXISTS aadhar_back_url TEXT
      `).catch(() => {});

      const colRes = await pool.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'employees'`
      );
      const existingCols = new Set(colRes.rows.map((c) => c.column_name));

      // Merge any saved draft fields from employee_profile_drafts so multi-step progress is applied together
      let mergedChanges = { ...(requestedChanges || {}) };
      try {
        const draftRes = await pool.query(
          `SELECT draft_data FROM employee_profile_drafts WHERE employee_id = $1 LIMIT 1`,
          [emp.employee_id]
        );
        if (draftRes.rows.length > 0 && draftRes.rows[0].draft_data && typeof draftRes.rows[0].draft_data === 'object') {
          mergedChanges = { ...draftRes.rows[0].draft_data, ...mergedChanges };
        }
      } catch (_draftErr) {
        // Table may not exist yet; safe to ignore
      }

      const setClauses = [];
      const setValues = [];
      Object.entries(mergedChanges).forEach(([k, v]) => {
        if (DIRECT_ALLOWED_FIELDS.includes(k) && existingCols.has(k) && v !== undefined) {
          setValues.push(v === '' ? null : v);
          setClauses.push(`${k} = $${setValues.length}`);
        }
      });
      if (proofUrl && cardType === 'card_8' && existingCols.has('bank_passbook_url')) {
        setValues.push(proofUrl);
        setClauses.push(`bank_passbook_url = $${setValues.length}`);
      }
      if (setClauses.length > 0) {
        setValues.push(emp.employee_id);
        await pool.query(
          `UPDATE employees SET ${setClauses.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE employee_id = $${setValues.length}`,
          setValues
        );
      }

      // Remove temporary draft application row once final profile is saved to employees table
      await pool.query(`DELETE FROM employee_profile_drafts WHERE employee_id = $1`, [emp.employee_id]).catch(() => {});

      return res.status(200).json({
        success: true,
        directApplied: true,
        message: 'Profile details updated successfully!',
      });
    }

    const previousValues = {};
    const docKeysToTrack = ['photo_url', 'pan_card_url', 'aadhar_card_url', 'aadhar_front_url', 'aadhar_back_url', 'bank_passbook_url'];
    Object.keys(requestedChanges || {}).forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(emp, k)) {
        previousValues[k] = emp[k];
      }
    });
    if (requestedChanges.aadhar_card_url) {
      if (emp.aadhar_front_url) previousValues.aadhar_front_url = emp.aadhar_front_url;
      if (emp.aadhar_back_url) previousValues.aadhar_back_url = emp.aadhar_back_url;
    }
    if ((requestedChanges.aadhar_front_url || requestedChanges.aadhar_back_url) && emp.aadhar_card_url) {
      previousValues.aadhar_card_url = emp.aadhar_card_url;
    }

    if (!isProfileIncomplete && !isLinkRequestOnly) {
      const nonDocKeys = Object.keys(requestedChanges || {}).filter(
        (k) => !docKeysToTrack.includes(k) && k !== 'photo_update'
      );
      const hasNewDocUpload = Boolean(
        uploadedProof || uploadedPan || uploadedAadharPdf || uploadedAadharFront || uploadedAadharBack || uploadedBankPassbook
      );
      if (nonDocKeys.length > 0 && !hasNewDocUpload) {
        const allSame = nonDocKeys.every((k) => {
          const oldStr = emp[k] === null || emp[k] === undefined ? '' : String(emp[k]).trim();
          const newStr = requestedChanges[k] === null || requestedChanges[k] === undefined ? '' : String(requestedChanges[k]).trim();
          if (k === 'date_of_birth') {
            return oldStr.slice(0, 10) === newStr.slice(0, 10);
          }
          return oldStr.toLowerCase() === newStr.toLowerCase();
        });
        if (allSame) {
          return res.status(400).json({
            success: false,
            message: 'The entered value is already saved in your profile. Please enter a new value to request an update.',
          });
        }
      }
    }

    const assignedRole = hasHr ? 'hr' : 'admin';

    const insertRes = await pool.query(
      `INSERT INTO profile_update_requests
       (request_number, employee_id, employee_name, card_type, card_label, category, requested_changes, previous_values, reason, document_proof_url, document_proof_name, status, assigned_to_role)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, 'Pending', $12)
       RETURNING *`,
      [
        requestNumber,
        emp.employee_id,
        emp.name,
        cardType,
        cardLabel,
        category,
        JSON.stringify(requestedChanges || {}),
        JSON.stringify(previousValues),
        reason,
        proofUrl,
        proofName,
        assignedRole
      ]
    );

    const created = insertRes.rows[0];
    addRequestLog({
      requestId: created.id,
      requestNumber: created.request_number,
      employeeId: emp.employee_id,
      action: 'REQUEST_CREATED',
      actorType: 'employee',
      actorId: emp.employee_id,
      actorName: emp.name,
      oldData: previousValues,
      newData: requestedChanges,
      notes: reason || `Requested update for ${category}`
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      message: `Profile update request submitted to ${assignedRole.toUpperCase()}.`,
      request: created
    });
  } catch (error) {
    console.error('createUpdateRequest error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit profile update request.' });
  }
};

/**
 * GET /api/profile-update-requests/my-requests (Employee)
 */
const getMyUpdateRequests = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const [r, empRes, faceRes] = await Promise.all([
      pool.query(
        `SELECT * FROM profile_update_requests WHERE employee_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [employeeId]
      ),
      pool.query(`SELECT * FROM employees WHERE employee_id = $1 LIMIT 1`, [employeeId]),
      pool.query(`SELECT card_photo, photo_data FROM employee_face_profiles WHERE employee_id = $1 LIMIT 1`, [employeeId]).catch(() => ({ rows: [] }))
    ]);
    const empRow = empRes.rows[0];
    const faceRow = faceRes.rows[0] || {};
    const comp = checkEmployeeProfileCompleteness(empRow, {
      hasFacePhoto: Boolean(faceRow.card_photo || faceRow.photo_data)
    });
    return res.json({
      success: true,
      requests: r.rows,
      isProfileIncomplete: !comp.isComplete,
      hasUsedManualEdit: comp.isComplete,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load your requests.' });
  }
};

/**
 * GET /api/profile-update-requests/sidebar-badge (HR / Admin)
 * Shows dot & count ONLY for HR when an HR account exists; otherwise shows for Admin.
 */
const getSidebarBadge = async (req, res) => {
  try {
    const hasHr = await hasActiveHrAccount();
    const userIsHr = isHrRole(req.user);

    const [profCountRes, onboardCountRes, leaveReqCountRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM profile_update_requests WHERE status IN ('Pending', 'Submitted')`),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM employee_onboarding_applications WHERE status = 'Submitted'`).catch(() => ({ rows: [{ cnt: 0 }] })),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM employee_requests WHERE status = 'pending'`).catch(() => ({ rows: [{ cnt: 0 }] }))
    ]);
    const profPending = (profCountRes.rows[0]?.cnt || 0) + (onboardCountRes.rows[0]?.cnt || 0);
    const leaveReqPending = leaveReqCountRes.rows[0]?.cnt || 0;
    const pendingCount = profPending + leaveReqPending;

    // Show combined pending count (Employee Requests + Profile + Onboarding) for both Admin and HR
    const showBadge = pendingCount > 0;

    return res.json({
      success: true,
      pendingCount,
      hasHrAccount: hasHr,
      showBadge
    });
  } catch (error) {
    return res.status(500).json({ success: false, pendingCount: 0, showBadge: false });
  }
};

/**
 * GET /api/profile-update-requests (HR / Admin)
 */
const getAllUpdateRequests = async (req, res) => {
  try {
    const { status, search } = req.query || {};
    const hasHr = await hasActiveHrAccount();
    const params = [];
    const where = [];

    if (status && status !== 'All') {
      params.push(status);
      where.push(`r.status = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      where.push(`(r.employee_id ILIKE $${params.length} OR r.employee_name ILIKE $${params.length} OR r.request_number ILIKE $${params.length})`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const r = await pool.query(
      `SELECT r.*, e.email AS employee_email, e.mobile AS employee_mobile, e.job_role, d.name AS department_name
       FROM profile_update_requests r
       LEFT JOIN employees e ON e.employee_id = r.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       ${whereSql}
       ORDER BY
         CASE WHEN r.status IN ('Submitted', 'Pending') THEN 0 ELSE 1 END,
         r.created_at DESC
       LIMIT 200`,
      params
    );

    return res.json({
      success: true,
      hasHrAccount: hasHr,
      requests: r.rows
    });
  } catch (error) {
    console.error('getAllUpdateRequests error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load employee requests.' });
  }
};

/**
 * GET /api/profile-update-requests/logs/all & /:requestId/logs (HR / Admin)
 */
const getAllRequestLogs = async (req, res) => {
  try {
    const { employee_id, request_id } = req.query || {};
    const params = [];
    const where = [];
    if (employee_id) {
      params.push(employee_id);
      where.push(`l.employee_id = $${params.length}`);
    }
    if (request_id) {
      params.push(request_id);
      where.push(`l.request_id = $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const r = await pool.query(
      `SELECT l.*, e.name AS employee_name
       FROM profile_update_request_logs l
       LEFT JOIN employees e ON e.employee_id = l.employee_id
       ${whereSql}
       ORDER BY l.created_at DESC
       LIMIT 250`,
      params
    );
    return res.json({ success: true, logs: r.rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load request logs.' });
  }
};

const getRequestLogsById = async (req, res) => {
  try {
    const { requestId } = req.params;
    const r = await pool.query(
      `SELECT * FROM profile_update_request_logs WHERE request_id = $1 ORDER BY created_at DESC`,
      [requestId]
    );
    return res.json({ success: true, logs: r.rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load logs.' });
  }
};

/**
 * POST /api/profile-update-requests/:requestId/share (HR / Admin)
 * Generates OTP-gated share link and emails it to the employee.
 */
const shareProfileEditLink = async (req, res) => {
  try {
    const { requestId } = req.params;
    const reqRes = await pool.query(
      `SELECT r.*, e.email AS employee_email, e.name AS emp_name
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.id = $1 LIMIT 1`,
      [requestId]
    );
    if (reqRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    const row = reqRes.rows[0];
    const shareToken = crypto.randomBytes(24).toString('hex');
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');

    const frontendBase = (process.env.FRONTEND_URL || 'https://hr.mstm.app').replace(/\/$/, '');
    const shareUrl = `${frontendBase}/employee/profile-edit/${shareToken}`;

    await pool.query(
      `UPDATE profile_update_requests
       SET status = 'Shared',
           share_token = $1,
           share_token_expires_at = NOW() + INTERVAL '48 hours',
           share_otp_hash = $2,
           share_otp_expires_at = NOW() + INTERVAL '15 minutes',
           share_verified = FALSE,
           shared_at = NOW(),
           shared_by_admin_id = $3,
           shared_by_name = $4,
           updated_at = NOW()
       WHERE id = $5`,
      [shareToken, otpHash, req.user?.id || null, req.user?.username || req.user?.role || 'HR', row.id]
    );

    const emailSent = await sendShareOtpEmail({
      toEmail: row.employee_email,
      employeeName: row.emp_name || row.employee_name,
      otp,
      shareUrl,
      requestNumber: row.request_number
    });

    await addRequestLog({
      requestId: row.id,
      requestNumber: row.request_number,
      employeeId: row.employee_id,
      action: 'SHARED_WITH_OTP',
      actorType: isHrRole(req.user) ? 'hr' : 'admin',
      actorId: req.user?.id,
      actorName: req.user?.username || 'Admin',
      notes: `Shared OTP-protected profile edit link to ${maskEmail(row.employee_email)}`
    });

    await createMobileNotification({
      employeeId: row.employee_id,
      title: 'Profile Edit Link Shared',
      body: `HR shared a secure link for your request ${row.request_number}. Check your email for the OTP.`,
      type: 'profile_request',
      data: { requestId: row.id, requestNumber: row.request_number, shareUrl }
    });

    return res.json({
      success: true,
      message: emailSent
        ? `Secure OTP link sent to ${maskEmail(row.employee_email)}`
        : 'Share link generated (email delivery unavailable; copy link manually).',
      shareUrl,
      emailSent,
      maskedEmail: maskEmail(row.employee_email)
    });
  } catch (error) {
    console.error('shareProfileEditLink error:', error);
    return res.status(500).json({ success: false, message: 'Failed to share profile edit link.' });
  }
};

/**
 * POST /api/profile-update-requests/:requestId/approve (HR / Admin)
 * One-click approval: applies submitted_data (or requested_changes) to employees table & logs diff.
 */
const approveUpdateRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { review_notes } = req.body || {};

    const reqRes = await pool.query(
      `SELECT r.*, e.email AS emp_email, e.name AS emp_name
       FROM profile_update_requests r
       LEFT JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.id = $1 LIMIT 1`,
      [requestId]
    );
    if (reqRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    const row = reqRes.rows[0];

    const empRes = await pool.query(`SELECT * FROM employees WHERE employee_id = $1 LIMIT 1`, [row.employee_id]);
    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }
    const emp = empRes.rows[0];

    const candidateData =
      row.submitted_data && Object.keys(row.submitted_data).length > 0
        ? row.submitted_data
        : row.requested_changes || {};

    await pool.query(`
      ALTER TABLE employees
        ADD COLUMN IF NOT EXISTS qualification TEXT,
        ADD COLUMN IF NOT EXISTS experience_years VARCHAR(30),
        ADD COLUMN IF NOT EXISTS previous_company TEXT,
        ADD COLUMN IF NOT EXISTS upi_id VARCHAR(120),
        ADD COLUMN IF NOT EXISTS aadhar_front_url TEXT,
        ADD COLUMN IF NOT EXISTS aadhar_back_url TEXT
    `).catch(() => {});

    // Check which whitelisted columns actually exist in employees table
    const colRes = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'employees'`
    );
    const existingCols = new Set(colRes.rows.map((c) => c.column_name));

    const FILE_URL_FIELDS = [
      'photo_url',
      'pan_card_url',
      'aadhar_card_url',
      'aadhar_front_url',
      'aadhar_back_url',
      'bank_passbook_url'
    ];
    const oldFileUrlsToDelete = [];
    const normalizedCandidate = { ...(candidateData || {}) };

    // Move any attached files from employee-requests/<requestNumber>/ into employees/<employeeId>/
    for (const fileKey of FILE_URL_FIELDS) {
      const val = normalizedCandidate[fileKey];
      if (typeof val === 'string' && val.includes('employee-requests')) {
        normalizedCandidate[fileKey] = await moveProfileRequestFileToEmployee({
          sourceKeyOrUrl: val,
          employeeId: row.employee_id,
          prefix: fileKey.replace(/_url$/, '')
        });
      }
    }

    // If new Aadhaar PDF replaces old front/back images (or vice-versa), clear and delete old Aadhaar files
    if (normalizedCandidate.aadhar_card_url && !normalizedCandidate.aadhar_front_url && !normalizedCandidate.aadhar_back_url) {
      if (emp.aadhar_front_url) {
        oldFileUrlsToDelete.push(emp.aadhar_front_url);
        normalizedCandidate.aadhar_front_url = null;
      }
      if (emp.aadhar_back_url) {
        oldFileUrlsToDelete.push(emp.aadhar_back_url);
        normalizedCandidate.aadhar_back_url = null;
      }
    } else if ((normalizedCandidate.aadhar_front_url || normalizedCandidate.aadhar_back_url) && !normalizedCandidate.aadhar_card_url) {
      if (emp.aadhar_card_url) {
        oldFileUrlsToDelete.push(emp.aadhar_card_url);
        normalizedCandidate.aadhar_card_url = null;
      }
    }

    const setClauses = [];
    const values = [];
    const oldData = {};
    const newData = {};

    Object.entries(normalizedCandidate).forEach(([key, val]) => {
      if (ALLOWED_EMPLOYEE_UPDATE_FIELDS.includes(key) && existingCols.has(key) && val !== undefined) {
        oldData[key] = emp[key] ?? null;
        newData[key] = val;
        if (FILE_URL_FIELDS.includes(key) && emp[key] && val !== emp[key]) {
          oldFileUrlsToDelete.push(emp[key]);
        }
        values.push(val === '' ? null : val);
        setClauses.push(`${key} = $${values.length}`);
      }
    });

    if (setClauses.length > 0) {
      values.push(row.employee_id);
      await pool.query(
        `UPDATE employees SET ${setClauses.join(', ')}, updated_at = NOW() WHERE employee_id = $${values.length}`,
        values
      );
    }

    // Delete replaced old documents/images from Supabase Storage or local uploads
    const uniqueOldUrls = [...new Set(oldFileUrlsToDelete.filter(Boolean))];
    if (uniqueOldUrls.length > 0) {
      await Promise.all(uniqueOldUrls.map((u) => deleteStorageFileByUrl(u)));
    }

    await pool.query(
      `UPDATE profile_update_requests
       SET status = 'Approved',
           reviewed_by_admin_id = $1,
           reviewed_by_name = $2,
           review_notes = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $4`,
      [req.user?.id || null, req.user?.username || req.user?.role || 'HR', review_notes || 'Approved & applied', row.id]
    );

    await addRequestLog({
      requestId: row.id,
      requestNumber: row.request_number,
      employeeId: row.employee_id,
      action: 'APPROVED_AND_APPLIED',
      actorType: isHrRole(req.user) ? 'hr' : 'admin',
      actorId: req.user?.id,
      actorName: req.user?.username || 'Admin',
      oldData,
      newData,
      notes: review_notes || 'Approved and applied to employee profile'
    });

    await createMobileNotification({
      employeeId: row.employee_id,
      title: 'Profile Update Approved',
      body: `Your profile update request ${row.request_number} has been approved and applied.`,
      type: 'profile_request',
      data: { requestId: row.id, status: 'Approved' }
    });

    void sendProfileDecisionEmail({
      toEmail: emp.email,
      employeeName: emp.name || row.employee_name,
      requestNumber: row.request_number,
      approved: true,
      reviewNotes: review_notes
    });

    return res.json({
      success: true,
      message: `Request ${row.request_number} approved and applied to employee profile.`,
      appliedFields: Object.keys(newData)
    });
  } catch (error) {
    console.error('approveUpdateRequest error:', error);
    return res.status(500).json({ success: false, message: 'Failed to approve request.' });
  }
};

/**
 * POST /api/profile-update-requests/:requestId/reject (HR / Admin)
 */
const rejectUpdateRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { review_notes } = req.body || {};

    const reqRes = await pool.query(
      `SELECT r.*, e.email AS emp_email, e.name AS emp_name
       FROM profile_update_requests r
       LEFT JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.id = $1 LIMIT 1`,
      [requestId]
    );
    if (reqRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    const row = reqRes.rows[0];

    await pool.query(
      `UPDATE profile_update_requests
       SET status = 'Rejected',
           share_token_expires_at = NOW(),
           reviewed_by_admin_id = $1,
           reviewed_by_name = $2,
           review_notes = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $4`,
      [req.user?.id || null, req.user?.username || req.user?.role || 'HR', review_notes || 'Rejected', row.id]
    );

    await addRequestLog({
      requestId: row.id,
      requestNumber: row.request_number,
      employeeId: row.employee_id,
      action: 'REJECTED',
      actorType: isHrRole(req.user) ? 'hr' : 'admin',
      actorId: req.user?.id,
      actorName: req.user?.username || 'Admin',
      notes: review_notes || 'Request rejected'
    });

    await createMobileNotification({
      employeeId: row.employee_id,
      title: 'Profile Update Rejected',
      body: `Your profile update request ${row.request_number} was rejected.${review_notes ? ` Reason: ${review_notes}` : ''}`,
      type: 'profile_request',
      data: { requestId: row.id, status: 'Rejected' }
    });

    void sendProfileDecisionEmail({
      toEmail: row.emp_email,
      employeeName: row.emp_name || row.employee_name,
      requestNumber: row.request_number,
      approved: false,
      reviewNotes: review_notes
    });

    return res.json({ success: true, message: `Request ${row.request_number} rejected.` });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to reject request.' });
  }
};

/* ─── PUBLIC OTP-GATED EMPLOYEE EDIT FLOW ────────────────────────────────── */
const getPublicShareInfo = async (req, res) => {
  try {
    const { token } = req.params;
    const clientSession = req.headers['x-form-session'] || null;
    const r = await pool.query(
      `SELECT r.id, r.request_number, r.employee_id, r.employee_name, r.card_label, r.category, r.status,
              r.share_verified, r.share_token_expires_at, r.active_session_token,
              r.requested_changes, r.draft_data,
              (r.share_token_expires_at IS NOT NULL AND r.share_token_expires_at < NOW()) AS is_link_expired,
              e.email,
              (to_jsonb(e) - 'password') AS emp_json
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.share_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid or expired profile edit link.' });
    }
    const row = r.rows[0];
    if (row.status === 'Approved') {
      return res.status(410).json({ success: false, message: 'You have already submitted the form.' });
    }
    if (['Rejected', 'Revoked'].includes(row.status)) {
      return res.status(410).json({ success: false, message: `This link is no longer valid (request was ${row.status.toLowerCase()}).` });
    }
    if (row.is_link_expired) {
      return res.status(410).json({ success: false, message: 'This profile edit link has expired.' });
    }

    const sessionValid = Boolean(
      clientSession &&
      row.share_verified &&
      row.active_session_token &&
      clientSession === row.active_session_token
    );
    const sessionOtherDevice = Boolean(
      clientSession &&
      row.share_verified &&
      row.active_session_token &&
      clientSession !== row.active_session_token
    );

    const responsePayload = {
      success: true,
      session_valid: sessionValid,
      session_other_device: sessionOtherDevice,
      request: {
        request_number: row.request_number,
        employee_id: row.employee_id,
        employee_name: row.employee_name,
        card_label: row.card_label,
        category: row.category,
        status: row.status,
        share_verified: Boolean(row.share_verified),
        masked_email: maskEmail(row.email)
      }
    };

    if (sessionValid) {
      const empObj = row.emp_json || {};
      const profileData = {};
      ALLOWED_EMPLOYEE_UPDATE_FIELDS.forEach((f) => {
        if (Object.prototype.hasOwnProperty.call(empObj, f)) {
          profileData[f] = empObj[f] || '';
        }
      });
      responsePayload.profile = profileData;
      responsePayload.requested_changes = row.requested_changes || {};
      responsePayload.draft_data = row.draft_data || null;
    }

    return res.json(responsePayload);
  } catch (error) {
    console.error('getPublicShareInfo error:', error);
    return res.status(500).json({ success: false, message: 'Failed to verify link.' });
  }
};

const resendPublicShareOtp = async (req, res) => {
  try {
    const { token } = req.params;
    const r = await pool.query(
      `SELECT r.*, e.email, e.name AS emp_name
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.share_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid link.' });
    }
    const row = r.rows[0];
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');

    await pool.query(
      `UPDATE profile_update_requests SET share_otp_hash = $1, share_otp_expires_at = NOW() + INTERVAL '15 minutes' WHERE id = $2`,
      [otpHash, row.id]
    );

    const frontendBase = (process.env.FRONTEND_URL || 'https://hr.mstm.app').replace(/\/$/, '');
    await sendShareOtpEmail({
      toEmail: row.email,
      employeeName: row.emp_name,
      otp,
      shareUrl: `${frontendBase}/employee/profile-edit/${token}`,
      requestNumber: row.request_number
    });

    return res.json({ success: true, message: `New OTP sent to ${maskEmail(row.email)}` });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to resend OTP.' });
  }
};

const verifyPublicShareOtp = async (req, res) => {
  try {
    const { token } = req.params;
    const { otp } = req.body || {};
    if (!otp) {
      return res.status(400).json({ success: false, message: 'OTP is required.' });
    }
    const r = await pool.query(
      `SELECT r.id, r.share_otp_hash, r.requested_changes, r.draft_data,
              (r.share_otp_expires_at IS NULL OR r.share_otp_expires_at < NOW()) AS is_otp_expired,
              (to_jsonb(e) - 'password') AS emp_json
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.share_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid link.' });
    }
    const row = r.rows[0];
    if (row.is_otp_expired) {
      return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new OTP.' });
    }
    const otpHash = crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
    if (otpHash !== row.share_otp_hash) {
      return res.status(400).json({ success: false, message: 'Invalid OTP.' });
    }

    const sessionToken = crypto.randomBytes(24).toString('hex');
    await pool.query(
      `UPDATE profile_update_requests SET share_verified = TRUE, active_session_token = $1 WHERE id = $2`,
      [sessionToken, row.id]
    );

    const empObj = row.emp_json || {};
    const profileData = {};
    ALLOWED_EMPLOYEE_UPDATE_FIELDS.forEach((f) => {
      if (Object.prototype.hasOwnProperty.call(empObj, f)) {
        profileData[f] = empObj[f] || '';
      }
    });

    return res.json({
      success: true,
      message: 'OTP verified.',
      session_token: sessionToken,
      profile: profileData,
      requested_changes: row.requested_changes || {},
      draft_data: row.draft_data || null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to verify OTP.' });
  }
};

const submitPublicProfileEdit = async (req, res) => {
  try {
    const { token } = req.params;
    const { submitted_data } = req.body || {};
    const r = await pool.query(
      `SELECT r.*, (to_jsonb(e) - 'password') AS emp_json
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.share_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid link.' });
    }
    const row = r.rows[0];
    const empObj = row.emp_json || {};
    const clientSession = req.headers['x-form-session'] || req.body?.session_token || null;
    if (row.status === 'Approved') {
      return res.status(410).json({ success: false, message: 'You have already submitted the form.' });
    }
    if (['Rejected', 'Revoked'].includes(row.status)) {
      return res.status(410).json({ success: false, message: `This link is no longer valid (request was ${row.status.toLowerCase()}).` });
    }
    if (!row.share_verified || !row.active_session_token) {
      return res.status(401).json({ success: false, errorCode: 'SESSION_INVALID', message: 'Session is not valid. Please verify OTP.' });
    }
    if (clientSession !== row.active_session_token) {
      return res.status(409).json({ success: false, errorCode: 'SESSION_OTHER_DEVICE', message: 'Session failed: this form was opened on another device.' });
    }

    const sanitized = {};
    const oldSnapshot = {};
    Object.entries(submitted_data || {}).forEach(([k, v]) => {
      if (ALLOWED_EMPLOYEE_UPDATE_FIELDS.includes(k)) {
        sanitized[k] = v;
        oldSnapshot[k] = empObj[k] ?? null;
      }
    });

    // Upload any base64 documents/photos in parallel to Supabase bucket under employees/<employee_id>/
    const docUploads = [
      { srcKey: 'profile_photo', destKey: 'photo_url', docName: 'profile_photo' },
      { srcKey: 'pan_card_file', destKey: 'pan_card_url', docName: 'pan_card' },
      { srcKey: 'aadhar_card_file', destKey: 'aadhar_card_url', docName: 'aadhar_card' },
      { srcKey: 'bank_passbook_file', destKey: 'bank_passbook_url', docName: 'bank_passbook' },
    ];
    await Promise.all(
      docUploads.map(async (doc) => {
        const val = submitted_data?.[doc.srcKey];
        if (typeof val === 'string' && val.startsWith('data:')) {
          const match = val.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            const contentType = match[1];
            const ext = contentType.includes('pdf') ? 'pdf' : contentType.includes('png') ? 'png' : 'jpg';
            const buffer = Buffer.from(match[2], 'base64');
            const uploaded = await uploadEmployeeFile({
              employeeId: row.employee_id,
              subFolder: doc.docName,
              filename: `${doc.docName}.${ext}`,
              buffer,
              contentType,
            });
            if (uploaded?.url) {
              sanitized[doc.destKey] = uploaded.url;
              if (doc.srcKey === 'profile_photo') sanitized.profile_photo = uploaded.url;
            }
          }
        } else if (typeof val === 'string' && (val.startsWith('/api/') || val.startsWith('http'))) {
          sanitized[doc.destKey] = val;
          if (doc.srcKey === 'profile_photo') sanitized.profile_photo = val;
        }
      })
    );

    await pool.query(
      `UPDATE profile_update_requests
       SET submitted_data = $1::jsonb,
           previous_values = $2::jsonb,
           draft_data = NULL,
           active_session_token = NULL,
           status = 'Submitted',
           submitted_at = NOW(),
           updated_at = NOW()
       WHERE id = $3`,
      [JSON.stringify(sanitized), JSON.stringify(oldSnapshot), row.id]
    );

    await addRequestLog({
      requestId: row.id,
      requestNumber: row.request_number,
      employeeId: row.employee_id,
      action: 'EMPLOYEE_SUBMITTED',
      actorType: 'employee',
      actorId: row.employee_id,
      actorName: row.employee_name,
      oldData: oldSnapshot,
      newData: sanitized,
      notes: 'Employee verified OTP and submitted updated profile details for HR review.'
    });

    const { notifyHrAccounts } = require('../services/emailService');
    void notifyHrAccounts({
      subject: `Profile Form Submitted: ${row.employee_name || row.employee_id} (${row.employee_id})`,
      message: `${row.employee_name || 'Employee'} (${row.employee_id}) submitted their profile update form (${row.request_number}) for HR verification.`
    });

    if (empObj.email) {
      void sendProfileSubmittedUserEmail({
        toEmail: empObj.email,
        employeeName: row.employee_name || empObj.name,
        requestNumber: row.request_number
      });
    }

    return res.json({
      success: true,
      message: 'Your updated profile has been submitted to HR for review.'
    });
  } catch (error) {
    console.error('submitPublicProfileEdit error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit profile details.' });
  }
};

const validatePublicShareSession = async (req, res) => {
  try {
    const { token } = req.params;
    const clientSession = req.headers['x-form-session'] || req.body?.session_token || null;
    const r = await pool.query(
      `SELECT r.*, (to_jsonb(e) - 'password') AS emp_json
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.share_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, errorCode: 'SESSION_INVALID', message: 'Session is not valid.' });
    }
    const row = r.rows[0];
    if (['Rejected', 'Revoked', 'Approved'].includes(row.status)) {
      return res.status(410).json({ success: false, errorCode: 'LINK_REVOKED', message: `This link is no longer valid.` });
    }
    if (!row.share_verified || !row.active_session_token || !clientSession) {
      return res.status(401).json({ success: false, errorCode: 'SESSION_INVALID', message: 'Session is not valid.' });
    }
    if (clientSession !== row.active_session_token) {
      return res.status(409).json({ success: false, errorCode: 'SESSION_OTHER_DEVICE', message: 'Session failed: this form was opened on another device.' });
    }

    const empObj = row.emp_json || {};
    const profileData = {};
    ALLOWED_EMPLOYEE_UPDATE_FIELDS.forEach((f) => {
      if (Object.prototype.hasOwnProperty.call(empObj, f)) {
        profileData[f] = empObj[f] || '';
      }
    });

    return res.json({
      success: true,
      profile: profileData,
      requested_changes: row.requested_changes || {},
      draft_data: row.draft_data || null
    });
  } catch (error) {
    console.error('validatePublicShareSession error:', error);
    return res.status(500).json({ success: false, message: 'Failed to validate session.' });
  }
};

const savePublicProfileDraft = async (req, res) => {
  try {
    const { token } = req.params;
    const { draft_data, send_email } = req.body || {};
    const clientSession = req.headers['x-form-session'] || req.body?.session_token || null;
    const r = await pool.query(
      `SELECT r.id, r.request_number, r.employee_id, r.status, r.share_verified, r.active_session_token,
              e.email, e.name AS emp_name
       FROM profile_update_requests r
       JOIN employees e ON e.employee_id = r.employee_id
       WHERE r.share_token = $1 LIMIT 1`,
      [token]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, errorCode: 'SESSION_INVALID', message: 'Session is not valid.' });
    }
    const row = r.rows[0];
    if (['Rejected', 'Revoked', 'Approved'].includes(row.status)) {
      return res.status(410).json({ success: false, errorCode: 'LINK_REVOKED', message: 'This link is no longer valid.' });
    }
    if (!row.share_verified || !row.active_session_token || !clientSession) {
      return res.status(401).json({ success: false, errorCode: 'SESSION_INVALID', message: 'Session is not valid.' });
    }
    if (clientSession !== row.active_session_token) {
      return res.status(409).json({ success: false, errorCode: 'SESSION_OTHER_DEVICE', message: 'Session failed: this form was opened on another device.' });
    }

    const { uploadTempDraftFile } = require('../services/s3StorageService');
    const cleanDraft = { ...(draft_data || {}) };
    const docFields = [
      { key: 'profile_photo', docName: 'profile_photo' },
      { key: 'pan_card_file', docName: 'pan_card' },
      { key: 'aadhar_card_file', docName: 'aadhar_card' },
      { key: 'bank_passbook_file', docName: 'bank_passbook' },
    ];
    for (const df of docFields) {
      const val = cleanDraft[df.key];
      if (typeof val === 'string' && val.startsWith('data:')) {
        const match = val.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const uploaded = await uploadTempDraftFile({
            folderId: row.request_number || `req-${row.id}`,
            docName: df.docName,
            buffer: Buffer.from(match[2], 'base64'),
            contentType: match[1]
          });
          if (uploaded?.url) cleanDraft[df.key] = uploaded.url;
        }
      }
    }
    delete cleanDraft.aadhar_front;
    delete cleanDraft.aadhar_back;

    await pool.query(
      `UPDATE profile_update_requests SET draft_data = $1::jsonb, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(cleanDraft), row.id]
    );

    let emailSent = false;
    if (send_email && row.email) {
      const frontendBase = (process.env.FRONTEND_URL || 'https://hr.mstm.app').replace(/\/$/, '');
      emailSent = await sendSaveContinueEmail({
        toEmail: row.email,
        employeeName: row.emp_name,
        shareUrl: `${frontendBase}/employee/profile-edit/${token}`,
        requestNumber: row.request_number
      });
    }

    return res.json({
      success: true,
      email_sent: emailSent,
      message: emailSent ? 'Saved! A continue link has been sent to your email.' : 'Progress saved.',
      draft_data: cleanDraft
    });
  } catch (err) {
    console.error('savePublicProfileDraft error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save draft.' });
  }
};

async function ensureProfileDraftTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS employee_profile_drafts (
      id SERIAL PRIMARY KEY,
      employee_id VARCHAR(50) NOT NULL UNIQUE REFERENCES employees(employee_id) ON DELETE CASCADE,
      application_number VARCHAR(40) UNIQUE NOT NULL,
      draft_data JSONB NOT NULL DEFAULT '{}'::jsonb,
      completed_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

/**
 * GET /api/profile-update-requests/draft (Employee)
 */
const getProfileDraft = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    await ensureProfileDraftTable();
    const result = await pool.query(
      `SELECT application_number, draft_data, completed_categories, updated_at
       FROM employee_profile_drafts
       WHERE employee_id = $1
       LIMIT 1`,
      [employeeId]
    );
    if (result.rows.length === 0) {
      return res.json({ success: true, draft: null });
    }
    return res.json({ success: true, draft: result.rows[0] });
  } catch (err) {
    console.error('getProfileDraft error:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch profile draft.' });
  }
};

/**
 * PUT /api/profile-update-requests/draft (Employee)
 */
const saveProfileDraft = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    await ensureProfileDraftTable();

    const incomingData = req.body?.draft_data && typeof req.body.draft_data === 'object' ? req.body.draft_data : {};
    const incomingCompleted = Array.isArray(req.body?.completed_categories) ? req.body.completed_categories : [];

    const existing = await pool.query(
      `SELECT application_number, draft_data, completed_categories
       FROM employee_profile_drafts
       WHERE employee_id = $1
       LIMIT 1`,
      [employeeId]
    );

    const year = new Date().getFullYear();
    const appNumber =
      existing.rows[0]?.application_number ||
      (typeof req.body?.application_number === 'string' && req.body.application_number.trim()
        ? req.body.application_number.trim()
        : `APP-PROF-${year}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`);

    const mergedData = {
      ...(existing.rows[0]?.draft_data || {}),
      ...incomingData
    };
    const mergedCompleted = Array.from(
      new Set([...(Array.isArray(existing.rows[0]?.completed_categories) ? existing.rows[0].completed_categories : []), ...incomingCompleted])
    );

    const upsertRes = await pool.query(
      `INSERT INTO employee_profile_drafts (employee_id, application_number, draft_data, completed_categories)
       VALUES ($1, $2, $3::jsonb, $4::jsonb)
       ON CONFLICT (employee_id) DO UPDATE SET
         draft_data = EXCLUDED.draft_data,
         completed_categories = EXCLUDED.completed_categories,
         updated_at = CURRENT_TIMESTAMP
       RETURNING application_number, draft_data, completed_categories, updated_at`,
      [employeeId, appNumber, JSON.stringify(mergedData), JSON.stringify(mergedCompleted)]
    );

    return res.json({
      success: true,
      draft: upsertRes.rows[0]
    });
  } catch (err) {
    console.error('saveProfileDraft error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save profile draft.' });
  }
};

/**
 * POST /api/profile-update-requests/bulk-delete (HR / Admin)
 */
const deleteUpdateRequestsBulk = async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = rawIds.map((id) => parseInt(id, 10)).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid request IDs provided.' });
    }
    await pool.query(`DELETE FROM profile_update_request_logs WHERE request_id = ANY($1::int[])`, [ids]).catch(() => {});
    const delRes = await pool.query(
      `DELETE FROM profile_update_requests WHERE id = ANY($1::int[]) RETURNING id`,
      [ids]
    );
    return res.json({
      success: true,
      deletedCount: delRes.rowCount,
      message: `${delRes.rowCount} profile request record(s) deleted.`,
    });
  } catch (err) {
    console.error('deleteUpdateRequestsBulk error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete selected profile requests.' });
  }
};

module.exports = {
  createUpdateRequest,
  getMyUpdateRequests,
  getSidebarBadge,
  getAllUpdateRequests,
  getAllRequestLogs,
  getRequestLogsById,
  shareProfileEditLink,
  approveUpdateRequest,
  rejectUpdateRequest,
  getPublicShareInfo,
  resendPublicShareOtp,
  verifyPublicShareOtp,
  submitPublicProfileEdit,
  validatePublicShareSession,
  savePublicProfileDraft,
  getProfileDraft,
  saveProfileDraft,
  deleteUpdateRequestsBulk
};
