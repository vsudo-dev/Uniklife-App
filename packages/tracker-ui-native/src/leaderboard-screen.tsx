import { Image, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useEnrollment, useLeaderboard, useTrackerConfig, type LeaderboardEntry } from "@uniklife/tracker-data";
import { HeroCard, ProgressBar, ScreenHeader, SectionLabel, useStyles, useTheme } from "./primitives";
import { ProgressRing, RingLabel } from "./ring";

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "•";
}

function medal(rank: number, t: ReturnType<typeof useTheme>) {
  if (rank === 1) return "#EAB308";
  if (rank === 2) return t.textMuted;
  if (rank === 3) return "#D97706";
  return null;
}

/**
 * Tracker board: your standing, then every member by score. Aggregates only —
 * points, approved weeks, done habits — resolved to names on-device.
 */
export function LeaderboardScreen() {
  const s = useStyles();
  const t = useTheme();
  const { features } = useTrackerConfig();
  const en = useEnrollment();
  const board = useLeaderboard();

  if (!features.leaderboard) return <View style={s.empty}><Text style={s.muted}>The board is switched off.</Text></View>;
  if (en.loading || (board.loading && board.entries.length === 0)) return <View style={s.empty}><Text style={s.muted}>Ranking the cohort…</Text></View>;
  if (!en.enrolled) return <View style={[s.screen, s.empty]}><Text style={s.muted}>Start the programme from Today to join the board.</Text></View>;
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

  const top = board.entries.length > 0 ? board.entries[0].score : 0;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <ScreenHeader
        eyebrow="Tracker board"
        title="Ranks"
        sub={`${board.entries.length} member${board.entries.length === 1 ? "" : "s"} · points + habits`}
      />

      {board.you ? (
        <HeroCard
          visual={
            <ProgressRing ratio={top ? board.you.score / top : 0} color={t.primary} track={t.surfaceAlt} size={96} stroke={10}>
              <RingLabel value={`#${board.you.rank}`} unit="your rank" color={t.text} />
            </ProgressRing>
          }
          title={`You're #${board.you.rank}`}
          sub={`${board.you.score} pts · ${board.you.weeks_approved} weeks · ${board.you.habit_done} habits`}
          meta={<ProgressBar ratio={top ? board.you.score / top : 0} />}
        />
      ) : (
        <View style={s.card}>
          <Text style={s.h2}>Climb the board</Text>
          <Text style={s.muted}>Approved weeks and daily habits move you up. Your first points put you on the list.</Text>
        </View>
      )}

      <SectionLabel title="All members" count={`${board.entries.length}`} />
      <View style={{ gap: 8 }}>
        {board.entries.map((e, i) => (
          <Animated.View key={e.user_id} entering={FadeInDown.delay(Math.min(i * 24, 200)).duration(220)}>
            <RankRow entry={e} />
          </Animated.View>
        ))}
      </View>
      {board.entries.length === 0 ? <Text style={s.muted}>No rankings yet. Be the first to score.</Text> : null}

      <Text style={[s.muted, { paddingHorizontal: 4, paddingTop: 4 }]}>
        Score = approved week points + done habits × the program's habit points.
      </Text>
    </ScrollView>
  );
}

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  const s = useStyles();
  const t = useTheme();
  const m = medal(entry.rank, t);
  return (
    <View style={[s.card, { flexDirection: "row", alignItems: "center", gap: 12, borderColor: entry.you ? t.primary : t.border }]}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          backgroundColor: m ? m + "1F" : t.surfaceAlt,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: m ?? t.textMuted, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
          {entry.rank}
        </Text>
      </View>
      {entry.avatarUrl ? (
        <Image source={{ uri: entry.avatarUrl }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.surfaceAlt }} />
      ) : (
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.textMuted, fontWeight: "700", fontSize: 14 }}>{initials(entry.name)}</Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text style={{ color: t.text, fontSize: 14, fontWeight: "500", lineHeight: 20 }} numberOfLines={1}>
          {entry.you ? "You" : entry.name}
        </Text>
        <Text style={s.muted} numberOfLines={1}>
          {entry.weeks_approved} weeks · {entry.habit_done} habits{entry.handle ? ` · ${entry.handle}` : ""}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{entry.score}</Text>
        <Text style={{ color: t.textMuted, fontSize: 9, fontWeight: "700", letterSpacing: 0.4 }}>PTS</Text>
      </View>
    </View>
  );
}
