import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'mtm_cache_v1';

/**
 * Builds a tenant- and employee-isolated cache key so data never leaks across accounts.
 */
function buildKey(user, key) {
  const company = String(user?.company_id || 'anon').toUpperCase();
  const emp = String(user?.employee_id || user?.id || 'anon').toUpperCase();
  return `${PREFIX}:${company}:${emp}:${key}`;
}

export async function getCachedData(user, key, maxAgeMs = 1000 * 60 * 60 * 12) {
  if (!user) return null;
  try {
    const raw = await AsyncStorage.getItem(buildKey(user, key));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (maxAgeMs && parsed.ts && Date.now() - parsed.ts > maxAgeMs) {
      return null;
    }
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

export async function setCachedData(user, key, data) {
  if (!user) return;
  try {
    await AsyncStorage.setItem(
      buildKey(user, key),
      JSON.stringify({ ts: Date.now(), data })
    );
  } catch {
    // ignore storage quota errors
  }
}

export async function clearUserCache(user) {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const company = String(user?.company_id || '').toUpperCase();
    const emp = String(user?.employee_id || user?.id || '').toUpperCase();
    const targetPrefix = company && emp ? `${PREFIX}:${company}:${emp}:` : `${PREFIX}:`;
    const matches = allKeys.filter((k) => k.startsWith(targetPrefix));
    if (matches.length > 0) {
      await AsyncStorage.multiRemove(matches);
    }
  } catch {
    // ignore
  }
}
