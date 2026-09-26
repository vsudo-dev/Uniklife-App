/**
 * Clear everything the signed-in account left on this device.
 *
 * Sign-out previously called `supabase.auth.signOut()` and navigated to the
 * login screen — nothing else. Every per-user value written to device storage
 * survived, so the next person to sign in on the same phone inherited the
 * previous account's saved posts, learning streak, active business, onboarding
 * answers, and — worst of all — their unsent composer draft, which is private
 * text the new user never wrote.
 *
 * Device preferences are deliberately NOT cleared: theme, locale, the published
 * mobile-config cache and brand colour describe the device and the deployment,
 * not the person, and wiping them would make sign-out look like a reinstall.
 */
import { resetUserIdCache } from "@/lib/auth-cache";
import { invalidate } from "@/lib/query-cache";
import { storage } from "@/lib/storage";
import { clearVideoPosters } from "@/lib/video-poster";
import { clearTranslationCache } from "@/lib/translate";

/**
 * Per-user keys. Kept as one list so a new per-user key is added in a single
 * place rather than being forgotten at sign-out.
 *
 * Mirrors the constants in:
 *   lib/profiles.ts            SAVE_KEY
 *   (legacy) ub-lms-gamify-v1  old local learning points, still wiped
 *   lib/business-profiles.ts   ACTIVE_KEY
 *   app/create/post.tsx        DRAFT_KEY
 *   components/personalize-sheet.tsx  DRAFT_KEY / CURSOR_KEY
 */
export const USER_SCOPED_KEYS = [
  "ub-saved-posts-v1",
  "ub-lms-gamify-v1",
  "ub-active-business",
  "ub-composer-draft-v1",
  "ub-personalize-draft",
  "ub-personalize-cursor",
] as const;

/**
 * Wipe per-user device state and in-memory caches.
 *
 * Safe to call more than once, and safe to call before `signOut()` — it only
 * touches local state.
 */
export function clearUserScopedData(): void {
  try {
    storage.remove(...USER_SCOPED_KEYS);
  } catch {
    // Storage unavailable — signing out still has to proceed.
  }
  // Poster bitmaps are frames of content the previous account could see, and
  // they are the app's largest in-memory holding.
  clearVideoPosters();
  // Translations are of that account's posts and messages.
  clearTranslationCache();
  // The SWR cache holds whole screens of the previous account's data — feed,
  // messages, profile — in memory AND on disk. Without this, the next sign-in
  // would paint the previous user's content instantly, which is exactly the
  // property that makes the cache fast.
  invalidate();
  resetUserIdCache();
}
