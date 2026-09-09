"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, MailX } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  canInitialize,
  parseCredential,
  planCredential,
  safeSession,
  type UnsubCredential,
} from "@/lib/unsubscribe-link";

type State = "confirm" | "working" | "done" | "invalid" | "error";

/* Where the credential is parked once it has been taken out of the URL.
   sessionStorage is origin-scoped, is never attached to a request, and is not
   read by analytics or written to browser history — unlike a query string. */
const STASH = "ub.unsub";

function UnsubscribeInner() {
  const params = useSearchParams();
  const [cred, setCred] = useState<UnsubCredential | null>(null);
  const [state, setState] = useState<State>("confirm");
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  /** Initialisation is once-only — see canInitialize(). */
  const initialised = useRef(false);

  /**
   * Take the token out of the URL before anything else can see it.
   *
   * A signed credential in a query string leaks three ways: into the `Referer`
   * sent to every third-party resource the page loads, into browser history,
   * and into any page-view analytics that records a full URL. This app has no
   * such analytics today, but adding some later would silently start harvesting
   * live unsubscribe credentials, and the first two apply already.
   *
   * So it is stashed in sessionStorage and stripped from the address bar on
   * mount — but ONLY once the stash is confirmed readable. Where storage is
   * blocked (private mode, sandboxed frame, embedded webview) the token stays
   * in the URL, because that is then the only copy a reload can recover, and a
   * member who cannot unsubscribe is a worse outcome than a bounded exposure
   * the page already limits with `noindex` and `referrer: no-referrer`.
   */
  useEffect(() => {
    if (!canInitialize(initialised.current, state)) return;
    initialised.current = true;

    /* Fall back to the live location: `useSearchParams` is the right source,
       but reading the address bar directly costs nothing and removes any
       dependence on when the params object is populated during hydration —
       and this only ever runs once, so a wrong read here is unrecoverable. */
    const live =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const get = (k: string) => params.get(k) ?? live?.get(k) ?? "";

    const u = get("u");
    const t = get("t");
    const fromUrl = u && t ? { u, t } : null;

    const stashed = fromUrl ? safeSession.set(STASH, JSON.stringify(fromUrl)) : false;
    const { credential, stripUrl } = planCredential(
      fromUrl,
      parseCredential(safeSession.get(STASH)),
      stashed,
    );

    if (stripUrl) {
      window.history.replaceState(null, "", window.location.pathname);
    }

    setCred(credential);
    if (!credential) {
      setState("invalid");
      setMessage(
        "This link is missing information. Open the unsubscribe link from your email again.",
      );
    }
    setReady(true);
    // `state` is read through canInitialize as a guard only; the ref is what
    // makes this run once, so re-running on a state change would be wrong.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  /**
   * Runs only from a click, never on mount.
   *
   * Corporate mail scanners (Outlook Safe Links, Mimecast, Barracuda) and some
   * clients fetch every URL in a message before the recipient sees it, and a
   * few render JavaScript while doing it. Unsubscribing on page load therefore
   * meant a scanner could silently opt a member out of email they never chose
   * to leave — the reason RFC 8058 requires a POST rather than a GET side
   * effect. An explicit confirmation is what makes the action the member's.
   */
  const confirm = useCallback(async () => {
    if (!cred) return;

    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) {
      setState("error");
      setMessage("Preferences are temporarily unavailable. Please try again shortly.");
      return;
    }

    setState("working");
    try {
      const res = await fetch(`${base}/functions/v1/comm-gateway`, {
        method: "POST",
        // Never send this page's URL onward, belt-and-braces with the metadata
        // referrer policy.
        referrerPolicy: "no-referrer",
        headers: {
          "Content-Type": "application/json",
          apikey:
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
            process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
            "",
        },
        body: JSON.stringify({ action: "unsubscribe", user_id: cred.u, token: cred.t }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };

      if (json.ok) {
        // Spent: nothing left on the device to leak or replay. Also clear the
        // URL, which is still carrying the token when storage was unavailable.
        safeSession.remove(STASH);
        window.history.replaceState(null, "", window.location.pathname);
        setState("done");
        return;
      }
      setState(res.status === 403 ? "invalid" : "error");
      setMessage(json.error || "We could not update your preferences.");
    } catch {
      setState("error");
      setMessage("We could not reach the server. Please try again.");
    }
  }, [cred]);

  if (!ready) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading…
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-16 sm:py-24">
      <div className="card p-6 text-center sm:p-8">
        {(state === "confirm" || state === "working") && (
          <>
            <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-card-2 text-ink-2">
              <MailX className="size-6" />
            </span>
            <h1 className="text-lg font-extrabold tracking-tight">
              Unsubscribe from Uniklife email?
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-ink-2">
              You will stop receiving updates, digests and announcements.
            </p>
            <p className="mx-auto mt-3 max-w-sm text-[12px] leading-relaxed text-ink-3">
              We will still email you about your account when we have to — sign-in codes, password
              resets, security alerts, payment receipts and subscription notices. Those are not
              marketing, and they cannot be turned off.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className={btn("primary", "md")}
                disabled={state === "working"}
                onClick={() => void confirm()}
              >
                {state === "working" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <MailX className="size-4" />
                )}
                Yes, unsubscribe me
              </button>
              <Link href="/settings/notifications" className={btn("soft", "md")}>
                Choose per channel instead
              </Link>
            </div>
          </>
        )}

        {state === "done" && (
          <>
            <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-success/10 text-success">
              <CheckCircle2 className="size-6" />
            </span>
            <h1 className="text-lg font-extrabold tracking-tight">You&rsquo;re unsubscribed</h1>
            <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-ink-2">
              You will no longer receive updates, digests or announcements by email.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link href="/settings/notifications" className={btn("soft", "md")}>
                Manage all notifications
              </Link>
              <Link href="/" className={btn("primary", "md")}>
                Back to Uniklife
              </Link>
            </div>
          </>
        )}

        {(state === "invalid" || state === "error") && (
          <>
            <span
              className={`mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl ${
                state === "invalid" ? "bg-warning/10 text-warning" : "bg-danger/10 text-danger"
              }`}
            >
              {state === "invalid" ? <AlertTriangle className="size-6" /> : <MailX className="size-6" />}
            </span>
            <h1 className="text-lg font-extrabold tracking-tight">
              {state === "invalid" ? "This link isn't valid" : "Something went wrong"}
            </h1>
            <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-ink-2">{message}</p>
            <p className="mx-auto mt-3 max-w-sm text-[12px] leading-relaxed text-ink-3">
              You can always turn email off from your account settings.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {state === "error" && cred && (
                <button type="button" className={btn("soft", "md")} onClick={() => void confirm()}>
                  Try again
                </button>
              )}
              <Link href="/settings/notifications" className={btn("primary", "md")}>
                Open notification settings
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* useSearchParams needs a Suspense boundary or the whole route opts out of
   static rendering at build time. */
export function UnsubscribeScreen() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading…
        </div>
      }
    >
      <UnsubscribeInner />
    </Suspense>
  );
}
