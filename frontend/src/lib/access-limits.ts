"use client";

/* ---------------------------------------------------------------------------
   Device limits + concurrent stream limits (migration 0259_access_limits.sql).
   Same API as mobile/lib/access-limits.ts.

   Enforcement: device sign-out / eviction is real (the auth session is deleted
   server-side, so the next token refresh fails). Stream limits are cooperative:
   leases are advisory and content RLS is not tied to them — the player must
   call useStreamLease and stop playback when state is 'blocked' or 'ended'.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";

export type DeviceLimitMode = "block" | "evict_oldest";
export type LimitPair = { maxDevices: number | null; maxStreams: number | null };
export type AccessLimitsConfig = {
  enabled: boolean;
  staffExempt: boolean;
  onDeviceLimit: DeviceLimitMode;
  streamReleaseMinutes: number;
  defaults: { maxDevices: number; maxStreams: number };
  levels: Record<"boss" | "ubm" | "msgb" | "sip" | "vkm", LimitPair>;
};
export type MyAccessLimits = {
  enabled: boolean;
  exempt: boolean;
  maxDevices: number;
  maxStreams: number;
  streamReleaseMinutes: number;
  onDeviceLimit: DeviceLimitMode;
};
export type AccessDevice = {
  device_id: string;
  name: string | null;
  platform: string | null;
  last_seen_at: string;
  current: boolean;
};
export type DeviceCheckinResult = {
  ok: boolean;
  limit: number | null;
  reason: "device_limit" | "evicted_oldest" | null;
  devices: AccessDevice[];
};
export type ActiveStream = {
  lease_id: string;
  device_id: string;
  device_name: string | null;
  lesson_id: string | null;
  heartbeat_at: string;
};
export type StreamStartResult = {
  ok: boolean;
  lease_id: string | null;
  limit: number | null;
  active: ActiveStream[];
};
export type StreamHeartbeatResult = { ok: boolean; reason: "ended" | null; detail?: string };
export type AccessOverview = {
  activeStreams: number;
  streamingUsers: number;
  activeDevices: number;
  usersAtDeviceLimit: number;
};

export const DEFAULT_ACCESS_LIMITS: AccessLimitsConfig = {
  enabled: true,
  staffExempt: true,
  onDeviceLimit: "block",
  streamReleaseMinutes: 5,
  defaults: { maxDevices: 5, maxStreams: 2 },
  levels: {
    boss: { maxDevices: null, maxStreams: null },
    ubm: { maxDevices: null, maxStreams: null },
    msgb: { maxDevices: null, maxStreams: null },
    sip: { maxDevices: null, maxStreams: null },
    vkm: { maxDevices: null, maxStreams: null },
  },
};

/* ---- platform bits (web) ---------------------------------------------- */
const DEVICE_KEY = "unikbiz.device_id";
let cachedId: string | null = null;

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function getDeviceId(): Promise<string> {
  if (cachedId) return cachedId;
  let id: string | null = null;
  try {
    id = localStorage.getItem(DEVICE_KEY);
  } catch {
    /* storage blocked */
  }
  if (!id) {
    id = newId();
    try {
      localStorage.setItem(DEVICE_KEY, id);
    } catch {
      /* per-tab fallback */
    }
  }
  cachedId = id;
  return id;
}

export function platform(): string {
  return "web";
}

export function deviceName(): string {
  if (typeof navigator === "undefined") return "Browser";
  const ua = navigator.userAgent;
  const browser = /\bEdg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /CrOS/.test(ua)
            ? "ChromeOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "";
  return os ? `${browser} · ${os}` : browser;
}

function isVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

function onVisibilityChange(cb: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}

/* ---- RPC wrappers (shared shape) --------------------------------------- */
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const fetchMyAccessLimits = () => rpc<MyAccessLimits>("my_access_limits");

export async function deviceCheckin(): Promise<DeviceCheckinResult> {
  return rpc<DeviceCheckinResult>("device_checkin", {
    p_device_id: await getDeviceId(),
    p_platform: platform(),
    p_name: deviceName(),
  });
}

export const deviceSignOut = (deviceId: string) =>
  rpc<{ ok: boolean }>("device_sign_out", { p_device_id: deviceId });

export async function listMyDevices(): Promise<AccessDevice[]> {
  if (!supabase) return [];
  const me = await getDeviceId();
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data, error } = await supabase
    .from("access_devices")
    .select("device_id,name,platform,last_seen_at")
    .is("revoked_at", null)
    .gt("last_seen_at", since)
    .order("last_seen_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((d) => ({ ...(d as Omit<AccessDevice, "current">), current: d.device_id === me }));
}

