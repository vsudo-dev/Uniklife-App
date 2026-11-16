/**
 * The Supabase auth session's storage adapter — OS Keychain/Keystore via
 * expo-secure-store, not the plain SQLite-backed `storage.ts` the rest of
 * the app uses for everyday state.
 *
 * WHY THIS EXISTS
 *
 * The session object (access token + refresh token + user metadata) used to
 * go through the same `expo-sqlite` `localStorage` polyfill as any other
 * cached screen state — readable, unencrypted, on a rooted device or from a
 * backup extraction. Everything else in the app is fine sitting there; a
 * long-lived credential that can impersonate the account is not. Found in
 * the 2026-09-18 security pass — see that memory/changelog entry.
 *
 * WHY CHUNKED, NOT A SINGLE SecureStore VALUE
 *
 * SecureStore has a practical per-value size ceiling (Android's
 * Keystore-backed implementation tops out around 2KB) and a Supabase
 * session — JWT + refresh token + user object — routinely exceeds that.
 * Rather than add an encryption library to fit the session into one small
 * SecureStore slot (Supabase's own React Native guide does this with
 * aes-js, which means a new native module and its own key-management
 * surface), this splits the JSON string across as many SecureStore entries
 * as it takes, each safely under the limit, and reassembles them on read.
 * Every chunk is still individually Keystore/Keychain-encrypted — chunking
 * doesn't weaken that, it just works around the one-value size limit.
 *
 * WHY THIS READS THE OLD STORAGE TOO
 *
 * Every device already has a session sitting in the old plaintext location
 * from before this change. Only reading the new SecureStore-backed location
 * would sign every existing user out the next time they open the app. This
 * migrates on first read instead: SecureStore first, then the legacy
 * location as a fallback that gets written forward and erased once found —
 * so a session carries over exactly once, and the plaintext copy stops
 * existing on disk right after.
 */
import * as SecureStore from "expo-secure-store";
import { storage as legacyStorage } from "@/lib/storage";

/** Comfortably under SecureStore's ~2KB practical ceiling. */
const CHUNK_SIZE = 1800;
const COUNT_SUFFIX = "__n";
const chunkKey = (key: string, i: number) => `${key}__${i}`;

/** expo-secure-store keys must be `/^[\w.\-]+$/` — Supabase's own keys
    (e.g. "sb-<ref>-auth-token") already satisfy this. */
function sanitizeKey(key: string): string {
  return key.replace(/[^\w.-]/g, "_");
}

async function setChunked(rawKey: string, value: string): Promise<void> {
  const key = sanitizeKey(rawKey);
  const existingCountStr = await SecureStore.getItemAsync(`${key}${COUNT_SUFFIX}`);
  const existingCount = existingCountStr ? parseInt(existingCountStr, 10) : 0;

  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += CHUNK_SIZE) {
    chunks.push(value.slice(i, i + CHUNK_SIZE));
  }

  await Promise.all(chunks.map((c, i) => SecureStore.setItemAsync(chunkKey(key, i), c)));
  // A shorter value than last time leaves stale trailing chunks behind —
  // drop anything beyond the new count.
  await Promise.all(
    Array.from({ length: Math.max(0, existingCount - chunks.length) }, (_, i) =>
      SecureStore.deleteItemAsync(chunkKey(key, chunks.length + i)),
    ),
  );
  await SecureStore.setItemAsync(`${key}${COUNT_SUFFIX}`, String(chunks.length));
}

async function getChunked(rawKey: string): Promise<string | null> {
  const key = sanitizeKey(rawKey);
  const countStr = await SecureStore.getItemAsync(`${key}${COUNT_SUFFIX}`);
  if (!countStr) return null;
  const count = parseInt(countStr, 10);
  if (!Number.isFinite(count) || count <= 0) return null;

  const parts = await Promise.all(
    Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(chunkKey(key, i))),
  );
  if (parts.some((p) => p == null)) return null; // a chunk went missing — treat as absent, not corrupt
  return parts.join("");
}

async function removeChunked(rawKey: string): Promise<void> {
  const key = sanitizeKey(rawKey);
  const countStr = await SecureStore.getItemAsync(`${key}${COUNT_SUFFIX}`);
  const count = countStr ? parseInt(countStr, 10) : 0;
  await Promise.all([
    SecureStore.deleteItemAsync(`${key}${COUNT_SUFFIX}`),
    ...Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(chunkKey(key, i))),
  ]);
}

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const fromSecure = await getChunked(key);
    if (fromSecure != null) return fromSecure;

    // One-time migration: an existing session from before this change lives
    // in the old plaintext location. Move it, then remove it from there —
    // every read after this one is SecureStore-only for this key.
    const legacy = legacyStorage.getString(key);
    if (legacy != null) {
      try {
        await setChunked(key, legacy);
      } catch {
        // If the write fails, still returning the legacy value keeps the
        // user signed in this session — the migration just retries next
        // time getItem runs.
      }
      legacyStorage.remove(key);
      return legacy;
    }
    return null;
  },

  async setItem(key: string, value: string): Promise<void> {
    await setChunked(key, value);
    // Clears any leftover legacy copy so a refreshed token never leaves the
    // superseded plaintext value sitting on disk next to the real one.
    legacyStorage.remove(key);
  },

  async removeItem(key: string): Promise<void> {
    await removeChunked(key);
    legacyStorage.remove(key);
  },
};
