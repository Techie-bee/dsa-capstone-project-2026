export function createRateLimiter({
  windowMs = 60_000,
  maxAttempts = 10
} = {}) {
  const attempts = new Map();

  return function isRateLimited(key) {
    const now = Date.now();
    const record = attempts.get(key);

    if (!record || now - record.startedAt >= windowMs) {
      attempts.set(key, { startedAt: now, count: 1 });
      return false;
    }

    record.count += 1;
    return record.count > maxAttempts;
  };
}
