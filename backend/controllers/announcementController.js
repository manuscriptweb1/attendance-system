const pool = require('../config/database');
const { createMobileNotification } = require('./mobileNotificationController');

/**
 * Broadcast an announcement to all active employees (in-app inbox + Firebase FCM push).
 */
async function broadcastAnnouncementToEmployees(announcement) {
  try {
    const empRes = await pool.query(
      `SELECT employee_id FROM employees WHERE status = 'Active'`
    );
    const employees = empRes.rows || [];
    if (employees.length === 0) return 0;

    const dateLabel = announcement.announcement_date
      ? String(announcement.announcement_date).slice(0, 10)
      : '';
    const prefix = announcement.category === 'Urgent' ? '[Urgent] ' : '';
    const title = `${prefix}Announcement: ${announcement.title}`;
    const words = String(announcement.message || '').trim().split(/\s+/).filter(Boolean);
    const preview = words.length > 4 ? `${words.slice(0, 4).join(' ')}...` : words.join(' ');
    const body = preview || 'Tap to view announcement.';

    // Dispatch in parallel batches so API responds promptly
    const batchSize = 25;
    for (let i = 0; i < employees.length; i += batchSize) {
      const slice = employees.slice(i, i + batchSize);
      await Promise.all(
        slice.map((emp) =>
          createMobileNotification({
            employeeId: emp.employee_id,
            title,
            body,
            type: 'announcement',
            data: {
              announcementId: announcement.id,
              category: announcement.category,
              announcementDate: dateLabel,
              route: '/announcements'
            }
          })
        )
      );
    }
    return employees.length;
  } catch (err) {
    console.warn('broadcastAnnouncementToEmployees warning:', err.message);
    return 0;
  }
}

/**
 * GET /api/announcements/active (Authenticated Employee / Admin / HR)
 */
const getActiveAnnouncements = async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, title, message, category,
              TO_CHAR(announcement_date, 'YYYY-MM-DD') AS announcement_date,
              TO_CHAR(expires_at, 'YYYY-MM-DD') AS expires_at,
              created_by_name, created_by_role, created_at
       FROM announcements
       WHERE is_active = TRUE
         AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)
       ORDER BY announcement_date DESC, created_at DESC
       LIMIT 50`
    );
    return res.json({ success: true, announcements: r.rows });
  } catch (error) {
    console.error('getActiveAnnouncements error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load announcements.' });
  }
};

/**
 * GET /api/announcements (Admin / HR)
 */
const getAllAnnouncements = async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, title, message, category,
              TO_CHAR(announcement_date, 'YYYY-MM-DD') AS announcement_date,
              TO_CHAR(expires_at, 'YYYY-MM-DD') AS expires_at,
              is_active, created_by_id, created_by_name, created_by_role, created_at, updated_at
       FROM announcements
       ORDER BY created_at DESC
       LIMIT 100`
    );
    return res.json({ success: true, announcements: r.rows });
  } catch (error) {
    console.error('getAllAnnouncements error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load announcements.' });
  }
};

/**
 * POST /api/announcements (Admin / HR)
 */
const createAnnouncement = async (req, res) => {
  try {
    const {
      title,
      message,
      category = 'General',
      announcement_date,
      expires_at,
      is_active = true,
      send_push = true
    } = req.body || {};

    if (!title || !String(title).trim() || !message || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Title and message are required.'
      });
    }

    const r = await pool.query(
      `INSERT INTO announcements
       (title, message, category, announcement_date, expires_at, is_active, created_by_id, created_by_name, created_by_role)
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5::date, $6, $7, $8, $9)
       RETURNING id, title, message, category,
                 TO_CHAR(announcement_date, 'YYYY-MM-DD') AS announcement_date,
                 TO_CHAR(expires_at, 'YYYY-MM-DD') AS expires_at,
                 is_active, created_by_name, created_by_role, created_at`,
      [
        String(title).trim(),
        String(message).trim(),
        String(category || 'General').trim(),
        announcement_date || null,
        expires_at || null,
        Boolean(is_active),
        req.user?.id || null,
        req.user?.username || req.user?.name || 'Admin',
        req.user?.role || 'admin'
      ]
    );

    const created = r.rows[0];
    let notifiedCount = 0;
    if (created.is_active && send_push !== false) {
      notifiedCount = await broadcastAnnouncementToEmployees(created);
    }

    return res.status(201).json({
      success: true,
      message: `Announcement published${notifiedCount > 0 ? ` and notified ${notifiedCount} employee(s)` : ''}.`,
      announcement: created,
      notifiedCount
    });
  } catch (error) {
    console.error('createAnnouncement error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create announcement.' });
  }
};

/**
 * PUT /api/announcements/:id (Admin / HR)
 */
const updateAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, message, category, announcement_date, expires_at, is_active } = req.body || {};

    const r = await pool.query(
      `UPDATE announcements
       SET title = COALESCE($1, title),
           message = COALESCE($2, message),
           category = COALESCE($3, category),
           announcement_date = COALESCE($4::date, announcement_date),
           expires_at = $5::date,
           is_active = COALESCE($6, is_active),
           updated_at = NOW()
       WHERE id = $7
       RETURNING id, title, message, category,
                 TO_CHAR(announcement_date, 'YYYY-MM-DD') AS announcement_date,
                 TO_CHAR(expires_at, 'YYYY-MM-DD') AS expires_at,
                 is_active, created_by_name, created_by_role, created_at, updated_at`,
      [
        title ? String(title).trim() : null,
        message ? String(message).trim() : null,
        category || null,
        announcement_date || null,
        expires_at || null,
        typeof is_active === 'boolean' ? is_active : null,
        id
      ]
    );

    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }

    return res.json({ success: true, message: 'Announcement updated.', announcement: r.rows[0] });
  } catch (error) {
    console.error('updateAnnouncement error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update announcement.' });
  }
};

/**
 * PATCH /api/announcements/:id/toggle (Admin / HR)
 */
const toggleAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    const r = await pool.query(
      `UPDATE announcements SET is_active = NOT is_active, updated_at = NOW()
       WHERE id = $1
       RETURNING id, is_active`,
      [id]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }
    return res.json({ success: true, is_active: r.rows[0].is_active });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to toggle announcement.' });
  }
};

/**
 * DELETE /api/announcements/:id (Admin / HR)
 */
const deleteAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    const r = await pool.query(`DELETE FROM announcements WHERE id = $1 RETURNING id`, [id]);
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Announcement not found.' });
    }
    await pool
      .query(
        `DELETE FROM mobile_notifications WHERE type = 'announcement' AND data->>'announcementId' = $1`,
        [String(id)]
      )
      .catch(() => {});
    return res.json({ success: true, message: 'Announcement deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete announcement.' });
  }
};

module.exports = {
  getActiveAnnouncements,
  getAllAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  toggleAnnouncement,
  deleteAnnouncement
};
