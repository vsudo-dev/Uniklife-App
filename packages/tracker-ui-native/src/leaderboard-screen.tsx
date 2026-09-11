import { Image, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useEnrollment, useLeaderboard, useTrackerConfig, type LeaderboardEntry } from "@uniklife/tracker-data";
import { GAME, Mascot, ScreenHeader, UnitBanner, shade, tint, useStyles, useTheme } from "./primitives";

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "•";
}

const MEDAL: Record<number, string> = { 1: GAME.gold, 2: "#B8C4D6", 3: "#D48A3F" };

/**
 * The league. A podium for the top three, then everyone in rows; your row is
 * tinted so you can find yourself at a glance. Aggregates only — points,
 * approved weeks, done habits — with names resolved on-device.
 */
export function LeaderboardScreen() {
  const s = useStyles();
  const t = useTheme();
  const reduced = useReducedMotion();
  const { features } = useTrackerConfig();
  const en = useEnrollment();
  const board = useLeaderboard();

  if (!features.leaderboard) return <View style={s.empty}><Text style={s.muted}>The board is switched off.</Text></View>;
  if (en.loading || (board.loading && board.entries.length === 0)) {
    return <View style={s.empty}><Mascot size={56} mood="sleepy" /><Text style={s.muted}>Ranking the cohort…</Text></View>;
  }
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today to join the board.</Text></View>;
  if (board.error && board.entries.length === 0) {
    return (
      <View style={s.empty}>
        <Text style={s.error}>The board couldn't load.</Text>
        <Pressable onPress={() => void board.refetch()} style={{ padding: 12 }}>
          <Text style={{ color: t.primary, fontWeight: "800" }}>Tap to retry</Text>
        </Pressable>
      </View>
    );
  }

  const podium = board.entries.slice(0, 3);
  const rest = board.entries.slice(3);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader eyebrow="Cohort league" title="Ranks" sub={`${board.entries.length} member${board.entries.length === 1 ? "" : "s"} · points + habits`} />

      {board.you ? (
        <UnitBanner
          color={t.primary}
          eyebrow="Your standing"
          title={`#${board.you.rank} · ${board.you.score} pts`}
          right={<Mascot size={48} mood={board.you.rank <= 3 ? "proud" : "happy"} />}
        />
      ) : (
        <UnitBanner color={t.primary} eyebrow="Your standing" title="Not on the board yet" right={<Mascot size={48} mood="sleepy" />} />
      )}

      {podium.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 10, paddingTop: 12 }}>
          {[podium[1], podium[0], podium[2]].map((e, i) =>
            e ? <Podium key={e.user_id} entry={e} tall={i === 1} /> : <View key={`empty-${i}`} style={{ flex: 1 }} />,
          )}
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        {rest.map((e, i) => (
          <Animated.View key={e.user_id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i * 24, 200)).duration(220)}>
            <RankRow entry={e} />
          </Animated.View>
        ))}
      </View>
      {board.entries.length === 0 ? <Text style={s.muted}>No rankings yet. Be the first to score.</Text> : null}

      <Text style={[s.muted, { paddingHorizontal: 4, paddingTop: 4 }]}>
        Score = approved week points + done habits × the programme's habit points.
      </Text>
    </ScrollView>
  );
}

function Avatar({ entry, size }: { entry: LeaderboardEntry; size: number }) {
  const t = useTheme();
  const ring = MEDAL[entry.rank] ?? (entry.you ? t.primary : t.border);
  return (
    <View style={{ width: size + 8, height: size + 8, borderRadius: (size + 8) / 2, borderWidth: 4, borderColor: ring, alignItems: "center", justifyContent: "center", backgroundColor: t.surface }}>
      {entry.avatarUrl ? (
        <Image source={{ uri: entry.avatarUrl }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.surfaceAlt }} />
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint(ring, 0.25), alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.text, fontWeight: "800", fontSize: size * 0.36 }}>{initials(entry.name)}</Text>
        </View>
      )}
    </View>
  );
}

function Podium({ entry, tall }: { entry: LeaderboardEntry; tall: boolean }) {
  const t = useTheme();
  const medal = MEDAL[entry.rank] ?? t.border;
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 8 }}>
      <Avatar entry={entry} size={tall ? 64 : 52} />
      <Text numberOfLines={1} style={{ color: t.text, fontWeight: "800", fontSize: 13 }}>{entry.you ? "You" : entry.name}</Text>
      <View style={{ alignSelf: "stretch", height: tall ? 92 : 64, backgroundColor: medal, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomWidth: 6, borderBottomColor: shade(medal, 0.25), alignItems: "center", justifyContent: "center", gap: 2 }}>
        <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: tall ? 26 : 20 }}>{entry.rank}</Text>
        <Text style={{ color: "rgba(255,255,255,0.9)", fontWeight: "800", fontSize: 12 }}>{entry.score} pts</Text>
      </View>
    </View>
  );
}

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  const s = useStyles();
  const t = useTheme();
  return (
    <View style={[s.card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: entry.you ? tint(t.primary, 0.1) : t.surface, borderColor: entry.you ? t.primary : t.border }]}>
      <Text style={{ width: 28, textAlign: "center", color: t.textMuted, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{entry.rank}</Text>
      <Avatar entry={entry} size={36} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: "700" }} numberOfLines={1}>{entry.you ? "You" : entry.name}</Text>
        <Text style={s.muted} numberOfLines={1}>{entry.weeks_approved} weeks · {entry.habit_done} habits</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Ionicons name="sparkles" size={14} color={GAME.gold} />
        <Text style={{ color: t.text, fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{entry.score}</Text>
      </View>
    </View>
  );
}
