const fs = require('fs');
const path = require('path');
const pool = require('../config/database');

let messagingInstance = null;
let initAttempted = false;

function getFirebaseMessaging() {
  if (initAttempted) return messagingInstance;
  initAttempted = true;

  try {
    const { initializeApp, getApps, cert } = require('firebase-admin/app');
    const { getMessaging } = require('firebase-admin/messaging');
    let serviceAccount = null;

    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
      const decoded = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8');
      serviceAccount = JSON.parse(decoded);
    } else {
      const localKeyPath = path.join(__dirname, '..', 'config', 'firebase-service-account.json');
      if (fs.existsSync(localKeyPath)) {
        serviceAccount = JSON.parse(fs.readFileSync(localKeyPath, 'utf8'));
      }
    }

    if (serviceAccount && typeof serviceAccount.private_key === 'string') {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }

    if (!serviceAccount) {
      console.warn('⚠️ Firebase push disabled: no FIREBASE_SERVICE_ACCOUNT_JSON or config/firebase-service-account.json found.');
      return null;
    }

    if (getApps().length === 0) {
      initializeApp({
        credential: cert(serviceAccount)
      });
    }

    messagingInstance = getMessaging();
    console.log('✅ Firebase Admin SDK initialized for direct FCM push notifications.');
    return messagingInstance;
  } catch (err) {
    console.warn('⚠️ Failed to initialize Firebase Admin SDK:', err.message);
    return null;
  }
}

/**
 * Send a direct FCM push notification to an employee's registered device token.
 * Automatically clears stale/unregistered tokens.
 */
async function sendPushToEmployee({ employeeId, title, body, data = {} }) {
  try {
    const messaging = getFirebaseMessaging();
    if (!messaging || !employeeId) return false;

    const empRes = await pool.query(
      `SELECT push_token FROM employees WHERE employee_id = $1 LIMIT 1`,
      [String(employeeId)]
    );
    const token = empRes.rows[0]?.push_token;
    if (!token) return false;

    // FCM data values must all be strings
    const stringData = {};
    Object.entries(data || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        stringData[k] = typeof v === 'string' ? v : JSON.stringify(v);
      }
    });

    await messaging.send({
      token,
      notification: {
        title: String(title),
        body: String(body)
      },
      data: stringData,
      android: {
        priority: 'high',
        notification: {
          channelId: 'default',
          sound: 'default'
        }
      }
    });

    return true;
  } catch (err) {
    const code = err?.code || err?.errorInfo?.code || '';
    if (
      code === 'messaging/registration-token-not-registered' ||
      code === 'messaging/invalid-registration-token'
    ) {
      await pool
        .query(`UPDATE employees SET push_token = NULL WHERE employee_id = $1`, [String(employeeId)])
        .catch(() => {});
    }
    console.warn('FCM sendPushToEmployee warning:', err.message);
    return false;
  }
}

module.exports = { getFirebaseMessaging, sendPushToEmployee };
