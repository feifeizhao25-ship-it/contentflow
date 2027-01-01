type CacheEntry<T> = { value: T; at: number };

const memory = new Map<string, CacheEntry<unknown>>();

export function readSwrCache<T>(key: string, maxAgeMs = 5 * 60_000): T | null {
  const hit = memory.get(key) as CacheEntry<T> | undefined;
  if (hit && Date.now() - hit.at <= maxAgeMs) return hit.value;
  if (typeof window === 'undefined') return hit?.value ?? null;
  try {
    const raw = window.localStorage.getItem(`ddy.swr.${key}`);
    if (!raw) return hit?.value ?? null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    memory.set(key, parsed);
    return parsed.value;
  } catch {
    return hit?.value ?? null;
  }
}

export function writeSwrCache<T>(key: string, value: T) {
  const entry = { value, at: Date.now() };
  memory.set(key, entry);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`ddy.swr.${key}`, JSON.stringify(entry));
  } catch {
    /* 隐私模式写不进去时只用内存 */
  }
}

export async function swrLoad<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const cached = readSwrCache<T>(key);
  try {
    const fresh = await loader();
    writeSwrCache(key, fresh);
    return fresh;
  } catch (error) {
    if (cached !== null) return cached;
    throw error;
  }
}
