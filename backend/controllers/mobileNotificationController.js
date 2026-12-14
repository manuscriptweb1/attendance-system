const pool = require('../config/database');
const { sendPushToEmployee } = require('../services/firebasePushService');

const isValidExpoToken = (token) => {
  const s = String(token || '').trim();
  return s.length >= 20;
};

/**
 * Helper to insert an in-app notification for an employee and dispatch direct FCM push.
 */
async function createMobileNotification({ employeeId, title, body, type = 'general', data = {} }) {
  try {
    if (!employeeId || !title || !body) return null;
    const res = await pool.query(
      `INSERT INTO mobile_notifications (employee_id, title, body, type, data)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING *`,
      [String(employeeId), String(title), String(body), String(type), JSON.stringify(data || {})]
    );
    const created = res.rows[0];
    // Fire-and-forget direct FCM push notification
    void sendPushToEmployee({
      employeeId,
      title,
      body,
      data: { ...data, type, notificationId: created?.id }
    });
    return created;
  } catch (err) {
    console.warn('createMobileNotification warning:', err.message);
    return null;
  }
}

/**
 * Notify an employee when HR/admin marks or updates their attendance status
 * for today or a future date (skips past dates).
 */
async function notifyAttendanceStatusChange({ employeeId, attendanceDate, status, reason }) {
  if (!employeeId || !attendanceDate || !status) return null;
  const dateStr = attendanceDate instanceof Date
    ? attendanceDate.toISOString().slice(0, 10)
    : String(attendanceDate).slice(0, 10);
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  if (dateStr < todayStr) return null;

  const cleanReason = String(reason || '').trim();
  const title = `Attendance Marked: ${status}`;
  const body = cleanReason
    ? `Your attendance for ${dateStr} has been marked as ${status}. Reason: ${cleanReason}`
    : `Your attendance for ${dateStr} has been marked as ${status}.`;

  return createMobileNotification({
    employeeId,
    title,
    body,
    type: 'attendance_status',
    data: { attendanceDate: dateStr, status, reason: cleanReason || null },
  });
}

const registerPushToken = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const { token } = req.body || {};
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    if (!token || !isValidExpoToken(token)) {
      return res.status(400).json({ success: false, message: 'Valid push token is required.' });
    }

    await pool.query(
      `UPDATE employees SET push_token = NULL WHERE push_token = $1 AND employee_id <> $2`,
      [token, employeeId]
    );
    await pool.query(
      `UPDATE employees SET push_token = $1, push_token_updated_at = NOW() WHERE employee_id = $2`,
      [token, employeeId]
    );

    return res.json({ success: true, message: 'Push token registered.' });
  } catch (error) {
    console.error('registerPushToken error:', error);
    return res.status(500).json({ success: false, message: 'Failed to register push token.' });
  }
};

const removePushToken = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    if (!employeeId) {
      return res.status(403).json({ success: false, message: 'Employee context missing.' });
    }
    await pool.query(
      `UPDATE employees SET push_token = NULL, push_token_updated_at = NOW() WHERE employee_id = $1`,
      [employeeId]
    );
    return res.json({ success: true, message: 'Push token removed.' });
  } catch (error) {
    console.error('removePushToken error:', error);
    return res.status(500).json({ success: false, message: 'Failed to remove push token.' });
  }
};

const getMyNotifications = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const limit = Math.min(Math.max(parseInt(req.query.limit || '40', 10), 1), 100);
    const offset = Math.max(parseInt(req.query.offset || '0', 10), 0);

    const [rowsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT id, employee_id, title, body, type, data, is_read,
                (created_at AT TIME ZONE 'UTC') AS created_at
         FROM mobile_notifications
         WHERE employee_id = $1
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [employeeId, limit, offset]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS unread_count FROM mobile_notifications WHERE employee_id = $1 AND is_read = FALSE`,
        [employeeId]
      )
    ]);

    return res.json({
      success: true,
      notifications: rowsRes.rows,
      unreadCount: countRes.rows[0]?.unread_count || 0
    });
  } catch (error) {
    console.error('getMyNotifications error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
};

const markNotificationsRead = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const { all, id, ids } = req.body || {};

    if (all) {
      await pool.query(
        `UPDATE mobile_notifications SET is_read = TRUE WHERE employee_id = $1 AND is_read = FALSE`,
        [employeeId]
      );
    } else if (id) {
      await pool.query(
        `UPDATE mobile_notifications SET is_read = TRUE WHERE employee_id = $1 AND id = $2`,
        [employeeId, id]
      );
    } else if (Array.isArray(ids) && ids.length > 0) {
      await pool.query(
        `UPDATE mobile_notifications SET is_read = TRUE WHERE employee_id = $1 AND id = ANY($2::int[])`,
        [employeeId, ids]
      );
    }

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS unread_count FROM mobile_notifications WHERE employee_id = $1 AND is_read = FALSE`,
      [employeeId]
    );

    return res.json({
      success: true,
      unreadCount: countRes.rows[0]?.unread_count || 0
    });
  } catch (error) {
    console.error('markNotificationsRead error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update notifications.' });
  }
};

const getUnreadCount = async (req, res) => {
  try {
    const employeeId = req.user?.employee_id;
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS unread_count FROM mobile_notifications WHERE employee_id = $1 AND is_read = FALSE`,
      [employeeId]
    );
    return res.json({
      success: true,
      unreadCount: countRes.rows[0]?.unread_count || 0
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch unread count.' });
  }
};

module.exports = {
  createMobileNotification,
  notifyAttendanceStatusChange,
  registerPushToken,
  removePushToken,
  getMyNotifications,
  markNotificationsRead,
  getUnreadCount
};
