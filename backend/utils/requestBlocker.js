const pool = require('../config/database');

function format24To12Hour(time24) {
  if (!time24 || typeof time24 !== 'string') return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr || '00'} ${ampm}`;
}

let tableEnsured = false;

async function ensureEmployeeRequestsTable() {
  if (tableEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS employee_requests (
      id SERIAL PRIMARY KEY,
      request_number VARCHAR(40) UNIQUE NOT NULL,
      employee_id VARCHAR(50) NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
      employee_name VARCHAR(150),
      request_type VARCHAR(30) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      request_details JSONB NOT NULL DEFAULT '{}'::jsonb,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      reviewed_by_id INTEGER,
      reviewed_by_name VARCHAR(150),
      reviewed_by_role VARCHAR(40),
      review_comments TEXT,
      reviewed_at TIMESTAMP,
      audit_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_emp_requests_emp ON employee_requests(employee_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_emp_requests_status ON employee_requests(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_emp_requests_type ON employee_requests(request_type);
  `);
  tableEnsured = true;
}

function parseTimeToMins(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

async function getAttendanceBlockersForDate(employeeCode, targetDate) {
  await ensureEmployeeRequestsTable();
  const [activeLeaveRes, activePermRes] = await Promise.all([
    pool.query(
      `SELECT id, request_number, request_type, status, title, request_details
       FROM employee_requests
       WHERE UPPER(employee_id) = UPPER($1)
         AND status IN ('pending', 'approved')
         AND request_type IN ('leave', 'half_day')
         AND COALESCE(request_details->>'start_date', request_details->>'date') <= $2
         AND COALESCE(request_details->>'end_date', request_details->>'start_date', request_details->>'date') >= $2
       ORDER BY CASE WHEN status = 'approved' THEN 0 ELSE 1 END, id DESC
       LIMIT 1`,
      [employeeCode, targetDate]
    ),
    pool.query(
      `SELECT id, request_number, status,
              request_details->>'from_time' AS from_time,
              request_details->>'to_time' AS to_time
       FROM employee_requests
       WHERE UPPER(employee_id) = UPPER($1)
         AND status IN ('pending', 'approved')
         AND request_type = 'permission'
         AND COALESCE(request_details->>'date', request_details->>'start_date') = $2`,
      [employeeCode, targetDate]
    ),
  ]);

  return {
    activeLeaveOrHalf: activeLeaveRes.rows[0] || null,
    activePerms: activePermRes.rows || [],
  };
}

/**
 * Check if employee is blocked from marking attendance at targetDate & currentTimeInMinutes.
 * Used by Mobile/Web Check-In, Check-Out, and HR Smart Attendance Scanner.
 * Admin Manual Attendance intentionally bypasses this check.
 */
async function checkEmployeeRequestBlock(employeeCode, targetDate, currentTimeInMinutes, options = {}) {
  const { isScanner = false, employeeName = '' } = options;
  const { activeLeaveOrHalf, activePerms } = await getAttendanceBlockersForDate(employeeCode, targetDate);

  if (activeLeaveOrHalf) {
    const req = activeLeaveOrHalf;
    const isPending = String(req.status).toLowerCase() === 'pending';
    const statusLabel = isPending ? 'pending' : 'approved';

    if (req.request_type === 'leave') {
      const msg = isScanner
        ? `${employeeName || employeeCode} has a ${statusLabel} Absent/Leave request (${req.request_number}) for today. Please check the Administrator Panel.`
        : isPending
          ? `You have a pending Absent/Leave request (${req.request_number}) for today. Attendance cannot be marked unless it is rejected or cancelled.`
          : `You have an approved Absent/Leave (${req.request_number}) for today. Attendance cannot be marked.`;
      return {
        blocked: true,
        errorCode: 'LEAVE_REQUEST_ACTIVE',
        message: msg,
        request: req,
      };
    }

    if (req.request_type === 'half_day') {
      const fromT = req.request_details?.unavailable_from_time;
      const toT = req.request_details?.unavailable_to_time;
      const fromMins = parseTimeToMins(fromT);
      const toMins = parseTimeToMins(toT);
      if (fromMins !== null && toMins !== null && currentTimeInMinutes >= fromMins && currentTimeInMinutes < toMins) {
        const windowStr = `${format24To12Hour(fromT)} to ${format24To12Hour(toT)}`;
        const msg = isScanner
          ? `${employeeName || employeeCode} has a ${statusLabel} Half-Day request (${req.request_number}) from ${windowStr}. Please check the Administrator Panel.`
          : `You have a ${statusLabel} Half-Day request (${req.request_number}) from ${windowStr} today. You cannot mark attendance during this time.`;
        return {
          blocked: true,
          errorCode: 'HALF_DAY_WINDOW_ACTIVE',
          message: msg,
          request: req,
        };
      }
    }
  }

  // Check permission window from employee_requests (pending/approved) AND employee_permissions (approved)
  const matchingReqPerm = activePerms.find((p) => {
    const fromM = parseTimeToMins(p.from_time);
    const toM = parseTimeToMins(p.to_time);
    return fromM !== null && toM !== null && currentTimeInMinutes >= fromM && currentTimeInMinutes < toM;
  });

  if (matchingReqPerm) {
    const isPending = String(matchingReqPerm.status).toLowerCase() === 'pending';
    const statusLabel = isPending ? 'pending' : 'approved';
    const windowStr = `${format24To12Hour(matchingReqPerm.from_time)} to ${format24To12Hour(matchingReqPerm.to_time)}`;
    const msg = isScanner
      ? `${employeeName || employeeCode} has a ${statusLabel} Permission request (${matchingReqPerm.request_number}) from ${windowStr}. Please check the Administrator Panel.`
      : `You have a ${statusLabel} Permission request (${matchingReqPerm.request_number}) from ${windowStr} today. Attendance cannot be marked during this window.`;
    return {
      blocked: true,
      errorCode: 'PERMISSION_WINDOW_ACTIVE',
      message: msg,
      request: matchingReqPerm,
    };
  }

  // Also check manually created approved employee_permissions table
  const directPermRes = await pool.query(
    `SELECT from_time, to_time
     FROM employee_permissions
     WHERE UPPER(employee_id) = UPPER($1)
       AND permission_date = $2
       AND (status IS NULL OR LOWER(status) = 'approved')`,
    [employeeCode, targetDate]
  );
  const matchingDirectPerm = (directPermRes.rows || []).find((p) => {
    const fromM = parseTimeToMins(String(p.from_time).slice(0, 5));
    const toM = parseTimeToMins(String(p.to_time).slice(0, 5));
    return fromM !== null && toM !== null && currentTimeInMinutes >= fromM && currentTimeInMinutes < toM;
  });

  if (matchingDirectPerm) {
    const fromStr = String(matchingDirectPerm.from_time).slice(0, 5);
    const toStr = String(matchingDirectPerm.to_time).slice(0, 5);
    const windowStr = `${format24To12Hour(fromStr)} to ${format24To12Hour(toStr)}`;
    const msg = isScanner
      ? `${employeeName || employeeCode} has an approved Permission from ${windowStr}. Please check the Administrator Panel.`
      : `You have an approved Permission from ${windowStr} today. Attendance cannot be marked during your permission window.`;
    return {
      blocked: true,
      errorCode: 'PERMISSION_WINDOW_ACTIVE',
      message: msg,
      request: matchingDirectPerm,
    };
  }

  return { blocked: false };
}

module.exports = {
  ensureEmployeeRequestsTable,
  getAttendanceBlockersForDate,
  checkEmployeeRequestBlock,
  parseTimeToMins,
};
