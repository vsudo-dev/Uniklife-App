"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  Laptop,
  Loader2,
  Mail,
  MessageCircle,
  Smartphone,
  Trash2,
} from "@/components/ui/icons";
import type { LucideIcon } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  currentPushState,
  listPushDevices,
  removePushDevice,
  subscribeToPush,
  unsubscribeFromPush,
  type PushDevice,
  type PushState,
} from "@/lib/web-push";
import {
  CHANNEL_COPY,
  DEFAULT_PREFS,
  loadNotificationPrefs,
  saveNotificationPrefs,
  type NotificationPrefs,
  type PrefChannel,
} from "@/lib/notification-prefs";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const ICONS: Record<PrefChannel, LucideIcon> = {
  push: Bell,
  email: Mail,
  sms: Smartphone,
  whatsapp: MessageCircle,
};

const ORDER: PrefChannel[] = ["push", "email", "sms", "whatsapp"];

/**
 * Notification preferences.
 *
 * This is the destination every email footer's "Email preferences" and
 * "Unsubscribe" link points at, so the email switch here is the one that
 * decides whether non-transactional mail is delivered at all.
 */
export function NotificationPrefsScreen() {
  const authUser = useStore((s) => s.authUser);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<PrefChannel | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error } = await loadNotificationPrefs();
    if (error) toast(error, "danger");
    setPrefs(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, authUser?.id]);

  async function toggle(channel: PrefChannel) {
    const next = !prefs[channel];
    // Optimistic, then rolled back on failure — a switch that does not move
    // until a round trip finishes reads as broken.
    setPrefs((p) => ({ ...p, [channel]: next }));
    setSaving(channel);
    const { error } = await saveNotificationPrefs({ [channel]: next });
    setSaving(null);
    if (error) {
      setPrefs((p) => ({ ...p, [channel]: !next }));
      toast(error, "danger");
      return;
    }
    if (channel === "email" && !next) {
      toast("Unsubscribed from non-essential email", "info");
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading preferences…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Browser push is a separate grant from the `push` preference: the
          preference says the member wants push, this is the browser actually
          allowing it. Both have to be true, so they are shown together. */}
      {prefs.push && <BrowserPushRow />}

      <div className="card divide-y divide-line">
        {ORDER.map((channel) => {
          const Icon = ICONS[channel];
          const copy = CHANNEL_COPY[channel];
          return (
            <div key={channel} className="flex items-center gap-3 p-4">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl",
                  prefs[channel] ? "bg-brand/10 text-brand" : "bg-card-2 text-ink-3",
                )}
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{copy.label}</p>
                <p className="text-[12px] leading-relaxed text-ink-3">{copy.desc}</p>
              </div>
              {saving === channel ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-ink-3" />
              ) : (
                <Switch
                  label={copy.label}
                  on={prefs[channel]}
                  onToggle={() => void toggle(channel)}
                />
              )}
            </div>
          );
        })}
      </div>

      <p className="px-1 text-[12px] leading-relaxed text-ink-3">
        Turning off email stops updates, digests and announcements. You will still receive messages
        we are required to send about your account — sign-in codes, password resets, security
        alerts, payment receipts and subscription notices.
      </p>
    </div>
  );
}

/**
 * Browser push enrolment.
 *
 * Distinct from the `push` preference above: that records intent, this is the
 * browser grant plus a stored subscription. A member can want push and still not
 * receive it because this device was never enrolled, which is exactly the state
 * this row exists to make visible.
 */
function BrowserPushRow() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState<PushDevice[]>([]);

  const refreshDevices = useCallback(async () => {
    setDevices(await listPushDevices());
  }, []);

  useEffect(() => {
    void currentPushState().then(setState);
    void refreshDevices();
  }, [refreshDevices]);

  async function enable() {
    setBusy(true);
    const r = await subscribeToPush();
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? "Could not enable push", "danger");
      setState(await currentPushState());
      return;
    }
    setState("subscribed");
    await refreshDevices();
    toast("Push enabled on this device", "success");
  }

  async function disable() {
    setBusy(true);
    const r = await unsubscribeFromPush();
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? "Could not disable push", "danger");
      return;
    }
    setState("unsubscribed");
    await refreshDevices();
    toast("Push disabled on this device", "info");
  }

  async function remove(d: PushDevice) {
    const r = await removePushDevice(d.id, d.isCurrent);
    if (!r.ok) {
      toast(r.error ?? "Could not remove", "danger");
      return;
    }
    if (d.isCurrent) setState("unsubscribed");
    await refreshDevices();
    toast(`${d.label} removed`, "info");
  }

  if (state === null) return null;

  const copy: Record<PushState, { title: string; desc: string }> = {
    unsupported: {
      title: "This browser can't do push",
      desc: "Push needs a modern browser with notifications enabled. The app and email still work.",
    },
    denied: {
      title: "Notifications are blocked",
      desc: "This site is blocked from showing notifications. Allow them in your browser's site settings, then reload.",
    },
    subscribed: {
      title: "Push is on for this device",
      desc: "You'll get notifications even when Uniklife isn't open in a tab.",
    },
    unsubscribed: {
      title: "Turn on push for this device",
      desc: "Get notified when Uniklife isn't open. Each browser and device is enrolled separately.",
    },
  };

  const c = copy[state];
  const on = state === "subscribed";

  return (
    <div className={cn("card", state === "denied" && "border-warning/40")}>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl",
            on ? "bg-success/10 text-success" : state === "denied" ? "bg-warning/10 text-warning" : "bg-card-2 text-ink-3",
          )}
        >
          {on ? <BellRing className="size-4" /> : <BellOff className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{c.title}</p>
          <p className="text-[12px] leading-relaxed text-ink-3">{c.desc}</p>
        </div>
        {(state === "subscribed" || state === "unsubscribed") && (
          <button
            type="button"
            className={btn(on ? "soft" : "primary", "sm")}
            disabled={busy}
            onClick={() => void (on ? disable() : enable())}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {on ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>

      {/* Enrolling one device must never disturb another. Listing them is how
          that stays checkable rather than a claim in a paragraph. */}
      {devices.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
            Enrolled devices ({devices.length})
          </p>
          <div className="space-y-1.5">
            {devices.map((d) => (
              <div key={d.id} className="flex items-center gap-2">
                <Laptop className="size-3.5 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate text-[12px]">
                  {d.label}
                  {d.isCurrent && <span className="ml-1.5 text-[11px] font-semibold text-brand">this device</span>}
                </span>
                {d.lastSeen && (
                  <span className="hidden shrink-0 text-[11px] text-ink-3 sm:block">
                    {new Date(d.lastSeen).toLocaleDateString()}
                  </span>
                )}
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() => void remove(d)}
                  aria-label={`Remove ${d.label}`}
                >
                  <Trash2 className="size-3.5 text-danger" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
