const fs = require('fs');
const path = require('path');

let s3Client = null;

function isS3Configured() {
  return Boolean(
    process.env.AWS_S3_BUCKET &&
    process.env.AWS_REGION &&
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY
  );
}

function getS3Client() {
  if (!isS3Configured()) return null;
  if (!s3Client) {
    const { S3Client } = require('@aws-sdk/client-s3');
    s3Client = new S3Client({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
      }
    });
  }
  return s3Client;
}

/**
 * Creates the per-employee folder prefix in AWS S3 (or local uploads fallback)
 * and uploads a file buffer into `employees/<employeeId>/<subFolder>/<filename>`.
 */
async function uploadEmployeeFile({ employeeId, subFolder = 'documents', filename, buffer, contentType = 'application/octet-stream' }) {
  const safeEmp = String(employeeId || 'TEMP').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanName = `${Date.now()}_${String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const s3Key = `employees/${safeEmp}/${subFolder}/${cleanName}`;

  if (isS3Configured()) {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET,
        Key: s3Key,
        Body: buffer,
        ContentType: contentType
      })
    );
    const url = `https://${process.env.AWS_S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${s3Key}`;
    return { storage: 's3', key: s3Key, url };
  }

  // Local uploads fallback when AWS credentials are not yet configured
  const localDir = path.join(__dirname, '..', 'uploads', 'employees', safeEmp, subFolder);
  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(localDir, { recursive: true });
  }
  const destPath = path.join(localDir, cleanName);
  fs.writeFileSync(destPath, buffer);
  return {
    storage: 'local',
    key: s3Key,
    url: `/uploads/employees/${safeEmp}/${subFolder}/${cleanName}`
  };
}

/**
 * Moves a temporary onboarding file into the permanent `employees/<employeeId>/<subFolder>/` folder.
 */
async function promoteTempFileToEmployeeFolder({ tempUrl, employeeId, subFolder = 'documents', fallbackName = 'file.bin', contentType = 'application/octet-stream' }) {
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
    return uploaded.url;
  } catch (err) {
    console.warn('promoteTempFileToEmployeeFolder warning:', err.message);
    return tempUrl;
  }
}

module.exports = {
  isS3Configured,
  uploadEmployeeFile,
  promoteTempFileToEmployeeFolder
};
