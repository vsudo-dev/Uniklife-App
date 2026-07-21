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
};
