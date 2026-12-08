/**
 * Cloudflare R2 & Storage Media Resolver for Mobile
 * Translates relative / R2 storage keys into streamable HTTPS endpoints
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://attendance-system-hixe.onrender.com/api';

export const resolveStorageUrl = (urlOrKey) => {
  if (!urlOrKey || typeof urlOrKey !== 'string') return null;
  const trimmed = urlOrKey.trim();
  if (!trimmed) return null;

  // Web-only static favicon defaults (use bundled mobile assets/brand-logo.png)
  if (trimmed.startsWith('/favicon/')) {
    return null;
  }

  // Base64 or local blob
  if (trimmed.startsWith('data:') || trimmed.startsWith('file:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }

  const apiBase = API_URL.replace(/\/+$/, '');
  const rootBase = apiBase.replace(/\/api\/?$/, '') || 'https://attendance-system-hixe.onrender.com';

  // Cloudflare R2 direct S3 URL
  if (trimmed.includes('.r2.cloudflarestorage.com/')) {
    const key = trimmed.split('.r2.cloudflarestorage.com/')[1];
    return `${apiBase}/public/storage/file?key=${encodeURIComponent(key)}`;
  }

  // Already a proxy route
  if (trimmed.startsWith('/api/public/storage/file') || trimmed.startsWith('/api/storage/file')) {
    return `${rootBase}${trimmed}`;
  }

  // Local uploads route
  if (trimmed.startsWith('/uploads/')) {
    return `${rootBase}${trimmed}`;
  }

  // Raw storage key (e.g., "companies/...", "platform/...", "founder/...", "employees/...")
  if (
    trimmed.startsWith('companies/') ||
    trimmed.startsWith('platform/') ||
    trimmed.startsWith('founder/') ||
    trimmed.startsWith('employees/')
  ) {
    return `${apiBase}/public/storage/file?key=${encodeURIComponent(trimmed)}`;
  }

  // Standard absolute URL
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  return `${apiBase}/public/storage/file?key=${encodeURIComponent(trimmed)}`;
};

export default resolveStorageUrl;
