const express = require('express');
const router = express.Router();
const { verifyToken, isEmployee, isAdminOrHr } = require('../middleware/auth');
const {
  submitRequest,
  getMyRequests,
  cancelMyRequest,
  requestCancelApproved,
  getPermissionQuota,
  getAllRequests,
  reviewRequest,
  deleteRequestsBulk,
} = require('../controllers/requestController');

router.use(verifyToken);

// Employee routes
router.get('/my', isEmployee, getMyRequests);
router.get('/permission-quota', isEmployee, getPermissionQuota);
router.post('/', isEmployee, submitRequest);
router.post('/:id/cancel', isEmployee, cancelMyRequest);
router.post('/:id/request-cancel', isEmployee, requestCancelApproved);

// Admin & HR routes (any valid Admin or HR login in admins table)
router.get('/admin', isAdminOrHr, getAllRequests);
router.post('/bulk-delete', isAdminOrHr, deleteRequestsBulk);
router.put('/:id/review', isAdminOrHr, reviewRequest);

module.exports = router;
