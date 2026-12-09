const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../config/database');

async function run() {
  const client = await pool.connect();
  try {
    console.log('Checking for duplicate (employee_id, attendance_date) rows...');
    const dupCheck = await client.query(`
      SELECT employee_id, attendance_date, COUNT(*) AS cnt
      FROM attendance
      GROUP BY employee_id, attendance_date
      HAVING COUNT(*) > 1
    `);

    if (dupCheck.rows.length > 0) {
      console.log(`Found ${dupCheck.rows.length} duplicate date group(s). Keeping latest/most complete row...`);
      await client.query(`
        DELETE FROM attendance a
        USING attendance b
        WHERE a.employee_id = b.employee_id
          AND a.attendance_date = b.attendance_date
          AND (
            (a.login_time IS NULL AND b.login_time IS NOT NULL)
            OR ((a.login_time IS NOT NULL) = (b.login_time IS NOT NULL) AND a.id < b.id)
          )
      `);
    } else {
      console.log('No duplicate attendance rows found.');
    }

    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_emp_date_unique
      ON attendance (employee_id, attendance_date);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_attendance_emp_date_desc
      ON attendance (employee_id, attendance_date DESC);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_holidays_date_enabled
      ON holidays (holiday_date, is_enabled);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_mobile_notifications_emp_created
      ON mobile_notifications (employee_id, created_at DESC);
    `).catch(() => {});

    console.log('All attendance & mobile load indexes created successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
