"use client";

/**
 * The tracker module's whole integration with the web app.
 *
 * One config object, built once from the shared Supabase client, and one
 * provider. The module never imports anything from `@/`; everything it needs
 * about this host — who is staff, where files go, how to link — is handed to
 * it here. Mirrors `mobile/lib/tracker.tsx`.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { VKM_HABITS, VKM_PRESET, type NavPort, type TrackerConfig, type TrackerRoute } from "@uniklife/tracker-core";
import { TrackerProvider } from "@uniklife/tracker-data";
import { supabaseAuthPort, supabaseDbPort, supabaseProfilePort } from "@uniklife/tracker-adapter-supabase";
import { gatewayStoragePort } from "@uniklife/tracker-adapter-gateway";
import { supabase } from "@/lib/supabase/client";
import { maybeCompressImage } from "@/lib/image-compress";
import { toast } from "@/lib/store";
import { hasReached, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevel } from "@/lib/use-member-level";
import { useSurfaces } from "@/lib/surfaces";
import { EmptyState } from "@/components/ui/empty-state";
import { Lock } from "@/components/ui/icons";

/* ------------------------------------------------------------- routes */

const ROUTES: Record<TrackerRoute, string> = {
  habits: "/habits",
  progress: "/progress",
  submit: "/submit",
  "admin.reviews": "/admin/tracker",
  "admin.exemptions": "/admin/tracker?tab=exemptions",
  "admin.participant": "/admin/tracker?tab=participants",
  "admin.program": "/admin/tracker?tab=program",
};

function href(route: TrackerRoute, params?: Record<string, string>): string {
  const base = ROUTES[route];
  if (route === "admin.participant" && params?.id) return `/admin/tracker?tab=participants&user=${params.id}`;
  if (route === "progress" && params?.week) return `/progress?week=${params.week}`;
  return base;
}

/* The router lives in React; the port is a plain object. A bridge component
   mounted inside the provider keeps a reference the port can call. */
let routerRef: { push: (h: string) => void; back: () => void } | null = null;

function RouterBridge() {
  const router = useRouter();
  useEffect(() => {
    routerRef = router;
    return () => {
      routerRef = null;
    };
  }, [router]);
  return null;
}

const nextNavPort: NavPort = {
  href,
  navigate: (route, params) => routerRef?.push(href(route, params)),
  back: () => routerRef?.back(),
  Link: ({ route, params, children, className }) => (
    <Link href={href(route, params)} className={className}>
      {children}
    </Link>
  ),
};

/* ------------------------------------------------------------- config */

/** Tracker roles from the platform RBAC: staff with the review / manage keys. */
async function resolveRoles(client: SupabaseClient, uid: string) {
  const [review, manage] = await Promise.all([
    client.rpc("has_platform_permission", { perm: "tracker.review", uid }),
    client.rpc("has_platform_permission", { perm: "tracker.manage", uid }),
  ]);
  const roles: Array<"member" | "staff" | "admin"> = ["member"];
  if (review.data === true) roles.push("staff");
  if (manage.data === true) roles.push("admin");
  return roles;
}

function buildConfig(client: SupabaseClient): TrackerConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  return {
    program: VKM_PRESET,
    habits: VKM_HABITS,
    ports: {
      auth: supabaseAuthPort(client, { resolveRoles }),
      db: supabaseDbPort(client, { schema: "tracker" }),
      storage: gatewayStoragePort({
        supabaseUrl: url,
        apiKey: key,
        getAccessToken: async () => (await client.auth.getSession()).data.session?.access_token ?? null,
        compress: async (file) => (file instanceof File ? await maybeCompressImage(file) : file),
      }),
      nav: nextNavPort,
      profiles: supabaseProfilePort(client, { columns: { name: "full_name", avatar: "avatar_url", handle: "handle" } }),
      notify: { toast: (message, kind) => toast(message, kind === "error" ? "danger" : kind === "success" ? "success" : "info") },
    },
    features: {
      exemptions: true,
      pedometer: false,
      water: true,
      weeklyProof: true,
      dailyProof: true,
      // Points live in the host's xp_ledger (migration 0209). The module's own
      // tally is shown, but nothing else here awards or displays points twice.
      points: true,
      leaderboard: true,
    },
    theme: {
      bg: "var(--color-bg)",
      surface: "var(--color-card)",
      surfaceAlt: "var(--color-card-2)",
      border: "var(--color-line)",
      text: "var(--color-ink)",
      textMuted: "var(--color-ink-3)",
      primary: "var(--color-brand)",
      primaryText: "#ffffff",
      success: "var(--color-success)",
      warning: "var(--color-warning)",
      danger: "var(--color-danger)",
      radius: 16,
    },
  };
}

/* ----------------------------------------------------------- provider */

export function TrackerHost({ children }: { children: ReactNode }) {
  const config = useMemo(() => (supabase ? buildConfig(supabase) : null), []);
  if (!config) {
    return <EmptyState icon={Lock} title="Tracker is offline" description="Cloud is not configured on this build." />;
  }
  return (
    <TrackerProvider config={config}>
      <RouterBridge />
      {children}
    </TrackerProvider>
  );
}

/** The VKM door: surface switched on, and the member has reached VKM. */
export function TrackerGate({ children, level = "vkm" }: { children: ReactNode; level?: JourneyKey }) {
  const surfaces = useSurfaces();
  const mine = useMemberLevel();
  /* No `surfaces.ready &&` guard: the tracker is opt-in now, so `false` is
     the correct answer before the resolve lands as well as after it. Gating on
     `ready` meant the section rendered for a beat on every load and only then
     disappeared — a flash of a feature that is supposed to be switched off. */
  if (!surfaces.tracker) {
    return <EmptyState icon={Lock} title="Tracker isn't available" description="This section has been switched off. Try again later." />;
  }
  if (mine && !hasReached(mine, level)) {
    return (
      <EmptyState
        icon={Lock}
        title="The tracker opens at VKM"
        description="The habit tracker and weekly program are for members who have reached the VKM level. Keep going on the journey and it will unlock."
      />
    );
  }
  return <TrackerHost>{children}</TrackerHost>;
}
