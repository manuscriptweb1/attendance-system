const fs = require('fs');
const jwt = require('jsonwebtoken');
const PDFDocument = require('pdfkit');
const pool = require('../config/database');
const { getBrandingSettings, getCompanyLogoPath } = require('../utils/brandingSettingsHelper');
const {
  getSignaturePath,
  registerPayslipFonts,
  renderPayslipPage,
} = require('../utils/payslipGenerator');
const {
  checkRateLimit,
  getCachedPdf,
  setCachedPdf,
  runWithPdfLimit,
} = require('../utils/pdfConcurrencyManager');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

let cachedSignatureDataUri = undefined;
function getSignatureDataUri() {
  if (cachedSignatureDataUri !== undefined) return cachedSignatureDataUri;
  try {
    const sigPath = getSignaturePath();
    if (sigPath && fs.existsSync(sigPath)) {
      const b64 = fs.readFileSync(sigPath).toString('base64');
      cachedSignatureDataUri = `data:image/png;base64,${b64}`;
      return cachedSignatureDataUri;
    }
  } catch (err) {
    console.warn('Signature data URI read warning:', err.message);
  }
  cachedSignatureDataUri = null;
  return null;
}

function getDefaultLastMonth() {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  let month = istNow.getUTCMonth(); // 0-indexed current month = 1-indexed last month
  let year = istNow.getUTCFullYear();
  if (month === 0) {
    month = 12;
    year -= 1;
  }
  return { month, year };
}

function parseMonthYear(query = {}) {
  const def = getDefaultLastMonth();
  const m = parseInt(query.month || def.month, 10);
  const y = parseInt(query.year || def.year, 10);
  if (Number.isNaN(m) || m < 1 || m > 12 || Number.isNaN(y) || y < 2000 || y > 2100) {
    return null;
  }
  return { month: m, year: y };
}

function isFutureMonth(month, year) {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const curY = istNow.getUTCFullYear();
  const curM = istNow.getUTCMonth() + 1;
  return year > curY || (year === curY && month > curM);
}

async function fetchEmployeePayrollRecord(employeeCode, month, year) {
  const result = await pool.query(
    `SELECT pr.*,
            e.employee_id AS emp_code_real, e.name AS employee_name, e.job_role, e.email AS emp_email,
            d.name AS department_name
     FROM payroll_records pr
     JOIN employees e ON pr.employee_id::text = e.id::text OR UPPER(pr.employee_code::text) = UPPER(e.employee_id::text)
     LEFT JOIN departments d ON e.department_id = d.id
     WHERE UPPER(e.employee_id::text) = UPPER($1)
       AND pr.payroll_month = $2
       AND pr.payroll_year = $3
     LIMIT 1`,
    [employeeCode, month, year]
  );
  return result.rows[0] || null;
}

function buildNotPaidMessage(month, year) {
  const monthName = MONTH_NAMES[month - 1] || String(month);
  return `Your payslip for ${monthName} ${year} has not been calculated and marked as Paid yet. You can view and download payslips once HR/Admin marks them as Paid.`;
}

// GET /api/mobile/payslip?month=..&year=..
const getMyPayslip = async (req, res) => {
  try {
    const employeeCode = req.user?.employee_id;
    if (!employeeCode) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const parsed = parseMonthYear(req.query);
    if (!parsed) {
      return res.status(400).json({ success: false, message: 'Valid month and year are required.' });
    }
    const { month, year } = parsed;

    if (isFutureMonth(month, year)) {
      return res.json({
        success: true,
        available: false,
        month,
        year,
        monthName: MONTH_NAMES[month - 1],
        message: `Payslips are not available for future months (${MONTH_NAMES[month - 1]} ${year}).`,
      });
    }

    const r = await fetchEmployeePayrollRecord(employeeCode, month, year);
    if (!r || String(r.status || '').trim().toLowerCase() !== 'paid') {
      return res.json({
        success: true,
        available: false,
        month,
        year,
        monthName: MONTH_NAMES[month - 1],
        message: buildNotPaidMessage(month, year),
      });
    }

    const monthly = parseFloat(r.monthly_earning) || 0;
    let basic = parseFloat(r.basic_salary) || 0;
    let hra = parseFloat(r.hra) || 0;
    let special_allowance = parseFloat(r.special_allowance) || 0;

    const breakdownSum = Number((basic + hra + special_allowance).toFixed(2));
    if (monthly > 0 && Math.abs(breakdownSum - monthly) > 0.01) {
      basic = Number((monthly * 0.50).toFixed(2));
      hra = Number((monthly * 0.20).toFixed(2));
      special_allowance = Number((monthly - basic - hra).toFixed(2));
    }
    const gross_earnings = monthly > 0 ? monthly : basic + hra + special_allowance;

    const lop_amount = parseFloat(r.lop_amount) || 0;
    const pt = parseFloat(r.professional_tax) || 0;
    const tds = parseFloat(r.tds) || 0;
    const staff_advance = parseFloat(r.staff_advance) || 0;
    const total_deductions = lop_amount + pt + tds + staff_advance;
    const net_payable = parseFloat(r.net_payable) || gross_earnings - total_deductions;

    let absent_days = parseFloat(r.absent_days) || 0;
    if (absent_days === 0 && r.paid_days) {
      absent_days = Math.max(0, parseFloat(r.total_days || 0) - parseFloat(r.paid_days || 0));
    }

    const branding = await getBrandingSettings().catch(() => ({}));

    return res.json({
      success: true,
      available: true,
      month,
      year,
      monthName: MONTH_NAMES[month - 1],
      employee: {
        employee_code: r.emp_code_real || r.employee_code,
        name: r.employee_name,
        designation: r.job_role || '-',
        department: r.department_name || '-',
      },
      payroll: {
        month,
        year,
        status: r.status,
        total_days: parseFloat(r.total_days) || 0,
        work_days: parseFloat(r.working_days) || 0,
        paid_days: parseFloat(r.paid_days) || 0,
        present_days: parseFloat(r.present_days) || 0,
        absent_days,
        basic,
        hra,
        special_allowance,
        gross_earnings,
        lop_amount,
        pt,
        tds,
        staff_advance,
        total_deductions,
        net_payable,
      },
      company: {
        name: branding?.company_name || 'Manuscript Technomedia LLP',
        address: branding?.company_address || '',
      },
      signatureDataUri: getSignatureDataUri(),
    });
  } catch (err) {
    console.error('getMyPayslip error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load payslip.' });
  }
};

