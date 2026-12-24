const pool = require('../config/database');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { parseTime, getLocalTimeMinutes, formatTime12Hour } = require('../utils/timeUtils');
const { checkEmployeeRequestBlock } = require('../utils/requestBlocker');
const { createMobileNotification } = require('../controllers/mobileNotificationController');

function getISTDateParts(now = new Date()) {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const local = new Date(now.getTime() + istOffsetMs);
  const year = local.getUTCFullYear();
  const month = String(local.getUTCMonth() + 1).padStart(2, '0');
  const day = String(local.getUTCDate()).padStart(2, '0');
  return {
    ymd: `${year}-${month}-${day}`,
    dayOfWeek: local.getUTCDay(), // 0 = Sunday
  };
}

/**
 * Automatically check in active Freelancer employees at the configured Office Start Time.
 * Skips Sundays, enabled holidays, employees whose freelancer_start_date is in the future,
 * and employees with an active Leave/Half-Day/Permission blocker at office start time.
 */
async function autoCheckInFreelancers({ now = new Date(), force = false } = {}) {
  try {
    const { ymd: today, dayOfWeek } = getISTDateParts(now);

    // 1. Skip Sundays
    if (!force && dayOfWeek === 0) {
      return { success: true, checkedInCount: 0, message: 'Skipped: Sunday' };
    }

    // 2. Load office start time from settings
    const settings = await getSettingsFromDB();
    const rawStartTime = settings?.workingHours?.officeStartTime || '09:00';
    const startMins = parseTime(rawStartTime);
    const currentMins = getLocalTimeMinutes(now);

    if (!force && currentMins < startMins) {
      return {
        success: true,
        checkedInCount: 0,
        message: `Not office start time yet (Current: ${currentMins}m, Start: ${startMins}m)`,
      };
    }

    // 3. Skip enabled holidays
    const holidayRes = await pool.query(
      `SELECT id FROM holidays
       WHERE holiday_date = $1 AND (is_enabled IS NULL OR is_enabled = true)
       LIMIT 1`,
      [today]
    );
    if (!force && holidayRes.rows.length > 0) {
      return { success: true, checkedInCount: 0, message: `Skipped: Holiday (${today})` };
    }

    // 4. Query eligible freelancer employees (effective from freelancer_start_date)
    const empRes = await pool.query(
      `SELECT employee_id, name
       FROM employees
       WHERE status = 'Active'
         AND freelancer_enabled = TRUE
         AND (freelancer_start_date IS NULL OR freelancer_start_date <= $1)`,
      [today]
    ).catch((err) => {
      if (err && err.code === '42703') return { rows: [] }; // column not yet created
      throw err;
    });

    if (empRes.rows.length === 0) {
      return { success: true, checkedInCount: 0, message: 'No eligible freelancers for auto check-in' };
    }

    const hhmm = String(rawStartTime).trim().substring(0, 5).padStart(5, '0');
    const loginTimestamp = `${today}T${hhmm}:00`;
    let checkedInCount = 0;

    for (const emp of empRes.rows) {
      // Skip if already checked in today or marked Leave/Paid Leave
      const attRes = await pool.query(
        `SELECT id, login_time, attendance_status
         FROM attendance
         WHERE employee_id = $1 AND attendance_date = $2
         LIMIT 1`,
        [emp.employee_id, today]
      );
      const existing = attRes.rows[0];
      if (existing && existing.login_time) {
        continue;
      }
      if (existing && ['Leave', 'Paid Leave', 'Holiday'].includes(existing.attendance_status)) {
        continue;
      }

      // Respect active Absent / Half-Day / Permission requests at office start time
      const reqBlock = await checkEmployeeRequestBlock(emp.employee_id, today, startMins, { isScanner: false });
      if (reqBlock.blocked) {
        continue;
      }

      if (existing) {
        await pool.query(
          `UPDATE attendance
           SET login_time = $1,
               attendance_status = 'Present',
               checkin_status = 'on_time',
               late_minutes = 0,
               validation_method = 'freelancer_auto',
               is_wfh = FALSE
           WHERE id = $2`,
          [loginTimestamp, existing.id]
        );
      } else {
        await pool.query(
          `INSERT INTO attendance (
             employee_id, attendance_date, login_time,
             attendance_status, checkin_status, late_minutes,
             validation_method, is_wfh
           ) VALUES ($1, $2, $3, 'Present', 'on_time', 0, 'freelancer_auto', FALSE)`,
          [emp.employee_id, today, loginTimestamp]
        );
      }

      checkedInCount++;
      console.log(`✅ Freelancer auto check-in: ${emp.employee_id} (${emp.name}) at ${hhmm}`);

      await createMobileNotification({
        employeeId: emp.employee_id,
        title: 'Auto Check-In Recorded',
        message: `You have been automatically checked in for today at ${formatTime12Hour(hhmm)} (Freelancer mode).`,
        type: 'attendance',
      }).catch(() => {});
    }

    return { success: true, checkedInCount };
  } catch (error) {
    console.error('autoCheckInFreelancers error:', error);
    return { success: false, checkedInCount: 0, error: error.message };
  }
}

module.exports = { autoCheckInFreelancers };
