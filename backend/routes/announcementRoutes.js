const express = require('express');
const router = express.Router();
const { verifyToken, isAdminOrHr } = require('../middleware/auth');
const {
  getActiveAnnouncements,
  getAllAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  toggleAnnouncement,
  deleteAnnouncement
} = require('../controllers/announcementController');

// Authenticated employees, HR, and Admin can read active announcements
router.get('/active', verifyToken, getActiveAnnouncements);

// Admin & HR management routes
router.get('/', verifyToken, isAdminOrHr, getAllAnnouncements);
router.post('/', verifyToken, isAdminOrHr, createAnnouncement);
router.put('/:id', verifyToken, isAdminOrHr, updateAnnouncement);
router.patch('/:id/toggle', verifyToken, isAdminOrHr, toggleAnnouncement);
router.delete('/:id', verifyToken, isAdminOrHr, deleteAnnouncement);

module.exports = router;
