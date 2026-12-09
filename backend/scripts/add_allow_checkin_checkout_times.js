const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../config/database');

async function run() {
  await pool.query(`
    ALTER TABLE settings
      ADD COLUMN IF NOT EXISTS allow_checkin_from VARCHAR(10) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS allow_checkout_from VARCHAR(10) DEFAULT NULL;
  `);
  console.log('Added allow_checkin_from and allow_checkout_from to settings.');
  await pool.end();
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
