const express = require('express');
const path = require('path');
const router = express.Router();
const sharp = require('sharp');
const { 
  getPublicAttendanceMatrix, 
  getPublicHolidayInfo 
} = require('../controllers/publicController');
const { getSharedEmployeeProfile } = require('../controllers/mobileEmployeeController');
const { fetchSupabaseObject } = require('../services/s3StorageService');

// Bounded in-memory LRU cache for Lanczos3 + sharpened 2x Retina thumbnails
const thumbCache = new Map();
const MAX_THUMB_CACHE = 150;
function setThumbCache(cacheKey, buf) {
  if (thumbCache.size >= MAX_THUMB_CACHE) {
    const oldestKey = thumbCache.keys().next().value;
    if (oldestKey) thumbCache.delete(oldestKey);
  }
  thumbCache.set(cacheKey, buf);
}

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
      key.startsWith('employee-requests/') ||
      key.startsWith('onboarding/') ||
      key.startsWith('attendance-selfies/') ||
      key.startsWith('temp-drafts/');
    if (!key || key.includes('..') || !allowedPrefix) {
      return res.status(400).json({ success: false, message: 'Invalid storage key.' });
    }

    const rawW = parseInt(req.query.w, 10);
    const rawH = parseInt(req.query.h, 10);
    const w = Number.isFinite(rawW) && rawW >= 40 && rawW <= 1200 ? rawW : null;
    const h = Number.isFinite(rawH) && rawH >= 40 && rawH <= 1200 ? rawH : null;

    if (w) {
      const cacheKey = `${key}|${w}|${h || 0}`;
      const cached = thumbCache.get(cacheKey);
      if (cached) {
        thumbCache.delete(cacheKey);
        thumbCache.set(cacheKey, cached);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(cached);
      }
    }

    const supaRes = await fetchSupabaseObject(key);
    if (!supaRes.ok) {
      return res.status(supaRes.status === 404 ? 404 : 502).json({ success: false, message: 'File not found.' });
    }
    let contentType = supaRes.headers.get('content-type') || 'application/octet-stream';
    const ext = path.extname(String(key || '')).toLowerCase();
    if (!contentType || contentType === 'application/octet-stream') {
      if (ext === '.pdf') contentType = 'application/pdf';
      else if (ext === '.png') contentType = 'image/png';
      else if (ext === '.webp') contentType = 'image/webp';
      else if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
      else if (ext === '.svg') contentType = 'image/svg+xml';
    }
    const origBuf = Buffer.from(await supaRes.arrayBuffer());

    if (w && /^image\//i.test(contentType) && !contentType.includes('svg')) {
      try {
        const resized = await sharp(origBuf)
          .rotate()
          .resize(w, h || null, {
            kernel: sharp.kernel.lanczos3,
            fit: h ? 'cover' : 'inside',
            position: 'top',
            withoutEnlargement: true,
          })
          .sharpen({ sigma: 0.7, m1: 0.6, m2: 1.5 })
          .jpeg({ quality: 92, mozjpeg: true })
          .toBuffer();
        setThumbCache(`${key}|${w}|${h || 0}`, resized);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(resized);
      } catch (sharpErr) {
        console.warn('sharp thumbnail fallback:', sharpErr.message);
      }
    }

    const baseName = path.basename(String(key || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${baseName}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(origBuf);
  } catch (err) {
    console.error('storage/file proxy error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load file.' });
  }
});

router.get('/storage-limits', (req, res) => {
  res.json({
    success: true,
    limits: {
      photoMaxMb: 5,
      documentMaxMb: 5,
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
