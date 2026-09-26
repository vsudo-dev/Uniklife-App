/**
 * Channels — the level rooms, laid out by level.
 *
 * WHAT IS HERE
 *
 * Ten rooms: a cohort group and an announcements channel for each of the five
 * Uniklife levels, BOSS through VKM. That is a small, fixed, meaningful set,
 * and a flat list of ten near-identical rows threw the meaning away. The
 * structure is the level: one block per level in journey order, carrying the
 * level's own colour, with its two rooms inside. A member reads down the
 * ladder and sees where they are.
 *
 * Rooms attached to a community are deliberately absent — a district group is
 * read on that community's page. See 0206.
 *
 * WHAT IT IS MADE OF
 *
 * A list and nothing else. Opening a room pushes `/chat/[id]`, which already
 * knows how to be a group, a channel or a DM, and swaps the composer for an
 * explanation when the answer is "read only". Joining goes through `join_room`,
 * where the level and policy checks live, not here.
 */
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { AppIcon, Search } from "@/components/ui/app-icon";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import { alpha } from "@/lib/color";
import { key } from "@/lib/query-cache";
import { browseRooms, joinRoom, type Room } from "@/lib/rooms";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { JOURNEY_STAGES, describeAudience, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevel } from "@/lib/use-member-level";
import { useCached } from "@/lib/use-cached";
import { useTheme } from "@/providers/theme-provider";
import { toast, toastError, toastInfo } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";

type Scope = "all" | "group" | "channel" | "discover";

const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "All" },
  { id: "group", label: "Groups" },
  { id: "channel", label: "Channels" },
  { id: "discover", label: "Discover" },
];

export default function ChannelsScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const myLevel = useMemberLevel();
/* browseRooms() returns isMember per room, which splits "your rooms" from
     Discover and decides whether a tap opens or joins — so the key is
     per-viewer, not global. */
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState<string | null>(null);

  const { data, loading, refresh, revalidating } = useCached(
    myId ? key("channels", myId) : null,
    useCallback(async () => {
      const { data: rows, error } = await browseRooms();
      if (error) throw new Error(error);
      return rows;
    }, []),
  );

  const rooms = useMemo(() => data ?? [], [data]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((r) => {
      if (scope === "discover" ? r.isMember : !r.isMember) return false;
      if (scope === "group" || scope === "channel") if (r.kind !== scope) return false;
      if (!q) return true;
      return r.title.toLowerCase().includes(q) || (r.description ?? "").toLowerCase().includes(q) || (r.programme ?? "").includes(q);
    });
  }, [rooms, scope, query]);

  /* One block per level, in journey order; rooms with no level fall to the end. */
  const blocks = useMemo(() => {
    const byLevel = new Map<string, Room[]>();
    for (const r of shown) {
      const k = r.programme ?? "other";
      byLevel.set(k, [...(byLevel.get(k) ?? []), r]);
    }
    const ordered = JOURNEY_STAGES.filter((st) => byLevel.has(st.key)).map((st) => ({
      key: st.key as string,
      code: st.code,
      color: st.color,
      rooms: (byLevel.get(st.key) ?? []).sort((a, b) => (a.kind === "channel" ? -1 : 1) - (b.kind === "channel" ? -1 : 1)),
    }));
    if (byLevel.has("other")) ordered.push({ key: "other", code: "More rooms", color: colors.blue, rooms: byLevel.get("other") ?? [] });
    return ordered;
  }, [shown, colors.blue]);

  const discoverCount = useMemo(() => rooms.filter((r) => !r.isMember).length, [rooms]);

  async function join(room: Room) {
    setJoining(room.id);
    const { error } = await joinRoom(room.id);
    setJoining(null);
    if (error) return toastError("Could not join", error);
    haptic("success");
    toast(`Joined ${room.title}`);
    await refresh();
    router.push(`/chat/${room.id}` as never);
  }

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <GlassHeader title="Channels" subtitle="Your level, your rooms" />

      <ScrollView
        contentContainerStyle={{ paddingTop: glassHeaderHeight(insets.top) + 8, paddingBottom: insets.bottom + 28, paddingHorizontal: 16, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={revalidating} onRefresh={refresh} tintColor={colors.blue} />}
      >
        <View style={s.searchBar}>
          <Search size={17} color={colors.muted3} strokeWidth={2.2} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Find a room" placeholderTextColor={colors.muted3} style={s.searchInput} autoCapitalize="none" />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {SCOPES.map((sc) => {
            const on = scope === sc.id;
            const n = sc.id === "discover" ? discoverCount : 0;
            return (
              <Touchable haptics="selection" key={sc.id} onPress={() => { setScope(sc.id); }} style={[s.chip, on && { backgroundColor: colors.blue }]} accessibilityRole="button" selected={on}>
                <Text style={[s.chipText, on && { color: "#fff" }]}>{sc.label}</Text>
                {n ? <Text style={[s.chipCount, on && { color: "#fff", opacity: 0.85 }]}>{n}</Text> : null}
              </Touchable>
            );
          })}
        </ScrollView>

        {loading && !data ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
        ) : blocks.length === 0 ? (
          <View style={s.empty}>
            <AppIcon name="chatbubbles-outline" size={28} color={colors.muted3} />
            <Text style={s.emptyTitle}>
              {scope === "discover" ? "Nothing open to join" : query ? "No room matches" : "No rooms yet"}
            </Text>
            <Text style={s.emptyBody}>
              {scope === "discover"
                ? "Rooms appear here when they are open to your member level."
                : query
                  ? `Nothing here matches “${query}”.`
                  : "Try Discover to find rooms open to your level."}
            </Text>
          </View>
        ) : (
          blocks.map((b, bi) => (
            <Animated.View key={b.key} entering={reduced ? undefined : FadeInDown.delay(Math.min(bi, 5) * 40).duration(240)} style={s.block}>
              <LinearGradient colors={[b.color, alpha(b.color, 0.72)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.blockHead}>
                <View style={{ position: "absolute", top: -50, right: -30, width: 140, height: 140, borderRadius: 70, backgroundColor: "rgba(255,255,255,0.12)" }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.blockEyebrow}>{b.key === "other" ? "Rooms" : "Member level"}</Text>
                  <Text style={s.blockTitle}>{b.code}</Text>
                </View>
                {myLevel === (b.key as JourneyKey) ? (
                  <View style={s.youPill}><Text style={s.youText}>YOUR LEVEL</Text></View>
                ) : null}
              </LinearGradient>

              <View style={s.blockBody}>
                {/* canJoin gated only the pill's colour and label, not the
                    handler — so tapping a room showing a grey "Locked" chip
                    called joinRoom(), round-tripped, and came back as a toast
                    error. It now says why it is locked instead.

                    The promise is returned rather than voided, so Touchable's
                    single-flight guard engages; `void join(...)` returned
                    undefined and let rapid taps stack concurrent requests. */}
                {b.rooms.map((room, i) => (
                  <RoomRow
                    key={room.id}
                    room={room}
                    color={b.color}
                    last={i === b.rooms.length - 1}
                    busy={joining === room.id}
                    onPress={() => {
                      if (room.isMember) {
                        router.push(`/chat/${room.id}` as never);
                        return;
                      }
                      if (!room.canJoin) {
                        toastInfo("Locked", describeAudience(room.audience));
                        return;
                      }
                      return join(room);
                    }}
                  />
                ))}
              </View>
            </Animated.View>
          ))
        )}

        <Text style={s.foot}>Groups are conversations. Channels are announcements you read. Which you see depends on your member level.</Text>
      </ScrollView>
    </View>
  );
}

