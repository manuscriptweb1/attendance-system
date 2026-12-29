const express = require('express');
const router = express.Router();
const multer = require('multer');
const { verifyToken, isEmployee, isAdminOrHr } = require('../middleware/auth');
const {
  createUpdateRequest,
  getMyUpdateRequests,
  getSidebarBadge,
  getAllUpdateRequests,
  getAllRequestLogs,
  getRequestLogsById,
  shareProfileEditLink,
  approveUpdateRequest,
  rejectUpdateRequest,
  getPublicShareInfo,
  resendPublicShareOtp,
  verifyPublicShareOtp,
  submitPublicProfileEdit,
  validatePublicShareSession,
  savePublicProfileDraft,
  getProfileDraft,
  saveProfileDraft,
  deleteUpdateRequestsBulk
} = require('../controllers/profileUpdateRequestController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/jpeg|jpg|png|webp|pdf/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only PDF (max 5 MB) or image files (max 5 MB) are allowed.'));
  }
});

// Public OTP-gated employee profile edit routes
router.get('/public/:token', getPublicShareInfo);
router.post('/public/:token/send-otp', resendPublicShareOtp);
router.post('/public/:token/verify-otp', verifyPublicShareOtp);
router.post('/public/:token/validate-session', validatePublicShareSession);
router.post('/public/:token/save-draft', savePublicProfileDraft);
router.post('/public/:token/submit', submitPublicProfileEdit);

// Authenticated routes
router.use(verifyToken);

// Employee routes
router.get('/draft', isEmployee, getProfileDraft);
router.put('/draft', isEmployee, saveProfileDraft);
router.post('/', isEmployee, upload.single('document_proof'), createUpdateRequest);
router.get('/my-requests', isEmployee, getMyUpdateRequests);

// HR & Admin routes (HR primary, Admin/Super Admin can override)
router.get('/sidebar-badge', isAdminOrHr, getSidebarBadge);
router.get('/logs/all', isAdminOrHr, getAllRequestLogs);
router.get('/', isAdminOrHr, getAllUpdateRequests);
router.post('/bulk-delete', isAdminOrHr, deleteUpdateRequestsBulk);
router.get('/:requestId/logs', isAdminOrHr, getRequestLogsById);
router.post('/:requestId/share', isAdminOrHr, shareProfileEditLink);
router.post('/:requestId/approve', isAdminOrHr, approveUpdateRequest);
router.post('/:requestId/reject', isAdminOrHr, rejectUpdateRequest);

module.exports = router;
