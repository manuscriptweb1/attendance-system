const pool = require('../config/database');

/**
 * Generates the next sequential Employee ID (e.g. MTM-0026 -> MTM-0027)
 * by scanning both `employees` and `resigned_employees`.
 */
async function getNextEmployeeId(client = pool, prefix = 'MTM-') {
  const res = await client.query(`
    SELECT employee_id FROM employees
    UNION
    SELECT employee_id FROM resigned_employees
  `);

  let maxNum = 0;
  for (const row of res.rows || []) {
    const raw = String(row.employee_id || '').trim().toUpperCase();
    const match = raw.match(/(\d+)\s*$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }

  const nextNum = maxNum + 1;
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

module.exports = { getNextEmployeeId };
