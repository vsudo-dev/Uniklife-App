/**
 * Keeps an encrypted lesson playing past the life of its tokens.
 *
 * The playlist URL the server gives us carries tokens that expire (~30 min). So,
 * before they do, we ask the server again — which also re-checks that the learner
 * may still watch — and swap the new URL into the already-playing player at the
 * same position and play state.
 *
 * Pure logic with injected collaborators (fetch, player, timers) so it can be
 * tested without a device. PlayerProvider wires in the real ones.
 *
 *   refreshed     fetch → replaceAsync(new url) → restore position + play state → re-arm
 *   access denied pause, tell the learner why, stop (no further timers)
 *   network blip  retry in 30 s — the current tokens may still have minutes left
 *   player error  retryNow(): one refresh, but never more than one per 20 s, so a
 *                 genuinely broken stream cannot loop
 */
import type { SecureStreamResult } from "@/lib/secure-stream";

/** The slice of expo-video's VideoPlayer we use. `S` is its source type. */
export type PlayerLike<S> = {
  currentTime: number;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  replaceAsync(source: S): Promise<unknown>;
};

export type RefresherOptions<S> = {
  lessonId: string;
  fetchStream: (lessonId: string) => Promise<SecureStreamResult>;
  getPlayer: () => PlayerLike<S> | null;
  /** Build the player source for a new URL (keeps the lock-screen metadata). */
  makeSource: (uri: string) => S;
  /** False once another lesson has been opened or the player closed. */
  isCurrent: () => boolean;
  /** Access is gone: say why. Playback has already been paused. */
  onDenied: (message: string) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
};

export const RETRY_AFTER_BLIP_S = 30;
export const MIN_GAP_BETWEEN_ERROR_REFRESHES_MS = 20_000;

export function createSecureRefresher<S>(opts: RefresherOptions<S>) {
  const now = opts.now ?? (() => Date.now());
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let handle: unknown = null;
  let running = false;
  let lastRun = -Infinity;
  let stopped = false;

  const clear = () => {
    if (handle !== null) clearTimer(handle);
    handle = null;
  };

  const arm = (seconds: number) => {
    clear();
    if (stopped) return;
    handle = setTimer(() => void run(), seconds * 1000);
  };

  async function run(): Promise<void> {
    if (running || stopped || !opts.isCurrent()) return;
    running = true;
    lastRun = now();
    try {
      const r = await opts.fetchStream(opts.lessonId);
      if (stopped || !opts.isCurrent()) return;
      const player = opts.getPlayer();

      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          try {
            player?.pause();
          } catch {
            /* ignore */
          }
          stopped = true;
          clear();
          opts.onDenied(r.message);
          return;
        }
        arm(RETRY_AFTER_BLIP_S);
        return;
      }

      if (player) {
        const t = player.currentTime;
        const wasPlaying = player.playing;
        try {
          await player.replaceAsync(opts.makeSource(r.stream.url));
        } catch {
          /* keep going: restore what we can, and re-arm so we try again */
        }
        if (stopped || !opts.isCurrent()) return;
        try {
          player.currentTime = t;
          if (wasPlaying) player.play();
        } catch {
          /* ignore */
        }
      }
      arm(r.stream.refreshInSeconds);
    } finally {
      running = false;
    }
  }

  return {
    /** Begin: first refresh after `seconds`. */
    start(seconds: number) {
      stopped = false;
      arm(seconds);
    },
    /** The player reported an error (tokens may have expired while suspended). */
    retryNow() {
      if (stopped || now() - lastRun < MIN_GAP_BETWEEN_ERROR_REFRESHES_MS) return;
      void run();
    },
    stop() {
      stopped = true;
      clear();
    },
  };
}

export type SecureRefresher = ReturnType<typeof createSecureRefresher<never>>;
