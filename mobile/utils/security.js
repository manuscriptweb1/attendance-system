import { NativeModules, Platform } from 'react-native';
import * as Device from 'expo-device';

const { DeviceSecurityModule } = NativeModules;

const isLocalDev = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);

/**
 * Security & Environment verification for production mobile app.
 * Blocks built APKs from opening whenever Android Developer Options or USB Debugging (ADB) is enabled.
 */
export async function checkDeviceSecurity() {
  const result = {
    isPhysical: Device.isDevice,
    isRooted: false,
    developerOptionsEnabled: false,
    usbDebuggingEnabled: false,
    blocked: false,
    modelName: Device.modelName || 'Unknown Device',
    osName: Device.osName || 'Unknown OS',
    osVersion: Device.osVersion || '',
    warning: null,
  };

  try {
    if (typeof Device.isRootedExperimentalAsync === 'function') {
      result.isRooted = await Device.isRootedExperimentalAsync();
    }
  } catch (e) {
    // Graceful fallback if platform call is unavailable
  }

  if (Platform.OS === 'android' && DeviceSecurityModule?.getSecurityFlags) {
    try {
      const flags = await DeviceSecurityModule.getSecurityFlags();
      result.developerOptionsEnabled = Boolean(flags?.developerOptionsEnabled);
      result.usbDebuggingEnabled = Boolean(flags?.usbDebuggingEnabled);
    } catch {
      // Native check fallback
    }
  }

  // Enforce strictly on all built APKs (allow local Metro __DEV__ debugging only)
  if (!isLocalDev && (result.developerOptionsEnabled || result.usbDebuggingEnabled)) {
    result.blocked = true;
  }

  if (result.isRooted) {
    result.warning =
      'Security Notice: This device appears to have root or modified system access. For security, biometric credentials may be restricted.';
  }

  return result;
}

export default {
  checkDeviceSecurity,
};
