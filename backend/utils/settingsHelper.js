const pool = require('../config/database');

// Cache settings in memory until Admin/HR updates settings (clearSettingsCache)
let cachedSettings = null;

// Get settings from database (with persistent in-memory caching)
async function getSettingsFromDB() {
  try {
    // Return cached settings if already loaded (invalidated only when Admin/HR updates settings)
    if (cachedSettings) {
      return cachedSettings;
    }

    // Fetch from database
    const result = await pool.query('SELECT * FROM settings ORDER BY id LIMIT 1');
    
    if (result.rows.length === 0) {
      throw new Error('Settings not found in database. Please run migration.');
    }

    const dbSettings = result.rows[0];
    
    // Format to match old settings.json structure for backward compatibility
    cachedSettings = {
      companyLocation: {
        name: dbSettings.company_name,
        address: dbSettings.company_address || '',
        phone: dbSettings.company_phone || '',
        latitude: parseFloat(dbSettings.latitude),
        longitude: parseFloat(dbSettings.longitude),
        allowedRadius: dbSettings.allowed_radius,
        gpsAccuracyThreshold: dbSettings.gps_accuracy_threshold
      },
      workingHours: {
        lateAfterTime: dbSettings.late_after_time ? dbSettings.late_after_time.substring(0, 5) : '09:30',
        halfDayThreshold: parseFloat(dbSettings.half_day_threshold),
        officeStartTime: dbSettings.office_start_time ? dbSettings.office_start_time.substring(0, 5) : '09:00',
        officeEndTime: dbSettings.office_end_time ? dbSettings.office_end_time.substring(0, 5) : '18:00',
        allowCheckInFrom: dbSettings.allow_checkin_from ? dbSettings.allow_checkin_from.substring(0, 5) : null,
        allowCheckOutFrom: dbSettings.allow_checkout_from ? dbSettings.allow_checkout_from.substring(0, 5) : null,
        checkInEnabled: dbSettings.check_in_enabled,
        checkOutEnabled: dbSettings.check_out_enabled,
        selfieEnabled: dbSettings.selfie_enabled !== false
      },
      shiftSettings: {
        morningShiftStartTime: dbSettings.morning_shift_start_time ? dbSettings.morning_shift_start_time.substring(0, 5) : '09:30',
        morningLateAfterTime: dbSettings.morning_late_after_time ? dbSettings.morning_late_after_time.substring(0, 5) : '09:45',
        morningShiftEndTime: dbSettings.morning_shift_end_time ? dbSettings.morning_shift_end_time.substring(0, 5) : '13:30',
        lunchStartTime: dbSettings.lunch_start_time ? dbSettings.lunch_start_time.substring(0, 5) : '13:30',
        lunchEndTime: dbSettings.lunch_end_time ? dbSettings.lunch_end_time.substring(0, 5) : '14:00',
        eveningShiftStartTime: dbSettings.evening_shift_start_time ? dbSettings.evening_shift_start_time.substring(0, 5) : '14:00',
        eveningLateAfterTime: dbSettings.evening_late_after_time ? dbSettings.evening_late_after_time.substring(0, 5) : '14:00',
        eveningShiftEndTime: dbSettings.evening_shift_end_time ? dbSettings.evening_shift_end_time.substring(0, 5) : '17:30'
      },
      network: {
        officePublicIP: dbSettings.office_public_ip,
        allowedIPs: dbSettings.allowed_ips ? dbSettings.allowed_ips.split(',').map(ip => ip.trim()) : []
      },
      validation: {
        attendanceValidationMode: dbSettings.attendance_validation_mode || 'location_or_network'
      },
      security: {
        attendanceRateLimit: dbSettings.attendance_rate_limit || 5
      },
      trustedDevice: {
        validationEnabled: dbSettings.trusted_device_validation_enabled || false
      },
      permissions: {
        monthlyPermissionLimitMinutes: dbSettings.monthly_permission_limit_minutes != null 
          ? parseInt(dbSettings.monthly_permission_limit_minutes) 
          : 240
      }
    };

    return cachedSettings;
  } catch (error) {
    console.error('Error fetching settings from database:', error);
    throw error;
  }
}

// Clear settings cache (call this after updating settings)
function clearSettingsCache() {
  cachedSettings = null;
}

module.exports = {
  getSettingsFromDB,
  clearSettingsCache
};
