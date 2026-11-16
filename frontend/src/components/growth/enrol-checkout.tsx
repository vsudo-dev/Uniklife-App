"use client";

/**
 * /enrol/[offer] and /enrol/done — online enrolment checkout.
 *
 * The page shows what is being enrolled in and its price, then hands off to
 * the one gateway an admin has switched on: Razorpay Checkout.js (modal),
 * Cashfree JS SDK v3 (redirect) or Instamojo (hosted page redirect). Whatever
 * the gateway, the member lands on /enrol/done, which polls enrol-verify until
 * the enrolment is confirmed and then sends them on — back into the app when
 * the app opened this page with `?return=<deep link>`.
 *
 * The price comes from the server (`enrol-checkout`), never from this page.
 */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, Lock, ShieldCheck } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { rememberAffiliate } from "@/lib/affiliates";
import {
  enrolErrorText,
  fetchEnrolOffers,
  loadRazorpay,
  safeReturn,
  startCheckout,
  verifyEnrolment,
  type CheckoutSession,
  type EnrolOffer,
  type VerifyResult,
} from "@/lib/enrol";
import { supabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/friendly-error";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const LAST_REQUEST = "ub-enrol-last";
const EVENT_PLACEHOLDER: EnrolOffer = {
  slug: "",
  title: "Event ticket",
  kind: "course",
  level: null,
  courseId: null,
  priceInr: 0,
  commissionKind: "flat",
  commissionValue: 0,
  maxCommissionInr: null,
};

type RazorpayCtor = new (opts: Record<string, unknown>) => { open: () => void; on: (ev: string, cb: (r: unknown) => void) => void };

function doneUrl(requestId: string | null, ret: string | null): string {
  const q = new URLSearchParams();
  if (requestId) q.set("request", requestId);
  if (ret) q.set("return", ret);
  const qs = q.toString();
  return `${window.location.origin}/enrol/done${qs ? `?${qs}` : ""}`;
}

/* ------------------------------------------------------------- checkout -- */

export function EnrolCheckout({ offer, eventTicket }: { offer?: string; eventTicket?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const ref = params?.get("ref") ?? null;
  const ret = safeReturn(params?.get("return"));
  const qty = Math.max(1, Number(params?.get("qty")) || 1);
  const occurrence = params?.get("occurrence") ?? null;
  const isEvent = !!eventTicket;

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [item, setItem] = useState<EnrolOffer | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (ref && offer) rememberAffiliate(ref, offer);
  }, [ref, offer]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [{ data }, offers] = await Promise.all([
        supabase ? supabase.auth.getSession() : Promise.resolve({ data: { session: null } }),
        fetchEnrolOffers(),
      ]);
      if (!alive) return;
      setSignedIn(!!data.session);
      // Event tickets are priced by the server; the summary comes back with the session.
      setItem(isEvent ? EVENT_PLACEHOLDER : offers.find((o) => o.slug === offer) ?? null);
    })();
    return () => {
      alive = false;
    };
  }, [offer, isEvent]);

  const loginHref = `/login?next=${encodeURIComponent(
    typeof window !== "undefined" ? window.location.pathname + window.location.search : `/enrol/${offer ?? ""}`,
  )}`;

  const pay = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDismissed(false);
    try {
      const res = await startCheckout({
        ...(isEvent ? { event: { ticket: eventTicket!, qty, occurrence } } : { offer }),
        affiliateCode: isEvent ? null : ref,
        returnUrl: doneUrl(null, ret),
      });
      if (!res.data) {
        if (res.code === "unauthenticated") {
          router.push(loginHref);
          return;
        }
        setError(enrolErrorText(res.code, res.error));
        return;
      }
      const s: CheckoutSession = res.data;
      try {
        window.sessionStorage.setItem(LAST_REQUEST, s.request_id);
      } catch {
        /* private mode — the done URL carries the id anyway */
      }
      const after = doneUrl(s.request_id, ret);

      // Preferred: the gateway's own hosted payment page.
      if (s.payment_url) {
        window.location.href = s.payment_url;
        return;
      }

      if (s.gateway === "razorpay" && s.razorpay) {
        const ok = await loadRazorpay();
        const Rzp = (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
        if (!ok || !Rzp) {
          setError("Could not load the payment window. Check your connection and try again.");
          return;
        }
        const rzp = new Rzp({
          key: s.razorpay.key_id,
          order_id: s.razorpay.order_id,
          amount: s.amount_paise,
          currency: s.currency,
          name: "Uniklife",
          description: s.title,
          prefill: s.razorpay.prefill,
          // Marks this as an enrolment so the events webhook never claims it.
          notes: { uniklife_enrol: s.request_id },
          theme: { color: "#4f46e5" },
          handler: () => window.location.assign(after),
          modal: { ondismiss: () => setDismissed(true) },
        });
        rzp.on("payment.failed", () => setError("The payment did not go through. You have not been charged — try again."));
        rzp.open();
        return;
      }

      if (s.gateway === "cashfree" && s.cashfree) {
        const { load } = await import("@cashfreepayments/cashfree-js");
        const cf = await load({ mode: s.cashfree.env });
        if (!cf) {
          setError("Could not load the payment window. Check your connection and try again.");
          return;
        }
        const out = await cf.checkout({ paymentSessionId: s.cashfree.payment_session_id, redirectTarget: "_self", returnUrl: after });
        if (out?.error) setError(friendlyError(out.error, "The payment did not go through. Try again."));
        return;
      }

      if (s.gateway === "instamojo" && s.instamojo?.redirect_url) {
        window.location.assign(s.instamojo.redirect_url);
        return;
      }

      setError(enrolErrorText("no_gateway"));
    } finally {
      setBusy(false);
    }
  }, [busy, offer, ref, ret, router, loginHref, isEvent, eventTicket, qty, occurrence]);

  const heading = isEvent
    ? `Event ticket${qty > 1 ? ` × ${qty}` : ""}`
    : item?.kind === "membership" && item.level ? `${item.level.toUpperCase()} membership` : item?.title || "Enrolment";

  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 py-8">
      <Link href={isEvent ? "/events" : item?.kind === "course" ? "/learning" : "/membership"} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink-3 hover:text-ink">
        <ArrowLeft className="size-3.5" /> Back
      </Link>

      {item === undefined || signedIn === null ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : item === null ? (
        <Card className="space-y-2 p-5 text-center">
          <AlertTriangle className="mx-auto size-6 text-amber-500" />
          <p className="text-[14px] font-bold text-ink">Not available</p>
          <p className="text-[12.5px] text-ink-3">{enrolErrorText("not_found")}</p>
          <Link href="/membership" className={btn("outline", "sm")}>
            See membership levels
          </Link>
        </Card>
      ) : (
        <Card className="space-y-4 p-5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">You are enrolling in</p>
            <h1 className="mt-1 text-xl font-black tracking-tight text-ink">{heading}</h1>
            {item.kind === "membership" && item.title && item.title !== heading && (
              <p className="mt-0.5 text-[12.5px] text-ink-3">{item.title}</p>
            )}
          </div>
          {!isEvent && (
            <div className="flex items-baseline justify-between rounded-xl bg-card-2 px-4 py-3">
              <span className="text-[13px] text-ink-2">Total</span>
              <span className="text-lg font-black tabular-nums text-ink">{inr(item.priceInr)}</span>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-red-500/10 px-3 py-2 text-[12.5px] text-red-700 dark:text-red-400">{error}</p>
          )}
          {dismissed && !error && (
            <p className="rounded-xl bg-card-2 px-3 py-2 text-[12.5px] text-ink-2">
              Payment window closed. You have not been charged — press Enrol to try again.
            </p>
          )}

          {signedIn ? (
            <button type="button" onClick={() => void pay()} disabled={busy} className={btn("primary", "lg", "w-full")}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
              {isEvent ? "Continue to payment" : `Enrol · ${inr(item.priceInr)}`}
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-[12.5px] text-ink-3">Sign in first — you&apos;ll come straight back here to finish.</p>
              <Link href={loginHref} className={btn("primary", "lg", "w-full")}>
                {isEvent ? "Sign in to register" : "Sign in to enrol"}
              </Link>
            </div>
          )}

          <p className="flex items-center justify-center gap-1.5 text-[11.5px] text-ink-3">
            <ShieldCheck className="size-3.5" /> Secure payment. Access is unlocked as soon as it is confirmed.
          </p>
        </Card>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- done -- */

const POLL_MS = 2000;
const POLL_LIMIT_MS = 60_000;

const isAppLink = (v: string | null) => !!v && /^(uniklife|unikbiz):\/\//i.test(v);

export function EnrolDone() {
  const params = useSearchParams();
  const ret = safeReturn(params?.get("return"));
  const [requestId, setRequestId] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [phase, setPhase] = useState<"checking" | "confirmed" | "failed" | "timeout" | "missing" | "error">("checking");
  const [errText, setErrText] = useState<string | null>(null);
  const started = useRef(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let id = params?.get("request") || params?.get("request_id") || null;
    if (!id) {
      try {
        id = window.sessionStorage.getItem(LAST_REQUEST);
      } catch {
        id = null;
      }
    }
    setRequestId(id);
    if (!id) setPhase("missing");
  }, [params]);

  useEffect(() => {
    if (!requestId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    started.current = Date.now();
    setPhase("checking");

    const tick = async () => {
      const res = await verifyEnrolment(requestId);
      if (!alive) return;
      if (res.data) {
        setResult(res.data);
        if (res.data.status === "confirmed") {
          setPhase("confirmed");
          try {
            window.sessionStorage.removeItem(LAST_REQUEST);
          } catch {
            /* ignore */
          }
          return;
        }
        if (res.data.status === "failed" || res.data.status === "cancelled") {
          setPhase("failed");
          return;
        }
      } else if (res.code === "unauthenticated" || res.code === "not_found") {
        setErrText(enrolErrorText(res.code, res.error));
        setPhase("error");
        return;
      }
      if (Date.now() - started.current >= POLL_LIMIT_MS) {
        setPhase("timeout");
        return;
      }
      timer = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [requestId, attempt]);

  const kind = result?.kind;
  const unlocked =
    kind === "membership"
      ? result?.level
        ? `${result.level.toUpperCase()} membership`
        : result?.title || "Your new level"
      : kind === "course"
        ? result?.course_title || result?.title || "Your course"
        : kind === "event"
          ? result?.event_title || result?.title || "Your event ticket"
          : null;

  /* Web destination when there is no app deep link. Full navigation so the
     new level / enrolment / ticket is re-read everywhere. */
  const webDest =
    ret && !isAppLink(ret)
      ? ret
      : kind === "course" && result?.course_slug
        ? `/course/${encodeURIComponent(result.course_slug)}`
        : kind === "event"
          ? result?.event_slug
            ? `/event/${encodeURIComponent(result.event_slug)}`
            : result?.event_id
              ? `/event/${encodeURIComponent(result.event_id)}`
              : "/events"
          : "/membership";
  const webLabel = kind === "course" ? "Go to my course" : kind === "event" ? "View ticket" : "Go to Membership";

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <Card className="space-y-3 p-6 text-center">
        {phase === "checking" && (
          <>
            <Loader2 className="mx-auto size-7 animate-spin text-brand" />
            <p className="text-[15px] font-bold text-ink">Confirming your payment…</p>
            <p className="text-[12.5px] text-ink-3">This usually takes a few seconds. Please keep this page open.</p>
          </>
        )}
        {phase === "confirmed" && (
          <>
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-500/15">
              <CheckCircle2 className="size-9 text-emerald-500" />
            </span>
            <p className="text-lg font-black text-ink">
              {kind === "event" ? "Thank you, your ticket is confirmed" : "Thank you, your enrolment is confirmed"}
            </p>
            {unlocked && (
              <p className="text-[13px] text-ink-2">
                {kind === "event" ? "You're registered for " : "Unlocked: "}
                <span className="font-bold text-ink">{unlocked}</span>
              </p>
            )}
            {isAppLink(ret) ? (
              <a href={ret!} className={btn("primary", "lg", "w-full")}>
                Back to App
              </a>
            ) : (
              <a href={webDest} className={btn("primary", "lg", "w-full")}>
                {webLabel}
              </a>
            )}
          </>
        )}
        {phase === "timeout" && (
          <>
            <AlertTriangle className="mx-auto size-7 text-amber-500" />
            <p className="text-[15px] font-bold text-ink">Payment received? It can take a minute</p>
            <p className="text-[12.5px] text-ink-3">
              If money left your account, your access is confirmed automatically as soon as the payment service
              tells us — no need to pay again.
            </p>
            <div className="flex justify-center gap-2">
              <button type="button" className={btn("primary", "sm")} onClick={() => setAttempt((a) => a + 1)}>
                Retry
              </button>
              <a href={isAppLink(ret) ? ret! : webDest} className={btn("outline", "sm")}>
                {isAppLink(ret) ? "Back to App" : "Continue"}
              </a>
            </div>
          </>
        )}
        {phase === "failed" && (
          <>
            <AlertTriangle className="mx-auto size-7 text-red-500" />
            <p className="text-[15px] font-bold text-ink">The payment did not go through</p>
            <p className="text-[12.5px] text-ink-3">You have not been charged. You can try again.</p>
            <a href={ret ?? "/membership"} className={btn("primary", "sm")}>
              {isAppLink(ret) ? "Back to App" : "Back"}
            </a>
          </>
        )}
        {(phase === "missing" || phase === "error") && (
          <>
            <AlertTriangle className="mx-auto size-7 text-amber-500" />
            <p className="text-[15px] font-bold text-ink">We could not find this payment</p>
            <p className="text-[12.5px] text-ink-3">
              {errText ?? "Open Membership to see your enrolments — a confirmed payment shows up there."}
            </p>
            <a href={ret ?? "/membership"} className={btn("outline", "sm")}>
              {isAppLink(ret) ? "Back to App" : "Go to Membership"}
            </a>
          </>
        )}
      </Card>
    </div>
  );
}
