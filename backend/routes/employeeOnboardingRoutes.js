const express = require('express');
const router = express.Router();
const multer = require('multer');
const { verifyToken, isAdminOrHr } = require('../middleware/auth');
const {
  sendOnboardingInvite,
  getPublicOnboardingInfo,
  saveOnboardingDraft,
  removePublicOnboardingDocument,
  submitPublicOnboardingForm,
  getOnboardingApplications,
  activateOnboardingEmployee,
  rejectOnboardingApplication,
  revokeOnboardingInvite,
  sendCorrectionOnboarding,
  deleteOnboardingApplication
} = require('../controllers/employeeOnboardingController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

// Public Onboarding Form Routes (Invite-Token Locked)
router.get('/public/:token', getPublicOnboardingInfo);
router.post(
  '/public/:token/save-draft',
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'documents', maxCount: 5 }
  ]),
  saveOnboardingDraft
);
router.post('/public/:token/remove-document', removePublicOnboardingDocument);
router.post(
  '/public/:token/submit',
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'documents', maxCount: 5 }
  ]),
  submitPublicOnboardingForm
);

// HR & Admin Routes
router.use(verifyToken, isAdminOrHr);
router.post('/invite', sendOnboardingInvite);
router.get('/', getOnboardingApplications);
router.post('/:id/activate', activateOnboardingEmployee);
router.post('/:id/reject', rejectOnboardingApplication);
router.post('/:id/revoke', revokeOnboardingInvite);
router.post('/:id/send-correction', sendCorrectionOnboarding);
router.delete('/:id', deleteOnboardingApplication);

module.exports = router;