// GET /api/mobile/payslip/download-token?month=..&year=..
const getMyPayslipDownloadToken = async (req, res) => {
  try {
    const employeeCode = req.user?.employee_id;
    if (!employeeCode) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const parsed = parseMonthYear(req.query);
    if (!parsed) {
      return res.status(400).json({ success: false, message: 'Valid month and year are required.' });
    }
    const { month, year } = parsed;

    const r = await fetchEmployeePayrollRecord(employeeCode, month, year);
    if (!r || String(r.status || '').trim().toLowerCase() !== 'paid') {
      return res.status(404).json({ success: false, message: buildNotPaidMessage(month, year) });
    }

    const token = jwt.sign(
      { employee_id: employeeCode, month, year, purpose: 'payslip_download' },
      process.env.JWT_SECRET,
      { expiresIn: '2m' }
    );

    return res.json({ success: true, token });
  } catch (err) {
    console.error('getMyPayslipDownloadToken error:', err);
    return res.status(500).json({ success: false, message: 'Failed to prepare payslip download.' });
  }
};

// GET /api/mobile/payslip/download?token=...
const downloadMyPayslipPdf = async (req, res) => {
  try {
    const { token } = req.query || {};
    if (!token) {
      return res.status(401).json({ success: false, message: 'Download token is required.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(String(token), process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ success: false, message: 'Download link expired. Please tap Download again.' });
    }

    if (decoded.purpose !== 'payslip_download' || !decoded.employee_id) {
      return res.status(403).json({ success: false, message: 'Invalid download token.' });
    }

    const { employee_id: employeeCode, month, year } = decoded;

    // Burst rate limit per employee
    const rl = checkRateLimit(`payslip:${employeeCode}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      return res.status(429).json({
        success: false,
        message: `Too many download requests. Please wait ${rl.retryAfterSec} seconds and try again.`,
      });
    }

    const record = await fetchEmployeePayrollRecord(employeeCode, month, year);
    if (!record || String(record.status || '').trim().toLowerCase() !== 'paid') {
      return res.status(404).json({ success: false, message: buildNotPaidMessage(month, year) });
    }

    const monthName = MONTH_NAMES[month - 1] || String(month);
    const empCodeName = record.emp_code_real || record.employee_code || employeeCode;
    const cacheKey = `payslip:${empCodeName}:${month}:${year}:${record.updated_at ? new Date(record.updated_at).getTime() : 0}`;

    let pdfBuffer = getCachedPdf(cacheKey);
    if (!pdfBuffer) {
      pdfBuffer = await runWithPdfLimit(async () => {
        const recheck = getCachedPdf(cacheKey);
        if (recheck) return recheck;

        const branding = await getBrandingSettings();
        const logoPath = branding.physical_logo_path || getCompanyLogoPath();

        return new Promise((resolve, reject) => {
          const doc = new PDFDocument({ margin: 40, size: 'A4' });
          const fonts = registerPayslipFonts(doc);
          const chunks = [];
          doc.on('data', (chunk) => chunks.push(chunk));
          doc.on('end', () => resolve(Buffer.concat(chunks)));
          doc.on('error', reject);

          const generatedDateStr = new Date().toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
          // Always include signature for employee payslip downloads
          renderPayslipPage(doc, record, monthName, year, generatedDateStr, logoPath, fonts, {
            includeSignature: true,
            branding,
          });
          doc.end();
        });
      });
      setCachedPdf(cacheKey, pdfBuffer);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=payslip_${empCodeName}_${monthName}_${year}_signed.pdf`
    );
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('downloadMyPayslipPdf error:', err);
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: err.message || 'Failed to generate payslip PDF.',
    });
  }
};

module.exports = {
  getMyPayslip,
  getMyPayslipDownloadToken,
  downloadMyPayslipPdf,
};
