import { getCachedData, setCachedData } from './cache';

const SEEN_CACHE_KEY = 'seen_requests_map_v1';

export function getRequestFingerprint(req) {
  if (!req) return '';
  const auditLen = Array.isArray(req.audit_logs) ? req.audit_logs.length : 0;
  return [
    String(req.status || '').toLowerCase(),
    auditLen,
  ].join('|');
}

export async function getSeenRequestsMap(user) {
  const cached = await getCachedData(user, SEEN_CACHE_KEY, 0);
  return cached && typeof cached === 'object' ? cached : null;
}

export async function markRequestsSeen(user, list = []) {
  if (!user || !Array.isArray(list)) return 0;
  const existing = (await getSeenRequestsMap(user)) || {};
  const next = { ...existing };
  for (const r of list) {
    if (r && r.id != null) {
      next[String(r.id)] = getRequestFingerprint(r);
    }
  }
  await setCachedData(user, SEEN_CACHE_KEY, next);
  return 0;
}

export async function computeUnseenRequestCount(user, list = []) {
  if (!user || !Array.isArray(list)) return 0;
  const seenMap = await getSeenRequestsMap(user);
  if (!seenMap) {
    await markRequestsSeen(user, list);
    return 0;
  }
  let unseen = 0;
  for (const r of list) {
    if (r && r.id != null) {
      const fp = getRequestFingerprint(r);
      if (seenMap[String(r.id)] !== fp) {
        unseen += 1;
      }
    }
  }
  return unseen;
}
