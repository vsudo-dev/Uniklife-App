/**
 * The Uniklife journey rail — Expo counterpart of the web component.
 *
 * Same design decision, and it matters more here: five labelled circles joined
 * by a line do not survive a 360dp phone, so this is a five-segment track. The
 * proportion of filled to hollow *is* the progress, readable before any label.
 * Only the current stage is allowed to be loud — taller, chipped, glowing —
 * and everything else stays quiet so that one thing lands.
 *
 * Keeps deliberate parity with `src/components/profile/journey-rail.tsx`: the
 * same stage colours, the same "n / 5" readout, the same next-step nudge on
 * your own profile only. A member should not see two different pictures of
 * their own progress depending on which client they opened.
 */

import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import {
  JOURNEY_COUNT,
  JOURNEY_STAGES,
  journeyRank,
  journeyStage,
  nextStage,
  type JourneyKey,
} from "@/lib/uniklife";

export function JourneyRail({
  journey,
  enrolled,
  /** Own profile gets the next-step nudge and the enrol prompt. */
  self = false,
  onEnrol,
}: {
  journey: JourneyKey | null;
  enrolled: boolean;
  self?: boolean;
  onEnrol?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const rank = journeyRank(journey);
  const current = journeyStage(journey);
  const next = nextStage(journey);

  // Someone else's profile says nothing when there is nothing to say.
  if (!enrolled && !self) return null;

  if (!enrolled || !current) {
    if (!self) return null;
    return (
      <Pressable style={styles.card} onPress={onEnrol} accessibilityRole="button">
        <View style={styles.emptyRow}>
          <View style={[styles.emptyIcon, { backgroundColor: `${colors.blue}1a` }]}>
            <Ionicons name="sparkles" size={16} color={colors.blue} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Enrolled with Uniklife?</Text>
            <Text style={styles.sub}>Add your stage and it shows on your profile.</Text>
          </View>
          <Text style={[styles.action, { color: colors.blue }]}>Add stage</Text>
        </View>
      </Pressable>
    );
  }

  return (
    <View style={styles.card} accessibilityLabel="Uniklife journey">
      <View style={styles.header}>
        <Text style={styles.title}>Uniklife journey</Text>
        <Text style={styles.counter}>
          {rank} / {JOURNEY_COUNT}
        </Text>
      </View>

      <View style={styles.track}>
        {JOURNEY_STAGES.map((stage) => {
          const earned = stage.rank <= rank;
          const isCurrent = stage.rank === rank;
          return (
            <View key={stage.key} style={styles.segment}>
              <Text
                numberOfLines={1}
                style={[
                  styles.code,
                  isCurrent
                    ? { backgroundColor: stage.color, color: "#FFFFFF", overflow: "hidden" }
                    : { color: earned ? colors.text : colors.muted, opacity: earned ? 1 : 0.55 },
                ]}
              >
                {stage.code}
              </Text>
              <View
                style={[
                  styles.bar,
                  { height: isCurrent ? 10 : 6 },
                  earned
                    ? {
                        backgroundColor: stage.color,
                        // Elevation only on the stage reached, so the eye lands there.
                        ...(isCurrent
                          ? {
                              shadowColor: stage.color,
                              shadowOpacity: 0.5,
                              shadowRadius: 6,
                              shadowOffset: { width: 0, height: 2 },
                              elevation: 3,
                            }
                          : null),
                      }
                    : { backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.border },
                ]}
              />
            </View>
          );
        })}
      </View>

      {self && next ? (
        <View style={styles.nextRow}>
          <Text style={styles.sub}>Next</Text>
          <Ionicons name="arrow-forward" size={11} color={colors.muted} />
          <Text style={[styles.nextCode, { color: next.color }]}>{next.code}</Text>
        </View>
      ) : null}
      {self && !next ? (
        <Text style={[styles.nextCode, { color: current.color, marginTop: 10 }]}>
          Every stage complete.
        </Text>
      ) : null}
    </View>
  );
}

/** Compact rank beside a name — lists, search results, chat headers. */
export function JourneyTag({ journey }: { journey: JourneyKey | null }) {
  const styles = useStyles();
  const stage = journeyStage(journey);
  if (!stage) return null;
  return (
    <Text style={[styles.tag, { backgroundColor: `${stage.color}1a`, color: stage.color }]}>
      {stage.code}
    </Text>
  );
}

const useStyles = createThemedStyles((c) => ({
  card: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: { fontSize: 13, fontWeight: "700", color: c.text },
  sub: { fontSize: 11, color: c.muted },
  counter: { fontSize: 11, fontWeight: "700", color: c.muted, letterSpacing: 0.5 },
  track: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  segment: { flex: 1, minWidth: 0 },
  code: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    textAlign: "center",
    marginBottom: 6,
    borderRadius: 6,
    paddingVertical: 1,
  },
  bar: { borderRadius: 999, width: "100%" },
  nextRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10 },
  nextCode: { fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  emptyRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  emptyIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  action: { fontSize: 12, fontWeight: "700" },
  tag: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
  },
}));
