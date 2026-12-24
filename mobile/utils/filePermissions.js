import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

export const PAYSLIP_DIR_URI_KEY = 'payslip_download_dir_uri_v1';
export const FILES_PERMISSION_ASKED_KEY = 'files_permission_prompted_v1';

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
  const uri = await getSavedDownloadsDirUri();
  return Boolean(uri);
}

export async function requestFilesPermission() {
  if (Platform.OS !== 'android') {
    return { granted: true, directoryUri: null };
  }
  try {
    const defaultDownloadsUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
    const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(defaultDownloadsUri);
    if (perm?.granted && perm?.directoryUri) {
      await AsyncStorage.setItem(PAYSLIP_DIR_URI_KEY, perm.directoryUri);
      await AsyncStorage.setItem(FILES_PERMISSION_ASKED_KEY, 'true').catch(() => {});
      return { granted: true, directoryUri: perm.directoryUri };
    }
    return { granted: false, directoryUri: null };
  } catch {
    return { granted: false, directoryUri: null };
  }
}

export async function revokeFilesPermission() {
  try {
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
