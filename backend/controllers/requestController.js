const pool = require('../config/database');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { createMobileNotification } = require('../controllers/mobileNotificationController');
const { ensureEmployeeRequestsTable, parseTimeToMins } = require('../utils/requestBlocker');
const { buildMonthlyAttendanceMatrixAndSummary } = require('../services/attendanceReportService');

function format24To12Hour(time24) {
  if (!time24 || typeof time24 !== 'string') return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr || '00'} ${ampm}`;
}

function getTodayYmd() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

const ALLOWED_TYPES = ['leave', 'half_day', 'permission'];

function countWords(str) {
  if (!str) return 0;
  return String(str).trim().split(/\s+/).filter(Boolean).length;
}

function getDateRangeArray(startDateStr, endDateStr) {
  const dates = [];
  const start = new Date(`${startDateStr}T00:00:00`);
  const end = new Date(`${endDateStr}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return dates;
  const cur = new Date(start);
  while (cur <= end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

async function getWorkingDates(startDateStr, endDateStr) {
  const allDates = getDateRangeArray(startDateStr, endDateStr);
  if (allDates.length === 0) return [];
  const holRes = await pool.query(
    `SELECT holiday_date::text AS ymd FROM holidays WHERE is_enabled = true AND holiday_date BETWEEN $1 AND $2`,
    [startDateStr, endDateStr]
  );
  const holSet = new Set(holRes.rows.map((r) => String(r.ymd).slice(0, 10)));
  return allDates.filter((ymd) => {
    const d = new Date(`${ymd}T00:00:00`);
    if (d.getDay() === 0) return false; // Sunday
    if (holSet.has(ymd)) return false;
    return true;
  });
}

async function generateRequestNumber(clientOrPool = pool) {
  const year = new Date().getFullYear();
  const prefix = `REQ-${year}-`;
  const res = await clientOrPool.query(
    `SELECT request_number FROM employee_requests
     WHERE request_number LIKE $1
     ORDER BY id DESC LIMIT 1`,
    [`${prefix}%`]
  );
  let nextSeq = 1;
  if (res.rows[0]?.request_number) {
    const tail = parseInt(String(res.rows[0].request_number).replace(prefix, ''), 10);
    if (!Number.isNaN(tail)) nextSeq = tail + 1;
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

async function computePermissionQuota(employeeCode, monthNum, yearNum, settings) {
  await ensureEmployeeRequestsTable();
  const limitMinutes = Number(
    settings?.permissions?.monthlyPermissionLimitMinutes ??
    settings?.workingHours?.monthlyPermissionLimitMinutes ??
    240
  );

  let countedLateMinutes = 0;
  let permissionMinutes = 0;

  try {
    const report = await buildMonthlyAttendanceMatrixAndSummary(monthNum, yearNum, employeeCode);
    if (report?.summaryRows?.length > 0) {
      const s = report.summaryRows[0];
      countedLateMinutes = Number(s.totalCountedLateMinutes || 0);
      permissionMinutes = Number(s.totalPermissionMinutes || 0);
    }
  } catch (err) {
    console.warn('computePermissionQuota matrix fallback:', err.message);
    const approvedRes = await pool.query(
      `SELECT COALESCE(SUM(duration_minutes), 0)::int AS used
       FROM employee_permissions
       WHERE UPPER(employee_id) = UPPER($1)
         AND EXTRACT(MONTH FROM permission_date) = $2
         AND EXTRACT(YEAR FROM permission_date) = $3
         AND (status IS NULL OR LOWER(status) = 'approved')`,
      [employeeCode, monthNum, yearNum]
    );
    permissionMinutes = approvedRes.rows[0]?.used || 0;
  }

  const pendingRes = await pool.query(
    `SELECT COALESCE(SUM(
       ROUND(COALESCE(NULLIF(request_details->>'hours_needed', '')::numeric, 0) * 60)
     ), 0)::int AS pending_mins
     FROM employee_requests
     WHERE UPPER(employee_id) = UPPER($1)
       AND request_type = 'permission'
       AND status = 'pending'
       AND EXTRACT(MONTH FROM (COALESCE(request_details->>'date', request_details->>'start_date'))::date) = $2
       AND EXTRACT(YEAR FROM (COALESCE(request_details->>'date', request_details->>'start_date'))::date) = $3`,
    [employeeCode, monthNum, yearNum]
  );

  const pendingMinutes = pendingRes.rows[0]?.pending_mins || 0;
  const usedMinutes = countedLateMinutes + permissionMinutes + pendingMinutes;
  const remainingMinutes = Math.max(0, limitMinutes - usedMinutes);

  return {
    limitMinutes,
    countedLateMinutes,
    permissionMinutes,
    pendingMinutes,
    usedMinutes,
    remainingMinutes,
  };
}

// GET /api/requests/permission-quota
const getPermissionQuota = async (req, res) => {
  try {
    const employeeCode = req.user?.employee_id;
    if (!employeeCode) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    const today = getTodayYmd();
    const [yStr, mStr] = today.split('-');
    const month = parseInt(req.query.month || mStr, 10);
    const year = parseInt(req.query.year || yStr, 10);
    const settings = await getSettingsFromDB();
    const quota = await computePermissionQuota(employeeCode, month, year, settings);
    return res.json({ success: true, ...quota, month, year });
  } catch (err) {
    console.error('getPermissionQuota error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load permission quota.' });
  }
};

// POST /api/requests
const submitRequest = async (req, res) => {
  try {
    await ensureEmployeeRequestsTable();
    const employeeCode = req.user?.employee_id;
    if (!employeeCode) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const empRes = await pool.query(
      'SELECT employee_id, name, status FROM employees WHERE UPPER(employee_id) = UPPER($1)',
      [employeeCode]
    );
    const emp = empRes.rows[0];
    if (!emp || emp.status !== 'Active') {
      return res.status(403).json({ success: false, message: 'Active employee record not found.' });
    }

    const { request_type, title, description, request_details } = req.body || {};
    const type = String(request_type || '').trim().toLowerCase();
    if (!ALLOWED_TYPES.includes(type)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request type. Allowed types: Absent (leave), Half-Day, Permission.',
      });
    }

    const desc = String(description || '').trim();
    if (!desc) {
      return res.status(400).json({ success: false, message: 'Description is required.' });
    }
    if (countWords(desc) > 30) {
      return res.status(400).json({
        success: false,
        message: `Description must not exceed 30 words (currently ${countWords(desc)} words).`,
      });
    }

    const details = request_details && typeof request_details === 'object' ? { ...request_details } : {};
    const todayStr = getTodayYmd();
    const settings = await getSettingsFromDB();
    const officeStart = settings?.workingHours?.officeStartTime || '09:00';
    const officeEnd = settings?.workingHours?.officeEndTime || '18:00';
    const officeStartMins = parseTimeToMins(officeStart) ?? 540;
    const officeEndMins = parseTimeToMins(officeEnd) ?? 1080;
    const halfDayMins = Math.round((officeEndMins - officeStartMins) / 2);

    const startDate = String(details.start_date || details.date || '').trim();
    const endDate = String(details.end_date || startDate).trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return res.status(400).json({ success: false, message: 'Valid date(s) are required.' });
    }
    if (startDate < todayStr || endDate < todayStr) {
      return res.status(400).json({ success: false, message: 'Past dates cannot be selected.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ success: false, message: 'To Date cannot be earlier than From Date.' });
    }

    const workingDates = await getWorkingDates(startDate, endDate);
    if (workingDates.length === 0) {
      if (startDate === endDate) {
        const dObj = new Date(`${startDate}T00:00:00`);
        if (dObj.getDay() === 0) {
          return res.status(400).json({
            success: false,
            message: `Selected date (${startDate}) is a Sunday. Requests cannot be applied on Sundays.`,
          });
        }
        const holInfo = await pool.query(
          `SELECT holiday_title, holiday_type FROM holidays WHERE is_enabled = true AND holiday_date = $1 LIMIT 1`,
          [startDate]
        );
        if (holInfo.rows[0]) {
          const h = holInfo.rows[0];
          return res.status(400).json({
            success: false,
            message: `Selected date (${startDate}) is a ${h.holiday_type || 'Holiday'}${h.holiday_title ? ` (${h.holiday_title.trim()})` : ''}. Requests cannot be applied on holidays.`,
          });
        }
      }
      return res.status(400).json({
        success: false,
        message: 'Selected date(s) fall only on Sundays, office holidays, or government holidays.',
      });
    }

    const purpose = String(details.purpose || '').trim();
    if (!purpose) {
      return res.status(400).json({ success: false, message: 'Purpose is required.' });
    }

    if (type === 'half_day') {
      const fromT = String(details.unavailable_from_time || '').trim();
      const toT = String(details.unavailable_to_time || '').trim();
      const fromM = parseTimeToMins(fromT);
      const toM = parseTimeToMins(toT);
      if (fromM === null || toM === null || toM <= fromM) {
        return res.status(400).json({ success: false, message: 'Valid Half-Day From and To times are required.' });
      }
      if (fromM < officeStartMins || toM > officeEndMins) {
        return res.status(400).json({
          success: false,
          message: `Half-day window must be within office hours (${format24To12Hour(officeStart)} - ${format24To12Hour(officeEnd)}).`,
        });
      }
      const isMorning = fromM === officeStartMins && toM === officeStartMins + halfDayMins;
      const isEvening = toM === officeEndMins && fromM === officeEndMins - halfDayMins;
      if (toM - fromM !== halfDayMins || (!isMorning && !isEvening)) {
        return res.status(400).json({
          success: false,
          message: 'Half-day window must match either the Morning half or Evening half of your shift.',
        });
      }
    }

    if (type === 'permission') {
      if (startDate !== endDate) {
        return res.status(400).json({ success: false, message: 'Permission can only be applied for a single date.' });
      }
      const fromT = String(details.from_time || '').trim();
      const toT = String(details.to_time || '').trim();
      const fromM = parseTimeToMins(fromT);
      const toM = parseTimeToMins(toT);
      if (fromM === null || toM === null || toM <= fromM) {
        return res.status(400).json({ success: false, message: 'Valid Permission From and To times are required.' });
      }
      if (fromM < officeStartMins || toM > officeEndMins) {
        return res.status(400).json({
          success: false,
          message: `Permission must be within office hours (${format24To12Hour(officeStart)} - ${format24To12Hour(officeEnd)}).`,
        });
      }
      const durMins = toM - fromM;
      const [yNum, mNum] = startDate.split('-').map(Number);
      const quota = await computePermissionQuota(emp.employee_id, mNum, yNum, settings);
      if (durMins > quota.remainingMinutes) {
        return res.status(400).json({
          success: false,
          message: `Requested ${durMins} mins exceeds your remaining monthly permission quota (${quota.remainingMinutes} mins left).`,
        });
      }
      details.hours_needed = (durMins / 60).toFixed(2);
      details.duration_minutes = durMins;
    }

    // Check overlapping pending/approved requests
    const overlapRes = await pool.query(
      `SELECT id, request_number, request_type, status, request_details
       FROM employee_requests
       WHERE UPPER(employee_id) = UPPER($1)
         AND status IN ('pending', 'approved')
         AND request_type IN ('leave', 'half_day', 'permission')
         AND COALESCE(request_details->>'start_date', request_details->>'date') <= $3
         AND COALESCE(request_details->>'end_date', request_details->>'start_date', request_details->>'date') >= $2`,
      [emp.employee_id, startDate, endDate]
    );

    const typeDisplay = (rt) =>
      rt === 'leave' ? 'Absent' : rt === 'half_day' ? 'Half-Day' : 'Permission';

    for (const existing of overlapRes.rows) {
      const st = String(existing.status || 'pending').toLowerCase();
      const article = st === 'approved' ? 'an approved' : `a ${st}`;
      const existingLabel = typeDisplay(existing.request_type);
      const existingDateStr = existing.request_details?.start_date || existing.request_details?.date || startDate;

      if (existing.request_type === 'leave' || type === 'leave') {
        return res.status(409).json({
          success: false,
          message: `You already have ${article} ${existingLabel} request (${existing.request_number}) for ${existingDateStr}, so you can't submit another request for that day.`,
        });
      }

      if (existing.request_type === 'half_day' && type === 'half_day') {
        return res.status(409).json({
          success: false,
          message: `You already have ${article} Half-Day request (${existing.request_number}) for ${existingDateStr}, so another Half-Day can't be applied.`,
        });
      }

      if (
        (existing.request_type === 'half_day' && type === 'permission') ||
        (existing.request_type === 'permission' && type === 'half_day')
      ) {
        const hdDet = existing.request_type === 'half_day' ? existing.request_details : details;
        const pDet = existing.request_type === 'permission' ? existing.request_details : details;
        const hdFrom = parseTimeToMins(hdDet?.unavailable_from_time);
        const hdTo = parseTimeToMins(hdDet?.unavailable_to_time);
        const pFrom = parseTimeToMins(pDet?.from_time);
        const pTo = parseTimeToMins(pDet?.to_time);
        if (hdFrom !== null && hdTo !== null && pFrom !== null && pTo !== null && pFrom < hdTo && pTo > hdFrom) {
          return res.status(409).json({
            success: false,
            message: `Your selected time conflicts with ${article} ${existingLabel} request (${existing.request_number}) on ${existingDateStr}. Please choose a different time.`,
          });
        }
      }

      if (existing.request_type === 'permission' && type === 'permission') {
        const eFrom = parseTimeToMins(existing.request_details?.from_time);
        const eTo = parseTimeToMins(existing.request_details?.to_time);
        const nFrom = parseTimeToMins(details.from_time);
        const nTo = parseTimeToMins(details.to_time);
        if (eFrom !== null && eTo !== null && nFrom !== null && nTo !== null && nFrom < eTo && nTo > eFrom) {
          return res.status(409).json({
            success: false,
            message: `You already have ${article} Permission request (${existing.request_number}) from ${format24To12Hour(existing.request_details?.from_time)} to ${format24To12Hour(existing.request_details?.to_time)} on ${existingDateStr}. Please choose a different time.`,
          });
        }
      }
    }

    details.days_count = workingDates.length;
    details.start_date = startDate;
    details.end_date = endDate;
    details.date = startDate;

    const requestNumber = await generateRequestNumber();
    const cleanTitle = String(title || '').trim() || `${type.replace('_', ' ').toUpperCase()}: ${purpose}`;
    const auditLogs = [
      {
        action: 'submitted',
        actor_name: emp.name,
        actor_role: 'employee',
        timestamp: new Date().toISOString(),
        comments: '',
      },
    ];

    const insertRes = await pool.query(
      `INSERT INTO employee_requests (
        request_number, employee_id, employee_name, request_type,
        title, description, request_details, status, audit_logs
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'pending', $8::jsonb)
      RETURNING *`,
      [
        requestNumber,
        emp.employee_id,
        emp.name,
        type,
        cleanTitle,
        desc,
        JSON.stringify(details),
        JSON.stringify(auditLogs),
      ]
    );

    return res.status(201).json({
      success: true,
      message: 'Request submitted successfully.',
      request: insertRes.rows[0],
    });
  } catch (err) {
    console.error('submitRequest error:', err);
    return res.status(500).json({ success: false, message: 'Failed to submit request.' });
  }
};

// GET /api/requests/my
const getMyRequests = async (req, res) => {
  try {
    await ensureEmployeeRequestsTable();
    const employeeCode = req.user?.employee_id;
    if (!employeeCode) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    const result = await pool.query(
      `SELECT * FROM employee_requests
       WHERE UPPER(employee_id) = UPPER($1)
       ORDER BY created_at DESC, id DESC`,
      [employeeCode]
    );
    return res.json({ success: true, requests: result.rows });
  } catch (err) {
    console.error('getMyRequests error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load requests.' });
  }
};

