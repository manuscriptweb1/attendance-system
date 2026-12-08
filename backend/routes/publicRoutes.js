const express = require('express');
const router = express.Router();
const { 
  getPublicAttendanceMatrix, 
  getPublicHolidayInfo 
} = require('../controllers/publicController');
const { getSharedEmployeeProfile } = require('../controllers/mobileEmployeeController');

// Public endpoints (no authentication required)
router.get('/attendance-matrix', getPublicAttendanceMatrix);
router.get('/holiday-info', getPublicHolidayInfo);
router.get('/shared-profile/:token', getSharedEmployeeProfile);

router.get('/storage-limits', (req, res) => {
  res.json({
    success: true,
    limits: {
      photoMaxMb: 5,
      documentMaxMb: 10,
      allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'],
      allowedDocTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
    }
  });
});

router.get('/system-portal-config', (req, res) => {
  res.json({
    success: true,
    config: {
      maintenanceMode: false,
      mobileEnabled: true,
      brandName: 'MTM Attendance',
      minSupportedVersion: '1.0.0'
    }
  });
});

module.exports = router;
