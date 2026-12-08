const pool = require('../config/database');

const MIGRATION_SQL = `
-- 1. Employee Push Token Columns
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS push_token TEXT,
  ADD COLUMN IF NOT EXISTS push_token_updated_at TIMESTAMP;

-- 2. Refresh Tokens Table (Mobile JWT Refresh & Revocation)
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id SERIAL PRIMARY KEY,
  employee_id VARCHAR(50) NOT NULL,
  user_id INTEGER,
  token_hash VARCHAR(255) NOT NULL,
  device_id VARCHAR(255),
  is_revoked BOOLEAN DEFAULT FALSE,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_emp ON refresh_tokens(employee_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);

-- 3. Mobile Notifications Inbox Table
CREATE TABLE IF NOT EXISTS mobile_notifications (
  id SERIAL PRIMARY KEY,
  employee_id VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  type VARCHAR(50) DEFAULT 'general',
  data JSONB DEFAULT '{}'::jsonb,
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mobile_notif_emp ON mobile_notifications(employee_id, created_at DESC);

-- 4. App Lock PIN Lockouts Table
CREATE TABLE IF NOT EXISTS app_pin_lockouts (
  id SERIAL PRIMARY KEY,
  employee_id VARCHAR(50) NOT NULL UNIQUE,
  failed_attempts INTEGER DEFAULT 0,
  locked_until TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Profile Update Requests Table (HR-first routing + Share/OTP flow)
CREATE TABLE IF NOT EXISTS profile_update_requests (
  id SERIAL PRIMARY KEY,
  request_number VARCHAR(40) UNIQUE,
  employee_id VARCHAR(50) NOT NULL,
  employee_name VARCHAR(150),
  card_type VARCHAR(50),
  card_label VARCHAR(120),
  category VARCHAR(120),
  requested_changes JSONB DEFAULT '{}'::jsonb,
  previous_values JSONB DEFAULT '{}'::jsonb,
  reason TEXT,
  document_proof_url TEXT,
  document_proof_name VARCHAR(255),
  status VARCHAR(30) DEFAULT 'Pending',
  assigned_to_role VARCHAR(20) DEFAULT 'hr',
  share_token VARCHAR(128),
  share_token_expires_at TIMESTAMP,
  share_otp_hash VARCHAR(255),
  share_otp_expires_at TIMESTAMP,
  share_verified BOOLEAN DEFAULT FALSE,
  shared_at TIMESTAMP,
  shared_by_admin_id INTEGER,
  shared_by_name VARCHAR(150),
  submitted_data JSONB DEFAULT '{}'::jsonb,
  submitted_at TIMESTAMP,
  reviewed_by_admin_id INTEGER,
  reviewed_by_name VARCHAR(150),
  review_notes TEXT,
  reviewed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_prof_req_emp ON profile_update_requests(employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prof_req_status ON profile_update_requests(status);
CREATE INDEX IF NOT EXISTS idx_prof_req_share_token ON profile_update_requests(share_token);

-- 6. Profile Update Request Audit Logs (Old vs Current Log Details)
CREATE TABLE IF NOT EXISTS profile_update_request_logs (
  id SERIAL PRIMARY KEY,
  request_id INTEGER REFERENCES profile_update_requests(id) ON DELETE CASCADE,
  request_number VARCHAR(40),
  employee_id VARCHAR(50) NOT NULL,
  action VARCHAR(60) NOT NULL,
  actor_type VARCHAR(30) NOT NULL,
  actor_id VARCHAR(50),
  actor_name VARCHAR(150),
  old_data JSONB,
  new_data JSONB,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_prof_req_logs_req ON profile_update_request_logs(request_id, created_at DESC);

-- 7. Company Announcements Table (Admin & HR -> Mobile Dashboard & Push)
CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  category VARCHAR(40) DEFAULT 'General',
  announcement_date DATE DEFAULT CURRENT_DATE,
  expires_at DATE,
  is_active BOOLEAN DEFAULT TRUE,
  created_by_id INTEGER,
  created_by_name VARCHAR(150),
  created_by_role VARCHAR(40),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_announcements_active_date ON announcements(is_active, announcement_date DESC);
`;

async function runMigration() {
  console.log('Running mobile & profile-request database migration...');
  try {
    await pool.query(MIGRATION_SQL);
    console.log('Migration completed successfully.');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runMigration();
}

module.exports = { MIGRATION_SQL };
