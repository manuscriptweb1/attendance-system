process.env.TZ = 'Asia/Kolkata';
const express = require('express');
const cors = require('cors');
const path = require('path');
const cron = require('node-cron');
const fs = require('fs');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const wfhRoutes = require('./routes/wfhRoutes');
const pdfRoutes = require('./routes/pdfRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const adminRoutes = require('./routes/adminRoutes');
const holidayRoutes = require('./routes/holidayRoutes');
const securityRoutes = require('./routes/securityRoutes');
const adminActivityRoutes = require('./routes/adminActivityRoutes');
const manualAttendanceRoutes = require('./routes/manualAttendanceRoutes');
const absentReasonRoutes = require('./routes/absentReasonRoutes');
const clearDataRoutes = require('./routes/clearDataRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const payrollRoutes = require('./routes/payrollRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const reportRoutes = require('./routes/reportRoutes');
const databaseMonitorRoutes = require('./routes/databaseMonitorRoutes');
const publicRoutes = require('./routes/publicRoutes');
const permissionRoutes = require('./routes/permissionRoutes');
const adminAssistantRoutes = require('./routes/adminAssistantRoutes');
const payrollEmailRoutes = require('./routes/payrollEmailRoutes');
const emailRoutes = require('./routes/emailRoutes');
const loanRoutes = require('./routes/loanRoutes');
const developerSandboxRoutes = require('./routes/developerSandboxRoutes');
const offerLetterRoutes = require('./routes/offerLetterRoutes');
const experienceLetterRoutes = require('./routes/experienceLetterRoutes');
const relievingLetterRoutes = require('./routes/relievingLetterRoutes');
const paidLeaveRoutes = require('./routes/paidLeaveRoutes');
const aiSettingsRoutes = require('./routes/aiSettingsRoutes');
const scanAttendanceRoutes = require('./routes/scanAttendanceRoutes');
const mobileRoutes = require('./routes/mobileRoutes');
const profileUpdateRequestRoutes = require('./routes/profileUpdateRequestRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const employeeOnboardingRoutes = require('./routes/employeeOnboardingRoutes');
const requestRoutes = require('./routes/requestRoutes');

// Import cron jobs
const { createDailyAbsentRecords } = require('./jobs/createDailyAbsentRecords');
const { autoCheckoutEmployees } = require('./jobs/autoCheckout');
const { autoCheckInFreelancers } = require('./jobs/autoCheckInFreelancers');
const { initLoanScheduler } = require('./services/loanSchedulerService');
const { seedEmergencyAdmin } = require('./utils/emergencySeed');
const pool = require('./config/database');

const app = express();

// CORS Configuration for Production and Development
const allowedOrigins = [
  'https://hr.mstm.app',
  'https://attendance-system-one-swart.vercel.app',
  process.env.FRONTEND_URL,
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5000'
].filter(Boolean);

app.use(cors({
  origin: function(origin, callback) {
    // Allow requests with no origin (mobile apps, Postman, curl, etc.)
    if (!origin) return callback(null, true);
    
    // Allow localhost origins
    if (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
      return callback(null, true);
    }
    
    // Check against whitelist
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.log(`❌ CORS blocked origin: ${origin}`);
      console.log(`✅ Allowed origins:`, allowedOrigins);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type', 
    'Authorization',
    'X-Form-Session',
    'X-Desktop-App',
    'X-Device-Source',
    'X-Desktop-Public-Key',
    'X-Desktop-Public-Key-Hash',
    'X-Desktop-Signature',
    'X-Desktop-Timestamp',
    'X-Desktop-Hostname',
    'X-Desktop-Platform',
    'X-Electron-App-Version',
    'X-Kiosk-Key',
    'X-App-Platform',
    'X-Mobile-Device-Id'
  ]
}));

// Middleware
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Static uploads directory
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));
app.use('/assets', express.static(path.join(__dirname, 'assets')));

// Routes
app.use('/api/auth', authRoutes);
console.log("Auth routes loaded");
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/wfh', wfhRoutes);
app.use('/api/pdf', pdfRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/holidays', holidayRoutes);
app.use('/api/security', securityRoutes);
app.use('/api/admin-activity', adminActivityRoutes);
app.use('/api/manual-attendance', manualAttendanceRoutes);
app.use('/api/absent-reasons', absentReasonRoutes);
app.use('/api/clear-data', clearDataRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/database', databaseMonitorRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/admin-assistant', adminAssistantRoutes);
app.use('/api/payroll-email', payrollEmailRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/developer-testing', developerSandboxRoutes);
app.use('/api/offer-letters', offerLetterRoutes);
app.use('/api/experience-letters', experienceLetterRoutes);
app.use('/api/relieving-letters', relievingLetterRoutes);
app.use('/api/paid-leaves', paidLeaveRoutes);
app.use('/api/ai-settings', aiSettingsRoutes);
app.use('/api/smart-attendance', scanAttendanceRoutes);
app.use('/api/mobile', mobileRoutes);
app.use('/api/profile-update-requests', profileUpdateRequestRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/employee-onboarding', employeeOnboardingRoutes);
app.use('/api/requests', requestRoutes);

// Fast ping endpoint for mobile cold-start wakeup & connectivity probe
app.get('/api/ping', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Health check
app.get('/api/health', async (req, res) => {
  let dbStatus = 'disconnected';
  try {
    await pool.query('SELECT 1');
    dbStatus = 'connected';
  } catch (error) {
    console.error('Database health check failed:', error.message);
  }

  res.json({ 
    success: true, 
    server: 'running',
    database: dbStatus,
    timestamp: new Date().toISOString()
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({ 
    success: false, 
    message: 'Internal server error' 
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ 
    success: false, 
    message: 'Route not found' 
  });
});

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, '0.0.0.0', async () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 http://localhost:${PORT}`);
  
  // Seed emergency admin if needed
  await seedEmergencyAdmin();

  // Ensure monthly_permission_limit_minutes exists in settings table
  try {
    await pool.query(`
      ALTER TABLE settings 
      ADD COLUMN IF NOT EXISTS monthly_permission_limit_minutes INTEGER DEFAULT 240;
    `);
    await pool.query(`
      UPDATE settings 
      SET monthly_permission_limit_minutes = 240 
      WHERE monthly_permission_limit_minutes IS NULL;
    `);
  } catch (migErr) {
    console.error('Settings migration check:', migErr.message);
  }

  // Ensure attendance selfie columns exist
  try {
    await pool.query(`
      ALTER TABLE attendance
      ADD COLUMN IF NOT EXISTS checkin_selfie_url TEXT,
      ADD COLUMN IF NOT EXISTS checkout_selfie_url TEXT;
    `);
  } catch (selfieMigErr) {
    console.error('Attendance selfie column check:', selfieMigErr.message);
  }

  // Ensure company_address and company_phone exist in settings table
  try {
    await pool.query(`
      ALTER TABLE settings
      ADD COLUMN IF NOT EXISTS company_address TEXT,
      ADD COLUMN IF NOT EXISTS company_phone VARCHAR(50);
    `);
    await pool.query(`
      UPDATE settings
      SET company_address = '22, (New No. 40), 3rd Cross, Vivekananda Nagar, Bengaluru, 560 033, INDIA'
      WHERE company_address IS NULL OR TRIM(company_address) = '';
    `);
  } catch (companyMigErr) {
    console.error('Settings company details migration check:', companyMigErr.message);
  }

  // Ensure profile_update_requests session/draft columns exist
  try {
    await pool.query(`
      ALTER TABLE profile_update_requests
      ADD COLUMN IF NOT EXISTS active_session_token TEXT,
      ADD COLUMN IF NOT EXISTS draft_data JSONB;
    `);
  } catch (reqMigErr) {
    console.error('Profile update requests column check:', reqMigErr.message);
  }
  
  // Ensure Smart Attendance (QR / barcode / face scan) tables exist
  try {
    await require('./services/scanAttendanceService').ensureScanTables();
  } catch (scanErr) {
    console.error('Smart attendance tables check:', scanErr.message);
  }

  // Ensure selfie & freelancer control columns exist
  try {
    await pool.query(`
      ALTER TABLE settings ADD COLUMN IF NOT EXISTS selfie_enabled BOOLEAN DEFAULT TRUE;
      ALTER TABLE employees
        ADD COLUMN IF NOT EXISTS selfie_mode VARCHAR(20) DEFAULT 'inherit',
        ADD COLUMN IF NOT EXISTS selfie_required BOOLEAN DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS freelancer_enabled BOOLEAN DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS freelancer_start_date DATE;
    `);
  } catch (ctrlMigErr) {
    console.error('Selfie/freelancer column check:', ctrlMigErr.message);
  }

  // Run freelancer auto check-in & auto-checkout check every minute
  cron.schedule('* * * * *', async () => {
    await autoCheckInFreelancers();
    await autoCheckoutEmployees();
  });
  
  // Schedule daily absent records creation - runs at 12:01 AM every day
  cron.schedule('1 0 * * *', async () => {
    console.log('🔄 Running daily absent records job...');
    await createDailyAbsentRecords();
  });
  
  // Initialize Interest-Free Loan Scheduler (Daily 2:00 AM Asia/Kolkata)
  initLoanScheduler();

  // Clean up attendance selfies older than 7 days (daily at 2:30 AM + 15s after startup)
  const { cleanupOldAttendanceSelfies } = require('./services/s3StorageService');
  setTimeout(() => { void cleanupOldAttendanceSelfies(7); }, 15000);
  cron.schedule('30 2 * * *', async () => {
    await cleanupOldAttendanceSelfies(7);
  });

  console.log('⏰ Cron jobs scheduled:');
  console.log('   - Auto-checkout: Checks every minute');
  console.log('   - Daily absent records: 12:01 AM daily');
  console.log('   - Employee Loan Month-End Deductions: 2:00 AM daily (Asia/Kolkata)');
});

// Keep HTTP connections alive longer than Render/proxy 60s idle timeout
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;