function RoomRow({ room, color, last, busy, onPress }: { room: Room; color: string; last: boolean; busy: boolean; onPress: () => void | Promise<unknown> }) {
  const { colors } = useTheme();
  const s = useStyles();
  const channel = room.kind === "channel";
  /* Posting follows the room's actual rule (admins can change it), not its kind. */
  const adminsOnly = room.postPolicy === "admins";
  return (
    <Touchable
      onPress={onPress}
      style={[s.row, !last && s.rowBorder]}
      accessibilityLabel={`${
        room.isMember ? "Open" : room.canJoin ? "Join" : "Locked —"
      } ${room.title}`}
    >
      <View style={[s.roomIcon, { backgroundColor: alpha(color, 0.14) }]}>
        {/* The icon set in admin → Groups & channels → Edit; the level glyph otherwise. */}
        {room.avatarUrl ? (
          <Image source={{ uri: room.avatarUrl }} style={s.roomIconImg} contentFit="cover" cachePolicy="memory-disk" transition={120} />
        ) : (
          <AppIcon name={channel ? "megaphone" : "people"} size={20} color={color} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.roomTitle} numberOfLines={1}>{room.title}</Text>
        <Text style={s.roomMeta} numberOfLines={1}>
          {channel ? "Announcements" : "Group"} · {adminsOnly ? "admins post" : "everyone can post"} · {room.memberCount}
          {room.audience.all === false ? ` · ${describeAudience(room.audience)}` : ""}
        </Text>
      </View>
      {room.isMember ? (
        <AppIcon name="chevron-forward" size={16} color={colors.muted3} />
      ) : busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <View style={[s.join, { backgroundColor: room.canJoin ? color : colors.card2 }]}>
          <Text style={[s.joinText, { color: room.canJoin ? "#fff" : colors.muted3 }]}>{room.canJoin ? "Join" : "Locked"}</Text>
        </View>
      )}
    </Touchable>
  );
}

const useStyles = createThemedStyles((c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    searchBar: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.inputBg },
    searchInput: { flex: 1, paddingVertical: 10, color: c.text, fontSize: 14.5, fontWeight: "500" },
    chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: c.card2 },
    chipText: { color: c.muted, fontSize: 13, fontWeight: "700" },
    chipCount: { color: c.muted3, fontSize: 12, fontWeight: "700" },
    block: { borderRadius: 22, overflow: "hidden", backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline },
    blockHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 14, overflow: "hidden" },
    blockEyebrow: { color: "rgba(255,255,255,0.78)", fontSize: 11, fontWeight: "800", letterSpacing: 0.9, textTransform: "uppercase" },
    blockTitle: { color: "#fff", fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
    youPill: { backgroundColor: "rgba(255,255,255,0.22)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    youText: { color: "#fff", fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
    blockBody: { paddingHorizontal: 12 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hairline },
    roomIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    roomIconImg: { width: "100%", height: "100%" },
    roomTitle: { color: c.text, fontSize: 15, fontWeight: "700", letterSpacing: -0.2 },
    roomMeta: { color: c.muted3, fontSize: 12, fontWeight: "500" },
    join: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
    joinText: { fontSize: 12.5, fontWeight: "800" },
    empty: { alignItems: "center", gap: 6, paddingVertical: 44, paddingHorizontal: 24 },
    emptyTitle: { color: c.text, fontSize: 15, fontWeight: "700" },
    emptyBody: { color: c.muted3, fontSize: 13, textAlign: "center", lineHeight: 18 },
    foot: { color: c.muted3, fontSize: 12, lineHeight: 17, textAlign: "center", paddingHorizontal: 12, paddingTop: 4 },
  }),
);
