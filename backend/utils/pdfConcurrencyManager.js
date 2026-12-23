/**
 * PDF Concurrency Queue, Bounded LRU Buffer Cache & Per-User Burst Limiter
 * Protects Node.js event loop and memory during high-concurrency payslip downloads.
 */

const MAX_CONCURRENT_PDFS = 4;
const MAX_QUEUE_DEPTH = 50;
const QUEUE_TIMEOUT_MS = 30000;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_ENTRIES = 100;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 15;

let activeCount = 0;
const waitQueue = [];
const pdfCache = new Map();
const rateMap = new Map();

function checkRateLimit(userKey) {
  const now = Date.now();
  const entry = rateMap.get(userKey);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    rateMap.set(userKey, { windowStart: now, count: 1 });
    return { allowed: true };
  }
  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    const retryAfterSec = Math.ceil((RATE_WINDOW_MS - (now - entry.windowStart)) / 1000);
    return { allowed: false, retryAfterSec };
  }
  entry.count += 1;
  return { allowed: true };
}

function getCachedPdf(cacheKey) {
  const item = pdfCache.get(cacheKey);
  if (!item) return null;
  if (Date.now() - item.createdAt > CACHE_TTL_MS) {
    pdfCache.delete(cacheKey);
    return null;
  }
  // Refresh LRU order
  pdfCache.delete(cacheKey);
  pdfCache.set(cacheKey, item);
  return item.buffer;
}

function setCachedPdf(cacheKey, buffer) {
  if (!buffer || buffer.length === 0) return;
  if (pdfCache.has(cacheKey)) pdfCache.delete(cacheKey);
  while (pdfCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = pdfCache.keys().next().value;
    pdfCache.delete(oldestKey);
  }
  pdfCache.set(cacheKey, { buffer, createdAt: Date.now() });
}

function acquireSlot() {
  if (activeCount < MAX_CONCURRENT_PDFS) {
    activeCount += 1;
    return Promise.resolve();
  }
  if (waitQueue.length >= MAX_QUEUE_DEPTH) {
    const err = new Error('Server is currently handling high payslip download traffic. Please try again in a few seconds.');
    err.statusCode = 503;
    return Promise.reject(err);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = waitQueue.findIndex((item) => item.resolve === resolve);
      if (idx !== -1) waitQueue.splice(idx, 1);
      const err = new Error('Payslip download timed out due to high traffic. Please retry.');
      err.statusCode = 503;
      reject(err);
    }, QUEUE_TIMEOUT_MS);

    waitQueue.push({ resolve, reject, timer });
  });
}

function releaseSlot() {
  activeCount = Math.max(0, activeCount - 1);
  if (waitQueue.length > 0 && activeCount < MAX_CONCURRENT_PDFS) {
    const next = waitQueue.shift();
    clearTimeout(next.timer);
    activeCount += 1;
    next.resolve();
  }
}

async function runWithPdfLimit(taskFn) {
  await acquireSlot();
  try {
    return await taskFn();
  } finally {
    releaseSlot();
  }
}

function getStats() {
  return {
    activeCount,
    queueLength: waitQueue.length,
    cacheSize: pdfCache.size,
  };
}

module.exports = {
  checkRateLimit,
  getCachedPdf,
  setCachedPdf,
  runWithPdfLimit,
  getStats,
};
