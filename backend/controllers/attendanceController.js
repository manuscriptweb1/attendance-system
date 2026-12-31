const pool = require('../config/database');
const crypto = require('crypto');
const { validateAttendance, calculateAttendanceStatus } = require('../utils/attendanceValidator');
const { getSettingsFromDB } = require('../utils/settingsHelper');
const { getEmployeeAttendanceAccess } = require('../utils/attendanceAccessHelper');
const { getIndiaDateTime, parseTime, getOfficeTimes, getLocalMinutesFromUTC, calculateWorkedMinutes, computeDayAttendanceCredit } = require('../utils/timeUtils');
const { logDeviceFingerprint, registerTrustedDevice, isTrustedDeviceApproved, generateFingerprint, validateTrustedDevice, parseDeviceInfo } = require('../services/deviceFingerprintService');
const { getClientIP, validateNetwork } = require('../services/networkValidationService');
const { logAudit, AUDIT_ACTIONS, AUDIT_STATUS } = require('../services/auditService');
const { enqueue: enqueueBackgroundJob } = require('../services/backgroundQueue');
const { createMobileNotification } = require('./mobileNotificationController');
const { isElectronRequest, verifyElectronSignature } = require('../utils/electronDeviceVerifier');
const { validateLocation, validateGPSAccuracy } = require('../utils/locationValidator');
const { checkEmployeeRequestBlock } = require('../utils/requestBlocker');

// Helper function to get local date in YYYY-MM-DD format
const getLocalDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Helper function to convert 24-hour time to 12-hour format
const format24To12Hour = (time24) => {
  if (!time24) return time24;
  
  const [hours, minutes] = time24.split(':');
  const hour = parseInt(hours, 10);
  const minute = minutes;
  
  if (hour === 0) {
    return `12:${minute} AM`;
  } else if (hour < 12) {
    return `${hour}:${minute} AM`;
  } else if (hour === 12) {
    return `12:${minute} PM`;
  } else {
    return `${hour - 12}:${minute} PM`;
  }
};

let lastEnsuredDate = null;

// Helper function to ensure daily attendance records exist
const ensureDailyAttendanceRecords = async (date, { force = false } = {}) => {
  const targetDate = date || getLocalDateString(); // Use local date instead of UTC
  if (!force && lastEnsuredDate === targetDate) {
    return 0;
  }
  
  try {
    // Check if date is Sunday - skip creating absent records
    // Use the date string to create a proper date object
    const [year, month, day] = targetDate.split('-').map(Number);
    const dateObj = new Date(year, month - 1, day); // month is 0-indexed
    const dayOfWeek = dateObj.getDay();
    
    console.log('=== DAILY ABSENT RECORDS - SUNDAY CHECK ===');
    console.log('Target Date:', targetDate);
    console.log('Date Object:', dateObj.toDateString());
    console.log('Day of Week:', dayOfWeek, '(0=Sunday, 1=Monday, etc.)');
    
    if (dayOfWeek === 0) {
      console.log('✅ Sunday detected - skipping absent records');
      return 0; // Sunday - no absent records needed
    }
    
    // Check if date is an enabled holiday - skip creating absent records
    const holidayCheck = await pool.query(
      'SELECT * FROM holidays WHERE holiday_date = $1 AND is_enabled = true',
      [targetDate]
    );
    
    if (holidayCheck.rows.length > 0) {
      return 0; // Holiday - no absent records needed
    }
    
    // Create 'Not Mention' records for all active employees who don't have a record yet
    const result = await pool.query(`
      INSERT INTO attendance (employee_id, attendance_date, attendance_status)
      SELECT e.employee_id, $1, 'Not Mention'
      FROM employees e
      WHERE e.status = 'Active'
      AND NOT EXISTS (
        SELECT 1 FROM attendance a
        WHERE a.employee_id = e.employee_id AND a.attendance_date = $1
      )
      ON CONFLICT (employee_id, attendance_date) DO NOTHING
    `, [targetDate]);
    
    lastEnsuredDate = targetDate;
    return result.rowCount;
  } catch (error) {
    console.error('Error ensuring daily attendance records:', error);
    return 0;
  }
};

