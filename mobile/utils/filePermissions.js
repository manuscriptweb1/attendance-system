import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

function getDirectDownloadsModule() {
  return NativeModules?.DirectDownloadsModule || null;
}

export function hasNativeDirectDownloads() {
  const mod = getDirectDownloadsModule();
  return Platform.OS === 'android' && Boolean(mod?.saveBase64ToDownloads);
}

export async function openSavedPdfUri(uri) {
  if (!uri) return false;
  try {
    const mod = getDirectDownloadsModule();
    if (Platform.OS === 'android' && mod?.openContentUri) {
      await mod.openContentUri(uri, 'application/pdf');
      return true;
    }
  } catch {
    // ignore and return false
  }
  return false;
}

export async function savePdfToDownloads(fileName, base64Data) {
  const mod = getDirectDownloadsModule();
  if (Platform.OS === 'android' && mod?.saveBase64ToDownloads) {
    if (Number(Platform.Version) < 29) {
      const granted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE
      );
      if (!granted) {
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
          {
            title: 'Allow Downloads Access',
            message: 'Allow MTM Attendance to save monthly payslips to your Downloads folder.',
            buttonPositive: 'Allow',
            buttonNegative: 'Cancel',
          }
        );
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          return { saved: false, cancelled: true };
        }
      }
    }
    const savedUri = await mod.saveBase64ToDownloads(
      fileName,
      'application/pdf',
      base64Data
    );
    return { saved: true, uri: savedUri, method: 'mediastore' };
  }

  return { saved: false, needsNativeUpdate: true };
}
