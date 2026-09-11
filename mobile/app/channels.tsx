/**
 * Channels — every room in one place, out of the inbox.
 *
 * The phone had the sharper version of the problem the web had: community rooms
 * filled the messages tab, so the one message a member was actually waiting for
 * sat below forty posts from a group. Messages is direct messages now, and this
 * is where rooms live.
 *
 * It is a list and nothing else. Opening a room pushes `/chat/[id]`, which
 * already knows how to be a group, a channel or a DM — it asks
 * `loadConversationDetail` what it is allowed to do and replaces the composer
 * with an explanation when the answer is "read only". Rebuilding any of that
 * here would be a second, worse thread screen.
 *
 * The only thing this screen does that the inbox cannot: show rooms you are NOT
 * in. `browse_rooms()` returns the shell of a room — name, blurb, member count,
 * never a message — for anything open to your member level, so Discover is a
 * real list rather than a set of locked doors.
 */
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon, Search } from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import { alpha } from "@/lib/color";
import { key } from "@/lib/query-cache";
import { browseRooms, joinRoom, type Room } from "@/lib/rooms";
import { createThemedStyles } from "@/lib/themed-styles";
import { describeAudience, journeyStage } from "@/lib/uniklife";
import { useCached } from "@/lib/use-cached";
import { useTheme } from "@/providers/theme-provider";
import { toast, toastError } from "@/lib/feedback";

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
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState<string | null>(null);

  const { data, loading, refresh, revalidating } = useCached(
    key("channels"),
    useCallback(async () => {
      const { data: rows, error } = await browseRooms();
      if (error) throw new Error(error);
      return rows;
    }, []),
  );

  const rooms = useMemo(() => data ?? [], [data]);
  const mine = useMemo(() => rooms.filter((r) => r.isMember), [rooms]);
  const open = useMemo(() => rooms.filter((r) => !r.isMember), [rooms]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base =
      scope === "discover" ? open : scope === "all" ? mine : mine.filter((r) => r.kind === scope);
    if (!q) return base;
    return base.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q) ||
        (r.programme ?? "").includes(q),
    );
  }, [scope, query, mine, open]);

  async function join(room: Room) {
    setJoining(room.id);
    const { error } = await joinRoom(room.id);
    setJoining(null);
    if (error) return toastError("Could not join", error);
    toast(`Joined ${room.title}`);
    await refresh();
    router.push(`/chat/${room.id}` as never);
  }

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <GlassHeader title="Channels" />

      <ScrollView
        contentContainerStyle={{
          paddingTop: glassHeaderHeight(insets.top) + 8,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 14,
          gap: 10,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={revalidating} onRefresh={refresh} tintColor={colors.blue} />
        }
      >
        <Text style={s.blurb}>
          One cohort group and one announcements channel for each member level. Groups are
          conversations; channels are broadcasts you read. District groups stay on their community
          page.
        </Text>

        <View style={s.searchRow}>
          <Search size={16} color={colors.muted3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Find a room…"
            placeholderTextColor={colors.muted3}
            style={s.searchInput}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {SCOPES.map((sc) => {
            const on = scope === sc.id;
            const n = sc.id === "discover" ? open.length : null;
            return (
              <Touchable
                key={sc.id}
                onPress={() => setScope(sc.id)}
                style={[s.chip, on && { backgroundColor: colors.blue }]}
              >
                <Text style={[s.chipText, on && { color: "#fff" }]}>
                  {sc.label}
                  {n ? ` · ${n}` : ""}
                </Text>
              </Touchable>
            );
          })}
        </ScrollView>

        {loading && !data ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 32 }} />
        ) : shown.length === 0 ? (
          <Text style={s.empty}>
            {scope === "discover"
              ? "Nothing open to join right now. Rooms appear here when they are open to your member level."
              : query
                ? `No room matches “${query}”.`
                : "You are not in any room yet — try Discover."}
          </Text>
        ) : (
          shown.map((room) => (
            <Touchable
              key={room.id}
              onPress={() =>
                room.isMember ? router.push(`/chat/${room.id}` as never) : void join(room)
              }
              style={s.row}
            >
              <Avatar name={room.title} uri={room.avatarUrl ?? undefined} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.title} numberOfLines={1}>
                  {room.title}
                </Text>
                <Text style={s.meta} numberOfLines={1}>
                  <AppIcon
                    name={room.kind === "channel" ? "megaphone-outline" : "chatbubbles-outline"}
                    size={11}
                    color={colors.muted3}
                  />{" "}
                  {room.kind === "channel" ? "Channel" : "Group"} · {room.memberCount} member
                  {room.memberCount === 1 ? "" : "s"}
                  {room.programme ? ` · ${journeyStage(room.programme)?.code ?? ""}` : ""}
                </Text>
                {room.audience.all === false ? (
                  <Text style={[s.meta, { color: colors.blue }]} numberOfLines={1}>
                    {describeAudience(room.audience)}
                  </Text>
                ) : null}
              </View>
              {room.isMember ? (
                <AppIcon name="chevron-forward" size={16} color={colors.muted3} />
              ) : joining === room.id ? (
                <ActivityIndicator color={colors.blue} />
              ) : (
                <View style={[s.joinPill, { backgroundColor: alpha(colors.blue, 0.12) }]}>
                  <Text style={[s.joinText, { color: colors.blue }]}>Join</Text>
                </View>
              )}
            </Touchable>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = createThemedStyles((c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    blurb: { color: c.muted3, fontSize: 12.5, lineHeight: 18 },
    searchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: c.card2,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    searchInput: { flex: 1, color: c.text, fontSize: 13, padding: 0 },
    chip: {
      backgroundColor: c.card2,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    chipText: { color: c.muted, fontSize: 12, fontWeight: "700" },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: c.card,
      borderRadius: 14,
      padding: 10,
    },
    title: { color: c.text, fontSize: 14, fontWeight: "800" },
    meta: { color: c.muted3, fontSize: 11, marginTop: 1 },
    joinPill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    joinText: { fontSize: 12, fontWeight: "800" },
    empty: { color: c.muted3, fontSize: 13, textAlign: "center", paddingVertical: 40 },
  }),
);
