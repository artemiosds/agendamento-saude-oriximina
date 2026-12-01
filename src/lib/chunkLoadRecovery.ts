const RELOAD_KEY = 'chunk_global_reload';
const RELOAD_INTERVAL_MS = 15_000;
let lastReload: number | null = null;

export function isChunkLoadError(error: unknown): boolean {
  const message = String((error as { message?: unknown } | null)?.message || error || '');
  return message.includes('dynamically imported module') ||
    message.includes('Failed to fetch') ||
    message.includes('Loading chunk') ||
    message.includes('Loading CSS chunk') ||
    message.includes('Importing a module script failed');
}

/** Share the existing reload limit between local catches and global handlers. */
export function maybeReloadOnce(delayMs = 0): boolean {
  const now = Date.now();
  let previous = lastReload;
  try {
    const stored = sessionStorage.getItem(RELOAD_KEY);
    if (stored !== null && Number.isFinite(Number(stored))) {
      previous = Math.max(previous ?? -Infinity, Number(stored));
    }
  } catch {
    // Storage restrictions must not prevent recovery; keep the in-page limit.
  }
  if (previous !== null && now - previous <= RELOAD_INTERVAL_MS) return false;
  lastReload = now;
  try {
    sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    // The in-page limit still prevents duplicate timers.
  }
  if (delayMs > 0) window.setTimeout(() => window.location.reload(), delayMs);
  else window.location.reload();
  return true;
}
