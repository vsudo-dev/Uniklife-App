/**
 * In-app notification banner — the thing that drops in from the top when a
 * notification arrives while the app is open.
 *
 * It replaced a generic info toast that said "New connection" with no avatar, no
 * type, no time and no tap target: it could not be opened, and three arrivals in
 * a row simply replaced each other.
 *
 * Now each arrival is an iOS-style floating card:
 *   - actor avatar (with a gradient type badge) or a gradient type icon
 *   - title, two-line body, relative time
 *   - tap opens the notice's real destination (the caller routes it)
 *   - swipe up to dismiss; a downward drag rubber-bands
 *   - auto-dismiss with a visible progress line; touching the card pauses it
 *   - several arrivals stack (up to three visible, the rest queue behind)
 *
 * Timing, drag and progress all run on the UI thread. Reduce-motion swaps the
 * slide/spring for a fade. The look is one opaque card on both platforms (no
 * blur, which Android cannot match), themed through useTheme().
 */
import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Avatar } from "@/components/avatar";
import { GradientIcon, useVivid } from "@/components/ui/premium";
import { noticeAgo, noticeMeta, type LiveNotice } from "@/lib/notifications";
import { useTheme } from "@/providers/theme-provider";
import { shadow } from "@/lib/shadow";

export const BANNER_DURATION_MS = 5200;
const MAX_VISIBLE = 3;

type Props = {
  items: LiveNotice[];
  onOpen: (n: LiveNotice) => void;
  onDismiss: (id: string) => void;
};

/** Absolute overlay host. Renders nothing when the queue is empty. */
export function NoticeBannerHost({ items, onOpen, onDismiss }: Props) {
  const insets = useSafeAreaInsets();
  const visible = items.slice(0, MAX_VISIBLE);
  if (visible.length === 0) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 6, zIndex: 9999, elevation: 9999 }]}
    >
      {/* Rendered back-to-front so the newest-in-front card paints last. */}
      {visible
        .map((n, i) => (
          <BannerCard
            key={n.id}
            notice={n}
            depth={i}
            queued={items.length - 1}
            onOpen={onOpen}
            onDismiss={onDismiss}
          />
        ))
        .reverse()}
    </View>
  );
}