export async function streamStart(lessonId: string | null): Promise<StreamStartResult> {
  return rpc<StreamStartResult>("stream_start", {
    p_device_id: await getDeviceId(),
    p_lesson_id: lessonId,
  });
}
export const streamHeartbeat = (leaseId: string) =>
  rpc<StreamHeartbeatResult>("stream_heartbeat", { p_lease_id: leaseId });
export const streamStop = (leaseId: string) => rpc<{ ok: boolean }>("stream_stop", { p_lease_id: leaseId });
export const streamEndOther = (leaseId: string) =>
  rpc<{ ok: boolean }>("stream_end_other", { p_lease_id: leaseId });

/* ---- hook ----------------------------------------------------------------- */
export type StreamLeaseState = "idle" | "ok" | "blocked" | "ended";
const HEARTBEAT_MS = 30_000;
const PAUSE_RELEASE_MS = 2 * 60_000;

export function useStreamLease(lessonId: string | null, playing: boolean) {
  const [state, setState] = useState<StreamLeaseState>("idle");
  const [active, setActive] = useState<ActiveStream[]>([]);
  const leaseRef = useRef<string | null>(null);
  const stateRef = useRef<StreamLeaseState>("idle");
  const [nonce, setNonce] = useState(0);

  const set = (s: StreamLeaseState) => {
    stateRef.current = s;
    setState(s);
  };

  const release = useCallback(() => {
    const id = leaseRef.current;
    leaseRef.current = null;
    if (id) streamStop(id).catch(() => {});
  }, []);

  // start on play
  useEffect(() => {
    if (!lessonId || !playing || leaseRef.current || stateRef.current === "ended") return;
    let cancelled = false;
    streamStart(lessonId)
      .then((r) => {
        if (cancelled) {
          if (r.ok && r.lease_id) streamStop(r.lease_id).catch(() => {});
          return;
        }
        setActive(r.active ?? []);
        if (r.ok && r.lease_id) {
          leaseRef.current = r.lease_id;
          set("ok");
        } else set("blocked");
      })
      .catch(() => {
        /* network / not configured: fail open, like before limits existed */
        if (!cancelled) set("ok");
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId, playing, nonce]);

  // heartbeat while playing and visible
  useEffect(() => {
    if (!playing) return;
    const beat = () => {
      const id = leaseRef.current;
      if (!id || !isVisible()) return;
      streamHeartbeat(id)
        .then((r) => {
          if (!r.ok && leaseRef.current === id) {
            leaseRef.current = null;
            set("ended");
          }
        })
        .catch(() => {});
    };
    const t = setInterval(beat, HEARTBEAT_MS);
    const off = onVisibilityChange(() => isVisible() && beat());
    return () => {
      clearInterval(t);
      off();
    };
  }, [playing]);

  // release after a long pause
  useEffect(() => {
    if (playing || !leaseRef.current) return;
    const t = setTimeout(() => {
      release();
      if (stateRef.current === "ok") set("idle");
    }, PAUSE_RELEASE_MS);
    return () => clearTimeout(t);
  }, [playing, release]);

  // lesson change / unmount
  useEffect(
    () => () => {
      release();
      stateRef.current = "idle";
    },
    [lessonId, release],
  );
  useEffect(() => {
    set("idle");
    setActive([]);
  }, [lessonId]);

  const retry = useCallback(() => {
    leaseRef.current = null;
    set("idle");
    setNonce((n) => n + 1);
  }, []);

  const takeOver = useCallback(
    async (otherLeaseId: string) => {
      await streamEndOther(otherLeaseId);
      retry();
    },
    [retry],
  );

  return { state, active, takeOver, retry };
}

/* ---- admin (web only) ------------------------------------------------------ */
export async function loadAccessLimits(): Promise<AccessLimitsConfig> {
  if (!supabase) return DEFAULT_ACCESS_LIMITS;
  const { data, error } = await supabase
    .from("system_settings")
    .select("value")
    .eq("key", "access_limits")
    .maybeSingle();
  if (error) throw error;
  const v = (data?.value ?? {}) as Partial<AccessLimitsConfig>;
  return {
    ...DEFAULT_ACCESS_LIMITS,
    ...v,
    defaults: { ...DEFAULT_ACCESS_LIMITS.defaults, ...(v.defaults ?? {}) },
    levels: { ...DEFAULT_ACCESS_LIMITS.levels, ...(v.levels ?? {}) },
  };
}

export async function saveAccessLimits(value: AccessLimitsConfig): Promise<void> {
  if (!supabase) throw new Error("Supabase not configured");
  const { error } = await supabase
    .from("system_settings")
    .upsert({ key: "access_limits", value, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export const loadAccessOverview = () => rpc<AccessOverview>("admin_access_overview");
