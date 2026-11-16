/**
 * The Uniklife journey rail — Expo counterpart of the web component.
 *
 * Five programmes as five connected nodes, the shape members already know: an
 * icon per stage, the connector filling in behind you, a YOU marker on the one
 * you have reached.
 *
 * Deliberate parity with `frontend/src/components/profile/journey-rail.tsx` — same stage
 * colours, same icons, same "Stage n of 5" readout, same next-step line, and
 * YOU only on your own profile. A member must not see two different pictures of
 * their own progress depending on which client they opened.
 *
 * The connector is a gradient from the previous stage's colour into the next, so
 * the cool-to-warm climb reads as one ascent rather than five unrelated dots.
 * Node sizes are chosen to fit five across a 320dp screen with the labels still
 * legible, which is what broke on the old rail.
 */

import { Pressable, Text, View } from "react-native";
import { Fire, GemSparkle, GraduationCap, Sparkles, User } from "@/components/ui/app-icon";
import { LinearGradient } from "expo-linear-gradient";
import { alpha, readableOn } from "@/lib/color";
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

/** Kept beside the component, not in the shared lib: the icon set differs per platform. */
const STAGE_ICON: Record<JourneyKey, typeof Fire> = {
  boss: User,
  ubm: GemSparkle,
  msgb: Sparkles,
  sip: Fire,
  vkm: GraduationCap,
};

export function JourneyRail({
  journey,
  enrolled,
  /** Own profile gets the YOU marker, the next-step nudge and the enrol prompt. */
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
          <View style={[styles.emptyIcon, { backgroundColor: colors.blueSoft }]}>
            <Sparkles size={18} weight="Filled" color={colors.blue} />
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
          Stage {rank} of {JOURNEY_COUNT}
        </Text>
      </View>

      <View style={styles.track}>
        {JOURNEY_STAGES.map((stage, i) => {
          const Icon = STAGE_ICON[stage.key];
          const earned = stage.rank <= rank;
          const isCurrent = stage.rank === rank;
          const prev = JOURNEY_STAGES[i - 1];
          const tone = readableOn(stage.color, colors.bg);
          const prevTone = prev ? readableOn(prev.color, colors.bg) : null;
          return (
            <View key={stage.key} style={styles.node}>
              {/* Connector into this node, from the previous node's centre.
                  Behind the circles, vertically centred on them. */}
              {prev ? (
                earned ? (
                  <LinearGradient
                    colors={[prevTone ?? tone, tone]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.connector}
                  />
                ) : (
                  <View style={[styles.connector, { backgroundColor: colors.border }]} />
                )
              ) : null}

              {/* YOU marker — own profile only. */}
              {isCurrent && self ? (
                <View style={[styles.youPill, { backgroundColor: tone }]}>
                  <Text style={styles.youText}>YOU</Text>
                </View>
              ) : null}

              {/* A fixed 50dp slot, contents centred. Sizing the slot rather than
                  the circle keeps every label on one line no matter which node is
                  enlarged, and gives the halo somewhere to sit without pushing
                  the row taller. */}
              <View style={styles.slot}>
                {isCurrent && earned ? (
                  <View
                    style={[styles.halo, { backgroundColor: alpha(tone, 0.22) }]}
                    pointerEvents="none"
                  />
                ) : null}
                <View
                  style={[
                    styles.circle,
                    isCurrent
                      ? { width: 42, height: 42, borderRadius: 21 }
                      : { width: 34, height: 34, borderRadius: 17 },
                    earned
                      ? {
                          backgroundColor: tone,
                          ...(isCurrent
                            ? {
                                shadowColor: tone,
                                shadowOpacity: 0.45,
                                shadowRadius: 8,
                                shadowOffset: { width: 0, height: 4 },
                                elevation: 5,
                              }
                            : null),
                        }
                      : { backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.border },
                  ]}
                >
                  <Icon
                    size={isCurrent ? 20 : 16}
                    weight="Filled"
                    color={earned ? "#FFFFFF" : colors.muted}
                  />
                </View>
              </View>

              <Text
                numberOfLines={1}
                style={[
                  styles.code,
                  earned ? { color: tone } : { color: colors.muted, opacity: 0.6 },
                ]}
              >
                {stage.code}
              </Text>
            </View>
          );
        })}
      </View>

      {self && next ? (
        <View style={styles.footer}>
          <Text style={styles.sub}>
            Next up <Text style={[styles.nextCode, { color: next.color }]}>{next.code}</Text>
          </Text>
        </View>
      ) : null}
      {self && !next ? (
        <View style={styles.footer}>
          <Text style={[styles.nextCode, { color: current.color }]}>Every stage complete.</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A stage's icon on its own — for pickers and anywhere the rail is overkill. */
export function JourneyIcon({
  journey,
  size = 14,
  color,
}: {
  journey: JourneyKey;
  size?: number;
  color?: string;
}) {
  const Icon = STAGE_ICON[journey];
  return <Icon size={size} weight="Filled" color={color} />;
}

/** Compact rank beside a name — lists, search results, chat headers. */
export function JourneyTag({ journey }: { journey: JourneyKey | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const stage = journeyStage(journey);
  if (!stage) return null;
  const Icon = STAGE_ICON[stage.key];
  const tone = readableOn(stage.color, colors.bg);
  return (
    <View style={[styles.tag, { backgroundColor: alpha(tone, 0.12) }]}>
      <Icon size={11} weight="Filled" color={tone} />
      <Text style={[styles.tagText, { color: tone }]}>{stage.code}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  card: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  title: { fontSize: 13, fontWeight: "700", color: c.text },
  sub: { fontSize: 11, color: c.muted },
  counter: { fontSize: 11, fontWeight: "600", color: c.muted },
  track: { flexDirection: "row", alignItems: "flex-start" },
  node: { flex: 1, minWidth: 0, alignItems: "center" },
  // Spans from the previous node's centre to this one's, sitting behind them.
  slot: { height: 50, alignItems: "center", justifyContent: "center", zIndex: 1 },
  halo: { position: "absolute", width: 50, height: 50, borderRadius: 25 },
  // Centred on the 50dp slot (25 − 3/2), so it meets every node at its middle
  // whatever size that node is.
  connector: {
    position: "absolute",
    top: 23.5,
    right: "50%",
    width: "100%",
    height: 3,
    borderRadius: 999,
  },
  youPill: {
    position: "absolute",
    top: -10,
    zIndex: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  youText: { fontSize: 9, fontWeight: "700", letterSpacing: 1, color: "#FFFFFF" },
  circle: { alignItems: "center", justifyContent: "center" },
  code: {
    marginTop: 8,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    textAlign: "center",
  },
  footer: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: c.border,
    alignItems: "center",
  },
  nextCode: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  emptyRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  emptyIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  action: { fontSize: 12, fontWeight: "700" },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  tagText: { fontSize: 10, fontWeight: "700", letterSpacing: 1 },
}));
