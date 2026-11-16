/**
 * The tracker module's integration with the Expo app.
 *
 * Same config object as the web (`frontend/src/lib/tracker/config.tsx`); only four
 * things differ, and they are the four the plan said would: navigation, the
 * file shape handed to the storage port, image compression, and the UI
 * package the screens come from. `tracker-core` and `tracker-data` are the
 * identical files, resolved out of ../packages by Metro.
 */

import { useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Link, router } from "expo-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { VKM_HABITS, VKM_PRESET, type NavPort, type TrackerConfig, type TrackerRole, type TrackerRoute } from "@uniklife/tracker-core";
import { expoPedometerPort } from "@/lib/pedometer";
import { TrackerProvider } from "@uniklife/tracker-data";
import { supabaseAuthPort, supabaseDbPort, supabaseProfilePort } from "@uniklife/tracker-adapter-supabase";
import { gatewayStoragePort } from "@uniklife/tracker-adapter-gateway";
import { supabase } from "@/lib/supabase";
import { compressImageAsync } from "@/lib/image-compress";
import { toast } from "@/lib/feedback";
import { backOr } from "@/lib/navigation";
import { hasReached, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevel } from "@/lib/use-member-level";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { useTheme } from "@/providers/theme-provider";
import { TEXT } from "@/lib/design";

const ROUTES: Record<TrackerRoute, string> = {
  habits: "/tracker",
  progress: "/tracker?tab=program",
  submit: "/tracker",
  // Reviewing happens on the web console; the app never links to these.
  "admin.reviews": "/tracker",
  "admin.exemptions": "/tracker",
  "admin.participant": "/tracker",
  "admin.program": "/tracker",
};

function href(route: TrackerRoute, params?: Record<string, string>): string {
  if (route === "progress") return params?.week ? `/tracker?tab=program&week=${params.week}` : "/tracker?tab=program";
  return ROUTES[route];
}

const expoNavPort: NavPort = {
  href,
  navigate: (route, params) => router.push(href(route, params) as never),
  back: () => backOr("/home"),
  Link: ({ route, params, children }) => <Link href={href(route, params) as never}>{children}</Link>,
};

async function resolveRoles(client: SupabaseClient, uid: string): Promise<TrackerRole[]> {
  const [review, manage] = await Promise.all([
    client.rpc("has_platform_permission", { perm: "tracker.review", uid }),
    client.rpc("has_platform_permission", { perm: "tracker.manage", uid }),
  ]);
  const roles: TrackerRole[] = ["member"];
  if (review.data === true) roles.push("staff");
  if (manage.data === true) roles.push("admin");
  return roles;
}

function buildConfig(client: SupabaseClient, colors: Record<string, string>): TrackerConfig {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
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
        compress: async (file) => {
          if (typeof file !== "object" || !("uri" in file)) return file;
          if (!file.type?.startsWith("image/")) return file;
          if (/gif|svg/i.test(file.type)) return file; // animated / vector: never re-encode
          const out = await compressImageAsync(file.uri);
          return out ? { uri: out.uri, type: out.mime, name: file.name.replace(/\.[^.]+$/, `.${out.ext}`) } : file;
        },
      }),
      nav: expoNavPort,
      profiles: supabaseProfilePort(client, { columns: { name: "name", avatar: "avatar_url", handle: "handle" } }),
      notify: { toast: (message, kind) => toast(message, kind === "error" ? "danger" : kind === "success" ? "success" : "neutral") },
      pedometer: expoPedometerPort(),
    },
    features: {
      exemptions: true,
      pedometer: true,
      water: true,
      weeklyProof: true,
      dailyProof: true,
      points: true,
      leaderboard: true,
    },
    theme: {
      bg: colors.bg,
      surface: colors.card,
      surfaceAlt: colors.card2,
      border: colors.border,
      text: colors.text,
      textMuted: colors.muted,
      primary: colors.blue,
      primaryText: "#FFFFFF",
      success: colors.green,
      warning: colors.orange,
      danger: colors.danger,
      radius: 16,
    },
  };
}

export function TrackerHost({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const config = useMemo(
    () => (supabase ? buildConfig(supabase, colors as unknown as Record<string, string>) : null),
    [colors],
  );
  if (!config) return <GateMessage title="Tracker is offline" body="Cloud is not configured on this build." />;
  return <TrackerProvider config={config}>{children}</TrackerProvider>;
}

/**
 * The VKM door.
 *
 * The tracker is a member-level tool, not a general tab. While the session is
 * still resolving we wait, rather than opening the programme and then slamming
 * it shut. Once the level is known, anyone below VKM — including a profile
 * with no level recorded — sees the lock. A missing level is not VKM.
 */
export function TrackerGate({ children, level = "vkm" as JourneyKey }: { children: ReactNode; level?: JourneyKey }) {
  const surfaces = useSurfaces();
  const { loading, session, me } = useSession();
  const mine = useMemberLevel();
  /* `loading` flips off before the profile row arrives. Treating that gap as
     "not VKM" flashed the lock at members who are VKM. Wait until `me` exists. */
  const resolving = loading || (!!session && me == null);
  /* No `surfaces.ready &&` guard: the tracker is opt-in now, so `false` is
     the correct answer before the resolve lands as well as after it. Gating on
     `ready` meant the section rendered for a beat on every load and only then
     disappeared — a flash of a feature that is supposed to be switched off. */
  if (!surfaces.tracker) {
    return <GateMessage title="Tracker is off" body="This section has been switched off. Try again later." />;
  }
  if (resolving) {
    return <GateMessage title="Opening the tracker" body="Checking your member level." />;
  }
  if (!hasReached(mine, level)) {
    return (
      <GateMessage
        title="The tracker opens at VKM"
        body="Daily habits, coached weeks and cohort ranks are for members who have reached VKM. Keep going on the journey and this unlocks."
      />
    );
  }
  return <TrackerHost>{children}</TrackerHost>;
}

function GateMessage({ title, body }: { title: string; body: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: "center", paddingHorizontal: 28, paddingVertical: 48, gap: 12 }}>
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          backgroundColor: colors.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name="lock-closed" size={24} color={colors.blue} />
      </View>
      <Text style={[TEXT.title, { color: colors.text }]}>{title}</Text>
      <Text style={[TEXT.body, { color: colors.muted }]}>{body}</Text>
    </View>
  );
}
