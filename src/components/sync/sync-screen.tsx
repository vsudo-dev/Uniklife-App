"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  RefreshCw,
  Wifi,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  loadUserSettings,
  patchUserSettings,
  subscribeUserSettings,
  type UserSettings,
} from "@/lib/user-settings";
import { toast, useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export function SyncScreen() {
  const authUser = useStore((s) => s.authUser);
  const live = useStore((s) => s.live);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!authUser?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const s = await loadUserSettings(authUser.id);
    setSettings(s);
    setLastSync(s.updatedAt ? new Date(s.updatedAt) : new Date());
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!authUser?.id) return;
    return subscribeUserSettings(authUser.id, (s) => {
      setSettings(s);
      setLastSync(new Date());
    });
  }, [authUser?.id]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  async function toggle(key: keyof UserSettings, next: boolean, label: string) {
    if (!settings || !authUser?.id) return;
    const prev = settings;
    setSettings({ ...settings, [key]: next });
    setSaving(String(key));
    const res = await patchUserSettings({ [key]: next }, authUser.id);
    setSaving(null);
    if (!res.ok) {
      setSettings(prev);
      toast(res.error || "Could not save", "danger");
      return;
    }
    if (res.settings) setSettings(res.settings);
    toast(`${label} ${next ? "on" : "off"}`, "info");
  }

  async function syncNow() {
    if (!online) {
      toast("You're offline — reconnect to sync", "danger");
      return;
    }
    setSyncing(true);
    try {
      await supabase?.auth.getSession();
      await refresh();
      setLastSync(new Date());
      toast("Synced with Uniklife cloud", "success");
    } catch {
      toast("Sync failed — try again", "danger");
    } finally {
      setSyncing(false);
    }
  }

  if (!authUser) {
    return (
      <div className="card p-6 text-center text-[13px] text-ink-3">
        Sign in to manage sync preferences.
      </div>
    );
  }

  if (loading || !settings) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading sync…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="page-title text-xl">Sync & offline</h2>
        <p className="page-sub">Connection status and cloud sync preferences — no demo queues.</p>
      </div>

      <div className="card overflow-hidden">
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 p-4",
            online ? "bg-success/5" : "bg-ink-2/5",
          )}
        >
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "flex size-11 items-center justify-center rounded-[14px]",
                online ? "bg-success/10 text-success" : "bg-ink-2/10 text-ink-3",
              )}
            >
              {online ? <Wifi className="size-5" /> : <CloudOff className="size-5" />}
            </span>
            <div>
              <p className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight">
                {online ? "Online" : "Offline"}
                <span
                  className={cn("size-2 rounded-full", online ? "bg-success" : "bg-ink-3")}
                />
              </p>
              <p className="text-[11px] text-ink-3">
                {online
                  ? live
                    ? "Realtime connected · settings sync live"
                    : "Online · connecting realtime…"
                  : "Offline · changes save when you're back"}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={syncing || !online}
            onClick={() => void syncNow()}
            className={cn(btn("primary", "sm"), "disabled:opacity-40")}
          >
            {syncing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            Sync now
          </button>
        </div>
        <div className="flex flex-wrap gap-4 border-t border-line px-4 py-3 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <Cloud className="size-3.5" />
            Cloud: {online ? "reachable" : "unreachable"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5" />
            Last sync: {lastSync ? lastSync.toLocaleString("en-IN") : "—"}
          </span>
        </div>
      </div>

      <div className="card divide-y divide-line overflow-hidden">
        <Toggle
          label="Background sync"
          description="Keep profile & settings updated when the app is open"
          on={settings.backgroundSync}
          busy={saving === "backgroundSync"}
          onToggle={() => void toggle("backgroundSync", !settings.backgroundSync, "Background sync")}
        />
        <Toggle
          label="Wi‑Fi only"
          description="Prefer Wi‑Fi for larger media sync"
          on={settings.wifiOnlySync}
          busy={saving === "wifiOnlySync"}
          onToggle={() => void toggle("wifiOnlySync", !settings.wifiOnlySync, "Wi‑Fi only")}
        />
        <Toggle
          label="Low power mode"
          description="Reduce background refresh frequency"
          on={settings.lowPowerSync}
          busy={saving === "lowPowerSync"}
          onToggle={() => void toggle("lowPowerSync", !settings.lowPowerSync, "Low power")}
        />
        <Toggle
          label="Auto-download learning"
          description="Download courses when on Wi‑Fi"
          on={settings.autoDownload}
          busy={saving === "autoDownload"}
          onToggle={() => void toggle("autoDownload", !settings.autoDownload, "Auto-download")}
        />
      </div>

      <div className="card space-y-2 p-4">
        <p className="text-[13px] font-bold tracking-tight">Conflict strategy</p>
        <p className="text-[11px] text-ink-3">
          When the same setting changes on two devices, Uniklife uses last-write-wins from the cloud.
        </p>
        <select
          className="input max-w-xs"
          value={settings.conflictStrategy}
          onChange={(e) => {
            const v = e.target.value;
            setSettings({ ...settings, conflictStrategy: v });
            void (async () => {
              const res = await patchUserSettings({ conflictStrategy: v }, authUser.id);
              if (!res.ok) toast(res.error || "Save failed", "danger");
              else toast("Conflict strategy saved", "success");
            })();
          }}
        >
          <option value="last_write">Last write wins (recommended)</option>
          <option value="server">Prefer server</option>
          <option value="client">Prefer this device</option>
        </select>
      </div>
    </div>
  );
}

function Toggle({
  label,
  description,
  on,
  onToggle,
  busy,
}: {
  label: string;
  description?: string;
  on: boolean;
  onToggle: () => void;
  busy?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold tracking-tight">{label}</p>
        {description && <p className="text-[11px] text-ink-3">{description}</p>}
      </div>
      {busy ? (
        <Loader2 className="size-4 animate-spin text-ink-3" />
      ) : (
        <Switch on={on} onToggle={onToggle} label={label} />
      )}
    </div>
  );
}
