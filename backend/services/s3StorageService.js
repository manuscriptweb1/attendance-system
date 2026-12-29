const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PDF_BYTES = 5 * 1024 * 1024;   // 5 MB

function validateFileSize({ mimetype = '', size = 0, originalname = '' }) {
  const mime = String(mimetype || '').toLowerCase();
  const ext = path.extname(String(originalname || '')).toLowerCase();
  const isPdf = mime === 'application/pdf' || ext === '.pdf';
  if (isPdf) {
    if (size > MAX_PDF_BYTES) {
      const err = new Error('PDF file size must be 5 MB or less.');
      err.statusCode = 400;
      throw err;
    }
    return;
  }
  if (size > MAX_IMAGE_BYTES) {
    const err = new Error('Image file size must be 5 MB or less.');
    err.statusCode = 400;
    throw err;
  }
}

function isSupabaseStorageConfigured() {
  return Boolean(
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.SUPABASE_STORAGE_BUCKET || 'employee-files')
  );
}

function getSupabaseConfig() {
  return {
    url: String(process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    key: String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    bucket: String(process.env.SUPABASE_STORAGE_BUCKET || 'employee-files').trim()
  };
}

function sanitizeEmpFolder(employeeId) {
  return String(employeeId || 'TEMP').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

async function putSupabaseObject({ key, buffer, contentType = 'application/octet-stream' }) {
  const { url, key: apiKey, bucket } = getSupabaseConfig();
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  const endpoint = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedKey}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      apikey: apiKey,
      'Content-Type': contentType,
      'x-upsert': 'true'
    },
    body: buffer
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Supabase upload failed (${res.status}): ${errText}`);
  }
  return key;
}

async function deleteSupabaseObjects(keys = []) {
  const cleanKeys = (keys || []).filter(Boolean);
  if (cleanKeys.length === 0 || !isSupabaseStorageConfigured()) return;
  const { url, key: apiKey, bucket } = getSupabaseConfig();
  const endpoint = `${url}/storage/v1/object/${encodeURIComponent(bucket)}`;
  await fetch(endpoint, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      apikey: apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prefixes: cleanKeys })
  }).catch((err) => console.warn('deleteSupabaseObjects warning:', err.message));
}

async function ensureEmployeeFolder(employeeId) {
  const safeEmp = sanitizeEmpFolder(employeeId);
  const key = `employees/${safeEmp}/.keep`;
  if (!isSupabaseStorageConfigured()) {
    const localDir = path.join(__dirname, '..', 'uploads', 'employees', safeEmp);
    if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
    return { storage: 'local', key };
  }
  await putSupabaseObject({
    key,
    buffer: Buffer.from('MTM Employee Folder'),
    contentType: 'text/plain'
  });
  return { storage: 'supabase', key };
}

/**
 * Uploads an employee file directly into `employees/<employeeId>/<prefix>_<timestamp>_<filename>`.
 */
async function uploadEmployeeFile({
  employeeId,
  subFolder = 'file',
  filename,
  buffer,
  contentType = 'application/octet-stream'
}) {
  validateFileSize({ mimetype: contentType, size: buffer?.length || 0, originalname: filename });
  const safeEmp = sanitizeEmpFolder(employeeId);
  const safePrefix = String(subFolder || 'file').replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanOrig = String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const finalName = `${safePrefix}_${Date.now()}_${cleanOrig}`;
  const storageKey = `employees/${safeEmp}/${finalName}`;

  if (isSupabaseStorageConfigured()) {
    await putSupabaseObject({ key: storageKey, buffer, contentType });
    return {
      storage: 'supabase',
      key: storageKey,
      url: `/api/public/storage/file?key=${encodeURIComponent(storageKey)}`
    };
  }

  const localDir = path.join(__dirname, '..', 'uploads', 'employees', safeEmp);
  if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, finalName), buffer);
  return {
    storage: 'local',
    key: storageKey,
    url: `/uploads/employees/${safeEmp}/${finalName}`
  };
}

/**
 * Uploads an onboarding file into `onboarding/<applicationId>/<prefix>_<timestamp>_<filename>`.
 */
async function uploadOnboardingFile({
  applicationId,
  prefix = 'file',
  filename,
  buffer,
  contentType = 'application/octet-stream'
}) {
  validateFileSize({ mimetype: contentType, size: buffer?.length || 0, originalname: filename });
  const safeApp = sanitizeEmpFolder(applicationId);
  const cleanOrig = String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const finalName = `${prefix}_${Date.now()}_${cleanOrig}`;
  const storageKey = `onboarding/${safeApp}/${finalName}`;

  if (isSupabaseStorageConfigured()) {
    await putSupabaseObject({ key: storageKey, buffer, contentType });
    return {
      storage: 'supabase',
      key: storageKey,
      url: `/api/public/storage/file?key=${encodeURIComponent(storageKey)}`
    };
  }

  const localDir = path.join(__dirname, '..', 'uploads', 'onboarding', safeApp);
  if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, finalName), buffer);
  return {
    storage: 'local',
    key: storageKey,
    url: `/uploads/onboarding/${safeApp}/${finalName}`
  };
}

/**
 * Downloads/streams a file from Supabase Storage private bucket by key.
 */
async function fetchSupabaseObject(storageKey) {
  const { url, key: apiKey, bucket } = getSupabaseConfig();
  const encodedKey = String(storageKey || '').split('/').map(encodeURIComponent).join('/');
  const endpoint = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedKey}`;

  return fetch(endpoint, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      apikey: apiKey
    }
  });
}

