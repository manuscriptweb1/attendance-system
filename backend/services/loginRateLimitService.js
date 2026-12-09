const pool = require('../config/database');

const MAX_ATTEMPTS = 6;
const LOCK_DURATION_MINUTES = 60;

let tableReady = false;
let tableInitPromise = null;

async function ensureTable() {
  if (tableReady) return;
  if (tableInitPromise) return tableInitPromise;
  tableInitPromise = (async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS login_rate_limits (
          identifier VARCHAR(255) NOT NULL,
          user_type VARCHAR(30) NOT NULL,
          failed_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TIMESTAMPTZ,
          last_failed_at TIMESTAMPTZ,
          PRIMARY KEY (identifier, user_type)
        );
      `);
      tableReady = true;
    } catch (err) {
      tableInitPromise = null;
      console.error('Failed to ensure login_rate_limits table:', err.message);
    }
  })();
  return tableInitPromise;
}

function formatRemainingTime(lockedUntil) {
  const diffMs = Math.max(0, new Date(lockedUntil).getTime() - Date.now());
  const mins = Math.max(1, Math.ceil(diffMs / 60000));
  if (mins >= 60) {
    return '1 hour';
  }
  return `${mins} minute${mins === 1 ? '' : 's'}`;
}

async function checkLoginRateLimit(rawIdentifier, userType) {
  await ensureTable();
  const identifier = String(rawIdentifier || '').trim().toLowerCase();
  const type = String(userType || 'employee').trim().toLowerCase();
  if (!identifier) return { blocked: false };

  try {
    const res = await pool.query(
      `SELECT failed_attempts, locked_until FROM login_rate_limits WHERE identifier = $1 AND user_type = $2 LIMIT 1`,
      [identifier, type]
    );
    const row = res.rows[0];
    if (row?.locked_until && new Date(row.locked_until) > new Date()) {
      return {
        blocked: true,
        lockedUntil: row.locked_until,
        remainingText: formatRemainingTime(row.locked_until)
      };
    }
    return { blocked: false };
  } catch (err) {
    console.error('checkLoginRateLimit error:', err.message);
    return { blocked: false };
  }
}

async function recordLoginFailure(rawIdentifier, userType) {
  await ensureTable();
  const identifier = String(rawIdentifier || '').trim().toLowerCase();
  const type = String(userType || 'employee').trim().toLowerCase();
  if (!identifier) return { blocked: false };

  try {
    const existing = await pool.query(
      `SELECT failed_attempts, locked_until FROM login_rate_limits WHERE identifier = $1 AND user_type = $2 LIMIT 1`,
      [identifier, type]
    );
    const row = existing.rows[0];

    if (row?.locked_until && new Date(row.locked_until) > new Date()) {
      return {
        blocked: true,
        lockedUntil: row.locked_until,
        remainingText: formatRemainingTime(row.locked_until)
      };
    }

    const currentAttempts = row?.locked_until ? 0 : (row?.failed_attempts || 0);
    const nextAttempts = currentAttempts + 1;

    if (nextAttempts >= MAX_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000);
      await pool.query(
        `INSERT INTO login_rate_limits (identifier, user_type, failed_attempts, locked_until, last_failed_at)
         VALUES ($1, $2, 0, $3, NOW())
         ON CONFLICT (identifier, user_type)
         DO UPDATE SET failed_attempts = 0, locked_until = $3, last_failed_at = NOW()`,
        [identifier, type, lockedUntil]
      );
      return {
        blocked: true,
        lockedUntil: lockedUntil.toISOString(),
        remainingText: '1 hour'
      };
    }

    await pool.query(
      `INSERT INTO login_rate_limits (identifier, user_type, failed_attempts, locked_until, last_failed_at)
       VALUES ($1, $2, $3, NULL, NOW())
       ON CONFLICT (identifier, user_type)
       DO UPDATE SET failed_attempts = $3, locked_until = NULL, last_failed_at = NOW()`,
      [identifier, type, nextAttempts]
    );
    return { blocked: false, failedAttempts: nextAttempts };
  } catch (err) {
    console.error('recordLoginFailure error:', err.message);
    return { blocked: false };
  }
}

async function resetLoginRateLimit(rawIdentifier, userType) {
  await ensureTable();
  const identifier = String(rawIdentifier || '').trim().toLowerCase();
  const type = String(userType || 'employee').trim().toLowerCase();
  if (!identifier) return;

  try {
    await pool.query(
      `UPDATE login_rate_limits SET failed_attempts = 0, locked_until = NULL WHERE identifier = $1 AND user_type = $2`,
      [identifier, type]
    );
  } catch (err) {
    console.error('resetLoginRateLimit error:', err.message);
  }
}

module.exports = {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit
};
