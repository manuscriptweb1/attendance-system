import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';

const MOBILE_DEVICE_ID_KEY = 'mtm_mobile_device_id';
let cachedDeviceId = null;

function generateUuidV4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Returns a persistent mobile device identifier for same-device Check-Out enforcement:
 * - Android: Application.getAndroidId() (survives clear-data and APK reinstall on same device)
 * - iOS: Keychain-backed UUID combined with/falling back from identifierForVendor
 */
export async function getMobileDeviceId() {
  if (cachedDeviceId) return cachedDeviceId;

  try {
    if (Platform.OS === 'android') {
      const androidId = Application.getAndroidId();
      if (androidId && String(androidId).trim()) {
        cachedDeviceId = `android:${String(androidId).trim()}`;
        return cachedDeviceId;
      }
    }

    if (Platform.OS === 'ios') {
      const existing = await SecureStore.getItemAsync(MOBILE_DEVICE_ID_KEY).catch(() => null);
      if (existing) {
        cachedDeviceId = existing;
        return cachedDeviceId;
      }
      const iosVendorId = await Application.getIosIdForVendorAsync().catch(() => null);
      const id = iosVendorId ? `ios:${iosVendorId}` : `ios:${generateUuidV4()}`;
      await SecureStore.setItemAsync(MOBILE_DEVICE_ID_KEY, id).catch(() => {});
      cachedDeviceId = id;
      return cachedDeviceId;
    }

    const stored = await SecureStore.getItemAsync(MOBILE_DEVICE_ID_KEY).catch(() => null);
    if (stored) {
      cachedDeviceId = stored;
      return cachedDeviceId;
    }
    const created = `mob:${generateUuidV4()}`;
    await SecureStore.setItemAsync(MOBILE_DEVICE_ID_KEY, created).catch(() => {});
    cachedDeviceId = created;
    return cachedDeviceId;
  } catch {
    const fallback = `mob:${generateUuidV4()}`;
    cachedDeviceId = fallback;
    return fallback;
  }
}

export default getMobileDeviceId;
