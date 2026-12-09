require('dotenv').config();
const pool = require('../config/database');
const { ensureEmployeeFolder, fetchSupabaseObject } = require('../services/s3StorageService');

async function syncFolders() {
  const r = await pool.query(
    `SELECT employee_id FROM employees WHERE status = 'Active' ORDER BY employee_id`
  );
  console.log(`Found ${r.rows.length} active employees.`);

  for (const row of r.rows) {
    const res = await ensureEmployeeFolder(row.employee_id);
    console.log(`Folder ready: ${res.key} (${res.storage})`);
  }

  if (r.rows[0]) {
    const safeEmp = String(r.rows[0].employee_id).trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    const testKey = `employees/${safeEmp}/.keep`;
    const dl = await fetchSupabaseObject(testKey);
    console.log(`Read-back verification for ${testKey}: HTTP ${dl.status}`);
  }

  await pool.end();
}

syncFolders().catch((err) => {
  console.error('Folder sync failed:', err);
  process.exit(1);
});
