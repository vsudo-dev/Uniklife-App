/* Subtle haptic feedback for major interactions (like, save, send, create…).
   A no-op on devices/browsers without the Vibration API (desktop, iOS Safari). */
export function haptic(ms = 8) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(ms);
    } catch {
      /* ignore — some browsers throw when called without a user gesture */
    }
  }
}
