const express = require('express');
const router = express.Router();
const { verifyToken, isEmployee, isAdminOrHr } = require('../middleware/auth');
const {
  submitRequest,
  getMyRequests,
  cancelMyRequest,
  getPermissionQuota,
  getAllRequests,
  reviewRequest,
} = require('../controllers/requestController');

router.use(verifyToken);

// Employee routes
router.get('/my', isEmployee, getMyRequests);
router.get('/permission-quota', isEmployee, getPermissionQuota);
router.post('/', isEmployee, submitRequest);
router.post('/:id/cancel', isEmployee, cancelMyRequest);

// Admin & HR routes (any valid Admin or HR login in admins table)
router.get('/admin', isAdminOrHr, getAllRequests);
router.put('/:id/review', isAdminOrHr, reviewRequest);

module.exports = router;
