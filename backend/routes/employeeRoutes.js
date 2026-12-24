const express = require('express');
const router = express.Router();
const multer = require('multer');
const { verifyToken, isAdmin, isEmployee, isAdminOrHr, requirePermission } = require('../middleware/auth');
const { getMyProfile, uploadMyPhoto, toggleEmployeeAttendancePrivilege, toggleEmployeeSelfiePrivilege, toggleEmployeeFreelancer, shareEmployeeProfile, sendProfileCompletionLink } = require('../controllers/mobileEmployeeController');

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/jpeg|jpg|png|webp/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPG, PNG, and WEBP images (max 1 MB) are allowed.'));
  }
});

// Employee self-service profile routes (must come BEFORE isAdmin)
router.get('/my-profile', verifyToken, isEmployee, getMyProfile);
router.post('/photo', verifyToken, isEmployee, photoUpload.single('photo'), uploadMyPhoto);

// Admin & HR 2-state attendance/selfie/freelancer privileges & 15-min read-only share link & profile completion link
router.put('/:id/attendance-privilege', verifyToken, isAdminOrHr, toggleEmployeeAttendancePrivilege);
router.put('/:id/selfie-privilege', verifyToken, isAdminOrHr, toggleEmployeeSelfiePrivilege);
router.put('/:id/freelancer', verifyToken, isAdminOrHr, toggleEmployeeFreelancer);
router.post('/:id/share-profile', verifyToken, isAdminOrHr, shareEmployeeProfile);
router.post('/:id/send-profile-completion', verifyToken, isAdminOrHr, sendProfileCompletionLink);

// Next auto-generated Employee ID (Admin & HR)
router.get('/next-id', verifyToken, isAdminOrHr, async (req, res) => {
  try {
    const { getNextEmployeeId } = require('../utils/employeeIdGenerator');
    const nextId = await getNextEmployeeId();
    res.json({ success: true, nextId });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to generate next Employee ID.' });
  }
});
const {
  getAllEmployees,
  getEmployeeById,
  addEmployee,
  updateEmployee,
  deleteEmployee,
  getResignedEmployees,
  updateResignedEmployee,
  deleteResignedEmployeePermanently,
  restoreResignedEmployee,
  getAllDepartments,
  downloadEmployeeDetailsForm,
  getEmployeeFullProfile,
  updateEmployeeMilestones,
  getEmployeeAttendanceHistory,
  getEmployeePermissionsAndLeaves,
  getEmployeePayrollHistory
} = require('../controllers/employeeController');

// All routes require authentication and admin role
router.use(verifyToken);
router.use(isAdmin);

// Get all employees
router.get('/', requirePermission('employees', 'can_view'), getAllEmployees);

// Get all departments (needed for Add/Edit dropdowns, so can_view is sufficient)
router.get('/departments', requirePermission('employees', 'can_view'), getAllDepartments);

// Resigned Employees Routes (place before /:id)
router.get('/resigned', requirePermission('employees', 'can_view'), getResignedEmployees);
router.put('/resigned/:id', requirePermission('employees', 'can_edit'), updateResignedEmployee);
router.delete('/resigned/:id', requirePermission('employees', 'can_delete'), deleteResignedEmployeePermanently);
router.post('/resigned/:id/restore', requirePermission('employees', 'can_create'), restoreResignedEmployee);

// Download employee details form PDF
router.get('/:id/download-form', requirePermission('employees', 'can_view'), downloadEmployeeDetailsForm);

// Employee Full 360 Profile, Attendance, Permissions/Leaves & Payroll
router.get('/:id/full-profile', requirePermission('employees', 'can_view'), getEmployeeFullProfile);
router.put('/:id/milestones', requirePermission('employees', 'can_edit'), updateEmployeeMilestones);
router.get('/:id/attendance', requirePermission('employees', 'can_view'), getEmployeeAttendanceHistory);
router.get('/:id/permissions-and-leaves', requirePermission('employees', 'can_view'), getEmployeePermissionsAndLeaves);
router.get('/:id/payroll', requirePermission('employees', 'can_view'), getEmployeePayrollHistory);

// Get single employee
router.get('/:id', requirePermission('employees', 'can_view'), getEmployeeById);

// Add employee
router.post('/', requirePermission('employees', 'can_create'), addEmployee);

// Update employee
router.put('/:id', requirePermission('employees', 'can_edit'), updateEmployee);

// Delete employee
router.delete('/:id', requirePermission('employees', 'can_delete'), deleteEmployee);

module.exports = router;

