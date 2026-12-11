/**
 * Utility to resolve Cloudflare R2 / storage file URLs into directly accessible browser URLs.
 * Proxies direct R2 S3 endpoints (*.r2.cloudflarestorage.com) through the backend /api/public/storage/file endpoint
 * so they load in <img> tags without 400/401 SigV4 authorization errors.
 */

const appendThumbParams = (url, opts) => {
  if (!opts || (!opts.w && !opts.h)) return url;
  if (!url.includes('/public/storage/file') && !url.includes('/storage/file')) return url;
  const sep = url.includes('?') ? '&' : '?';
  const parts = [];
  if (opts.w) parts.push(`w=${encodeURIComponent(opts.w)}`);
  if (opts.h) parts.push(`h=${encodeURIComponent(opts.h)}`);
  return parts.length ? `${url}${sep}${parts.join('&')}` : url;
};

export const resolveStorageUrl = (urlOrKey, opts = null) => {
  if (!urlOrKey || typeof urlOrKey !== 'string') return '';
  const trimmed = urlOrKey.trim();
  if (!trimmed) return '';

  // Data URLs or object Blobs are already browser-renderable
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }

  // Fallback API URL base - always ensure absolute backend origin for media streaming
  const rawApi = process.env.REACT_APP_API_URL;
  const isAbsolute = rawApi && (rawApi.startsWith('http://') || rawApi.startsWith('https://'));
  const apiBase = (isAbsolute ? rawApi : 'https://attendance-system-hixe.onrender.com/api').replace(/\/+$/, '');
  const rootBase = apiBase.replace(/\/api\/?$/, '') || 'https://attendance-system-hixe.onrender.com';

  // If it's a direct Cloudflare R2 S3 API URL:
  // e.g. https://<bucket>.<account_id>.r2.cloudflarestorage.com/<key>
  if (trimmed.includes('.r2.cloudflarestorage.com/')) {
    const key = trimmed.split('.r2.cloudflarestorage.com/')[1];
    return appendThumbParams(`${apiBase}/public/storage/file?key=${encodeURIComponent(key)}`, opts);
  }

  // If it already points to our streaming proxy endpoint
  if (trimmed.startsWith('/api/public/storage/file') || trimmed.startsWith('/api/storage/file')) {
    return appendThumbParams(`${rootBase}${trimmed}`, opts);
  }

  // If it's a local upload path like /uploads/...
  if (trimmed.startsWith('/uploads/')) {
    return `${rootBase}${trimmed}`;
  }

  // If it's a raw key like "companies/...", "platform/...", "founder/..."
  if (trimmed.startsWith('companies/') || trimmed.startsWith('platform/') || trimmed.startsWith('founder/')) {
    return appendThumbParams(`${apiBase}/public/storage/file?key=${encodeURIComponent(trimmed)}`, opts);
  }

  return appendThumbParams(trimmed, opts);
};

export default resolveStorageUrl;
