/**
 * 3-state Attendance Check-In / Check-Out Access Helper
 * - 'disabled': explicitly turned OFF for this employee (blocked even if Global is ON)
 * - 'allowed':  explicitly turned ON for this employee (allowed even if Global is OFF)
 * - 'inherit':  follows Global Settings (workingHours.checkInEnabled / checkOutEnabled)
 */
function computeEffectiveAttendanceAccess(employeeRow, settings) {
  const globalCheckInEnabled = settings?.workingHours?.checkInEnabled !== false;
  const globalCheckOutEnabled = settings?.workingHours?.checkOutEnabled !== false;

  if (!employeeRow) {
    return {
      mode: 'inherit',
      canCheckIn: globalCheckInEnabled,
      canCheckOut: globalCheckOutEnabled,
      checkinCheckoutAllowed: globalCheckInEnabled || globalCheckOutEnabled,
      globalCheckInEnabled,
      globalCheckOutEnabled,
    };
  }

  const rawMode = String(employeeRow.checkin_checkout_mode || '').toLowerCase().trim();
  const mode = ['inherit', 'allowed', 'disabled'].includes(rawMode)
    ? rawMode
    : employeeRow.checkin_checkout_allowed === false
    ? 'disabled'
    : 'inherit';

  let canCheckIn = false;
  let canCheckOut = false;

  if (mode === 'disabled') {
    canCheckIn = false;
    canCheckOut = false;
  } else if (mode === 'allowed') {
    canCheckIn = true;
    canCheckOut = true;
  } else {
    canCheckIn = globalCheckInEnabled;
    canCheckOut = globalCheckOutEnabled;
  }

  return {
    mode,
    canCheckIn,
    canCheckOut,
    checkinCheckoutAllowed: canCheckIn || canCheckOut,
    globalCheckInEnabled,
    globalCheckOutEnabled,
  };
}

/**
 * Selfie Requirement Helper (for both Check-In and Check-Out)
 * - 'disabled': explicitly turned OFF for this employee
 * - 'allowed':  explicitly turned ON for this employee (even if Global is OFF)
 * - 'inherit':  follows Global Settings (workingHours.selfieEnabled)
 */
function computeEffectiveSelfieRequired(employeeRow, settings) {
  const globalSelfieEnabled = settings?.workingHours?.selfieEnabled !== false;

  if (!employeeRow) {
    return {
      mode: 'inherit',
      selfieRequired: globalSelfieEnabled,
      globalSelfieEnabled,
    };
  }

  const rawMode = String(employeeRow.selfie_mode || '').toLowerCase().trim();
  const mode = ['inherit', 'allowed', 'disabled'].includes(rawMode)
    ? rawMode
    : employeeRow.selfie_required === false
    ? 'disabled'
    : 'inherit';

  let selfieRequired = globalSelfieEnabled;
  if (mode === 'disabled') {
    selfieRequired = false;
  } else if (mode === 'allowed') {
    selfieRequired = true;
  }

  return {
    mode,
    selfieRequired,
    globalSelfieEnabled,
  };
}

async function getEmployeeAttendanceAccess(pool, employeeId, settings) {
  const res = await pool.query(
    `SELECT employee_id, checkin_checkout_allowed, checkin_checkout_mode,
            selfie_mode, selfie_required, freelancer_enabled, freelancer_start_date
     FROM employees
     WHERE employee_id = $1
     LIMIT 1`,
    [employeeId]
  );
  const row = res.rows[0] || null;
  const access = computeEffectiveAttendanceAccess(row, settings);
  const selfie = computeEffectiveSelfieRequired(row, settings);
  return {
    ...access,
    selfieMode: selfie.mode,
    selfieRequired: selfie.selfieRequired,
    globalSelfieEnabled: selfie.globalSelfieEnabled,
    freelancerEnabled: Boolean(row?.freelancer_enabled),
    freelancerStartDate: row?.freelancer_start_date || null,
  };
}

module.exports = {
  computeEffectiveAttendanceAccess,
  computeEffectiveSelfieRequired,
  getEmployeeAttendanceAccess,
};
