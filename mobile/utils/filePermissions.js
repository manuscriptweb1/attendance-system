import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

export const PAYSLIP_DIR_URI_KEY = 'payslip_download_dir_uri_v1';
export const FILES_PERMISSION_ASKED_KEY = 'files_permission_prompted_v1';
export const FILES_DIRECT_ALLOWED_KEY = 'files_direct_downloads_allowed_v1';

const { DirectDownloadsModule } = NativeModules;

export function hasNativeDirectDownloads() {
  return Platform.OS === 'android' && Boolean(DirectDownloadsModule?.saveBase64ToDownloads);
}

export async function getSavedDownloadsDirUri() {
  if (Platform.OS !== 'android') return null;
  try {
    return await AsyncStorage.getItem(PAYSLIP_DIR_URI_KEY);
  } catch {
    return null;
  }
}

export async function hasFilesPermission() {
  if (Platform.OS !== 'android') return true;
  try {
    if (hasNativeDirectDownloads()) {
      if (Number(Platform.Version) < 29) {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE
        );
        if (!granted) return false;
      }
      const allowed = await AsyncStorage.getItem(FILES_DIRECT_ALLOWED_KEY);
      return allowed === 'true';
    }
    const uri = await getSavedDownloadsDirUri();
    return Boolean(uri);
  } catch {
    return false;
  }
}

export async function requestFilesPermission() {
  if (Platform.OS !== 'android') {
    return { granted: true, directoryUri: null, nativeDirect: false };
  }
  try {
    if (hasNativeDirectDownloads()) {
      if (Number(Platform.Version) < 29) {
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
          return { granted: false, directoryUri: null, nativeDirect: true };
        }
      }
      await AsyncStorage.setItem(FILES_DIRECT_ALLOWED_KEY, 'true');
      await AsyncStorage.setItem(FILES_PERMISSION_ASKED_KEY, 'true').catch(() => {});
      return { granted: true, directoryUri: null, nativeDirect: true };
    }

    const defaultDownloadsUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
    const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(defaultDownloadsUri);
    if (perm?.granted && perm?.directoryUri) {
      await AsyncStorage.setItem(PAYSLIP_DIR_URI_KEY, perm.directoryUri);
      await AsyncStorage.setItem(FILES_PERMISSION_ASKED_KEY, 'true').catch(() => {});
      return { granted: true, directoryUri: perm.directoryUri, nativeDirect: false };
    }
    return { granted: false, directoryUri: null, nativeDirect: false };
  } catch {
    return { granted: false, directoryUri: null, nativeDirect: false };
  }
}

export async function revokeFilesPermission() {
  try {
    await AsyncStorage.removeItem(FILES_DIRECT_ALLOWED_KEY);
    await AsyncStorage.removeItem(PAYSLIP_DIR_URI_KEY);
    return true;
  } catch {
    return false;
  }
}

export async function writeBase64PdfToSavedDir(dirUri, fileName, base64Data) {
  const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
    dirUri,
    fileName,
    'application/pdf'
  );
  await FileSystem.writeAsStringAsync(destUri, base64Data, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return destUri;
}

export async function openSavedPdfUri(uri) {
  if (!uri) return false;
  try {
    if (Platform.OS === 'android' && DirectDownloadsModule?.openContentUri) {
      await DirectDownloadsModule.openContentUri(uri, 'application/pdf');
      return true;
    }
  } catch {
    // ignore and return false
  }
  return false;
}

export async function savePdfToDownloads(fileName, base64Data) {
  if (hasNativeDirectDownloads()) {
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
    const savedUri = await DirectDownloadsModule.saveBase64ToDownloads(
      fileName,
      'application/pdf',
      base64Data
    );
    return { saved: true, uri: savedUri, method: 'mediastore' };
  }

  let savedDirUri = await getSavedDownloadsDirUri();
  if (savedDirUri) {
    try {
      await writeBase64PdfToSavedDir(savedDirUri, fileName, base64Data);
      return { saved: true, uri: savedDirUri, method: 'saf' };
    } catch {
      await revokeFilesPermission();
      savedDirUri = null;
    }
  }

  const perm = await requestFilesPermission();
  if (perm.granted && perm.directoryUri) {
    await writeBase64PdfToSavedDir(perm.directoryUri, fileName, base64Data);
    return { saved: true, uri: perm.directoryUri, method: 'saf' };
  }

  return { saved: false, cancelled: true };
}
