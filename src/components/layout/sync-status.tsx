"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CloudOff, RefreshCw } from "@/components/ui/icons";
import { setOnline, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/* Global connectivity banner. Wires the browser's real online/offline events
   to the store, shows an offline notice + a brief "syncing" state on reconnect,
   and is otherwise invisible — sync should feel like it isn't there. */
export function SyncStatus() {
  const online = useStore((s) => s.online);
  const [syncing, setSyncing] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if (typeof navigator !== "undefined" && !navigator.onLine) setOnline(false);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    if (!online) {
      setWasOffline(true);
      return;
    }
    if (wasOffline) {
      setSyncing(true);
      const id = window.setTimeout(() => {
        setSyncing(false);
        setWasOffline(false);
        toast("All changes synced", "success");
      }, 1600);
      return () => window.clearTimeout(id);
    }
  }, [online, wasOffline]);

  if (online && !syncing) return null;

  return (
    <Link
      href="/settings/sync"
      className={cn(
        /* top reads --topbar-h, rather than the 3.5rem / 72px pair it used
           to name. Both were copies of the header's height, and both were
           wrong the moment the header grew to carry the section tabs. */
        "sticky top-[var(--topbar-h)] z-30 flex items-center justify-center gap-2 border-b border-line px-4 py-1.5 text-[12px] font-semibold transition",
        syncing ? "bg-analytics/10 text-analytics" : "bg-warning/10 text-warning",
      )}
    >
      {syncing ? (
        <>
          <RefreshCw className="size-3.5 animate-spin" /> Back online — syncing your changes…
        </>
      ) : (
        <>
          <CloudOff className="size-3.5" /> You&apos;re offline — changes are saved and will sync automatically.
        </>
      )}
    </Link>
  );
}