function BannerCard({
  notice,
  depth,
  queued,
  onOpen,
  onDismiss,
}: {
  notice: LiveNotice;
  depth: number;
  queued: number;
  onOpen: (n: LiveNotice) => void;
  onDismiss: (id: string) => void;
}) {
  const { colors, isDark } = useTheme();
  const reduce = useReducedMotion();
  const meta = noticeMeta(notice);
  const stops = useVivid(meta.tone);
  const critical = notice.priority === "critical" || notice.type === "security";
  const title = notice.actor || meta.label;
  const front = depth === 0;

  const enter = useSharedValue(0); // 0 → 1 on mount
  const drag = useSharedValue(0); // gesture offset (px)
  const progress = useSharedValue(1); // 1 → 0 while front
  const stackDepth = useSharedValue(depth);
  const pressed = useSharedValue(0);
  const leaving = useSharedValue(0);

  const id = notice.id;

  useEffect(() => {
    enter.value = reduce
      ? withTiming(1, { duration: 180 })
      : withSpring(1, { damping: 18, stiffness: 190, mass: 0.9 });
  }, []);

  useEffect(() => {
    stackDepth.value = reduce ? depth : withSpring(depth, { damping: 20, stiffness: 220 });
  }, [depth]);

  // Only the front card counts down; a card promoted from behind starts fresh.
  useEffect(() => {
    if (!front) {
      cancelAnimation(progress);
      progress.value = 1;
      return;
    }
    progress.value = withTiming(0, { duration: BANNER_DURATION_MS, easing: Easing.linear }, (done) => {
      if (done) exit();
    });
    return () => cancelAnimation(progress);
  }, [front]);

  function exit() {
    "worklet";
    if (leaving.value) return;
    leaving.value = 1;
    const finish = (ok?: boolean) => {
      "worklet";
      if (ok !== false) runOnJS(onDismiss)(id);
    };
    if (reduce) {
      enter.value = withTiming(0, { duration: 160 }, finish);
    } else {
      drag.value = withTiming(-220, { duration: 240, easing: Easing.in(Easing.cubic) }, finish);
    }
  }

  function resumeTimer() {
    "worklet";
    if (!front || leaving.value) return;
    const remaining = Math.max(400, progress.value * BANNER_DURATION_MS);
    progress.value = withTiming(0, { duration: remaining, easing: Easing.linear }, (done) => {
      if (done) exit();
    });
  }

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(front)
        .activeOffsetY([-6, 6])
        .onBegin(() => {
          cancelAnimation(progress);
          pressed.value = withTiming(1, { duration: 90 });
        })
        .onUpdate((e) => {
          // Up moves freely; down rubber-bands so the card feels anchored.
          drag.value = e.translationY < 0 ? e.translationY : Math.sqrt(e.translationY) * 4;
        })
        .onEnd((e) => {
          if (e.translationY < -36 || e.velocityY < -520) {
            exit();
          } else {
            drag.value = withSpring(0, { damping: 16, stiffness: 240 });
            resumeTimer();
          }
        })
        .onFinalize(() => {
          pressed.value = withTiming(0, { duration: 140 });
        }),
    [front, reduce],
  );

  const tap = useMemo(
    () =>
      Gesture.Tap()
        .enabled(front)
        .maxDuration(600)
        .onBegin(() => {
          pressed.value = withTiming(1, { duration: 90 });
        })
        .onEnd((_e, ok) => {
          if (!ok) return;
          leaving.value = 1;
          cancelAnimation(progress);
          runOnJS(onOpen)(notice);
        })
        .onFinalize(() => {
          pressed.value = withTiming(0, { duration: 160 });
          if (!leaving.value) resumeTimer();
        }),
    [front, notice],
  );

  const gesture = useMemo(() => Gesture.Exclusive(pan, tap), [pan, tap]);

  const cardStyle = useAnimatedStyle(() => {
    const d = stackDepth.value;
    const slide = reduce ? 0 : (1 - enter.value) * -140;
    return {
      opacity: reduce ? enter.value * (1 - d * 0.28) : Math.max(0, 1 - d * 0.28),
      transform: [
        { translateY: slide + drag.value + d * 9 },
        { scale: (1 - d * 0.05) * (1 - pressed.value * 0.025) },
      ],
    };
  });

  const barStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
  }));

  const ago = noticeAgo(notice.createdAt) || "now";

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          st.card,
          {
            backgroundColor: isDark ? colors.card2 : colors.card,
            borderColor: critical ? stops[0] + "88" : colors.border,
            boxShadow: shadow(0, 14, 34, "#0F172A", isDark ? 0.5 : 0.18),
            zIndex: MAX_VISIBLE - depth,
          },
          depth > 0 && st.behind,
          cardStyle,
        ]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${notice.text}`}
        accessibilityHint="Opens the notification. Swipe up to dismiss."
      >
        <View style={st.row}>
          <View>
            {notice.actor ? (
              <>
                <Avatar name={notice.actor} uri={notice.actorAvatar} size={44} />
                <View style={[st.badge, { borderColor: isDark ? colors.card2 : colors.card }]}>
                  <GradientIcon name={meta.icon as never} tone={meta.tone} size={20} />
                </View>
              </>
            ) : (
              <GradientIcon name={meta.icon as never} tone={meta.tone} size={44} />
            )}
          </View>

          <View style={st.body}>
            <View style={st.head}>
              <Text style={[st.title, { color: colors.text }]} numberOfLines={1}>
                {title}
              </Text>
              <Text style={[st.time, { color: colors.muted3 }]}>{ago}</Text>
            </View>
            <Text style={[st.text, { color: colors.muted }]} numberOfLines={2}>
              {notice.text || "You have a new notification"}
            </Text>
          </View>

          <Ionicons name="chevron-forward" size={16} color={colors.muted3} />
        </View>

        {front && queued > 0 ? (
          <Text style={[st.more, { color: colors.muted3 }]}>
            +{queued} more
          </Text>
        ) : null}

        {/* Auto-dismiss progress — the tone colour, draining right to left. */}
        <View style={[st.track, { backgroundColor: colors.border }]}>
          <Animated.View style={[st.bar, { backgroundColor: stops[0] }, barStyle]} />
        </View>

        <View style={[st.grabber, { backgroundColor: colors.muted3 }]} />
      </Animated.View>
    </GestureDetector>
  );
}

const st = StyleSheet.create({
  card: {
    position: "absolute",
    left: 10,
    right: 10,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingBottom: 14,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  behind: { top: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: {
    position: "absolute",
    right: -5,
    bottom: -5,
    borderRadius: 9,
    borderWidth: 2,
  },
  body: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: "800", letterSpacing: -0.3 },
  time: { fontSize: 11, fontWeight: "600" },
  text: { marginTop: 2, fontSize: 14, lineHeight: 19, fontWeight: "500", letterSpacing: -0.1 },
  more: { marginTop: 6, marginLeft: 56, fontSize: 11, fontWeight: "700" },
  track: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2.5 },
  bar: { flex: 1, transformOrigin: "left" },
  grabber: {
    position: "absolute",
    bottom: 6,
    alignSelf: "center",
    left: "50%",
    marginLeft: -16,
    width: 32,
    height: 3.5,
    borderRadius: 2,
    opacity: 0.35,
  },
});
