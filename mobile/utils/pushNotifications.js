import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { registerPushToken, removePushToken } from '../services/api';

/**
 * Configure foreground notification presentation so pushes ALSO appear
 * in the native mobile notification panel at the top even while app is open.
 */
export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

let lastPushState = {
  status: 'idle',
  token: null,
  error: null,
  updatedAt: null,
};

export function getPushRegistrationState() {
  return lastPushState;
}

/**
 * Ensure Android high-priority notification channel exists
 * so incoming push notifications drop down as heads-up banners.
 */
export async function ensureAndroidNotificationChannel() {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General & Company Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#2563EB',
      showBadge: true,
      enableVibrate: true,
    });
  } catch {
    // Ignore on unsupported environments
  }
}

/**
 * Request notification permissions (if needed), obtain the device's
 * Expo Push Token, and register it securely with the backend.
 * Returns structured registration details so Settings can report exact state.
 *
 * @param {boolean} promptIfUndetermined
 * @returns {Promise<{ ok: boolean, token: string|null, reason: string|null }>}
 */
export async function registerDeviceForPushNotificationsDetailed(promptIfUndetermined = true) {
  try {
    await ensureAndroidNotificationChannel();

    if (!Device.isDevice) {
      lastPushState = {
        status: 'unsupported',
        token: null,
        error: 'Push notifications require a physical device.',
        updatedAt: Date.now(),
      };
      return { ok: false, token: null, reason: lastPushState.error };
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted' && promptIfUndetermined) {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      lastPushState = {
        status: 'denied',
        token: null,
        error: 'Notification permission not granted.',
        updatedAt: Date.now(),
      };
      return { ok: false, token: null, reason: lastPushState.error };
    }

    // Use native FCM device token directly (no Expo account / projectId required)
    const tokenResponse = await Notifications.getDevicePushTokenAsync();
    const token =
      typeof tokenResponse?.data === 'string'
        ? tokenResponse.data
        : tokenResponse?.data
        ? String(tokenResponse.data)
        : null;

    if (token) {
      await registerPushToken(token);
      lastPushState = {
        status: 'registered',
        token,
        error: null,
        updatedAt: Date.now(),
      };
      return { ok: true, token, reason: null };
    }

    lastPushState = {
      status: 'error',
      token: null,
      error: 'Empty push token returned by device.',
      updatedAt: Date.now(),
    };
    return { ok: false, token: null, reason: lastPushState.error };
  } catch (err) {
    const msg = err?.message || 'Push token registration failed.';
    lastPushState = {
      status: 'error',
      token: null,
      error: msg,
      updatedAt: Date.now(),
    };
    return { ok: false, token: null, reason: msg };
  }
}

/**
 * Request notification permissions (if needed), obtain the device's
 * Expo Push Token, and register it securely with the backend.
 * Fails gracefully without throwing on simulators or offline states.
 *
 * @param {boolean} promptIfUndetermined - Pass false for silent background sync
 * @returns {Promise<string|null>}
 */
export async function registerDeviceForPushNotificationsAsync(promptIfUndetermined = true) {
  const res = await registerDeviceForPushNotificationsDetailed(promptIfUndetermined);
  return res.token;
}

/**
 * Unregister device push token from backend during sign-out.
 */
export async function unregisterDevicePushTokenAsync() {
  try {
    await removePushToken();
  } catch {
    // Ignore network errors during sign-out
  }
}
