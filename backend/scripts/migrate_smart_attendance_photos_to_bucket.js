require('dotenv').config();
const pool = require('../config/database');
const { uploadEmployeeFile } = require('../services/s3StorageService');

async function migrateSmartAttendancePhotos() {
  const res = await pool.query(`
    SELECT f.employee_id, f.card_photo, f.photo_data, e.photo_url
    FROM employee_face_profiles f
    JOIN employees e ON e.employee_id = f.employee_id
    WHERE (f.card_photo IS NOT NULL OR f.photo_data IS NOT NULL)
    ORDER BY f.employee_id
  `);

  console.log(`Found ${res.rows.length} Smart Attendance face profile(s) with images.`);
  let migrated = 0;

  for (const row of res.rows) {
    // If employee already has a Supabase Storage URL, leave it untouched
    if (row.photo_url && String(row.photo_url).includes('/api/public/storage/file?key=employees/')) {
      console.log(`Skipping ${row.employee_id} (already has bucket URL)`);
      continue;
    }

    const raw = row.card_photo || row.photo_data;
    const match = String(raw || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) continue;

    const mime = match[1];
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');

    const uploaded = await uploadEmployeeFile({
      employeeId: row.employee_id,
      subFolder: 'photo',
      filename: `smart_portrait.${ext}`,
      buffer,
      contentType: mime
    });

    await pool.query(
      `UPDATE employees SET photo_url = $1, updated_at = NOW() WHERE employee_id = $2`,
      [uploaded.url, row.employee_id]
    );
    migrated += 1;
    console.log(`Migrated ${row.employee_id} -> ${uploaded.key}`);
  }

  console.log(`Done. Migrated ${migrated} photo(s) to Supabase Storage.`);
  await pool.end();
}

migrateSmartAttendancePhotos().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
