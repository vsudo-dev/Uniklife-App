/* ---------------------------------------------------------------------------
   Where the unsubscribe credential lives once the page has it.

   Pure, and separate from the component, because the interesting part is a
   trade-off rather than any rendering: the token should not linger in the URL
   (Referer, history, analytics), but the URL is also the only copy that
   survives a reload. Getting that ordering wrong silently costs a member their
   ability to unsubscribe, which is the one thing this page exists to do.
--------------------------------------------------------------------------- */

export type UnsubCredential = { u: string; t: string };

export type CredentialPlan = {
  /** The credential to act on, or null when there is none. */
  credential: UnsubCredential | null;
  /** Whether it is safe to remove the token from the address bar. */
  stripUrl: boolean;
};

export function isCompleteCredential(c: UnsubCredential | null | undefined): boolean {
  return !!c && !!c.u && !!c.t;
}

/**
 * Decide what to act on and whether the URL copy can be given up.
 *
 * `stripUrl` requires the stash write to have SUCCEEDED. Stripping
 * unconditionally — the first version — meant that with `sessionStorage`
 * unavailable (Safari Private Mode, blocked cookies, a sandboxed iframe, an
 * embedded webview) the page threw away the only durable copy of the token in
 * exchange for nothing: the click still worked, but a reload left the member
 * permanently unable to unsubscribe. When storage is blocked the token stays in
 * the URL, where `noindex` and `referrer: no-referrer` still bound the exposure.
 */
export function planCredential(
  fromUrl: UnsubCredential | null,
  fromStash: UnsubCredential | null,
  stashWriteSucceeded: boolean,
): CredentialPlan {
  const urlOk = isCompleteCredential(fromUrl);
  const credential = urlOk
    ? (fromUrl as UnsubCredential)
    : isCompleteCredential(fromStash)
      ? (fromStash as UnsubCredential)
      : null;

  return { credential, stripUrl: urlOk && stashWriteSucceeded };
}

/** sessionStorage that never throws — it can fail on read, on write, and even
    on the property getter inside a sandboxed frame. */
export const safeSession = {
  get(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  /** Returns whether the value is actually retrievable afterwards. Some
      environments accept the write and then hand back nothing. */
  set(key: string, value: string): boolean {
    try {
      sessionStorage.setItem(key, value);
      return sessionStorage.getItem(key) === value;
    } catch {
      return false;
    }
  },
  remove(key: string): void {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* nothing to clean up if storage is unavailable */
    }
  },
};

/** Screen states that represent a decision already taken. */
export const TERMINAL_UNSUB_STATES = ["working", "done"] as const;

/**
 * Whether initialisation may run.
 *
 * It must run exactly once, and it must never speak over a result. Clearing the
 * token from the address bar on success calls `replaceState`, and the App
 * Router syncs `useSearchParams` with native History API calls — so the change
 * re-fires any effect keyed on the params. Initialisation then found no token
 * in the URL and no stash (just cleared, being spent) and concluded the link
 * was invalid, replacing a "you're unsubscribed" screen with an error for
 * someone whose unsubscribe had in fact just succeeded.
 */
export function canInitialize(alreadyRan: boolean, currentState: string): boolean {
  if (alreadyRan) return false;
  return !(TERMINAL_UNSUB_STATES as readonly string[]).includes(currentState);
}

export function parseCredential(raw: string | null): UnsubCredential | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as UnsubCredential;
    return isCompleteCredential(parsed) ? { u: parsed.u, t: parsed.t } : null;
  } catch {
    return null;
  }
}
