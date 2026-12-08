const pool = require('../config/database');
const { getSettingsFromDB } = require('../utils/settingsHelper');

function formatYMD(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * GET /api/mobile/dashboard
 * Single-trip aggregated dashboard for the Office Attendance Mobile App.
 */
const getMobileDashboard = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }

    const now = new Date();
    const today = formatYMD(now);
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const startOfMonth = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;

    const [
      settings,
      empRes,
      wfhRes,
      todayAttRes,
      holidaysRes,
      monthAttRes,
      pinLockRes,
      unreadNotifRes
    ] = await Promise.all([
      getSettingsFromDB().catch(() => ({})),
      pool.query(
        `SELECT e.*, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE e.employee_id = $1
         LIMIT 1`,
        [employeeId]
      ),
      pool
        .query(`SELECT is_enabled FROM wfh_permissions WHERE employee_id = $1 LIMIT 1`, [employeeId])
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT * FROM attendance WHERE employee_id = $1 AND attendance_date = $2 LIMIT 1`,
          [employeeId, today]
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT id, holiday_title AS name, TO_CHAR(holiday_date, 'YYYY-MM-DD') AS date, holiday_type AS type, holiday_note AS description
           FROM holidays
           WHERE holiday_date >= $1 AND (is_enabled IS NULL OR is_enabled = true)
           ORDER BY holiday_date ASC
           LIMIT 6`,
          [today]
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT attendance_date, attendance_status, total_working_hours, login_time, logout_time, is_wfh
           FROM attendance
           WHERE employee_id = $1 AND attendance_date >= $2 AND attendance_date <= $3
           ORDER BY attendance_date DESC`,
          [employeeId, startOfMonth, today]
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(`SELECT failed_attempts, locked_until FROM app_pin_lockouts WHERE employee_id = $1 LIMIT 1`, [employeeId])
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT COUNT(*)::int AS cnt FROM mobile_notifications WHERE employee_id = $1 AND is_read = FALSE`,
          [employeeId]
        )
        .catch(() => ({ rows: [{ cnt: 0 }] }))
    ]);

    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const emp = { ...empRes.rows[0] };
    delete emp.password;
    emp.department = emp.department_name || null;

    const rows = monthAttRes.rows || [];
    let presentDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    let totalHours = 0;
    rows.forEach((r) => {
      const st = String(r.attendance_status || '').toLowerCase();
      if (st === 'present' || st === 'late' || st === 'wfh') presentDays += 1;
      else if (st === 'half day' || st === 'half_day') halfDays += 1;
      else if (st === 'absent') absentDays += 1;
      if (r.total_working_hours) totalHours += Number(r.total_working_hours) || 0;
    });

    const lockRow = pinLockRes.rows[0];
    const isPinLocked = Boolean(lockRow?.locked_until && new Date(lockRow.locked_until) > new Date());

    const checkInEnabled = settings?.attendance?.checkInEnabled !== false;
    const checkOutEnabled = settings?.attendance?.checkOutEnabled !== false;

    return res.json({
      success: true,
      serverToday: today,
      companyTimezone: 'Asia/Kolkata',
      user: emp,
      todayAttendance: todayAttRes.rows[0] || null,
      wfhEnabled: Boolean(wfhRes.rows[0]?.is_enabled),
      checkInEnabled,
      checkOutEnabled,
      checkinCheckoutAllowed: true,
      settings,
      holidays: holidaysRes.rows || [],
      monthStats: {
        presentDays,
        halfDays,
        absentDays,
        totalWorkingHours: Number(totalHours.toFixed(2)),
        totalRecords: rows.length
      },
      paidLeaveBalance: Number(emp.paid_leave_balance ?? 0),
      paidLeaveType: 'yearly',
      unreadNotificationCount: unreadNotifRes.rows[0]?.cnt || 0,
      pinLockout: {
        isBlocked: isPinLocked,
        failedAttempts: lockRow?.failed_attempts || 0,
        lockedUntil: lockRow?.locked_until || null
      }
    });
  } catch (error) {
    console.error('getMobileDashboard error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load mobile dashboard.' });
  }
};

module.exports = { getMobileDashboard };
