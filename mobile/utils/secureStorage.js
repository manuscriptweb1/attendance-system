/**
 * Hardware-Backed AES-256 Encrypted Storage via expo-secure-store
 * Strictly adheres to Mobile-app.txt Section 4.2
 */
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'mtm_access_token';
const REFRESH_TOKEN_KEY = 'mtm_refresh_token';
const USER_KEY = 'mtm_user_data';
const BIOMETRIC_KEY = 'mtm_biometric_enabled';
const APP_PIN_KEY = 'mtm_app_lock_pin';
const APP_LOCK_ENABLED_KEY = 'mtm_app_lock_enabled';
const APP_LOCK_TIMEOUT_KEY = 'mtm_app_lock_timeout';
const LAST_LOCK_ACTIVITY_KEY = 'mtm_app_last_lock_activity';
const LEGACY_SAVED_COMPANY_CODE_KEY = 'mtm_saved_company_code';
const LEGACY_SAVED_EMPLOYEE_ID_KEY = 'mtm_saved_employee_id';
const LEGACY_SAVED_ACCOUNTS_KEY = 'mtm_saved_accounts_v1';
const LEGACY_REMEMBER_CREDENTIALS_KEY = 'mtm_remember_credentials';
const PIN_LOCK_STATE_KEY = 'mtm_pin_lock_state';
const COMPANY_TIMEZONE_KEY = 'mtm_company_timezone';

// In-memory read-through cache eliminates repeated Android Keystore IPC stalls on every API request
const memoryCache = new Map();

async function getCachedSecureItem(key) {
  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }
  const value = await SecureStore.getItemAsync(key);
  memoryCache.set(key, value ?? null);
  return value ?? null;
}

async function setCachedSecureItem(key, value) {
  if (value === null || value === undefined || value === '') {
    memoryCache.set(key, null);
    await SecureStore.deleteItemAsync(key);
    return;
  }
  const strVal = String(value);
  memoryCache.set(key, strVal);
  await SecureStore.setItemAsync(key, strVal);
}

export const clearSavedLoginCredentials = async () => {
  await Promise.all([
    setCachedSecureItem(LEGACY_SAVED_COMPANY_CODE_KEY, null).catch(() => {}),
    setCachedSecureItem(LEGACY_SAVED_EMPLOYEE_ID_KEY, null).catch(() => {}),
    setCachedSecureItem(LEGACY_SAVED_ACCOUNTS_KEY, null).catch(() => {}),
    setCachedSecureItem(LEGACY_REMEMBER_CREDENTIALS_KEY, null).catch(() => {}),
  ]);
};

export const setAccessToken = async (token) => {
  await setCachedSecureItem(ACCESS_TOKEN_KEY, token || null);
};

export const getAccessToken = async () => {
  return await getCachedSecureItem(ACCESS_TOKEN_KEY);
};

export const setRefreshToken = async (token) => {
  await setCachedSecureItem(REFRESH_TOKEN_KEY, token || null);
};

export const getRefreshToken = async () => {
  return await getCachedSecureItem(REFRESH_TOKEN_KEY);
};

export const setUserData = async (user) => {
  if (!user) {
    memoryCache.set(USER_KEY, null);
    await SecureStore.deleteItemAsync(USER_KEY);
  } else {
    const serialized = JSON.stringify(user);
    memoryCache.set(USER_KEY, serialized);
    await SecureStore.setItemAsync(USER_KEY, serialized);
  }
};

export const getUserData = async () => {
  const data = await getCachedSecureItem(USER_KEY);
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
};

export const setBiometricEnabled = async (enabled) => {
  await setCachedSecureItem(BIOMETRIC_KEY, enabled ? 'true' : 'false');
};

export const isBiometricEnabled = async () => {
  const val = await getCachedSecureItem(BIOMETRIC_KEY);
  return val === 'true';
};

export const setAppPin = async (pin) => {
  await setCachedSecureItem(APP_PIN_KEY, pin ? String(pin) : null);
};

export const getAppPin = async () => {
  return await getCachedSecureItem(APP_PIN_KEY);
};

export const setAppLockEnabled = async (enabled) => {
  await setCachedSecureItem(APP_LOCK_ENABLED_KEY, enabled ? 'true' : 'false');
};

export const isAppLockEnabled = async () => {
  const val = await getCachedSecureItem(APP_LOCK_ENABLED_KEY);
  return val === 'true';
};

export const setAppLockTimeout = async (timeout) => {
  const allowed = ['immediate', '5m', '15m'];
  const clean = allowed.includes(timeout) ? timeout : 'immediate';
  await setCachedSecureItem(APP_LOCK_TIMEOUT_KEY, clean);
};

export const getAppLockTimeout = async () => {
  const val = await getCachedSecureItem(APP_LOCK_TIMEOUT_KEY);
  return ['immediate', '5m', '15m'].includes(val) ? val : 'immediate';
};

export const setLastLockActivityAt = async (timestampMs) => {
  await setCachedSecureItem(
    LAST_LOCK_ACTIVITY_KEY,
    timestampMs ? String(timestampMs) : null
  );
};

export const getLastLockActivityAt = async () => {
  const val = await getCachedSecureItem(LAST_LOCK_ACTIVITY_KEY);
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
};

export const clearAuthSession = async () => {
  memoryCache.set(ACCESS_TOKEN_KEY, null);
  memoryCache.set(REFRESH_TOKEN_KEY, null);
  memoryCache.set(USER_KEY, null);
  memoryCache.set(LAST_LOCK_ACTIVITY_KEY, null);
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
    SecureStore.deleteItemAsync(LAST_LOCK_ACTIVITY_KEY),
  ]);
};

export const setPinLockState = async (stateObj) => {
  if (!stateObj) {
    memoryCache.set(PIN_LOCK_STATE_KEY, null);
    await SecureStore.deleteItemAsync(PIN_LOCK_STATE_KEY);
  } else {
    const serialized = JSON.stringify(stateObj);
    memoryCache.set(PIN_LOCK_STATE_KEY, serialized);
    await SecureStore.setItemAsync(PIN_LOCK_STATE_KEY, serialized);
  }
};

export const getPinLockState = async () => {
  const raw = await getCachedSecureItem(PIN_LOCK_STATE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const clearPinLockState = async () => {
  memoryCache.set(PIN_LOCK_STATE_KEY, null);
  await SecureStore.deleteItemAsync(PIN_LOCK_STATE_KEY);
};

export const setStoredCompanyTimezone = async (tz) => {
  if (!tz) return;
  await setCachedSecureItem(COMPANY_TIMEZONE_KEY, String(tz));
};

export const getStoredCompanyTimezone = async () => {
  return await getCachedSecureItem(COMPANY_TIMEZONE_KEY);
};
