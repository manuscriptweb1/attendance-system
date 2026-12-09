const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');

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

/**
 * Uploads a buffer directly to Supabase Storage (private bucket).
 */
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

/**
 * Creates a flat folder marker `employees/<employeeId>/.keep` in Supabase Storage.
 */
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
 * Uploads an employee file directly into the flat folder:
 * `employees/<employeeId>/<prefix>_<timestamp>_<filename>` (no sub-folders).
 */
async function uploadEmployeeFile({
  employeeId,
  subFolder = 'file', // used as filename prefix (e.g. 'photo', 'doc', 'proof')
  filename,
  buffer,
  contentType = 'application/octet-stream'
}) {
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
  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(localDir, { recursive: true });
  }
  fs.writeFileSync(path.join(localDir, finalName), buffer);
  return {
    storage: 'local',
    key: storageKey,
    url: `/uploads/employees/${safeEmp}/${finalName}`
  };
}

/**
 * Moves a temporary onboarding file into `employees/<employeeId>/` in Supabase Storage.
 */
async function promoteTempFileToEmployeeFolder({
  tempUrl,
  employeeId,
  subFolder = 'doc',
  fallbackName = 'file.bin',
  contentType = 'application/octet-stream'
}) {
  if (!tempUrl) return null;
  try {
    const rel = String(tempUrl).replace(/^\/+/, '');
    const absPath = path.join(__dirname, '..', rel);
    if (!fs.existsSync(absPath)) return tempUrl;
    const buffer = fs.readFileSync(absPath);
    const uploaded = await uploadEmployeeFile({
      employeeId,
      subFolder,
      filename: path.basename(absPath) || fallbackName,
      buffer,
      contentType
    });
    try { fs.unlinkSync(absPath); } catch {}
    return uploaded.url;
  } catch (err) {
    console.warn('promoteTempFileToEmployeeFolder warning:', err.message);
    return tempUrl;
  }
}

/**
 * Downloads/streams a file from Supabase Storage private bucket by key.
 */
async function fetchSupabaseObject(storageKey) {
  const { url, key: apiKey, bucket } = getSupabaseConfig();
  const encodedKey = String(storageKey || '').split('/').map(encodeURIComponent).join('/');
  const endpoint = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedKey}`;

  const res = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      apikey: apiKey
    }
  });
  return res;
}

module.exports = {
  isS3Configured: isSupabaseStorageConfigured,
  isSupabaseStorageConfigured,
  ensureEmployeeFolder,
  uploadEmployeeFile,
  promoteTempFileToEmployeeFolder,
  fetchSupabaseObject
};
