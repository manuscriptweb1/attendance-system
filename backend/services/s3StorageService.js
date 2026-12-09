const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');

const MAX_IMAGE_BYTES = 1 * 1024 * 1024; // 1 MB
const MAX_PDF_BYTES = 2 * 1024 * 1024;   // 2 MB

function validateFileSize({ mimetype = '', size = 0, originalname = '' }) {
  const mime = String(mimetype || '').toLowerCase();
  const ext = path.extname(String(originalname || '')).toLowerCase();
  const isPdf = mime === 'application/pdf' || ext === '.pdf';
  if (isPdf) {
    if (size > MAX_PDF_BYTES) {
      const err = new Error('PDF file size must be 2 MB or less.');
      err.statusCode = 400;
      throw err;
    }
    return;
  }
  if (size > MAX_IMAGE_BYTES) {
    const err = new Error('Image file size must be 1 MB or less.');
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

module.exports = {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  validateFileSize,
  isS3Configured: isSupabaseStorageConfigured,
  isSupabaseStorageConfigured,
  ensureEmployeeFolder,
  uploadEmployeeFile,
  uploadOnboardingFile,
  moveOnboardingFileToEmployee,
  deleteOnboardingFolder,
  fetchSupabaseObject
};
