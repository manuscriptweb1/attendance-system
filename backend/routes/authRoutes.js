const express = require('express');
const router = express.Router();
const { adminLogin, employeeLogin, handleRefreshToken, handleLogout } = require('../controllers/authController');
const {
  requestPasswordChange,
  completePasswordChange,
  requestPasswordReset,
  verifyResetOTP,
  resetPassword,
  resendOTP,
  requestPinReset,
  verifyPinReset
} = require('../controllers/passwordController');
const { verifyToken } = require('../middleware/auth');

// Admin login
router.post('/admin/login', adminLogin);

// Employee login
router.post('/employee/login', employeeLogin);

// Token Refresh & Logout
router.post('/refresh-token', handleRefreshToken);
router.post('/refresh', handleRefreshToken);
router.post('/logout', handleLogout);

// Password Change (Logged-in users)
router.post('/change-password/request', verifyToken, requestPasswordChange);
router.post('/change-password/complete', verifyToken, completePasswordChange);

// Forgot Password (Not logged in)
router.post('/forgot-password', requestPasswordReset);
router.post('/verify-otp', verifyResetOTP);
router.post('/reset-password', resetPassword);

// Resend OTP
router.post('/resend-otp', resendOTP);

// Forgot App Lock PIN (Authenticated Mobile User)
router.post('/forgot-pin/request', verifyToken, requestPinReset);
router.post('/forgot-pin/verify', verifyToken, verifyPinReset);

module.exports = router;