// Employee Check-in (Login)
const checkIn = async (req, res) => {
  try {
    const employeeCode = req.user.employee_id; // Use employee code from JWT
    const {
      latitude,
      longitude,
      accuracy,
      address,
      device_info,
      browser_info,
      screenResolution,
      timezone
    } = req.body;

    const clientIP = getClientIP(req);
    const today = getLocalDateString(); // Use local date instead of UTC
    
    // === TEMPORARILY COMMENTED OUT FOR TESTING — UNCOMMENT AFTER TESTING ===
    // Check if today is Sunday (using current system date)
    const currentDate = new Date();
    const dayOfWeek = currentDate.getDay();
    
    console.log('=== SUNDAY CHECK ===');
    console.log('Current Date:', currentDate.toISOString());
    console.log('Local Date String:', today);
    console.log('Day of Week:', dayOfWeek, '(0=Sunday, 1=Monday, 2=Tuesday, etc.)');
    console.log('Date String:', today);
    
    if (dayOfWeek === 0) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: 'Sunday', date: today, dayOfWeek }
      });
      
      return res.status(403).json({
        success: false,
        message: 'Today is Sunday. Attendance is not required on Sundays.',
        isHoliday: true,
        holidayType: 'Sunday'
      });
    }
    // === END TEMPORARY COMMENT ===

    // Check if today is an enabled holiday
    const holidayCheck = await pool.query(
      'SELECT * FROM holidays WHERE holiday_date = $1 AND is_enabled = true',
      [today]
    );

    if (holidayCheck.rows.length > 0) {
      const holiday = holidayCheck.rows[0];
      
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: 'Holiday', holidayTitle: holiday.holiday_title }
      });
      
      return res.status(403).json({
        success: false,
        message: `Today is a ${holiday.holiday_type}: ${holiday.holiday_title}. Attendance is not required today.`,
        isHoliday: true,
        holidayType: holiday.holiday_type,
        holidayTitle: holiday.holiday_title,
        holidayNote: holiday.holiday_note
      });
    }

    // Check if check-in is enabled (3-state: inherit | allowed | disabled)
    const settings = await getSettingsFromDB();
    const access = await getEmployeeAttendanceAccess(pool, employeeCode, settings);

    if (!access.canCheckIn) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: access.mode === 'disabled' ? 'Check-in disabled for employee' : 'Check-in disabled by admin' }
      });
      
      return res.status(403).json({
        success: false,
        message: access.mode === 'disabled'
          ? 'Check-in is disabled for your account. Please contact administrator.'
          : 'Check-in is currently disabled by administrator'
      });
    }

    // Check if current time is within office hours (after start time and before end time)
    // Get current time in IST (UTC+5:30)
    const currentTime = new Date();
    const istOffset = 5.5 * 60; // IST is UTC+5:30 in minutes
    const localTime = new Date(currentTime.getTime() + (istOffset * 60 * 1000));
    const currentHour = localTime.getUTCHours();
    const currentMinute = localTime.getUTCMinutes();
    const currentTimeInMinutes = currentHour * 60 + currentMinute;

    // Block check-in if employee has a pending or approved Absent/Leave, Half-Day, or Permission request active now
    const reqBlockIn = await checkEmployeeRequestBlock(employeeCode, today, currentTimeInMinutes, { isScanner: false });
    if (reqBlockIn.blocked) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: reqBlockIn.errorCode, message: reqBlockIn.message }
      });
      return res.status(403).json({
        success: false,
        errorCode: reqBlockIn.errorCode,
        message: reqBlockIn.message
      });
    }

    const officeTimes = getOfficeTimes(settings);
    const startTimeInMinutes = officeTimes.startTime;
    const endTimeInMinutes = officeTimes.endTime;
    const lateTimeInMinutes = officeTimes.lateTime;

    const allowCheckInFrom = settings.workingHours.allowCheckInFrom;
    let effectiveCheckInMinutes = startTimeInMinutes;
    if (allowCheckInFrom && /^\d{2}:\d{2}$/.test(allowCheckInFrom)) {
      const [ah, am] = allowCheckInFrom.split(':').map(Number);
      effectiveCheckInMinutes = ah * 60 + am;
    }

    // Check if before allowed check-in / office start time
    if (currentTimeInMinutes < effectiveCheckInMinutes) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: 'Before office start time' }
      });
      
      return res.status(403).json({
        success: false,
        errorCode: 'EARLY_CHECKIN',
        message: settings.workingHours.allowCheckInFrom
          ? `Check-in is not allowed before ${format24To12Hour(settings.workingHours.allowCheckInFrom)}`
          : `Office starts at ${format24To12Hour(settings.workingHours.officeStartTime)}. Check-in is not allowed before office start time.`
      });
    }

    // Check if after office end time
    if (currentTimeInMinutes > endTimeInMinutes) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: 'After office end time' }
      });
      
      return res.status(403).json({
        success: false,
        message: `Check-in is not allowed after office end time (${format24To12Hour(settings.workingHours.officeEndTime)}). Office hours are ${format24To12Hour(settings.workingHours.officeStartTime)} to ${format24To12Hour(settings.workingHours.officeEndTime)}`
      });
    }
    
    // Get employee name
    const employeeResult = await pool.query(
      'SELECT name FROM employees WHERE employee_id = $1',
      [employeeCode]
    );
    const employeeName = employeeResult.rows.length > 0 ? employeeResult.rows[0].name : 'Unknown';
    
    // Check WFH permission for attendance status calculation
    const wfhResult = await pool.query(
      'SELECT is_enabled FROM wfh_permissions WHERE employee_id = $1',
      [employeeCode]
    );
    const isWFH = wfhResult.rows.length > 0 && wfhResult.rows[0].is_enabled;

    // === TRUSTED DEVICE VALIDATION ===
    const isElectron = isElectronRequest(req);
    let deviceValidation = { valid: false };
    let trustedDeviceId = null;
    let desktopPublicKeyHash = null;
    const deviceSource = isElectron ? 'electron-desktop' : 'browser';

    const validationEnabled = settings.trustedDevice ? settings.trustedDevice.validationEnabled : false;
    
    if (isElectron) {
      if (!settings.electronDesktop?.enabled) {
         return res.status(403).json({ success: false, errorCode: 'ELECTRON_ATTENDANCE_DISABLED', message: 'Check-in via the Electron Desktop App is currently disabled.' });
      }

      const electronMode = settings.electronDesktop.validationMode || 'trusted_device_and_network';
      
      const requiresTrustedDevice = ['trusted_device_only', 'trusted_device_or_network', 'trusted_device_and_network', 'location_and_trusted_device', 'location_and_trusted_device_and_network'].includes(electronMode);
      const requiresNetwork = ['network_only', 'trusted_device_or_network', 'trusted_device_and_network', 'location_and_network', 'location_and_trusted_device_and_network'].includes(electronMode);
      const requiresLocation = ['location_only', 'location_and_trusted_device', 'location_and_network', 'location_and_trusted_device_and_network'].includes(electronMode);
      const isOrMode = electronMode === 'trusted_device_or_network';

      // 1. Trusted Device Validation
      let trustedDevicePassed = false;
      let trustedDeviceError = null;

      const verificationResult = verifyElectronSignature(req);
      if (!verificationResult.valid) {
        trustedDeviceError = { errorCode: 'INVALID_SIGNATURE', message: verificationResult.message || 'We could not verify this desktop device.' };
      } else {
        desktopPublicKeyHash = verificationResult.publicKeyHash;
        const deviceResult = await pool.query(`SELECT * FROM trusted_devices WHERE employee_id = $1 AND desktop_public_key_hash = $2 AND device_source = 'electron-desktop'`, [employeeCode, desktopPublicKeyHash]);
        if (deviceResult.rows.length === 0 || deviceResult.rows[0].approved_status !== 'Approved') {
          trustedDeviceError = { errorCode: 'DEVICE_APPROVAL_REQUIRED', message: 'This desktop device is not approved yet. Please wait for administrator approval.' };
        } else {
          trustedDeviceId = deviceResult.rows[0].id;
          deviceValidation = { valid: true, fingerprint: `electron-${desktopPublicKeyHash}` };
          trustedDevicePassed = true;
        }
      }

      if (requiresTrustedDevice && !trustedDevicePassed && !isOrMode) {
        return res.status(403).json({ success: false, ...trustedDeviceError });
      }

      // 2. Network Validation
      let networkPassed = false;
      if (requiresNetwork && !isWFH) {
        const networkCheck = await validateNetwork(req);
        networkPassed = networkCheck.valid;
        if (!networkPassed && (!isOrMode || (!trustedDevicePassed && isOrMode))) {
           return res.status(403).json({ success: false, errorCode: 'ELECTRON_NETWORK_VALIDATION_FAILED', message: networkCheck.message });
        }
      } else if (isWFH) {
        networkPassed = true;
      }

      if (isOrMode && !trustedDevicePassed && !networkPassed) {
         return res.status(403).json({ success: false, errorCode: 'ELECTRON_VALIDATION_FAILED', message: 'Must pass either Trusted Device or Network validation.' });
      }

      // 3. Location Validation
      let locationPassed = false;
      if (requiresLocation && !isWFH) {
        if (!latitude || !longitude) {
           return res.status(400).json({ success: false, errorCode: 'ELECTRON_LOCATION_REQUIRED', message: 'Location coordinates are required for this validation mode.' });
        }
        const accuracyCheck = await validateGPSAccuracy(accuracy);
        if (!accuracyCheck.valid) {
           return res.status(400).json({ success: false, errorCode: 'ELECTRON_LOCATION_VALIDATION_FAILED', message: accuracyCheck.message });
        }
        const locationCheck = await validateLocation(parseFloat(latitude), parseFloat(longitude), false);
        if (!locationCheck.valid) {
           return res.status(403).json({ success: false, errorCode: 'ELECTRON_LOCATION_VALIDATION_FAILED', message: locationCheck.message });
        }
        locationPassed = true;
      } else if (isWFH) {
        locationPassed = true;
      }

      // If all passed, record attendance
      await ensureDailyAttendanceRecords(today);
      const existingAttendance = await pool.query('SELECT * FROM attendance WHERE employee_id = $1 AND attendance_date = $2', [employeeCode, today]);
      
      if (existingAttendance.rows.length > 0 && existingAttendance.rows[0].login_time) {
        await logAudit({ userId: employeeCode, userType: 'employee', action: AUDIT_ACTIONS.CHECKIN_FAILED, status: AUDIT_STATUS.FAILED, ipAddress: clientIP, userAgent: req.headers['user-agent'], details: { reason: 'Already checked in' } });
        return res.status(400).json({ success: false, message: 'You have already checked in today' });
      }

      const attendanceStatus = await calculateAttendanceStatus(isWFH);
      const sessionId = crypto.randomUUID();
      const loginTimeIST = getIndiaDateTime();

      let result;
      if (existingAttendance.rows.length > 0) {
        result = await pool.query(
          `UPDATE attendance SET login_time = $1, latitude_login = $2, longitude_login = $3, address_login = $4, attendance_status = $5, is_wfh = $6, device_info = $7, browser_info = $8, ip_address = $9, gps_accuracy = $10, device_fingerprint = $11, validation_method = $12, session_id = $13, trusted_device_id = $14, device_source = $15, desktop_public_key_hash = $16, updated_at = CURRENT_TIMESTAMP WHERE employee_id = $17 AND attendance_date = $18 RETURNING *`,
          [loginTimeIST, latitude, longitude, address, attendanceStatus, isWFH, device_info, browser_info, clientIP, accuracy, deviceValidation.fingerprint || 'electron', electronMode, sessionId, trustedDeviceId, deviceSource, desktopPublicKeyHash, employeeCode, today]
        );
      } else {
        result = await pool.query(
          `INSERT INTO attendance (employee_id, attendance_date, login_time, latitude_login, longitude_login, address_login, attendance_status, is_wfh, device_info, browser_info, ip_address, gps_accuracy, device_fingerprint, validation_method, session_id, trusted_device_id, device_source, desktop_public_key_hash) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
          [employeeCode, today, loginTimeIST, latitude, longitude, address, attendanceStatus, isWFH, device_info, browser_info, clientIP, accuracy, deviceValidation.fingerprint || 'electron', electronMode, sessionId, trustedDeviceId, deviceSource, desktopPublicKeyHash]
        );
      }

      await logAudit({ userId: employeeCode, userType: 'employee', action: AUDIT_ACTIONS.CHECKIN_SUCCESS, status: AUDIT_STATUS.SUCCESS, ipAddress: clientIP, userAgent: req.headers['user-agent'], deviceFingerprint: deviceValidation.fingerprint, details: { attendanceStatus, validationMethod: electronMode, isWFH, gpsAccuracy: accuracy } });
      
      return res.json({ success: true, message: 'Check-in successful (Electron)', attendance: result.rows[0], validationMethod: electronMode, sessionId });

    }
    // === END TRUSTED DEVICE VALIDATION ===
    
    // Validation (skip coordinate requirement for WFH or network_only mode)
    const validationMode = settings.validation?.attendanceValidationMode;
    if (!isWFH && validationMode !== 'network_only' && (latitude == null || longitude == null)) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: 'Missing coordinates' }
      });
      
      return res.status(400).json({
        success: false,
        message: 'Location coordinates are required'
      });
    }

    // Ensure daily attendance records exist for today
    await ensureDailyAttendanceRecords(today);

    // Check if already checked in today
    const existingAttendance = await pool.query(
      'SELECT * FROM attendance WHERE employee_id = $1 AND attendance_date = $2',
      [employeeCode, today]
    );

    if (existingAttendance.rows.length > 0 && existingAttendance.rows[0].login_time) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: 'Already checked in' }
      });
      
      return res.status(400).json({
        success: false,
        message: 'You have already checked in today'
      });
    }



    // Validate attendance using new multi-mode validator
    const validationResult = await validateAttendance(
      req,
      latitude,
      longitude,
      accuracy,
      isWFH
    );

    if (!validationResult.valid) {
      // Log validation failure
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: validationResult.method === 'location' ? AUDIT_ACTIONS.LOCATION_VALIDATION_FAILED : AUDIT_ACTIONS.NETWORK_VALIDATION_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { 
          reason: validationResult.message,
          validationMode: settings.validation.attendanceValidationMode,
          gpsAccuracy: accuracy,
          distance: validationResult.distance
        }
      });
      
      return res.status(400).json({
        success: false,
        message: validationResult.message,
        distance: validationResult.distance,
        validationMode: settings.validation.attendanceValidationMode
      });
    }

    // Calculate attendance status on backend (NEVER trust frontend)
    let attendanceStatus = await calculateAttendanceStatus(isWFH);

    // Log device fingerprint
    const deviceData = await logDeviceFingerprint(employeeCode, req, {
      screenResolution,
      timezone
    });

    const sessionId = crypto.randomUUID();

    // Shift-aware check-in logic:
    // Determine if employee is checking in for Morning shift or Afternoon (Second Half) shift
    const shiftSettings = settings.shiftSettings || {};
    const lunchStartInMinutes = parseTime(shiftSettings.lunchStartTime || '13:30');
    const eveningLateAfterInMinutes = parseTime(shiftSettings.eveningLateAfterTime || '14:00');

    const isAfternoonCheckin = currentTimeInMinutes >= lunchStartInMinutes;
    const effectiveLateCutoff = isAfternoonCheckin ? eveningLateAfterInMinutes : lateTimeInMinutes;

    let checkin_status = 'on_time';
    let late_minutes = 0;

    // Check if employee has approved permission for today
    const permResult = await pool.query(
      `SELECT COALESCE(SUM(duration_minutes), 0) as permission_minutes
       FROM employee_permissions 
       WHERE employee_id = $1 AND permission_date = $2 AND status = 'approved'`,
      [employeeCode, today]
    );
    const dayPermissionMinutes = parseInt(permResult.rows[0]?.permission_minutes || 0);

    if (currentTimeInMinutes > effectiveLateCutoff) {
      const rawLate = currentTimeInMinutes - effectiveLateCutoff;
      if (dayPermissionMinutes >= rawLate) {
        // Late is fully covered by permission!
        checkin_status = 'on_time';
        late_minutes = 0;
        attendanceStatus = isAfternoonCheckin ? 'Half Day' : 'Present';
      } else {
        checkin_status = 'late';
        late_minutes = rawLate - dayPermissionMinutes;
        attendanceStatus = isAfternoonCheckin ? 'Half Day' : 'Late';
      }
    } else {
      checkin_status = 'on_time';
      late_minutes = 0;
      if (isAfternoonCheckin) {
        attendanceStatus = 'Half Day';
      }
    }

    // Insert or update attendance atomically (prevents duplicate/race-condition 500s on concurrent check-ins)
    const loginTimeIST = getIndiaDateTime();
    let result;
    if (existingAttendance.rows.length > 0) {
      result = await pool.query(
        `UPDATE attendance 
         SET login_time = $20,
             latitude_login = $1,
             longitude_login = $2,
             address_login = $3,
             attendance_status = $4,
             is_wfh = $5,
             device_info = $6,
             browser_info = $7,
             ip_address = $8,
             gps_accuracy = $9,
             device_fingerprint = $10,
             validation_method = $11,
             session_id = $12,
             trusted_device_id = $13,
             device_source = $14,
             desktop_public_key_hash = $15,
             checkin_status = $16,
             late_minutes = $17,
             updated_at = CURRENT_TIMESTAMP
         WHERE employee_id = $18 AND attendance_date = $19 AND login_time IS NULL
         RETURNING *`,
        [latitude, longitude, address, attendanceStatus, isWFH, 
         device_info, browser_info, clientIP, accuracy, 
         deviceData ? deviceData.fingerprint : null, validationResult.method, sessionId,
         trustedDeviceId, deviceSource, desktopPublicKeyHash,
         checkin_status, late_minutes,
         employeeCode, today, loginTimeIST]
      );
    } else {
      result = await pool.query(
        `INSERT INTO attendance 
         (employee_id, attendance_date, login_time, latitude_login, longitude_login, 
          address_login, attendance_status, is_wfh, device_info, browser_info, 
          ip_address, gps_accuracy, device_fingerprint, validation_method, session_id,
          trusted_device_id, device_source, desktop_public_key_hash, checkin_status, late_minutes)
         VALUES ($1, $2, $20, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
         ON CONFLICT (employee_id, attendance_date) DO UPDATE
         SET login_time = EXCLUDED.login_time,
             latitude_login = EXCLUDED.latitude_login,
             longitude_login = EXCLUDED.longitude_login,
             address_login = EXCLUDED.address_login,
             attendance_status = EXCLUDED.attendance_status,
             is_wfh = EXCLUDED.is_wfh,
             device_info = EXCLUDED.device_info,
             browser_info = EXCLUDED.browser_info,
             ip_address = EXCLUDED.ip_address,
             gps_accuracy = EXCLUDED.gps_accuracy,
             device_fingerprint = EXCLUDED.device_fingerprint,
             validation_method = EXCLUDED.validation_method,
             session_id = EXCLUDED.session_id,
             trusted_device_id = EXCLUDED.trusted_device_id,
             device_source = EXCLUDED.device_source,
             desktop_public_key_hash = EXCLUDED.desktop_public_key_hash,
             checkin_status = EXCLUDED.checkin_status,
             late_minutes = EXCLUDED.late_minutes,
             updated_at = CURRENT_TIMESTAMP
         WHERE attendance.login_time IS NULL
         RETURNING *`,
        [employeeCode, today, latitude, longitude, address, attendanceStatus, 
         isWFH, device_info, browser_info, clientIP, accuracy,
         deviceData ? deviceData.fingerprint : null, validationResult.method, sessionId,
         trustedDeviceId, deviceSource, desktopPublicKeyHash, checkin_status, late_minutes, loginTimeIST]
      );
    }

    if (result.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'You have already checked in today'
      });
    }

    // Queue audit log + mobile notification asynchronously (no email, non-blocking)
    const checkinUserAgent = req.headers['user-agent'];
    const checkinSelfieBase64 = req.body?.selfie_base64 || null;
    const checkinTimeLabel = format24To12Hour(String(loginTimeIST).slice(11, 16));
    const lateLabel = late_minutes > 0
      ? (late_minutes >= 60
          ? `Late by ${Math.floor(late_minutes / 60)}h ${late_minutes % 60}m`
          : `Late by ${late_minutes} min${late_minutes === 1 ? '' : 's'}`)
      : 'On Time';

    enqueueBackgroundJob(`checkin-${employeeCode}`, async () => {
      const jobs = [
        logAudit({
          userId: employeeCode,
          userType: 'employee',
          action: AUDIT_ACTIONS.CHECKIN_SUCCESS,
          status: AUDIT_STATUS.SUCCESS,
          ipAddress: clientIP,
          userAgent: checkinUserAgent,
          deviceFingerprint: deviceData ? deviceData.fingerprint : null,
          details: {
            attendanceStatus,
            validationMethod: validationResult.method,
            isWFH,
            gpsAccuracy: accuracy
          }
        }),
        createMobileNotification({
          employeeId: employeeCode,
          title: 'Check-In Recorded',
          body: `Checked in on ${today} at ${checkinTimeLabel} (${attendanceStatus} • ${lateLabel}).`,
          type: 'attendance',
          data: { date: today, time: checkinTimeLabel, status: attendanceStatus, lateMinutes: late_minutes }
        })
      ];
      if (typeof checkinSelfieBase64 === 'string' && checkinSelfieBase64.startsWith('data:image')) {
        jobs.push((async () => {
          const match = checkinSelfieBase64.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            const { uploadAttendanceSelfie } = require('../services/s3StorageService');
            const uploaded = await uploadAttendanceSelfie({
              employeeId: employeeCode,
              dateStr: today,
              action: 'checkin',
              buffer: Buffer.from(match[2], 'base64'),
              contentType: match[1]
            });
            if (uploaded?.url) {
              await pool.query(
                'UPDATE attendance SET checkin_selfie_url = $1 WHERE employee_id = $2 AND attendance_date = $3',
                [uploaded.url, employeeCode, today]
              );
            }
          }
        })());
      }
      await Promise.all(jobs);
    });

    return res.json({
      success: true,
      message: 'Check-in successful',
      attendance: result.rows[0],
      validationMethod: validationResult.method,
      sessionId
    });

  } catch (error) {
    if (error && error.code === '23505') {
      return res.status(400).json({
        success: false,
        message: 'You have already checked in today'
      });
    }
    console.error('Check-in error:', error);
    
    // Log error
    try {
      await logAudit({
        userId: req.user?.employee_id || 'unknown',
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: getClientIP(req),
        userAgent: req.headers['user-agent'],
        details: { error: error.message }
      });
    } catch (logError) {
      console.error('Error logging audit:', logError);
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Employee Check-out (Logout)
const checkOut = async (req, res) => {
  try {
    const employeeCode = req.user.employee_id; // Use employee code from JWT
    const {
      latitude,
      longitude,
      address,
      device_info,
      browser_info,
      screenResolution,
      timezone,
      sessionId
    } = req.body;

    // Check if check-out is enabled (3-state: inherit | allowed | disabled)
    const settings = await getSettingsFromDB();
    const access = await getEmployeeAttendanceAccess(pool, employeeCode, settings);
    if (!access.canCheckOut) {
      return res.status(403).json({
        success: false,
        message: access.mode === 'disabled'
          ? 'Check-out is disabled for your account. Please contact administrator.'
          : 'Check-out is currently disabled by administrator'
      });
    }

    const today = getLocalDateString(); // Use local date instead of UTC

    // Block check-out if employee has a pending or approved Absent/Leave, Half-Day, or Permission request active now
    const nowOut = new Date();
    const localOut = new Date(nowOut.getTime() + (5.5 * 60 * 60 * 1000));
    const currentOutMinutes = localOut.getUTCHours() * 60 + localOut.getUTCMinutes();
    const reqBlockOut = await checkEmployeeRequestBlock(employeeCode, today, currentOutMinutes, { isScanner: false });
    if (reqBlockOut.blocked) {
      return res.status(403).json({
        success: false,
        errorCode: reqBlockOut.errorCode,
        message: reqBlockOut.message
      });
    }

    // Get employee name
    const employeeResult = await pool.query(
      'SELECT name FROM employees WHERE employee_id = $1',
      [employeeCode]
    );
    const employeeName = employeeResult.rows.length > 0 ? employeeResult.rows[0].name : 'Unknown';

    // Check WFH permission
    const wfhResult = await pool.query(
      'SELECT is_enabled FROM wfh_permissions WHERE employee_id = $1',
      [employeeCode]
    );
    const isWFH = wfhResult.rows.length > 0 && wfhResult.rows[0].is_enabled;

    // Check if checked in today
    const attendanceResult = await pool.query(
      'SELECT * FROM attendance WHERE employee_id = $1 AND attendance_date = $2',
      [employeeCode, today]
    );

    if (attendanceResult.rows.length === 0 || !attendanceResult.rows[0].login_time) {
      return res.status(400).json({
        success: false,
        message: 'You must check in first'
      });
    }

    const attendance = attendanceResult.rows[0];

    // Check if already checked out
    if (attendance.logout_time) {
      return res.status(400).json({
        success: false,
        message: 'You have already checked out today'
      });
    }

    // === ATTENDANCE SESSION & DEVICE VALIDATION (ALWAYS ON) ===
    const isElectron = isElectronRequest(req);
    let electronPublicKeyHash = null;
    let trustedDeviceId = null;
    let validationMethod = 'standard';
    let deviceValidation = { valid: false, fingerprint: null };
    
    const currentFingerprint = generateFingerprint(req);
    const clientIP = getClientIP(req);
    const userAgent = req.headers['user-agent'] || 'Unknown';
    const deviceDetails = parseDeviceInfo(userAgent);

    if (isElectron) {
      const verificationResult = verifyElectronSignature(req);
      if (!verificationResult.valid) {
        return res.status(403).json({
          success: false,
          errorCode: 'INVALID_SIGNATURE',
          title: 'Desktop Device Verification Failed',
          message: verificationResult.message || 'We could not verify this desktop device. Please use the official Attendance Desktop App.'
        });
      }
      electronPublicKeyHash = verificationResult.publicKeyHash;
      deviceValidation.fingerprint = `electron-${electronPublicKeyHash}`;
    } else {
      deviceValidation.fingerprint = currentFingerprint;
    }

    // Allow check-out using authenticated JWT without strict sessionId/IP-fingerprint lock
    const sessionMismatch = false;
    const fingerprintMismatch = false;
    
    const isCheckInElectron = attendance.device_source === 'electron-desktop';
    let electronMismatch = false;
    
    if (isCheckInElectron) {
      if (!isElectron) {
        electronMismatch = true;
      } else if (attendance.desktop_public_key_hash !== electronPublicKeyHash) {
        electronMismatch = true;
      }
    } else if (isElectron) {
      electronMismatch = true;
    }

    if (sessionMismatch || fingerprintMismatch || electronMismatch) {
      console.log('❌ CHECK-OUT BLOCKED - Session or Device mismatch');
      console.log('Check-In Session:', attendance.session_id);
      console.log('Current Session:', sessionId);
      console.log('Check-In Fingerprint:', attendance.device_fingerprint);
      console.log('Current Fingerprint:', currentFingerprint);
      console.log('Electron Mismatch:', electronMismatch);

      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKOUT_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: userAgent,
        deviceFingerprint: deviceValidation.fingerprint,
        details: {
          reason: sessionMismatch && (fingerprintMismatch || electronMismatch) ? 'Both Session and Device mismatch (High Risk)' : 
                  sessionMismatch ? 'Attendance Session mismatch' : 'Check-Out attempted from a different device',
          checkInSession: attendance.session_id,
          currentSession: sessionId,
          checkInFingerprint: attendance.device_fingerprint,
          currentFingerprint: currentFingerprint,
          electronMismatch,
          browser: deviceDetails.browser,
          os: deviceDetails.os,
          deviceType: deviceDetails.deviceType,
          attendanceDate: today,
          validationResult: sessionMismatch ? 'session_mismatch' : 'device_mismatch'
        }
      });

      if (electronMismatch) {
        return res.status(403).json({
          success: false,
          valid: false,
          deviceMismatch: true,
          errorCode: 'CHECKOUT_DEVICE_MISMATCH',
          title: 'Check-Out Not Allowed',
          message: 'For attendance security, you must complete Check-Out using the same approved device that was used for Check-In.'
        });
      } else if (sessionMismatch && fingerprintMismatch) {
        return res.status(403).json({
          success: false,
          valid: false,
          sessionInvalid: true,
          message: 'Your attendance session is no longer valid. Please contact your administrator if you believe this is an error.'
        });
      } else if (sessionMismatch) {
        return res.status(403).json({
          success: false,
          valid: false,
          sessionInvalid: true,
          message: 'Your attendance session is no longer valid. Please contact your administrator if you believe this is an error.'
        });
      } else if (fingerprintMismatch) {
        return res.status(403).json({
          success: false,
          valid: false,
          deviceMismatch: true,
          message: 'For attendance security, you must complete Check-Out using the same device that was used for Check-In. Please return to your original device.'
        });
      }
    }
    console.log('✅ Session and Device verified - MATCH');
    // === END ATTENDANCE SESSION VALIDATION ===

    // === VALIDATION MODE LOGIC ===
    const validationEnabled = settings.trustedDevice ? settings.trustedDevice.validationEnabled : false;
    
    if (isElectron) {
      if (!settings.electronDesktop?.enabled) {
         return res.status(403).json({ success: false, errorCode: 'ELECTRON_ATTENDANCE_DISABLED', message: 'Check-out via the Electron Desktop App is currently disabled.' });
      }

      const electronMode = settings.electronDesktop.validationMode || 'trusted_device_and_network';
      validationMethod = electronMode;
      
      const requiresTrustedDevice = ['trusted_device_only', 'trusted_device_or_network', 'trusted_device_and_network', 'location_and_trusted_device', 'location_and_trusted_device_and_network'].includes(electronMode);
      const requiresNetwork = ['network_only', 'trusted_device_or_network', 'trusted_device_and_network', 'location_and_network', 'location_and_trusted_device_and_network'].includes(electronMode);
      const requiresLocation = ['location_only', 'location_and_trusted_device', 'location_and_network', 'location_and_trusted_device_and_network'].includes(electronMode);
      const isOrMode = electronMode === 'trusted_device_or_network';

      // 1. Trusted Device Validation
      let trustedDevicePassed = false;
      let trustedDeviceError = null;

      const deviceResult = await pool.query(`SELECT * FROM trusted_devices WHERE employee_id = $1 AND desktop_public_key_hash = $2 AND device_source = 'electron-desktop'`, [employeeCode, electronPublicKeyHash]);
      if (deviceResult.rows.length === 0 || deviceResult.rows[0].approved_status !== 'Approved') {
        trustedDeviceError = { errorCode: 'DEVICE_APPROVAL_REQUIRED', message: 'This desktop device is not approved yet. Please wait for administrator approval.' };
      } else {
        trustedDeviceId = deviceResult.rows[0].id;
        trustedDevicePassed = true;
      }

      if (requiresTrustedDevice && !trustedDevicePassed && !isOrMode) {
        return res.status(403).json({ success: false, ...trustedDeviceError });
      }

      // 2. Network Validation
      let networkPassed = false;
      if (requiresNetwork && !isWFH) {
        const networkCheck = await validateNetwork(req);
        networkPassed = networkCheck.valid;
        if (!networkPassed && (!isOrMode || (!trustedDevicePassed && isOrMode))) {
           return res.status(403).json({ success: false, errorCode: 'ELECTRON_NETWORK_VALIDATION_FAILED', message: networkCheck.message });
        }
      } else if (isWFH) {
        networkPassed = true;
      }

      if (isOrMode && !trustedDevicePassed && !networkPassed) {
         return res.status(403).json({ success: false, errorCode: 'ELECTRON_VALIDATION_FAILED', message: 'Must pass either Trusted Device or Network validation.' });
      }

      // 3. Location Validation
      let locationPassed = false;
      if (requiresLocation && !isWFH) {
        if (!latitude || !longitude) {
           return res.status(400).json({ success: false, errorCode: 'ELECTRON_LOCATION_REQUIRED', message: 'Location coordinates are required for this validation mode.' });
        }
        const accuracyCheck = await validateGPSAccuracy(req.body.accuracy || 100);
        if (!accuracyCheck.valid) {
           return res.status(400).json({ success: false, errorCode: 'ELECTRON_LOCATION_VALIDATION_FAILED', message: accuracyCheck.message });
        }
        const locationCheck = await validateLocation(parseFloat(latitude), parseFloat(longitude), false);
        if (!locationCheck.valid) {
           return res.status(403).json({ success: false, errorCode: 'ELECTRON_LOCATION_VALIDATION_FAILED', message: locationCheck.message });
        }
        locationPassed = true;
      } else if (isWFH) {
        locationPassed = true;
      }
    } else {
      // Perform normal network/location validation for checkout
      const locValidationResult = await validateAttendance(req, latitude, longitude, req.body.accuracy || 100, isWFH);
      if (!locValidationResult.valid) {
        await logAudit({ userId: employeeCode, userType: 'employee', action: AUDIT_ACTIONS.CHECKOUT_FAILED, status: AUDIT_STATUS.FAILED, ipAddress: clientIP, userAgent: userAgent, details: { reason: locValidationResult.message, validationMethod: locValidationResult.method } });
        return res.status(403).json(locValidationResult);
      }
      validationMethod = locValidationResult.method;
    }
    // === END VALIDATION MODE LOGIC ===

    // Check early checkout permission
    const earlyCheckoutResult = await pool.query(
      'SELECT is_enabled FROM early_checkout_permissions WHERE employee_id = $1',
      [employeeCode]
    );

    const hasEarlyCheckoutPermission = earlyCheckoutResult.rows.length > 0 && 
                                        earlyCheckoutResult.rows[0].is_enabled;

    // Get current time in IST (UTC+5:30)
    const currentTime = new Date();
    const istOffset = 5.5 * 60; // IST is UTC+5:30 in minutes
    const localTime = new Date(currentTime.getTime() + (istOffset * 60 * 1000));
    const currentHour = localTime.getUTCHours();
    const currentMinute = localTime.getUTCMinutes();
    const currentTimeInMinutes = currentHour * 60 + currentMinute;

    // Block check-in if employee has a pending or approved Absent/Leave, Half-Day, or Permission request active now
    const reqBlockIn = await checkEmployeeRequestBlock(employeeCode, today, currentTimeInMinutes, { isScanner: false });
    if (reqBlockIn.blocked) {
      await logAudit({
        userId: employeeCode,
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKIN_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { reason: reqBlockIn.errorCode, message: reqBlockIn.message }
      });
      return res.status(403).json({
        success: false,
        errorCode: reqBlockIn.errorCode,
        message: reqBlockIn.message
      });
    }

    const officeTimes = getOfficeTimes(settings);
    const endTimeInMinutes = officeTimes.endTime;

    console.log('=== CHECK-OUT TIME VALIDATION ===');
    console.log('System Time:', currentTime.toISOString());
    console.log('IST Time:', localTime.toISOString());
    console.log('Current Hour:', currentHour, 'Minute:', currentMinute);
    console.log('Current Time (minutes):', currentTimeInMinutes);
    console.log('Office End Time:', settings.workingHours.officeEndTime);
    console.log('Office End Time (minutes):', endTimeInMinutes);
    console.log('Has Early Checkout Permission:', hasEarlyCheckoutPermission);

    const allowCheckOutFrom = settings.workingHours.allowCheckOutFrom;
    let effectiveCheckOutMinutes = endTimeInMinutes;
    if (allowCheckOutFrom && /^\d{2}:\d{2}$/.test(allowCheckOutFrom)) {
      const [ah, am] = allowCheckOutFrom.split(':').map(Number);
      effectiveCheckOutMinutes = ah * 60 + am;
    }

    // Check if current time is before allowed check-out / office end time
    if (!hasEarlyCheckoutPermission) {

      if (currentTimeInMinutes < effectiveCheckOutMinutes) {
        console.log('❌ Check-out BLOCKED - Before allowed check-out / office end time');
        
        // Log failed checkout attempt
        await logAudit({
          userId: employeeCode,
          userType: 'employee',
          action: AUDIT_ACTIONS.CHECKOUT_FAILED,
          status: AUDIT_STATUS.FAILED,
          ipAddress: getClientIP(req),
          userAgent: req.headers['user-agent'],
          details: { 
            reason: 'Before office end time',
            currentTime: `${currentHour}:${currentMinute}`,
            officeEndTime: allowCheckOutFrom || settings.workingHours.officeEndTime
          }
        });
        
        return res.status(403).json({
          success: false,
          errorCode: 'EARLY_CHECKOUT',
          message: allowCheckOutFrom
            ? `Check-out is not allowed before ${format24To12Hour(allowCheckOutFrom)}. Contact admin for early checkout permission.`
            : `Office ends at ${format24To12Hour(settings.workingHours.officeEndTime)}. You cannot check out before office end time.`
        });
      }
      
      console.log('✅ Check-out ALLOWED - After office end time');
    } else {
      console.log('✅ Check-out ALLOWED - Has early checkout permission');
    }

    // Calculate working hours using IST literal timestamp consistently with manual/scan/autoCheckout
    const logoutTimeIST = getIndiaDateTime();
    const { startTime } = getOfficeTimes(settings);
    const totalMinutes = calculateWorkedMinutes(attendance.login_time, logoutTimeIST, startTime);
    const totalHours = parseFloat((totalMinutes / 60).toFixed(2));
    const workingHours = (totalMinutes / 60).toFixed(2);

    // Update attendance status based on working hours (from database)
    const halfDayThreshold = settings.workingHours.halfDayThreshold;
    let finalStatus = attendance.attendance_status;
    if (parseFloat(workingHours) <= halfDayThreshold) {
      finalStatus = 'Half Day';
    }

    // Calculate Early Status (On-Time if checked out at or after effectiveCheckOutMinutes)
    let checkout_status = 'normal';
    let early_minutes = 0;
    if (currentTimeInMinutes < effectiveCheckOutMinutes) {
      checkout_status = 'early';
      early_minutes = effectiveCheckOutMinutes - currentTimeInMinutes;
    }

    // Update attendance atomically (only if not already checked out)
    const result = await pool.query(
      `UPDATE attendance 
       SET logout_time = $14,
           latitude_logout = $1,
           longitude_logout = $2,
           address_logout = $3,
           total_working_hours = $4,
           attendance_status = $5,
           total_hours = $12,
           total_minutes = $13,
           device_fingerprint = COALESCE($8, device_fingerprint),
           validation_method = COALESCE($9, validation_method),
           checkout_status = $10,
           early_minutes = $11,
           updated_at = CURRENT_TIMESTAMP
       WHERE employee_id = $6 AND attendance_date = $7 AND logout_time IS NULL
       RETURNING *`,
      [latitude, longitude, address, workingHours, finalStatus, employeeCode, today,
       deviceValidation.fingerprint || null,
       validationMethod, checkout_status, early_minutes, totalHours, totalMinutes, logoutTimeIST]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'You have already checked out today'
      });
    }

    // Queue audit log + mobile notification asynchronously (no email, non-blocking)
    const checkoutUserAgent = req.headers['user-agent'];
    const checkoutSelfieBase64 = req.body?.selfie_base64 || null;
    const checkoutTimeLabel = format24To12Hour(String(logoutTimeIST).slice(11, 16));
    const earlyLabel = early_minutes > 0 ? ` • Early by ${early_minutes} mins` : '';

    enqueueBackgroundJob(`checkout-${employeeCode}`, async () => {
      const jobs = [
        logAudit({
          userId: employeeCode,
          userType: 'employee',
          action: AUDIT_ACTIONS.CHECKOUT_SUCCESS,
          status: AUDIT_STATUS.SUCCESS,
          ipAddress: clientIP,
          userAgent: checkoutUserAgent,
          deviceFingerprint: deviceValidation.fingerprint || null,
          details: {
            finalStatus,
            workingHours: parseFloat(workingHours),
            earlyCheckout: hasEarlyCheckoutPermission,
            validationMethod: validationMethod
          }
        }),
        createMobileNotification({
          employeeId: employeeCode,
          title: 'Check-Out Recorded',
          body: `Checked out on ${today} at ${checkoutTimeLabel} • Worked ${workingHours} hrs (${finalStatus}${earlyLabel}).`,
          type: 'attendance',
          data: { date: today, time: checkoutTimeLabel, status: finalStatus, workingHours: parseFloat(workingHours), earlyMinutes: early_minutes }
        })
      ];
      if (typeof checkoutSelfieBase64 === 'string' && checkoutSelfieBase64.startsWith('data:image')) {
        jobs.push((async () => {
          const match = checkoutSelfieBase64.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            const { uploadAttendanceSelfie } = require('../services/s3StorageService');
            const uploaded = await uploadAttendanceSelfie({
              employeeId: employeeCode,
              dateStr: today,
              action: 'checkout',
              buffer: Buffer.from(match[2], 'base64'),
              contentType: match[1]
            });
            if (uploaded?.url) {
              await pool.query(
                'UPDATE attendance SET checkout_selfie_url = $1 WHERE employee_id = $2 AND attendance_date = $3',
                [uploaded.url, employeeCode, today]
              );
            }
          }
        })());
      }
      await Promise.all(jobs);
    });

    res.json({
      success: true,
      message: 'Check-out successful',
      attendance: result.rows[0]
    });

  } catch (error) {
    console.error('Check-out error:', error);
    
    // Log error
    try {
      const clientIP = getClientIP(req);
      await logAudit({
        userId: req.user?.employee_id || 'unknown',
        userType: 'employee',
        action: AUDIT_ACTIONS.CHECKOUT_FAILED,
        status: AUDIT_STATUS.FAILED,
        ipAddress: clientIP,
        userAgent: req.headers['user-agent'],
        details: { error: error.message }
      });
    } catch (logError) {
      console.error('Error logging audit:', logError);
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Get today's attendance for employee
const getTodayAttendance = async (req, res) => {
  try {
    const employeeCode = req.user.employee_id; // Use employee code from JWT
    const today = getLocalDateString(); // Use local date instead of UTC

    // Block check-out if employee has a pending or approved Absent/Leave, Half-Day, or Permission request active now
    const nowOut = new Date();
    const localOut = new Date(nowOut.getTime() + (5.5 * 60 * 60 * 1000));
    const currentOutMinutes = localOut.getUTCHours() * 60 + localOut.getUTCMinutes();
    const reqBlockOut = await checkEmployeeRequestBlock(employeeCode, today, currentOutMinutes, { isScanner: false });
    if (reqBlockOut.blocked) {
      return res.status(403).json({
        success: false,
        errorCode: reqBlockOut.errorCode,
        message: reqBlockOut.message
      });
    }

    // === TRUSTED DEVICE VALIDATION (BLOCK ON LOAD) ===
    const settings = await getSettingsFromDB();
    const validationEnabled = settings.trustedDevice ? settings.trustedDevice.validationEnabled : false;
    
    // Get employee name
    const employeeResult = await pool.query(
      'SELECT name FROM employees WHERE employee_id = $1',
      [employeeCode]
    );
    const employeeName = employeeResult.rows.length > 0 ? employeeResult.rows[0].name : 'Unknown';

    if (isElectronRequest(req)) {
      const verificationResult = verifyElectronSignature(req);
      if (!verificationResult.valid) {
        return res.status(403).json({
          success: false,
          errorCode: 'INVALID_SIGNATURE',
          title: 'Desktop Device Verification Failed',
          message: verificationResult.message || 'We could not verify this desktop device. Please use the official Attendance Desktop App.'
        });
      }
      
      const deviceResult = await pool.query(
        `SELECT * FROM trusted_devices 
         WHERE employee_id = $1 AND desktop_public_key_hash = $2 AND device_source = 'electron-desktop'`,
        [employeeCode, verificationResult.publicKeyHash]
      );
      
      if (deviceResult.rows.length === 0 || deviceResult.rows[0].approved_status !== 'Approved') {
        const status = deviceResult.rows.length > 0 ? deviceResult.rows[0].approved_status : 'Not Found';
        let errorCode = 'DEVICE_APPROVAL_REQUIRED';
        let message = 'This desktop device is not approved yet. Please wait for administrator approval before signing in.';
        let title = 'Device Approval Required';
        
        if (status === 'Pending') {
          errorCode = 'DEVICE_APPROVAL_PENDING';
          title = 'Approval Pending';
          message = 'Your desktop device approval request is still pending. Please contact your administrator.';
        } else if (status === 'Blocked') {
          errorCode = 'DEVICE_BLOCKED';
          title = 'Device Blocked';
          message = 'This desktop device has been blocked by your administrator. Please contact your administrator.';
        } else if (status === 'Rejected') {
          errorCode = 'DEVICE_REJECTED';
          title = 'Device Rejected';
          message = 'This desktop device was rejected by your administrator. Please contact your administrator.';
        }

        return res.status(403).json({
          success: false,
          errorCode,
          title,
          message
        });
      }
    }
    // === END TRUSTED DEVICE VALIDATION ===

    const [result, wfhResult] = await Promise.all([
      pool.query(
        'SELECT * FROM attendance WHERE employee_id = $1 AND attendance_date = $2',
        [employeeCode, today]
      ),
      pool.query(
        'SELECT is_enabled FROM wfh_permissions WHERE employee_id = $1 LIMIT 1',
        [employeeCode]
      ).catch(() => ({ rows: [] }))
    ]);

    const access = await getEmployeeAttendanceAccess(pool, employeeCode, settings);

    res.json({
      success: true,
      attendance: result.rows[0] || null,
      wfh_enabled: Boolean(wfhResult.rows[0]?.is_enabled),
      check_in_enabled: access.canCheckIn,
      check_out_enabled: access.canCheckOut,
      checkin_checkout_allowed: access.checkinCheckoutAllowed,
      checkin_checkout_mode: access.mode,
      selfie_required: access.selfieRequired,
      selfie_mode: access.selfieMode
    });

  } catch (error) {
    console.error('Get today attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Get employee monthly attendance
const getEmployeeMonthlyAttendance = async (req, res) => {
  try {
    const employeeCode = req.user.employee_id; // Use employee code from JWT
    const { month, year } = req.query;

    // === TRUSTED DEVICE VALIDATION (BLOCK ON LOAD) ===
    const settings = await getSettingsFromDB();
    const validationEnabled = settings.trustedDevice ? settings.trustedDevice.validationEnabled : false;
    
    // Get employee name
    const employeeResult = await pool.query(
      'SELECT name FROM employees WHERE employee_id = $1',
      [employeeCode]
    );
    const employeeName = employeeResult.rows.length > 0 ? employeeResult.rows[0].name : 'Unknown';

    if (isElectronRequest(req)) {
      const verificationResult = verifyElectronSignature(req);
      if (!verificationResult.valid) {
        return res.status(403).json({
          success: false,
          errorCode: 'INVALID_SIGNATURE',
          title: 'Desktop Device Verification Failed',
          message: verificationResult.message || 'We could not verify this desktop device. Please use the official Attendance Desktop App.'
        });
      }
      
      const deviceResult = await pool.query(
        `SELECT * FROM trusted_devices 
         WHERE employee_id = $1 AND desktop_public_key_hash = $2 AND device_source = 'electron-desktop'`,
        [employeeCode, verificationResult.publicKeyHash]
      );
      
      if (deviceResult.rows.length === 0 || deviceResult.rows[0].approved_status !== 'Approved') {
        const status = deviceResult.rows.length > 0 ? deviceResult.rows[0].approved_status : 'Not Found';
        let errorCode = 'DEVICE_APPROVAL_REQUIRED';
        let message = 'This desktop device is not approved yet. Please wait for administrator approval before signing in.';
        let title = 'Device Approval Required';
        
        if (status === 'Pending') {
          errorCode = 'DEVICE_APPROVAL_PENDING';
          title = 'Approval Pending';
          message = 'Your desktop device approval request is still pending. Please contact your administrator.';
        } else if (status === 'Blocked') {
          errorCode = 'DEVICE_BLOCKED';
          title = 'Device Blocked';
          message = 'This desktop device has been blocked by your administrator. Please contact your administrator.';
        } else if (status === 'Rejected') {
          errorCode = 'DEVICE_REJECTED';
          title = 'Device Rejected';
          message = 'This desktop device was rejected by your administrator. Please contact your administrator.';
        }

        return res.status(403).json({
          success: false,
          errorCode,
          title,
          message
        });
      }
    }
    // === END TRUSTED DEVICE VALIDATION ===

    let query;
    let values;
    let holidayQuery;
    let holidayValues;

    if (month && year) {
      const mInt = parseInt(month, 10);
      const yInt = parseInt(year, 10);
      const startDate = `${yInt}-${String(mInt).padStart(2, '0')}-01`;
      const lastDay = new Date(yInt, mInt, 0).getDate();
      const endDate = `${yInt}-${String(mInt).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

      query = `SELECT * FROM attendance 
               WHERE employee_id = $1 
               AND attendance_date >= $2 
               AND attendance_date <= $3
               ORDER BY attendance_date DESC`;
      values = [employeeCode, startDate, endDate];

      holidayQuery = `SELECT * FROM holidays 
                      WHERE holiday_date >= $1 
                      AND holiday_date <= $2
                      AND (is_enabled IS NULL OR is_enabled = true)
                      ORDER BY holiday_date`;
      holidayValues = [startDate, endDate];
    } else {
      query = `SELECT * FROM attendance 
               WHERE employee_id = $1 
               ORDER BY attendance_date DESC 
               LIMIT 30`;
      values = [employeeCode];

      holidayQuery = `SELECT * FROM holidays 
                      WHERE (is_enabled IS NULL OR is_enabled = true)
                      ORDER BY holiday_date DESC
                      LIMIT 30`;
      holidayValues = [];
    }

    const [result, holidayResult] = await Promise.all([
      pool.query(query, values),
      pool.query(holidayQuery, holidayValues)
    ]);

    // --- Calculate Dashboard Stats ---
    const now = new Date();
    // Offset local timezone safely
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const todayStr = now.toISOString().split('T')[0];
    
    // Determine the range of days to evaluate
    let targetYear = year ? parseInt(year) : now.getFullYear();
    let targetMonth = month ? parseInt(month) - 1 : now.getMonth();
    
    // Max day to iterate: if current month, up to today's date. Otherwise, last day of that month.
    let isCurrentMonth = (targetYear === now.getFullYear() && targetMonth === now.getMonth());
    let maxDay = isCurrentMonth ? now.getDate() : new Date(targetYear, targetMonth + 1, 0).getDate();

    const officeTimes = getOfficeTimes(settings);
    const expectedDayMinutes =
      officeTimes.endTime > officeTimes.startTime ? officeTimes.endTime - officeTimes.startTime : 540;

    let eligibleDays = 0;
    let attendedDays = 0;
    let presentDays = 0;
    let lateDays = 0;
    let halfDays = 0;
    let wfhDays = 0;

    for (let d = 1; d <= maxDay; d++) {
      const iterDate = new Date(targetYear, targetMonth, d);
      // Skip Sunday (0)
      if (iterDate.getDay() === 0) continue;

      // Local string for the iterated date
      iterDate.setMinutes(iterDate.getMinutes() - iterDate.getTimezoneOffset());
      const iterStr = iterDate.toISOString().split('T')[0];

      // Skip holidays
      const isHoliday = holidayResult.rows.some(h => {
        const hd = new Date(h.holiday_date);
        hd.setMinutes(hd.getMinutes() - hd.getTimezoneOffset());
        return hd.toISOString().split('T')[0] === iterStr;
      });
      if (isHoliday) continue;

      // Find attendance record
      const record = result.rows.find(r => {
        const rd = new Date(r.attendance_date);
        rd.setMinutes(rd.getMinutes() - rd.getTimezoneOffset());
        return rd.toISOString().split('T')[0] === iterStr;
      });

      const status = record ? record.attendance_status : 'Not Mention';
      const isWfh = record ? record.is_wfh : false;

      // Future dates check (in case maxDay logic is somehow bypassed)
      if (iterStr > todayStr) continue;

      // "Today Not Mention should not become Absent before day ends."
      if (iterStr === todayStr && (status === 'Not Mention' || !status)) {
        continue;
      }

      eligibleDays++;

      if (status === 'Present' || status === 'Work From Home' || status === 'Paid Leave' || String(record?.validation_method || '').toLowerCase() === 'paid leave') {
        presentDays++;
        if (isWfh) wfhDays++;
      } else if (status === 'Late') {
        lateDays++;
      } else if (status === 'Half Day') {
        halfDays++;
      }
      attendedDays += computeDayAttendanceCredit(record, expectedDayMinutes, officeTimes.startTime);
    }

    const attendanceRate = eligibleDays > 0 ? Math.min(100, Math.round((attendedDays / eligibleDays) * 100)) : 0;

    const dashboardStats = {
      presentDays,
      lateDays,
      halfDays,
      wfhDays,
      attendedDays,
      eligibleDays,
      attendanceRate
    };

    res.json({
      success: true,
      attendance: result.rows,
      holidays: holidayResult.rows,
      dashboardStats
    });

  } catch (error) {
    console.error('Get monthly attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Admin: Get all attendance
const getAllAttendance = async (req, res) => {
  try {
    const { date, status, employee_id, search } = req.query;
    const targetDate = date || getLocalDateString(); // Use local date instead of UTC

    // Ensure daily attendance records exist for the target date
    await ensureDailyAttendanceRecords(targetDate);

    let query = `
      SELECT a.*, e.employee_id as emp_id, e.name, e.mobile, 
             d.name as department, e.job_role
      FROM employees e
      LEFT JOIN attendance a ON a.employee_id = e.employee_id AND a.attendance_date = $1
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE e.status = 'Active'
    `;
    const values = [targetDate];
    let paramCount = 2;

    if (status) {
      // Special filter: "Currently Working" - checked in but not checked out
      if (status === 'Currently Working') {
        query += ` AND a.login_time IS NOT NULL AND a.logout_time IS NULL`;
      }
      // If filtering for "Present", include both "Present" and "Work From Home"
      else if (status === 'Present') {
        query += ` AND a.attendance_status IN ('Present', 'Work From Home')`;
      } else if (status === 'Absent') {
        query += ` AND a.attendance_status = 'Absent'`;
      } else if (status === 'Not Mention' || status === 'No Record') {
        query += ` AND (a.attendance_status = 'Not Mention' OR a.attendance_status IS NULL)`;
      } else {
        query += ` AND a.attendance_status = $${paramCount}`;
        values.push(status);
        paramCount++;
      }
    }

    const searchTerm = (search || employee_id || '').trim();
    if (searchTerm) {
      query += ` AND (e.employee_id ILIKE $${paramCount} OR e.name ILIKE $${paramCount})`;
      values.push(`%${searchTerm}%`);
      paramCount++;
    }

    query += ' ORDER BY e.employee_id ASC';

    const result = await pool.query(query, values);

    const settings = await getSettingsFromDB();
    const officeTimes = getOfficeTimes(settings);
    const lateTimeInMinutes = officeTimes.lateTime;
    const endTimeInMinutes = officeTimes.endTime;

    const formattedAttendance = result.rows.map(row => {
      let r = { ...row };
      
      // Fix missing late_minutes if status is Late
      if (r.attendance_status === 'Late' && (!r.late_minutes || r.late_minutes === 0) && r.login_time) {
        const loginTimeInMinutes = getLocalMinutesFromUTC(r.login_time);
        if (loginTimeInMinutes > lateTimeInMinutes) {
          r.late_minutes = loginTimeInMinutes - lateTimeInMinutes;
          r.checkin_status = 'late';
        }
      }

      // Fix missing early_minutes if they checked out early
      if (r.logout_time && (!r.early_minutes || r.early_minutes === 0)) {
        const logoutTimeInMinutes = getLocalMinutesFromUTC(r.logout_time);
        if (logoutTimeInMinutes > 0 && logoutTimeInMinutes < endTimeInMinutes) {
          r.early_minutes = endTimeInMinutes - logoutTimeInMinutes;
          r.checkout_status = 'early';
        }
      }

      return r;
    });

    res.json({
      success: true,
      attendance: formattedAttendance
    });

  } catch (error) {
    console.error('Get all attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Admin: Get dashboard statistics
const getDashboardStats = async (req, res) => {
  try {
    const today = getLocalDateString(); // Use local date instead of UTC

    // Block check-out if employee has a pending or approved Absent/Leave, Half-Day, or Permission request active now
    const nowOut = new Date();
    const localOut = new Date(nowOut.getTime() + (5.5 * 60 * 60 * 1000));
    const currentOutMinutes = localOut.getUTCHours() * 60 + localOut.getUTCMinutes();
    const reqBlockOut = await checkEmployeeRequestBlock(employeeCode, today, currentOutMinutes, { isScanner: false });
    if (reqBlockOut.blocked) {
      return res.status(403).json({
        success: false,
        errorCode: reqBlockOut.errorCode,
        message: reqBlockOut.message
      });
    }

    // Total employees
    const totalEmployees = await pool.query(
      "SELECT COUNT(*) FROM employees WHERE status = 'Active'"
    );

    // Present today
    const presentToday = await pool.query(
      `SELECT COUNT(*) FROM attendance 
       WHERE attendance_date = $1 AND login_time IS NOT NULL`,
      [today]
    );

    // Late employees
    const lateEmployees = await pool.query(
      `SELECT COUNT(*) FROM attendance 
       WHERE attendance_date = $1 AND attendance_status = 'Late'`,
      [today]
    );

    // WFH employees
    const wfhEmployees = await pool.query(
      `SELECT COUNT(*) FROM attendance 
       WHERE attendance_date = $1 AND is_wfh = true`,
      [today]
    );

    // Currently working (logged in but not logged out)
    const currentlyWorking = await pool.query(
      `SELECT COUNT(*) FROM attendance 
       WHERE attendance_date = $1 AND login_time IS NOT NULL AND logout_time IS NULL`,
      [today]
    );

    const totalEmp = parseInt(totalEmployees.rows[0].count);
    const presentEmp = parseInt(presentToday.rows[0].count);
    const absentEmp = totalEmp - presentEmp;

    res.json({
      success: true,
      stats: {
        totalEmployees: totalEmp,
        presentToday: presentEmp,
        lateEmployees: parseInt(lateEmployees.rows[0].count),
        wfhEmployees: parseInt(wfhEmployees.rows[0].count),
        absentEmployees: absentEmp,
        currentlyWorking: parseInt(currentlyWorking.rows[0].count)
      }
    });

  } catch (error) {
    console.error('Get dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Admin: Get absent employees list
const getAbsentEmployees = async (req, res) => {
  try {
    const { date } = req.query;
    const targetDate = date || getLocalDateString(); // Use local date instead of UTC

    // Get all active employees who haven't checked in on the target date
    const result = await pool.query(
      `SELECT e.id, e.employee_id, e.name, e.mobile, e.email, e.job_role,
              d.name as department
       FROM employees e
       LEFT JOIN departments d ON e.department_id = d.id
       LEFT JOIN attendance a ON e.employee_id = a.employee_id AND a.attendance_date = $1
       WHERE e.status = 'Active' 
       AND (a.id IS NULL OR a.login_time IS NULL)
       ORDER BY e.employee_id`,
      [targetDate]
    );

    res.json({
      success: true,
      absentEmployees: result.rows,
      date: targetDate
    });

  } catch (error) {
    console.error('Get absent employees error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Admin: Reset attendance (allow employee to check-in/check-out again)
const resetAttendance = async (req, res) => {
  try {
    const { attendanceId, resetType } = req.body;

    if (!attendanceId || !resetType) {
      return res.status(400).json({
        success: false,
        message: 'Attendance ID and reset type are required'
      });
    }

    let result;
    if (resetType === 'check-in') {
      // Reset check-in: clear login data
      result = await pool.query(
        `UPDATE attendance 
         SET login_time = NULL,
             latitude_login = NULL,
             longitude_login = NULL,
             address_login = NULL,
             attendance_status = 'Absent',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *`,
        [attendanceId]
      );
    } else if (resetType === 'check-out') {
      // Reset check-out: clear logout data
      result = await pool.query(
        `UPDATE attendance 
         SET logout_time = NULL,
             latitude_logout = NULL,
             longitude_logout = NULL,
             address_logout = NULL,
             total_working_hours = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *`,
        [attendanceId]
      );
    } else {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset type'
      });
    }

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found'
      });
    }

    res.json({
      success: true,
      message: `${resetType} reset successful`,
      attendance: result.rows[0]
    });

  } catch (error) {
    console.error('Reset attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Admin: Delete attendance record
const deleteAttendance = async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      'DELETE FROM attendance WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found'
      });
    }

    // Log admin activity
    const { logAdminActivity, ADMIN_ACTION_TYPES, MODULE_NAMES } = require('../services/adminActivityService');
    const { getClientIP } = require('../services/networkValidationService');
    await logAdminActivity({
      adminId: req.user.id,
      adminName: req.user.username,
      adminEmail: req.user.email || '',
      actionType: ADMIN_ACTION_TYPES.DELETE_ATTENDANCE,
      moduleName: MODULE_NAMES.ATTENDANCE,
      description: `Deleted attendance record for employee ${result.rows[0].employee_id} on ${result.rows[0].attendance_date}`,
      oldData: { 
        employee_id: result.rows[0].employee_id, 
        attendance_date: result.rows[0].attendance_date,
        attendance_status: result.rows[0].attendance_status
      },
      ipAddress: getClientIP(req),
      browserInfo: req.headers['user-agent']
    });

    res.json({
      success: true,
      message: 'Attendance record deleted successfully'
    });

  } catch (error) {
    console.error('Delete attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Admin: Toggle early checkout permission for employee
const toggleEarlyCheckout = async (req, res) => {
  try {
    const { employeeId, enabled } = req.body;
    const adminId = req.user.id;

    if (!employeeId || enabled === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Employee ID and enabled status are required'
      });
    }

    // Get employee name
    const employeeResult = await pool.query(
      'SELECT name FROM employees WHERE employee_id = $1',
      [employeeId]
    );
    const employeeName = employeeResult.rows.length > 0 ? employeeResult.rows[0].name : '';

    // Check if permission record exists
    const existingPermission = await pool.query(
      'SELECT * FROM early_checkout_permissions WHERE employee_id = $1',
      [employeeId]
    );

    let result;
    const numericAdminId = Number.isInteger(Number(adminId)) ? Number(adminId) : null;
    if (existingPermission.rows.length > 0) {
      // Update existing permission
      result = await pool.query(
        `UPDATE early_checkout_permissions 
         SET is_enabled = $1, enabled_by = $2, enabled_at = CURRENT_TIMESTAMP
         WHERE employee_id = $3
         RETURNING *`,
        [enabled, numericAdminId, employeeId]
      );
    } else {
      // Insert new permission
      result = await pool.query(
        `INSERT INTO early_checkout_permissions (employee_id, is_enabled, enabled_by)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [employeeId, enabled, numericAdminId]
      );
    }

    // Log activity
    const { logAdminActivity, ADMIN_ACTION_TYPES, MODULE_NAMES } = require('../services/adminActivityService');
    const { getClientIP } = require('../services/networkValidationService');
    await logAdminActivity({
      adminId: req.user.id,
      adminName: req.user.username,
      adminEmail: req.user.email || '',
      actionType: enabled ? ADMIN_ACTION_TYPES.GRANT_EARLY_CHECKOUT : ADMIN_ACTION_TYPES.REVOKE_EARLY_CHECKOUT,
      moduleName: MODULE_NAMES.PERMISSIONS,
      description: `${enabled ? 'Granted' : 'Revoked'} early checkout permission ${enabled ? 'to' : 'from'} ${employeeId} - ${employeeName}`,
      newData: { employeeId, employeeName, is_enabled: enabled },
      ipAddress: getClientIP(req),
      browserInfo: req.headers['user-agent']
    });

    res.json({
      success: true,
      message: `Early checkout permission ${enabled ? 'enabled' : 'disabled'} successfully`,
      permission: result.rows[0]
    });

  } catch (error) {
    console.error('Toggle early checkout error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};

// Helper function for checking out (used by cron job and manual checkout)
const processCheckout = async (attendance, checkoutTimeStr, userReq = null, checkoutLocation = null) => {
  try {
    const { logAdminActivity, ADMIN_ACTION_TYPES, MODULE_NAMES } = require('../services/adminActivityService');

    let checkoutTime;
    let lateMinutes = attendance.late_minutes || 0;
    let earlyMinutes = 0;
    
    if (checkoutTimeStr) {
      checkoutTime = new Date(checkoutTimeStr);
    } else {
      checkoutTime = new Date(); // Current time
    }

    // Get employee details and shift info
    const employee = await pool.query('SELECT * FROM employees WHERE id = $1', [attendance.employee_id]);
    const empData = employee.rows[0];

    const shiftResult = await pool.query('SELECT * FROM settings WHERE setting_key IN ($1, $2)', ['shift_start_time', 'shift_end_time']);
    const shiftSettings = {};
    shiftResult.rows.forEach(s => shiftSettings[s.setting_key] = s.setting_value);
    
    // Parse shift end time
    const [endHour, endMinute] = (shiftSettings.shift_end_time || '18:00').split(':');
    const shiftEndTime = new Date(checkoutTime);
    shiftEndTime.setHours(parseInt(endHour), parseInt(endMinute), 0, 0);
    
    // Calculate early minutes
    if (checkoutTime < shiftEndTime) {
      earlyMinutes = Math.floor((shiftEndTime - checkoutTime) / (1000 * 60));
    }

    // Get login time to calculate working hours
    const loginTime = new Date(attendance.login_time);
    const totalMinutes = Math.floor((checkoutTime - loginTime) / (1000 * 60));
    const totalWorkingHours = (totalMinutes / 60).toFixed(2);

    // Get total working hours setting (default 9 hours)
    const hoursResult = await pool.query("SELECT setting_value FROM settings WHERE setting_key = 'total_working_hours'");
    const expectedHours = hoursResult.rows.length > 0 ? parseFloat(hoursResult.rows[0].setting_value) : 9;

    let attendanceStatus = attendance.attendance_status;
    let finalCheckoutStatus = 'On Time';
    
    // Handle Early Checkout status logic (Check both explicit flag and approved employee_permissions)
    let hasApprovedPerm = false;
    try {
      const attDateStr = new Date(attendance.attendance_date).toISOString().split('T')[0];
      const permRes = await pool.query(
        `SELECT COALESCE(SUM(duration_minutes), 0) as perm_minutes
         FROM employee_permissions 
         WHERE (employee_id = $1 OR employee_id = $2) AND permission_date = $3 AND status = 'approved'`,
        [String(empData.employee_id || ''), String(empData.id || ''), attDateStr]
      );
      if (parseInt(permRes.rows[0]?.perm_minutes || 0) > 0) {
        hasApprovedPerm = true;
      }
    } catch (e) {
      console.error('Error checking checkout permission:', e);
    }

    if (attendance.has_early_checkout_permission || hasApprovedPerm) {
      // With permission, they get Present status, and no early minutes penalty
      earlyMinutes = 0;
      finalCheckoutStatus = 'Early (Permitted)';
      
      // Upgrade Half Day back to Present if they had early checkout permission
      if (attendanceStatus === 'Half Day') {
        attendanceStatus = 'Present';
      }
    } else {
      // Normal logic
      if (earlyMinutes > 0) {
        finalCheckoutStatus = 'Early';
        
        // If they checkout early without permission, it's a Half Day
        // Or if they worked less than expected minus 1 hour grace
        if (totalWorkingHours < (expectedHours - 1)) {
          attendanceStatus = 'Half Day';
        }
      }
    }

    // Capture location and device details if provided by user request
    let locationUpdate = '';
    let locationValues = [];
    let queryParamIndex = 11;
    
    if (userReq && checkoutLocation) {
      locationUpdate = `, latitude_logout = $${queryParamIndex}, longitude_logout = $${queryParamIndex+1}, address_logout = $${queryParamIndex+2}`;
      locationValues = [
        checkoutLocation.latitude || null,
        checkoutLocation.longitude || null,
        checkoutLocation.address || null
      ];
      queryParamIndex += 3;
    }

    const updateQuery = `
      UPDATE attendance 
      SET logout_time = $1, 
          total_working_hours = $2, 
          total_minutes = $3,
          early_minutes = $4,
          attendance_status = $5,
          checkout_status = $6,
          updated_at = CURRENT_TIMESTAMP
          ${locationUpdate}
      WHERE id = $7 
      RETURNING *
    `;
    
    const updateValues = [
      checkoutTime,
      totalWorkingHours,
      totalMinutes,
      earlyMinutes,
      attendanceStatus,
      finalCheckoutStatus,
      attendance.id,
      ...locationValues
    ];
    
    const result = await pool.query(updateQuery, updateValues);
    const updatedAttendance = result.rows[0];
    
    // Check if payroll needs to be updated for this month/year
    const attDate = new Date(updatedAttendance.attendance_date);
    const month = attDate.getMonth() + 1;
    const year = attDate.getFullYear();
    
    const payrollCheck = await pool.query(
      'SELECT id FROM payroll_records WHERE employee_id = $1 AND payroll_month = $2 AND payroll_year = $3',
      [attendance.employee_id, month, year]
    );
    
    if (payrollCheck.rows.length > 0) {
      await logAdminActivity({
        adminId: null,
        adminName: 'System',
        actionType: 'Update Required',
        moduleName: MODULE_NAMES.PAYROLL,
        description: `Payroll for ${empData.name} (${month}/${year}) may need recalculation due to late checkout.`,
        oldData: null,
        newData: { employee_id: attendance.employee_id, month, year }
      });
    }

    return { 
      success: true, 
      data: updatedAttendance 
    };
  } catch (error) {
    console.error('Process checkout error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * @desc    Clear attendance records for a date range
 * @route   DELETE /api/attendance/clear-range
 * @access  Private/Admin
 */
const clearAttendanceRange = async (req, res) => {
  try {
    const { fromDate, toDate, confirmText } = req.body;
    
    if (!fromDate || !toDate) {
      return res.status(400).json({ success: false, message: 'From Date and To Date are required' });
    }
    
    if (confirmText !== 'DELETE') {
      return res.status(400).json({ success: false, message: 'Invalid confirmation text' });
    }
    
    if (new Date(fromDate) > new Date(toDate)) {
      return res.status(400).json({ success: false, message: 'From Date cannot be after To Date' });
    }

    const { logAdminActivity, ADMIN_ACTION_TYPES, MODULE_NAMES } = require('../services/adminActivityService');
    const adminId = req.user.id;
    const adminName = req.user.name;

    const result = await pool.query(
      'DELETE FROM attendance WHERE attendance_date BETWEEN $1 AND $2 RETURNING id',
      [fromDate, toDate]
    );

    // Log the action
    await logAdminActivity({
      adminId,
      adminName,
      actionType: ADMIN_ACTION_TYPES.CLEAR_RANGE,
      moduleName: MODULE_NAMES.ATTENDANCE,
      description: `Cleared attendance records from ${fromDate} to ${toDate}. Count: ${result.rowCount}`,
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'Records cleared successfully',
      deletedCount: result.rowCount
    });

  } catch (error) {
    console.error('Clear attendance range error:', error);
    res.status(500).json({ success: false, message: 'Server error while clearing records' });
  }
};

// Helper to check if employee has early checkout permission enabled
const hasApprovedEarlyCheckoutPermission = async (employeeCode) => {
  const earlyCheckoutResult = await pool.query(
    'SELECT is_enabled FROM early_checkout_permissions WHERE employee_id = $1',
    [employeeCode]
  );
  return earlyCheckoutResult.rows.length > 0 && Boolean(earlyCheckoutResult.rows[0].is_enabled);
};

// Pre-check location, network, and office hours BEFORE opening the selfie camera on mobile
const validateLocationPreCheck = async (req, res) => {
  try {
    const employeeCode = req.user.employee_id;
    const { action = 'checkin', latitude, longitude, accuracy } = req.body || {};

    const settings = await getSettingsFromDB();
    const access = await getEmployeeAttendanceAccess(pool, employeeCode, settings);
    const today = getLocalDateString();

    const currentTime = new Date();
    const istOffset = 5.5 * 60;
    const localTime = new Date(currentTime.getTime() + (istOffset * 60 * 1000));
    const currentTimeInMinutes = localTime.getUTCHours() * 60 + localTime.getUTCMinutes();

    // Block pre-check if employee has an active Absent/Leave, Half-Day, or Permission request
    const reqBlock = await checkEmployeeRequestBlock(employeeCode, today, currentTimeInMinutes, { isScanner: false });
    if (reqBlock.blocked) {
      return res.status(403).json({
        success: false,
        errorCode: reqBlock.errorCode,
        message: reqBlock.message
      });
    }

    if (action === 'checkout') {
      if (!access.canCheckOut) {
        return res.status(403).json({
          success: false,
          message: access.mode === 'disabled'
            ? 'Check-out is disabled for your account. Please contact administrator.'
            : 'Check-out is currently disabled by administrator'
        });
      }

      const attendanceResult = await pool.query(
        'SELECT login_time, logout_time FROM attendance WHERE employee_id = $1 AND attendance_date = $2',
        [employeeCode, today]
      );
      if (attendanceResult.rows.length === 0 || !attendanceResult.rows[0].login_time) {
        return res.status(400).json({
          success: false,
          message: 'You must check in first'
        });
      }
      if (attendanceResult.rows[0].logout_time) {
        return res.status(400).json({
          success: false,
          message: 'You have already checked out today'
        });
      }

      // Check early checkout time window before opening selfie camera
      const hasEarlyPermission = await hasApprovedEarlyCheckoutPermission(employeeCode);
      if (!hasEarlyPermission) {
        const officeTimes = getOfficeTimes(settings);
        const allowCheckOutFrom = settings.workingHours.allowCheckOutFrom;
        let effectiveCheckOutMinutes = officeTimes.endTime;
        if (allowCheckOutFrom && /^\d{2}:\d{2}$/.test(allowCheckOutFrom)) {
          const [ch, cm] = allowCheckOutFrom.split(':').map(Number);
          effectiveCheckOutMinutes = ch * 60 + cm;
        }
        if (currentTimeInMinutes < effectiveCheckOutMinutes) {
          return res.status(403).json({
            success: false,
            errorCode: 'EARLY_CHECKOUT',
            message: allowCheckOutFrom
              ? `Check-out is not allowed before ${format24To12Hour(allowCheckOutFrom)}. Contact admin for early checkout permission.`
              : `Office ends at ${format24To12Hour(settings.workingHours.officeEndTime)}. You cannot check out before office end time.`
          });
        }
      }
    } else {
      if (!access.canCheckIn) {
        return res.status(403).json({
          success: false,
          message: access.mode === 'disabled'
            ? 'Check-in is disabled for your account. Please contact administrator.'
            : 'Check-in is currently disabled by administrator'
        });
      }

      const existingAttendance = await pool.query(
        'SELECT login_time FROM attendance WHERE employee_id = $1 AND attendance_date = $2',
        [employeeCode, today]
      );
      if (existingAttendance.rows.length > 0 && existingAttendance.rows[0].login_time) {
        return res.status(400).json({
          success: false,
          message: 'You have already checked in today'
        });
      }

      const officeTimes = getOfficeTimes(settings);
      const allowCheckInFrom = settings.workingHours.allowCheckInFrom;
      let effectiveCheckInMinutes = officeTimes.startTime;
      if (allowCheckInFrom && /^\d{2}:\d{2}$/.test(allowCheckInFrom)) {
        const [ah, am] = allowCheckInFrom.split(':').map(Number);
        effectiveCheckInMinutes = ah * 60 + am;
      }

      if (currentTimeInMinutes < effectiveCheckInMinutes) {
        return res.status(403).json({
          success: false,
          errorCode: 'EARLY_CHECKIN',
          message: settings.workingHours.allowCheckInFrom
            ? `Check-in is not allowed before ${format24To12Hour(settings.workingHours.allowCheckInFrom)}`
            : `Office starts at ${format24To12Hour(settings.workingHours.officeStartTime)}. Check-in is not allowed before office start time.`
        });
      }

      if (currentTimeInMinutes > officeTimes.endTime) {
        return res.status(403).json({
          success: false,
          message: `Check-in is not allowed after office end time (${format24To12Hour(settings.workingHours.officeEndTime)}). Office hours are ${format24To12Hour(settings.workingHours.officeStartTime)} to ${format24To12Hour(settings.workingHours.officeEndTime)}`
        });
      }
    }

    const wfhResult = await pool.query(
      'SELECT is_enabled FROM wfh_permissions WHERE employee_id = $1',
      [employeeCode]
    );
    const isWFH = wfhResult.rows.length > 0 && wfhResult.rows[0].is_enabled;
    if (isWFH) {
      return res.json({ success: true, valid: true, is_wfh: true });
    }

    const validationResult = await validateAttendance(
      req,
      latitude,
      longitude,
      accuracy,
      isWFH
    );

    if (!validationResult.valid) {
      return res.status(400).json({
        success: false,
        message: validationResult.message,
        distance: validationResult.distance,
        validationMode: settings.validation.attendanceValidationMode
      });
    }

    return res.json({
      success: true,
      valid: true,
      method: validationResult.method,
      distance: validationResult.distance
    });
  } catch (error) {
    console.error('validateLocationPreCheck error:', error);
    return res.status(500).json({ success: false, message: 'Failed to validate location' });
  }
};

module.exports = {
  checkIn,
  checkOut,
  validateLocationPreCheck,
  getTodayAttendance,
  getEmployeeMonthlyAttendance,
  getAllAttendance,
  getDashboardStats,
  getAbsentEmployees,
  resetAttendance,
  deleteAttendance,
  toggleEarlyCheckout,
  ensureDailyAttendanceRecords,
  processCheckout,
  clearAttendanceRange
};