/**
 * Moves a file from `onboarding/<appId>/...` into `employees/<employeeId>/...`
 * and deletes the old `onboarding/<appId>/...` object from Supabase Storage.
 */
async function moveOnboardingFileToEmployee({
  sourceKeyOrUrl,
  employeeId,
  prefix = 'doc',
  fallbackName = 'file.bin',
  contentType = 'application/octet-stream'
}) {
  if (!sourceKeyOrUrl) return null;
  try {
    let storageKey = String(sourceKeyOrUrl);
    if (storageKey.includes('key=')) {
      storageKey = decodeURIComponent(storageKey.split('key=')[1]);
    }

    let buffer = null;
    if (isSupabaseStorageConfigured() && storageKey.startsWith('onboarding/')) {
      const dl = await fetchSupabaseObject(storageKey);
      if (dl.ok) {
        const ab = await dl.arrayBuffer();
        buffer = Buffer.from(ab);
        contentType = dl.headers.get('content-type') || contentType;
      }
    } else {
      const absPath = path.join(__dirname, '..', storageKey.replace(/^\/+/, ''));
      if (fs.existsSync(absPath)) {
        buffer = fs.readFileSync(absPath);
      }
    }

    if (!buffer) return sourceKeyOrUrl;

    const uploaded = await uploadEmployeeFile({
      employeeId,
      subFolder: prefix,
      filename: path.basename(storageKey) || fallbackName,
      buffer,
      contentType
    });

    if (isSupabaseStorageConfigured() && storageKey.startsWith('onboarding/')) {
      await deleteSupabaseObjects([storageKey]);
    }
    return uploaded.url;
  } catch (err) {
    console.warn('moveOnboardingFileToEmployee warning:', err.message);
    return sourceKeyOrUrl;
  }
}

/**
 * Deletes the entire `onboarding/<applicationId>/` folder contents in Supabase Storage.
 */
async function deleteOnboardingFolder(applicationId) {
  const safeApp = sanitizeEmpFolder(applicationId);
  if (!isSupabaseStorageConfigured()) {
    const localDir = path.join(__dirname, '..', 'uploads', 'onboarding', safeApp);
    if (fs.existsSync(localDir)) fs.rmSync(localDir, { recursive: true, force: true });
    return;
  }
  const { url, key: apiKey, bucket } = getSupabaseConfig();
  const listRes = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      apikey: apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prefix: `onboarding/${safeApp}/`, limit: 100 })
  });
  if (listRes.ok) {
    const items = await listRes.json().catch(() => []);
    const keys = (items || []).map((i) => `onboarding/${safeApp}/${i.name}`);
    if (keys.length > 0) await deleteSupabaseObjects(keys);
  }
}

/**
 * Uploads an attendance selfie into `attendance-selfies/<employeeId>/<dateStr>_<action>.jpg`.
 */
