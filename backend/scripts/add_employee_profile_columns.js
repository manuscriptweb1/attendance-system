const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../config/database');

async function run() {
  for (const tbl of ['employees', 'resigned_employees']) {
    await pool.query(`
      ALTER TABLE ${tbl}
        ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(255) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(50) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(100) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS current_address TEXT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS blood_group VARCHAR(20) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS gender VARCHAR(30) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS marital_status VARCHAR(30) DEFAULT NULL;
    `);
  }
  console.log('Added all missing profile columns to employees and resigned_employees.');
  await pool.end();
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
