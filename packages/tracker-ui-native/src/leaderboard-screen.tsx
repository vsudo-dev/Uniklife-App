import { Image, Pressable, ScrollView, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useEnrollment, useLeaderboard, useTrackerConfig, type LeaderboardEntry } from "@uniklife/tracker-data";
import { GAME, ScreenHeader, tint, useEnter, useStyles, useTheme } from "./primitives";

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
  const enter = useEnter();
  const { features } = useTrackerConfig();
  const en = useEnrollment();
  const board = useLeaderboard();

  if (!features.leaderboard) return <View style={s.empty}><Text style={s.muted}>The board is switched off.</Text></View>;
  if (en.loading || (board.loading && board.entries.length === 0)) {
    return <View style={s.empty}><Text style={s.muted}>Ranking the cohort…</Text></View>;
  }
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today to join the ranks.</Text></View>;
  if (board.error && board.entries.length === 0) {
    return (
      <View style={s.empty}>
        <Text style={s.error}>The board couldn't load.</Text>
        <Pressable onPress={() => void board.refetch()} style={{ padding: 12 }}>
          <Text style={{ color: t.primary, fontWeight: "600" }}>Tap to retry</Text>
        </Pressable>
      </View>
    );
  }

  const you = board.you;
  const ahead = you ? board.entries.filter((e) => e.rank < you.rank).sort((a, b) => b.rank - a.rank)[0] : null;
  const gap = ahead && you ? Math.max(0, ahead.score - you.score) : 0;
  const standing = !you
    ? "Log a habit or get a week approved to appear here."
    : you.rank === 1
      ? "You're leading the cohort."
      : gap > 0 && ahead
        ? `${gap} pts behind #${ahead.rank}.`
        : `You're #${you.rank}.`;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader
        eyebrow="Your cohort"
        title={you ? `You're #${you.rank}` : "Ranks"}
        sub={`${board.entries.length} member${board.entries.length === 1 ? "" : "s"}`}
      />

      <View style={[s.card, { gap: 6 }]}>
        <Text style={s.h2}>{standing}</Text>
        {you ? (
          <Text style={s.muted}>
            {you.score} pts · {you.weeks_approved} weeks approved · {you.habit_done} habits done
          </Text>
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        {board.entries.map((e, i) => (
          <Animated.View key={e.user_id} entering={enter(i)}>
            <RankRow entry={e} />
          </Animated.View>
        ))}
      </View>
      {board.entries.length === 0 ? <Text style={s.muted}>No rankings yet. Be the first to score.</Text> : null}

      <Text style={s.muted}>
        Points come from approved weeks and completed habits.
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
          <Text style={{ color: t.text, fontWeight: "600", fontSize: size * 0.36 }}>{initials(entry.name)}</Text>
        </View>
      )}
    </View>
  );
}

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  const s = useStyles();
  const t = useTheme();
  return (
    <View style={[s.card, { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: entry.you ? tint(t.primary, 0.1) : t.surface, borderColor: entry.you ? t.primary : t.border }]}>
      <Text style={{ width: 28, textAlign: "center", color: MEDAL[entry.rank] ?? t.textMuted, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{entry.rank}</Text>
      <Avatar entry={entry} size={36} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: "700" }} numberOfLines={1}>{entry.you ? "You" : entry.name}</Text>
        <Text style={s.muted} numberOfLines={1}>{entry.weeks_approved} weeks · {entry.habit_done} habits</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Ionicons name="sparkles" size={14} color={GAME.gold} />
        <Text style={{ color: t.text, fontSize: 16, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{entry.score}</Text>
      </View>
    </View>
  );
}