// POST /api/requests/:id/cancel
const cancelMyRequest = async (req, res) => {
  try {
    await ensureEmployeeRequestsTable();
    const employeeCode = req.user?.employee_id;
    const { id } = req.params;
    const existingRes = await pool.query(
      `SELECT * FROM employee_requests WHERE id = $1 AND UPPER(employee_id) = UPPER($2)`,
      [id, employeeCode]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Only pending requests can be withdrawn.' });
    }

    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Please provide a reason for withdrawing this request.' });
    }

    const logs = Array.isArray(existing.audit_logs) ? [...existing.audit_logs] : [];
    logs.push({
      action: 'withdrawn_by_employee',
      actor_name: existing.employee_name || employeeCode,
      actor_role: 'employee',
      timestamp: new Date().toISOString(),
      comments: reason,
    });

    const updated = await pool.query(
      `UPDATE employee_requests
       SET status = 'cancelled', audit_logs = $1::jsonb, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [JSON.stringify(logs), id]
    );

    return res.json({ success: true, request: updated.rows[0], message: 'Request withdrawn.' });
  } catch (err) {
    console.error('cancelMyRequest error:', err);
    return res.status(500).json({ success: false, message: 'Failed to withdraw request.' });
  }
};

// POST /api/requests/:id/request-cancel (Employee requests cancellation of an approved request)
const requestCancelApproved = async (req, res) => {
  try {
    await ensureEmployeeRequestsTable();
    const employeeCode = req.user?.employee_id;
    const { id } = req.params;
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Please provide a reason for cancelling this approved request.' });
    }

    const parentRes = await pool.query(
      `SELECT * FROM employee_requests WHERE id = $1 AND UPPER(employee_id) = UPPER($2)`,
      [id, employeeCode]
    );
    const parentReq = parentRes.rows[0];
    if (!parentReq) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    if (parentReq.status !== 'approved') {
      return res.status(400).json({ success: false, message: 'Only approved requests can be submitted for cancellation.' });
    }

    const dupCancel = await pool.query(
      `SELECT request_number FROM employee_requests
       WHERE UPPER(employee_id) = UPPER($1)
         AND request_type = 'cancel_request'
         AND status = 'pending'
         AND (request_details->>'parent_request_id')::int = $2
       LIMIT 1`,
      [employeeCode, parentReq.id]
    );
    if (dupCancel.rows[0]) {
      return res.status(409).json({
        success: false,
        message: `A cancel request (${dupCancel.rows[0].request_number}) is already pending verification.`,
      });
    }

    const settings = await getSettingsFromDB();
    const officeStart = settings?.workingHours?.officeStartTime || '09:00';
    const officeStartMins = parseTimeToMins(officeStart) ?? 540;
    const cutoffMins = Math.max(0, officeStartMins - 60);
    const cutoffHHMM = `${String(Math.floor(cutoffMins / 60)).padStart(2, '0')}:${String(cutoffMins % 60).padStart(2, '0')}`;

    const todayStr = getTodayYmd();
    const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const currentIstMins = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();

    const details = parentReq.request_details || {};
    const startDate = String(details.start_date || details.date || '').slice(0, 10);
    const endDate = String(details.end_date || startDate).slice(0, 10);
    const workingDates = await getWorkingDates(startDate, endDate);

    const eligibleDates = workingDates.filter((dStr) => {
      if (dStr > todayStr) return true;
      if (dStr === todayStr && currentIstMins < cutoffMins) return true;
      return false;
    });

    if (eligibleDates.length === 0) {
      return res.status(400).json({
        success: false,
        message: `Cancellation is only allowed at least 1 hour before office start time (${format24To12Hour(cutoffHHMM)}).`,
      });
    }

    const cancelNumber = await generateRequestNumber();
    const cancelDetails = {
      parent_request_id: parentReq.id,
      parent_request_number: parentReq.request_number,
      parent_request_type: parentReq.request_type,
      cancelled_dates: eligibleDates,
      start_date: eligibleDates[0],
      end_date: eligibleDates[eligibleDates.length - 1],
      date: eligibleDates[0],
      reason,
    };
    const auditLogs = [
      {
        action: 'cancel_requested',
        actor_name: parentReq.employee_name || employeeCode,
        actor_role: 'employee',
        timestamp: new Date().toISOString(),
        comments: reason,
      },
    ];

    const insertRes = await pool.query(
      `INSERT INTO employee_requests (
        request_number, employee_id, employee_name, request_type,
        title, description, request_details, status, audit_logs
      ) VALUES ($1, $2, $3, 'cancel_request', $4, $5, $6::jsonb, 'pending', $7::jsonb)
      RETURNING *`,
      [
        cancelNumber,
        parentReq.employee_id,
        parentReq.employee_name,
        `Cancel Request: ${parentReq.request_number}`,
        reason,
        JSON.stringify(cancelDetails),
        JSON.stringify(auditLogs),
      ]
    );

    return res.status(201).json({
      success: true,
      message: `Cancel Request ${cancelNumber} submitted for Admin/HR verification.`,
      request: insertRes.rows[0],
    });
  } catch (err) {
    console.error('requestCancelApproved error:', err);
    return res.status(500).json({ success: false, message: 'Failed to submit cancel request.' });
  }
};

// GET /api/requests/admin (Admin & HR)
const getAllRequests = async (req, res) => {
  try {
    await ensureEmployeeRequestsTable();
    const { status, request_type, search } = req.query || {};
    const conditions = [];
    const params = [];

    if (status && status.toLowerCase() !== 'all') {
      params.push(status.toLowerCase());
      conditions.push(`LOWER(r.status) = $${params.length}`);
    }
    if (request_type && request_type.toLowerCase() !== 'all') {
      params.push(request_type.toLowerCase());
      conditions.push(`LOWER(r.request_type) = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(
        r.employee_id ILIKE $${params.length}
        OR r.employee_name ILIKE $${params.length}
        OR r.request_number ILIKE $${params.length}
        OR r.title ILIKE $${params.length}
      )`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT r.*, e.job_role, e.photo_url, d.name AS department_name
       FROM employee_requests r
       LEFT JOIN employees e ON UPPER(e.employee_id) = UPPER(r.employee_id)
       LEFT JOIN departments d ON d.id = e.department_id
       ${whereSql}
       ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC`,
      params
    );

    return res.json({ success: true, requests: result.rows });
  } catch (err) {
    console.error('getAllRequests error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load employee requests.' });
  }
};

