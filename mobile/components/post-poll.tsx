import { useEffect, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { applyLocalPollVote, persistPollVote } from "@/lib/feed";
import type { Poll } from "@/lib/types";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError } from "@/lib/feedback";

type Props = {
  postId: string;
  poll: Poll;
  /** Post body text — question shown only when it differs (matches web). */
  postText?: string;
  onChange?: (next: Poll) => void;
};

function PollOptionRow({
  label,
  pct,
  votes,
  mine,
  multi,
  showResults,
  onPress,
}: {
  label: string;
  pct: number;
  votes: number;
  mine: boolean;
  multi: boolean;
  showResults: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  const [trackW, setTrackW] = useState(0);
  const barW = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    const target = showResults && trackW > 0 ? (trackW * pct) / 100 : 0;
    barW.value = withTiming(target, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
    });
  }, [pct, showResults, trackW, barW]);

  const barStyle = useAnimatedStyle(() => ({
    width: barW.value,
  }));

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  function onLayout(e: LayoutChangeEvent) {
    setTrackW(e.nativeEvent.layout.width);
  }

  return (
    <Animated.View style={pressStyle}>
      <Touchable
        onPress={() => {
          scale.value = withSpring(0.97, { damping: 16, stiffness: 340 });
          scale.value = withSpring(1, { damping: 14, stiffness: 280 });
          onPress();
        }}
        onLayout={onLayout}
        style={[styles.option, mine && styles.optionMine]}
      >
        <Animated.View
          style={[styles.bar, mine ? styles.barMine : styles.barOther, barStyle]}
        />
        <View style={styles.optionInner}>
          <View style={styles.optionLeft}>
            <View
              style={[
                styles.radio,
                multi ? styles.radioMulti : styles.radioSingle,
                mine && styles.radioOn,
              ]}
            >
              {mine ? (
                multi ? (
                  <Text style={styles.check}>✓</Text>
                ) : (
                  <View style={styles.dot} />
                )
              ) : null}
            </View>
            <Text style={[styles.optionLabel, mine && styles.optionLabelMine]} numberOfLines={3}>
              {label}
            </Text>
          </View>
          {showResults ? (
            <Animated.Text entering={FadeIn.duration(220)} style={styles.pct}>
              {pct}%
              <Text style={styles.voteCount}> · {votes}</Text>
            </Animated.Text>
          ) : null}
        </View>
      </Touchable>
    </Animated.View>
  );
}

export function PostPoll({ postId, poll: initial, postText, onChange }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();

  const [poll, setPoll] = useState(initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPoll(initial);
  }, [initial]);

  const total = poll.options.reduce((n, o) => n + o.votes, 0);
  const myVotes = poll.myVotes ?? [];
  const hasVoted = myVotes.length > 0;
  const multi = !!poll.allowMultiple;
  const q = (poll.question || "").trim();
  const body = (postText || "").trim();
  const showQuestion = !!q && q !== body;

  async function vote(index: number) {
    if (busy) return;
    const applied = applyLocalPollVote(poll, index);
    if (!applied) return;

    const prev = poll;
    setPoll(applied.poll);
    onChange?.(applied.poll);

    if (!applied.optionId || !/^[0-9a-f-]{36}$/i.test(postId)) return;

    setBusy(true);
    const result = await persistPollVote({
      postId,
      optionId: applied.optionId,
      allowMultiple: multi,
      select: applied.select,
      previousOptionIds: applied.previousOptionIds,
    });
    setBusy(false);

    if (result.error) {
      setPoll(prev);
      onChange?.(prev);
      toastError("Could not save vote", result.error);
    }
  }

  return (
    <View style={styles.wrap}>
      {showQuestion ? <Text style={styles.question}>{q}</Text> : null}

      {poll.options.map((o, i) => {
        const pct = total ? Math.round((o.votes / total) * 100) : 0;
        const mine = myVotes.includes(i);
        return (
          <PollOptionRow
            key={o.id || `${o.label}-${i}`}
            label={o.label}
            pct={pct}
            votes={o.votes}
            mine={mine}
            multi={multi}
            showResults={hasVoted}
            onPress={() => void vote(i)}
          />
        );
      })}

      <Text style={styles.hint}>
        {total} vote{total === 1 ? "" : "s"}
        {" · "}
        {multi
          ? "Select multiple · tap again to uncheck"
          : hasVoted
            ? "Tap another option to change your vote"
            : "Choose one option"}
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  wrap: {
    marginTop: 12,
    // Align poll options with the post text (12px) so bars don't touch edges.
    paddingHorizontal: 12,
    gap: 8,
  },
  question: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700" as const,
    marginBottom: 2,
  },
  option: {
    position: "relative" as const,
    overflow: "hidden" as const,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.card,
  },
  optionMine: {
    borderColor: colors.blue,
    backgroundColor: colors.softBlue,
  },
  bar: {
    position: "absolute" as const,
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 11,
  },
  barMine: {
    backgroundColor: "rgba(33, 102, 229, 0.18)",
  },
  barOther: {
    backgroundColor: "rgba(33, 102, 229, 0.08)",
  },
  optionInner: {
    position: "relative" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  optionLeft: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minWidth: 0,
  },
  radio: {
    width: 18,
    height: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  radioSingle: {
    borderRadius: 999,
  },
  radioMulti: {
    borderRadius: 5,
  },
  radioOn: {
    borderColor: colors.blue,
    backgroundColor: colors.blue,
  },
  check: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900" as const,
    lineHeight: 15,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: "#fff",
  },
  optionLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600" as const,
    lineHeight: 20,
  },
  optionLabelMine: {
    color: colors.blue,
  },
  pct: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as const,
  },
  voteCount: {
    fontWeight: "600" as const,
    color: colors.muted,
  },
  hint: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
}));
