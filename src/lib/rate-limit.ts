/** Counts in memory. That is enough here, because one copy is one process. */
type Window = { count: number; endsAt: number };

const holder = globalThis as unknown as { appcycleLimits?: Map<string, Window> };
const windows = (holder.appcycleLimits ??= new Map());

export type LimitResult = { allowed: true } | { allowed: false; retryAfter: number };

function current(key: string, now: number) {
  const window = windows.get(key);
  return window && window.endsAt > now ? window : null;
}

/** Counts one use and says whether it is still within `limit` per `seconds`. */
export function hit(key: string, limit: number, seconds: number, now = Date.now()): LimitResult {
  if (windows.size > 10_000) for (const [name, window] of windows) if (window.endsAt <= now) windows.delete(name);
  const window = current(key, now) ?? { count: 0, endsAt: now + seconds * 1000 };
  window.count += 1;
  windows.set(key, window);
  return window.count <= limit ? { allowed: true } : { allowed: false, retryAfter: Math.max(1, Math.ceil((window.endsAt - now) / 1000)) };
}

/** Whether `limit` is used up already, without counting this look. */
export function isBlocked(key: string, limit: number, now = Date.now()) {
  return (current(key, now)?.count ?? 0) >= limit;
}

export const clearLimit = (key: string) => windows.delete(key);
