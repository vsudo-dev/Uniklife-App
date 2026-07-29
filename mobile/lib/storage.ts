/**
 * Key-value storage — expo-sqlite's localStorage polyfill (per expo-native-ui
 * skill: never AsyncStorage). Import this module before touching storage so
 * the polyfill is installed; then use the sync `storage` helpers.
 *
 * Sensitive values (tokens, passwords) belong in expo-secure-store, not here.
 */
import "expo-sqlite/localStorage/install";

export const storage = {
  /** Raw string get — mirrors localStorage.getItem. */
  getString(key: string): string | null {
    return localStorage.getItem(key);
  },

  setString(key: string, value: string): void {
    localStorage.setItem(key, value);
  },

  /** JSON get with fallback. */
  get<T>(key: string, fallback: T): T {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },

  set<T>(key: string, value: T): void {
    localStorage.setItem(key, JSON.stringify(value));
  },

  remove(...keys: string[]): void {
    for (const key of keys) localStorage.removeItem(key);
  },

  /**
   * Every stored key, optionally narrowed to a prefix.
   *
   * Needed because sign-out has to clear the persisted cache by FAMILY, not by the
   * list of keys that happen to be in memory. On a fresh launch the memory tier is
   * empty until a screen hydrates its key, so a wipe driven by memory alone leaves
   * every not-yet-visited screen's data sitting on disk under the signed-out
   * account's id.
   */
  keys(prefix?: string): string[] {
    const out: string[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k != null && (!prefix || k.startsWith(prefix))) out.push(k);
      }
    } catch {
      // Polyfill without index access — callers treat this as "none found" and
      // fall back to whatever they can enumerate themselves.
    }
    return out;
  },
};
