"use client";

/* ---------------------------------------------------------------------------
   Device limit gate (Netflix-style "Too many devices"), web.

   Checks this browser in (lib/access-limits.ts → device_checkin) when a member
   is signed in — on load and on every sign-in — and again when the tab comes
   back into view, at most every 10 minutes, so last_seen stays fresh.

   - ok=false, reason 'device_limit' → the app is replaced by a full screen
     listing the account's devices. Signing one out frees a slot and the
     check-in is retried; "Sign out of this device instead" is a normal
     sign-out.
   - reason 'evicted_oldest' → a toast; nothing blocks.
   - Network/RPC errors fail open.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Monitor, Smartphone } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  deviceCheckin,
  deviceSignOut,
  type AccessDevice,
  type DeviceCheckinResult,
} from "@/lib/access-limits";
import { toast } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const FOREGROUND_EVERY_MS = 10 * 60_000;

function lastActive(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 120) return "Active now";
  const m = Math.round(s / 60);
  if (m < 60) return `Last active ${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `Last active ${h} h ago`;
  const d = Math.round(h / 24);
  return `Last active ${d} day${d === 1 ? "" : "s"} ago`;
}

function where(p: string | null): string {
  if (p === "android") return "Android app";
  if (p === "ios") return "iPhone app";
  if (p === "web") return "Web browser";
  return p || "Device";
}

export function DeviceLimitGate({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<DeviceCheckinResult | null>(null);
  const lastRef = useRef(0);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (alive) setUid(data.session?.user?.id ?? null);
      })
      .catch(() => {});
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setUid(session?.user?.id ?? null);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const run = useCallback(
    async (force: boolean) => {
      if (!uid || inFlight.current) return;
      if (!force && Date.now() - lastRef.current < FOREGROUND_EVERY_MS) return;
      inFlight.current = true;
      lastRef.current = Date.now();
      try {
        const r = await deviceCheckin();
        if (!r.ok && r.reason === "device_limit") {
          setBlocked(r);
        } else {
          setBlocked(null);
          if (r.reason === "evicted_oldest") toast("Signed out your oldest device to make room", "info");
        }
      } catch {
        /* fail open */
      } finally {
        inFlight.current = false;
      }
    },
    [uid],
  );

  useEffect(() => {
    setBlocked(null);
    lastRef.current = 0;
    if (uid) void run(true);
  }, [uid, run]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") void run(false);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [run]);

  if (uid && blocked) return <TooManyDevices result={blocked} onRetry={() => run(true)} />;
  return <>{children}</>;
}

function TooManyDevices({
  result,
  onRetry,
}: {
  result: DeviceCheckinResult;
  onRetry: () => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const others = result.devices.filter((d) => !d.current);
  const limit = result.limit ?? others.length;

  const signOutDevice = async (d: AccessDevice) => {
    setBusy(d.device_id);
    try {
      await deviceSignOut(d.device_id);
      await onRetry();
    } catch {
      toast("Could not sign out that device. Try again.", "danger");
    } finally {
      setBusy(null);
    }
  };

  const signOutHere = async () => {
    setBusy("self");
    await signOutUser("local");
    router.replace("/login");
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10 text-ink">
      <div className="w-full max-w-md space-y-5 text-center">
        <h1 className="text-2xl font-black">Too many devices</h1>
        <p className="text-sm text-ink-3">
          Your account is signed in on {others.length} device{others.length === 1 ? "" : "s"} — the limit
          for your plan is {limit}. Sign out of one to continue here.
        </p>
        <div className="card divide-y divide-line overflow-hidden text-left">
          {others.map((d) => {
            const Icon = d.platform === "android" || d.platform === "ios" ? Smartphone : Monitor;
            return (
              <div key={d.device_id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold">{d.name || where(d.platform)}</p>
                  <p className="truncate text-[11px] text-ink-3">
                    {where(d.platform)} · {lastActive(d.last_seen_at)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!!busy}
                  className={cn(btn("soft", "sm"), "text-danger")}
                  onClick={() => void signOutDevice(d)}
                >
                  {busy === d.device_id ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  Sign out
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          disabled={!!busy}
          className={cn(btn("ghost", "sm"), "mx-auto")}
          onClick={() => void signOutHere()}
        >
          {busy === "self" ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Sign out of this device instead
        </button>
      </div>
    </div>
  );
}