// PUT /api/requests/:id/review (Admin & HR approve/reject)
const reviewRequest = async (req, res) => {
  const client = await pool.connect();
  try {
    await ensureEmployeeRequestsTable();
    const { id } = req.params;
    const { action, comments } = req.body || {};
    const normalizedAction = String(action || '').trim().toLowerCase();

    if (!['approve', 'approved', 'reject', 'rejected'].includes(normalizedAction)) {
      return res.status(400).json({ success: false, message: 'Action must be approve or reject.' });
    }
    const isApprove = normalizedAction.startsWith('approve');
    const newStatus = isApprove ? 'approved' : 'rejected';
    const reviewNote = String(comments || '').trim();

    if (!isApprove && !reviewNote) {
      return res.status(400).json({ success: false, message: 'Please provide a reason for rejecting this request.' });
    }

    await client.query('BEGIN');
    const reqRes = await client.query(`SELECT * FROM employee_requests WHERE id = $1 FOR UPDATE`, [id]);
    const targetReq = reqRes.rows[0];
    if (!targetReq) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    if (targetReq.status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Request ${targetReq.request_number} is already ${targetReq.status}.`,
      });
    }

    const reviewerName = req.user?.username || req.user?.name || 'Admin';
    const reviewerRole = String(req.user?.role || 'admin').toLowerCase() === 'hr' ? 'hr' : 'admin';
    const reviewerId = req.user?.id || null;

    // Settlement on Approval (updates/replaces any old attendance details for the approved date(s))
    if (isApprove) {
      const details = targetReq.request_details || {};
      const startDate = String(details.start_date || details.date || '').slice(0, 10);
      const endDate = String(details.end_date || startDate).slice(0, 10);
      const workingDates = await getWorkingDates(startDate, endDate);
      const purposeText = details.purpose || targetReq.title || 'Approved Request';

      if (targetReq.request_type === 'leave') {
        const reasonLabel = `Absent Request (${targetReq.request_number}): ${purposeText}`;
        for (const dStr of workingDates) {
          await client.query(
            `INSERT INTO attendance (
              employee_id, attendance_date, attendance_status, absent_reason,
              login_time, logout_time, total_hours, late_minutes,
              validation_method, updated_at
            ) VALUES ($1, $2, 'Absent', $3, NULL, NULL, 0, 0, 'Leave Request', CURRENT_TIMESTAMP)
            ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
              attendance_status = 'Absent',
              absent_reason = EXCLUDED.absent_reason,
              login_time = NULL,
              logout_time = NULL,
              total_hours = 0,
              late_minutes = 0,
              checkin_status = NULL,
              checkout_status = NULL,
              validation_method = 'Leave Request',
              updated_at = CURRENT_TIMESTAMP`,
            [targetReq.employee_id, dStr, reasonLabel]
          );
        }
      } else if (targetReq.request_type === 'half_day') {
        const windowStr = `${format24To12Hour(details.unavailable_from_time)} - ${format24To12Hour(details.unavailable_to_time)}`;
        const reasonLabel = `Half-Day (${windowStr}) [${targetReq.request_number}]: ${purposeText}`;
        for (const dStr of workingDates) {
          const existingAtt = await client.query(
            `SELECT id, login_time FROM attendance WHERE employee_id = $1 AND attendance_date = $2`,
            [targetReq.employee_id, dStr]
          );
          if (existingAtt.rows[0]) {
            await client.query(
              `UPDATE attendance
               SET attendance_status = 'Half Day',
                   absent_reason = $1,
                   validation_method = 'Half-Day Request',
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = $2`,
              [reasonLabel, existingAtt.rows[0].id]
            );
          } else {
            await client.query(
              `INSERT INTO attendance (
                employee_id, attendance_date, attendance_status, absent_reason,
                validation_method, updated_at
              ) VALUES ($1, $2, 'Half Day', $3, 'Half-Day Request', CURRENT_TIMESTAMP)`,
              [targetReq.employee_id, dStr, reasonLabel]
            );
          }
        }
      } else if (targetReq.request_type === 'permission') {
        const permDate = startDate;
        const fromTime = String(details.from_time || '').slice(0, 5);
        const toTime = String(details.to_time || '').slice(0, 5);
        const fromM = parseTimeToMins(fromTime) ?? 0;
        const toM = parseTimeToMins(toTime) ?? 0;
        const durationMins = Math.max(1, toM - fromM);
        const reasonLabel = `Permission (${targetReq.request_number}): ${purposeText}`;

        const empMetaRes = await client.query(
          `SELECT e.name, d.name AS department_name
           FROM employees e
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE UPPER(e.employee_id) = UPPER($1)
           LIMIT 1`,
          [targetReq.employee_id]
        );
        const empName = empMetaRes.rows[0]?.name || targetReq.employee_name || targetReq.employee_id;
        const deptName = empMetaRes.rows[0]?.department_name || null;

        await client.query(
          `INSERT INTO employee_permissions (
            employee_id, employee_name, department_name, permission_date, from_time, to_time,
            duration_minutes, reason, status, created_by_admin_id, created_by_admin_name
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved', $9, $10)`,
          [
            targetReq.employee_id,
            empName,
            deptName,
            permDate,
            fromTime,
            toTime,
            durationMins,
            reasonLabel,
            reviewerId,
            reviewerName,
          ]
        );
      } else if (targetReq.request_type === 'cancel_request') {
        const parentId = details.parent_request_id;
        const parentNumber = details.parent_request_number;
        const parentType = details.parent_request_type;
        const cancelledDates = Array.isArray(details.cancelled_dates)
          ? details.cancelled_dates
          : [startDate].filter(Boolean);

        for (const dStr of cancelledDates) {
          if (parentType === 'leave' || parentType === 'half_day') {
            await client.query(
              `DELETE FROM attendance
               WHERE UPPER(employee_id) = UPPER($1)
                 AND attendance_date = $2
                 AND validation_method IN ('Leave Request', 'Half-Day Request')`,
              [targetReq.employee_id, dStr]
            );
          } else if (parentType === 'permission') {
            await client.query(
              `DELETE FROM employee_permissions
               WHERE UPPER(employee_id) = UPPER($1)
                 AND permission_date = $2
                 AND reason LIKE $3`,
              [targetReq.employee_id, dStr, `%${parentNumber}%`]
            );
          }
        }

        if (parentId) {
          const pRes = await client.query(`SELECT audit_logs FROM employee_requests WHERE id = $1`, [parentId]);
          const pLogs = Array.isArray(pRes.rows[0]?.audit_logs) ? [...pRes.rows[0].audit_logs] : [];
          pLogs.push({
            action: 'cancelled_by_admin',
            actor_name: reviewerName,
            actor_role: reviewerRole,
            timestamp: new Date().toISOString(),
            comments: `Cancelled via ${targetReq.request_number}${reviewNote ? `: ${reviewNote}` : ''}`,
          });
          await client.query(
            `UPDATE employee_requests
             SET status = 'cancelled', audit_logs = $1::jsonb, updated_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [JSON.stringify(pLogs), parentId]
          );
        }
      }
    }

    const logs = Array.isArray(targetReq.audit_logs) ? [...targetReq.audit_logs] : [];
    logs.push({
      action: isApprove ? `${reviewerRole}_approved` : `${reviewerRole}_rejected`,
      actor_name: reviewerName,
      actor_role: reviewerRole,
      timestamp: new Date().toISOString(),
      comments: reviewNote,
    });

    const updatedRes = await client.query(
      `UPDATE employee_requests
       SET status = $1,
           reviewed_by_id = $2,
           reviewed_by_name = $3,
           reviewed_by_role = $4,
           review_comments = $5,
           reviewed_at = CURRENT_TIMESTAMP,
           audit_logs = $6::jsonb,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING *`,
      [newStatus, reviewerId, reviewerName, reviewerRole, reviewNote || null, JSON.stringify(logs), id]
    );

    await client.query('COMMIT');
    const updatedReq = updatedRes.rows[0];

    // Send mobile in-app + FCM push notification to the employee
    const typeText =
      targetReq.request_type === 'leave'
        ? 'Absent / Leave'
        : targetReq.request_type === 'half_day'
          ? 'Half-Day'
          : targetReq.request_type === 'cancel_request'
            ? 'Cancel'
            : 'Permission';
    const notifTitle = isApprove
      ? `${typeText} Request Approved`
      : `${typeText} Request Rejected`;
    const notifBody = isApprove
      ? targetReq.request_type === 'cancel_request'
        ? `Your cancellation request (${targetReq.request_number}) was approved by ${reviewerName}. You can mark attendance normally.`
        : `Your ${typeText} request (${targetReq.request_number}) has been approved by ${reviewerName}.`
      : `Your ${typeText} request (${targetReq.request_number}) was rejected by ${reviewerName}. Reason: ${reviewNote}`;

    await createMobileNotification({
      employeeId: targetReq.employee_id,
      title: notifTitle,
      body: notifBody,
      type: 'request_status',
      data: {
        requestId: targetReq.id,
        requestNumber: targetReq.request_number,
        requestType: targetReq.request_type,
        status: newStatus,
      },
    });

    return res.json({
      success: true,
      message: `Request ${targetReq.request_number} ${newStatus}.`,
      request: updatedReq,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('reviewRequest error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update request.' });
  } finally {
    client.release();
  }
};

// POST /api/requests/bulk-delete (Admin & HR)
const deleteRequestsBulk = async (req, res) => {
  try {
    await ensureEmployeeRequestsTable();
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = rawIds.map((id) => parseInt(id, 10)).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid request IDs provided.' });
    }
    const delRes = await pool.query(
      `DELETE FROM employee_requests WHERE id = ANY($1::int[]) RETURNING id`,
      [ids]
    );
    return res.json({
      success: true,
      deletedCount: delRes.rowCount,
      message: `${delRes.rowCount} request record(s) deleted.`,
    });
  } catch (err) {
    console.error('deleteRequestsBulk error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete selected requests.' });
  }
};

module.exports = {
  submitRequest,
  getMyRequests,
  cancelMyRequest,
  requestCancelApproved,
  getPermissionQuota,
  getAllRequests,
  reviewRequest,
  deleteRequestsBulk,
};
