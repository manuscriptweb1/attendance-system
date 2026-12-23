const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { verifyToken, isEmployee } = require('../middleware/auth');
const { getMobileDashboard } = require('../controllers/mobileDashboardController');
const { getMyIdCard } = require('../controllers/mobileEmployeeController');
const {
  registerPushToken,
  removePushToken,
  getMyNotifications,
  markNotificationsRead,
  getUnreadCount
} = require('../controllers/mobileNotificationController');
const {
  getMyPayslip,
  getMyPayslipDownloadToken,
  downloadMyPayslipPdf
} = require('../controllers/mobilePayslipController');

// Mobile Dashboard
router.get('/dashboard', verifyToken, isEmployee, getMobileDashboard);

// Mobile Employee ID Card
router.get('/id-card', verifyToken, isEmployee, getMyIdCard);

// App Lock PIN Lockout Status & Attempt Tracking
router.get('/pin-lock/status', verifyToken, isEmployee, async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const r = await pool.query(
      `SELECT failed_attempts, locked_until FROM app_pin_lockouts WHERE employee_id = $1 LIMIT 1`,
      [employeeId]
    );
    const row = r.rows[0];
    const isBlocked = Boolean(row?.locked_until && new Date(row.locked_until) > new Date());
    return res.json({
      success: true,
      lockout: {
        isBlocked,
        failedAttempts: row?.failed_attempts || 0,
        lockedUntil: row?.locked_until || null
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load PIN lock status.' });
  }
});

router.post('/pin-lock/attempt', verifyToken, isEmployee, async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const success = Boolean(req.body?.success);

    if (success) {
      await pool.query(
        `INSERT INTO app_pin_lockouts (employee_id, failed_attempts, locked_until, updated_at)
         VALUES ($1, 0, NULL, NOW())
         ON CONFLICT (employee_id) DO UPDATE SET failed_attempts = 0, locked_until = NULL, updated_at = NOW()`,
        [employeeId]
      );
      return res.json({
        success: true,
        lockout: { isBlocked: false, failedAttempts: 0, lockedUntil: null }
      });
    }

    const r = await pool.query(
      `INSERT INTO app_pin_lockouts (employee_id, failed_attempts, locked_until, updated_at)
       VALUES ($1, 1, NULL, NOW())
       ON CONFLICT (employee_id) DO UPDATE
       SET failed_attempts = app_pin_lockouts.failed_attempts + 1,
           locked_until = CASE
             WHEN app_pin_lockouts.failed_attempts + 1 >= 5 THEN NOW() + INTERVAL '5 minutes'
             ELSE app_pin_lockouts.locked_until
           END,
           updated_at = NOW()
       RETURNING failed_attempts, locked_until`,
      [employeeId]
    );
    const row = r.rows[0];
    const isBlocked = Boolean(row?.locked_until && new Date(row.locked_until) > new Date());
    return res.json({
      success: true,
      lockout: {
        isBlocked,
        failedAttempts: row?.failed_attempts || 0,
        lockedUntil: row?.locked_until || null
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to record PIN attempt.' });
  }
});

// Push Notifications & Inbox
router.post('/notifications/register-token', verifyToken, isEmployee, registerPushToken);
router.delete('/notifications/remove-token', verifyToken, isEmployee, removePushToken);
router.get('/notifications', verifyToken, isEmployee, getMyNotifications);
router.put('/notifications/read', verifyToken, isEmployee, markNotificationsRead);
router.get('/notifications/unread-count', verifyToken, isEmployee, getUnreadCount);

// Employee Monthly Payslip (Paid only, always with signature, concurrency-queued & cached)
router.get('/payslip', verifyToken, isEmployee, getMyPayslip);
router.get('/payslip/download-token', verifyToken, isEmployee, getMyPayslipDownloadToken);
router.get('/payslip/download', downloadMyPayslipPdf);

module.exports = router;