async function uploadAttendanceSelfie({
  employeeId,
  dateStr,
  action = 'checkin',
  buffer,
  contentType = 'image/jpeg'
}) {
  const safeEmp = sanitizeEmpFolder(employeeId);
  const safeDate = String(dateStr || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
  const safeAction = action === 'checkout' ? 'checkout' : 'checkin';
  const finalName = `${safeDate}_${safeAction}.jpg`;
  const storageKey = `attendance-selfies/${safeEmp}/${finalName}`;

  if (isSupabaseStorageConfigured()) {
    await putSupabaseObject({ key: storageKey, buffer, contentType });
    return {
      storage: 'supabase',
      key: storageKey,
      url: `/api/public/storage/file?key=${encodeURIComponent(storageKey)}`
    };
  }

  const localDir = path.join(__dirname, '..', 'uploads', 'attendance-selfies', safeEmp);
  if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, finalName), buffer);
  return {
    storage: 'local',
    key: storageKey,
    url: `/uploads/attendance-selfies/${safeEmp}/${finalName}`
  };
}

/**
 * Deletes attendance selfies older than `days` (default 7 days) from `attendance-selfies/`.
 */
async function cleanupOldAttendanceSelfies(days = 7) {
  try {
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
    if (!isSupabaseStorageConfigured()) {
      const baseDir = path.join(__dirname, '..', 'uploads', 'attendance-selfies');
      if (!fs.existsSync(baseDir)) return 0;
      let deleted = 0;
      for (const empDir of fs.readdirSync(baseDir)) {
        const fullEmpDir = path.join(baseDir, empDir);
        if (!fs.statSync(fullEmpDir).isDirectory()) continue;
        for (const file of fs.readdirSync(fullEmpDir)) {
          const fp = path.join(fullEmpDir, file);
          if (fs.statSync(fp).mtimeMs < cutoffMs) {
            fs.unlinkSync(fp);
            deleted++;
          }
        }
      }
      return deleted;
    }

    const { url, key: apiKey, bucket } = getSupabaseConfig();
    const listFoldersRes = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, apikey: apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: 'attendance-selfies/', limit: 500 })
    });
    if (!listFoldersRes.ok) return 0;
    const folders = await listFoldersRes.json().catch(() => []);
    const toDelete = [];

    for (const item of folders || []) {
      if (!item?.name) continue;
      if (item.id === null) {
        // Subfolder (employee_id)
        const subRes = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, apikey: apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix: `attendance-selfies/${item.name}/`, limit: 500 })
        });
        if (subRes.ok) {
          const files = await subRes.json().catch(() => []);
          for (const f of files || []) {
            if (!f?.name || f.id === null) continue;
            const ts = new Date(f.created_at || f.updated_at || 0).getTime();
            if (ts && ts < cutoffMs) {
              toDelete.push(`attendance-selfies/${item.name}/${f.name}`);
            }
          }
        }
      } else {
        const ts = new Date(item.created_at || item.updated_at || 0).getTime();
        if (ts && ts < cutoffMs) {
          toDelete.push(`attendance-selfies/${item.name}`);
        }
      }
    }

    if (toDelete.length > 0) {
      await deleteSupabaseObjects(toDelete);
      console.log(`🧹 Cleaned up ${toDelete.length} attendance selfie(s) older than ${days} days.`);
    }
    return toDelete.length;
  } catch (err) {
    console.warn('cleanupOldAttendanceSelfies warning:', err.message);
    return 0;
  }
}

async function uploadTempDraftFile({
  folderId,
  docName = 'file',
  buffer,
  contentType = 'application/octet-stream'
}) {
  const safeFolder = sanitizeEmpFolder(folderId);
  const safeDoc = String(docName || 'file').replace(/[^a-zA-Z0-9_-]/g, '');
  const ext = contentType.includes('pdf') ? 'pdf' : contentType.includes('png') ? 'png' : 'jpg';
  const finalName = `${safeDoc}_${Date.now()}.${ext}`;
  const storageKey = `temp-drafts/${safeFolder}/${finalName}`;

  if (isSupabaseStorageConfigured()) {
    await putSupabaseObject({ key: storageKey, buffer, contentType });
    return {
      storage: 'supabase',
      key: storageKey,
      url: `/api/public/storage/file?key=${encodeURIComponent(storageKey)}`
    };
  }

  const localDir = path.join(__dirname, '..', 'uploads', 'temp-drafts', safeFolder);
  if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, finalName), buffer);
  return {
    storage: 'local',
    key: storageKey,
    url: `/uploads/temp-drafts/${safeFolder}/${finalName}`
  };
}

