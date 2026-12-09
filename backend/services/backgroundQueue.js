/**
 * Lightweight in-process concurrency-limited background job queue.
 * Processes up to MAX_CONCURRENT jobs simultaneously; any additional jobs
 * wait safely in the FIFO queue until earlier jobs complete (zero dropped jobs).
 */
const MAX_CONCURRENT = 5;

const queue = [];
let activeCount = 0;

function pump() {
  while (activeCount < MAX_CONCURRENT && queue.length > 0) {
    const job = queue.shift();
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
  queue.push({ label: String(label || 'job'), fn });
  setImmediate(pump);
}

function getQueueStats() {
  return {
    queued: queue.length,
    active: activeCount,
    maxConcurrent: MAX_CONCURRENT
  };
}

module.exports = {
  enqueue,
  getQueueStats
};
