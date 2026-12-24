const pool = require('../config/database');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { computeEffectiveAttendanceAccess, computeEffectiveSelfieRequired } = require('../utils/attendanceAccessHelper');
const { getOfficeTimes, computeDayAttendanceCredit } = require('../utils/timeUtils');
const { checkEmployeeProfileCompleteness } = require('../utils/profileCompletenessHelper');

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
      monthHolidaysRes,
      monthAttRes,
      pinLockRes,
      unreadNotifRes,
      announcementsRes,
      faceRes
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
          `SELECT TO_CHAR(holiday_date, 'YYYY-MM-DD') AS holiday_date
           FROM holidays
           WHERE EXTRACT(YEAR FROM holiday_date) = $1
             AND EXTRACT(MONTH FROM holiday_date) = $2
             AND (is_enabled IS NULL OR is_enabled = true)`,
          [currentYear, currentMonth]
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT TO_CHAR(attendance_date, 'YYYY-MM-DD') AS attendance_date, attendance_status, total_working_hours, total_minutes, late_minutes, validation_method, login_time, logout_time, is_wfh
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
        .catch(() => ({ rows: [{ cnt: 0 }] })),
      pool
        .query(
          `SELECT id, title, message, category,
                  TO_CHAR(announcement_date, 'YYYY-MM-DD') AS announcement_date,
                  TO_CHAR(expires_at, 'YYYY-MM-DD') AS expires_at,
                  created_by_name, created_by_role, created_at
           FROM announcements
           WHERE is_active = TRUE
             AND announcement_date >= CURRENT_DATE
             AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)
           ORDER BY created_at DESC
           LIMIT 20`
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(`SELECT card_photo, photo_data FROM employee_face_profiles WHERE employee_id = $1 LIMIT 1`, [employeeId])
        .catch(() => ({ rows: [] }))
    ]);

    if (empRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const emp = { ...empRes.rows[0] };
    delete emp.password;
    emp.department = emp.department_name || null;
    if (!emp.profile_photo_url) {
      emp.profile_photo_url = emp.photo_url || emp.profile_photo || null;
    }

    const rows = monthAttRes.rows || [];
    const holidaySet = new Set((monthHolidaysRes.rows || []).map((h) => h.holiday_date));
    const recordByDate = new Map();
    let totalHours = 0;
    rows.forEach((r) => {
      if (r.attendance_date) {
        recordByDate.set(r.attendance_date, r);
      }
      if (r.total_working_hours) totalHours += Number(r.total_working_hours) || 0;
    });

    // Exact same monthly percentage & stats calculation as web employee portal (attendanceController.js)
    const maxDay = now.getDate();
    let eligibleDays = 0;
    let attendedDays = 0;
    let presentDays = 0;
    let lateDays = 0;
    let halfDays = 0;
    let absentDays = 0;

    const officeTimes = getOfficeTimes(settings);
    const expectedDayMinutes =
      officeTimes.endTime > officeTimes.startTime ? officeTimes.endTime - officeTimes.startTime : 540;

    for (let d = 1; d <= maxDay; d++) {
      const iterDate = new Date(currentYear, currentMonth - 1, d);
      if (iterDate.getDay() === 0) continue; // Skip Sundays
      const iterStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (holidaySet.has(iterStr)) continue; // Skip Holidays

      const record = recordByDate.get(iterStr);
      const status = record ? record.attendance_status : 'Not Mention';
      if (iterStr === today && (status === 'Not Mention' || !status)) {
        continue; // Today not counted until day ends
      }

      eligibleDays++;
      const st = String(status || '').toLowerCase();
      const valMethod = String(record?.validation_method || '').toLowerCase();
      if (valMethod === 'paid leave' || st === 'paid leave' || st === 'present' || st === 'work from home' || st === 'wfh') {
        presentDays += 1;
      } else if (st === 'late') {
        lateDays += 1;
      } else if (st === 'half day' || st === 'half_day') {
        halfDays += 1;
      } else {
        absentDays += 1;
      }
      attendedDays += computeDayAttendanceCredit(record, expectedDayMinutes, officeTimes.startTime);
    }

    const attendancePercentage = eligibleDays > 0 ? Math.min(100, Math.round((attendedDays / eligibleDays) * 100)) : 0;

    const lockRow = pinLockRes.rows[0];
    const isPinLocked = Boolean(lockRow?.locked_until && new Date(lockRow.locked_until) > new Date());

    const access = computeEffectiveAttendanceAccess(emp, settings);
    const selfie = computeEffectiveSelfieRequired(emp, settings);
    const checkInEnabled = access.canCheckIn;
    const checkOutEnabled = access.canCheckOut;

    const faceRow = faceRes?.rows?.[0] || {};
    const completeness = checkEmployeeProfileCompleteness(emp, {
      hasFacePhoto: Boolean(faceRow.card_photo || faceRow.photo_data),
    });
    emp.is_profile_incomplete = !completeness.isComplete;

    const payload = {
      serverToday: today,
      company_timezone: 'Asia/Kolkata',
      user: emp,
      is_profile_incomplete: !completeness.isComplete,
      today_attendance: todayAttRes.rows[0] || null,
      wfh_enabled: Boolean(wfhRes.rows[0]?.is_enabled),
      check_in_enabled: checkInEnabled,
      check_out_enabled: checkOutEnabled,
      checkin_checkout_allowed: access.checkinCheckoutAllowed,
      checkin_checkout_mode: access.mode,
      selfie_required: selfie.selfieRequired,
      selfie_mode: selfie.mode,
      freelancer_enabled: Boolean(emp.freelancer_enabled),
      settings,
      upcoming_holidays: holidaysRes.rows || [],
      announcements: announcementsRes.rows || [],
      this_month: {
        present: presentDays,
        late: lateDays,
        half_day: halfDays,
        absent: absentDays,
        eligible_days: eligibleDays,
        attended_days: attendedDays,
        attendance_percentage: attendancePercentage,
        total_hours: Number(totalHours.toFixed(2)),
        total_records: rows.length
      },
      unread_notification_count: unreadNotifRes.rows[0]?.cnt || 0,
      pin_lockout: {
        isBlocked: isPinLocked,
        failedAttempts: lockRow?.failed_attempts || 0,
        lockedUntil: lockRow?.locked_until || null
      }
    };

    return res.json({
      success: true,
      data: payload,
      ...payload
    });
  } catch (error) {
    console.error('getMobileDashboard error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load mobile dashboard.' });
  }
};

module.exports = { getMobileDashboard };
