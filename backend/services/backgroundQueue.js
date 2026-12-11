/**
 * Dynamic concurrency-limited background job queue with lane fairness.
 * Processes up to MAX_CONCURRENT jobs simultaneously across attendance,
 * notification, email, and general lanes so bulk jobs never starve urgent tasks.
 */
const MAX_CONCURRENT = Math.max(8, parseInt(process.env.BG_QUEUE_CONCURRENCY || '15', 10));

const highQueue = [];
const normalQueue = [];
let activeCount = 0;

function pump() {
  while (activeCount < MAX_CONCURRENT && (highQueue.length > 0 || normalQueue.length > 0)) {
    const job = highQueue.length > 0 ? highQueue.shift() : normalQueue.shift();
    activeCount += 1;
    Promise.resolve()
      .then(() => job.fn())
      .catch((err) => {
        console.warn(`[BackgroundQueue] Job "${job.label}" failed:`, err?.message || err);
      })
      .finally(() => {
        activeCount -= 1;
        pump();
      });
  }
}

function enqueue(label, fn) {
  if (typeof fn !== 'function') return;
  const tag = String(label || 'job');
  const isHighPriority = tag.startsWith('checkin-') || tag.startsWith('checkout-') || tag.startsWith('notify-');
  (isHighPriority ? highQueue : normalQueue).push({ label: tag, fn });
  setImmediate(pump);
}

function getQueueStats() {
  return {
    queued: highQueue.length + normalQueue.length,
    highQueued: highQueue.length,
    normalQueued: normalQueue.length,
    active: activeCount,
    maxConcurrent: MAX_CONCURRENT
  };
}

module.exports = {
  enqueue,
  getQueueStats
};
