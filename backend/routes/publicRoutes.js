const express = require('express');
const router = express.Router();
const { 
  getPublicAttendanceMatrix, 
  getPublicHolidayInfo 
} = require('../controllers/publicController');
const { getSharedEmployeeProfile } = require('../controllers/mobileEmployeeController');
const { fetchSupabaseObject } = require('../services/s3StorageService');

// Public endpoints (no authentication required)
router.get('/attendance-matrix', getPublicAttendanceMatrix);
router.get('/holiday-info', getPublicHolidayInfo);
router.get('/shared-profile/:token', getSharedEmployeeProfile);

// Stream private Supabase Storage object safely by key
router.get('/storage/file', async (req, res) => {
  try {
    const key = String(req.query.key || '').trim();
    const allowedPrefix =
      key.startsWith('employees/') ||
      key.startsWith('onboarding/') ||
      key.startsWith('attendance-selfies/') ||
      key.startsWith('temp-drafts/');
    if (!key || key.includes('..') || !allowedPrefix) {
      return res.status(400).json({ success: false, message: 'Invalid storage key.' });
    }
    const supaRes = await fetchSupabaseObject(key);
    if (!supaRes.ok) {
      return res.status(supaRes.status === 404 ? 404 : 502).json({ success: false, message: 'File not found.' });
    }
    const contentType = supaRes.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    const arrayBuf = await supaRes.arrayBuffer();
    return res.send(Buffer.from(arrayBuf));
  } catch (err) {
    console.error('storage/file proxy error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load file.' });
  }
});

router.get('/storage-limits', (req, res) => {
  res.json({
    success: true,
    limits: {
      photoMaxMb: 1,
      documentMaxMb: 2,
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