async function deleteStorageFileByUrl(fileUrl) {
  try {
    if (!fileUrl || typeof fileUrl !== 'string') return;
    const raw = fileUrl.trim();
    if (!raw) return;

    if (raw.includes('/api/public/storage/file')) {
      const idx = raw.indexOf('key=');
      if (idx === -1) return;
      const key = decodeURIComponent(raw.slice(idx + 4).split('&')[0]);
      if (key && isSupabaseStorageConfigured()) {
        await deleteSupabaseObjects([key]);
      }
      return;
    }

    if (raw.startsWith('/uploads/')) {
      const uploadsRoot = path.resolve(__dirname, '..', 'uploads');
      const targetPath = path.resolve(__dirname, '..', raw.replace(/^\/+/, ''));
      if (targetPath.startsWith(uploadsRoot) && fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    }
  } catch (err) {
    console.warn('deleteStorageFileByUrl warning:', err.message);
  }
}

async function uploadProfileRequestFile({
  requestNumber,
  subFolder = 'proof',
  filename,
  buffer,
  contentType = 'application/octet-stream'
}) {
  validateFileSize({ mimetype: contentType, size: buffer?.length || 0, originalname: filename });
  const safeReq = sanitizeEmpFolder(requestNumber);
  const safePrefix = String(subFolder || 'proof').replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanOrig = String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const finalName = `${safePrefix}_${Date.now()}_${cleanOrig}`;
  const storageKey = `employee-requests/${safeReq}/${finalName}`;

  if (isSupabaseStorageConfigured()) {
    await putSupabaseObject({ key: storageKey, buffer, contentType });
    return {
      storage: 'supabase',
      key: storageKey,
      url: `/api/public/storage/file?key=${encodeURIComponent(storageKey)}`
    };
  }

  const localDir = path.join(__dirname, '..', 'uploads', 'employee-requests', safeReq);
  if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, finalName), buffer);
  return {
    storage: 'local',
    key: storageKey,
    url: `/uploads/employee-requests/${safeReq}/${finalName}`
  };
}

async function moveProfileRequestFileToEmployee({
  sourceKeyOrUrl,
  employeeId,
  prefix = 'proof',
  fallbackName = 'file.bin',
  contentType = 'application/octet-stream'
}) {
  if (!sourceKeyOrUrl) return null;
  try {
    let storageKey = String(sourceKeyOrUrl);
    if (storageKey.includes('key=')) {
      storageKey = decodeURIComponent(storageKey.split('key=')[1].split('&')[0]);
    }
    if (!storageKey.includes('employee-requests/')) {
      return sourceKeyOrUrl;
    }

    let buffer = null;
    if (isSupabaseStorageConfigured()) {
      const dl = await fetchSupabaseObject(storageKey);
      if (dl.ok) {
        const ab = await dl.arrayBuffer();
        buffer = Buffer.from(ab);
        contentType = dl.headers.get('content-type') || contentType;
      }
    } else {
      const absPath = path.join(__dirname, '..', storageKey.replace(/^\/+/, ''));
      if (fs.existsSync(absPath)) {
        buffer = fs.readFileSync(absPath);
      }
    }

    if (!buffer) return sourceKeyOrUrl;

    const uploaded = await uploadEmployeeFile({
      employeeId,
      subFolder: prefix,
      filename: path.basename(storageKey) || fallbackName,
      buffer,
      contentType
    });

    await deleteStorageFileByUrl(sourceKeyOrUrl);
    return uploaded.url;
  } catch (err) {
    console.warn('moveProfileRequestFileToEmployee warning:', err.message);
    return sourceKeyOrUrl;
  }
}

module.exports = {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  validateFileSize,
  isS3Configured: isSupabaseStorageConfigured,
  isSupabaseStorageConfigured,
  ensureEmployeeFolder,
  uploadEmployeeFile,
  uploadProfileRequestFile,
  moveProfileRequestFileToEmployee,
  uploadOnboardingFile,
  moveOnboardingFileToEmployee,
  deleteOnboardingFolder,
  fetchSupabaseObject,
  uploadAttendanceSelfie,
  cleanupOldAttendanceSelfies,
  uploadTempDraftFile,
  deleteStorageFileByUrl
};
