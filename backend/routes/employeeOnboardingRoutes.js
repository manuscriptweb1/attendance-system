const express = require('express');
const router = express.Router();
const multer = require('multer');
const { verifyToken, isAdminOrHr } = require('../middleware/auth');
const {
  sendOnboardingInvite,
  getPublicOnboardingInfo,
  submitPublicOnboardingForm,
  getOnboardingApplications,
  activateOnboardingEmployee,
  rejectOnboardingApplication
} = require('../controllers/employeeOnboardingController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

// Public Onboarding Form Routes (Invite-Token Locked)
router.get('/public/:token', getPublicOnboardingInfo);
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

module.exports = router;
