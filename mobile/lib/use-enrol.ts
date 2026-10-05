/**
 * Screen-side glue for online enrolment: open web checkout, then refresh
 * everything an enrolment changes (level, membership window, course
 * enrolments, purchase list) — on return and whenever the app comes back to
 * the foreground. See lib/enrol.ts for the flow.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";

import { latestAwaitingRequestId, openEnrolCheckout, openWebCheckout, verifyEnrolment } from "@/lib/enrol";
import { toastError, toastSuccess } from "@/lib/feedback";
import { resetMyMembership } from "@/lib/my-membership";
import { invalidate } from "@/lib/query-cache";
import { useSession } from "@/providers/session-provider";

/** Set by the enrol-return screen when the deep link already landed there. */
let returnScreenAt = 0;
export function markEnrolReturnScreen() {
  returnScreenAt = Date.now();
}

/** Drop everything an enrolment can change. */
export function useEnrolRefresh() {
  const { refreshMe } = useSession();
  return useCallback(async () => {
    resetMyMembership();
    invalidate("course");
    invalidate("learning-hub");
    await refreshMe().catch(() => {});
  }, [refreshMe]);
}

/** Run `fn` each time the app returns to the foreground. */
export function useOnAppForeground(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let prev = AppState.currentState;
    const sub = AppState.addEventListener("change", (next) => {
      if (prev.match(/inactive|background/) && next === "active") ref.current();
      prev = next;
    });
    return () => sub.remove();
  }, []);
}

export function useEnrolCheckout(onRefresh: () => void | Promise<void>) {
  const refreshAll = useEnrolRefresh();
  const [opening, setOpening] = useState(false);

  const enrol = useCallback(
    /** An offer slug, or { url } for another web checkout (paid event tickets). */
    async (target: string | { url: string }) => {
      if (opening) return;
      setOpening(true);
      const startedAt = Date.now();
      try {
        const out = typeof target === "string" ? await openEnrolCheckout(target) : await openWebCheckout(target.url);
        if (out.type === "error") {
          toastError("Could not open enrolment", out.error);
          return;
        }
        if (out.type === "returned") {
          // On Android the deep link may already have routed to /enrol-return.
          await new Promise((r) => setTimeout(r, 400));
          if (returnScreenAt < startedAt) {
            const qs = new URLSearchParams(out.query).toString();
            router.push((qs ? `/enrol-return?${qs}` : "/enrol-return") as never);
          }
          return;
        }
        // Closed by hand: they may still have paid. One quiet check.
        const id = await latestAwaitingRequestId();
        if (id) {
          const r = await verifyEnrolment(id);
          if (r.data?.status === "confirmed") {
            await refreshAll();
            toastSuccess("Enrolment confirmed", "Your access is ready.");
          }
        }
      } finally {
        setOpening(false);
        await Promise.resolve(onRefresh()).catch(() => {});
      }
    },
    [opening, onRefresh, refreshAll],
  );

  return { enrol, opening };
}
