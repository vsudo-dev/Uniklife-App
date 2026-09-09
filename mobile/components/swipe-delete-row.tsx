/**
 * Inbox swipe-to-delete the way X / Mail do it.
 *
 * Swipe left and the row follows the finger 1:1. A solid red Delete panel
 * grows behind it; the trash scales with the reveal. Release past a short
 * threshold and the row snaps open (~72pt) so you can tap Delete. A faster
 * or longer swipe commits immediately (full-row fly-off), then the parent
 * confirm runs — cancel springs the row back. Swipe right is ignored so the
 * tab pager can still take you to Clubs.
 *
 * One open row at a time. Scrolling the list closes it.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { LogOut, Trash2 } from "@/components/ui/app-icon";
import { haptic } from "@/lib/haptics";

const ACTION = 76;
const X_RED = "#F4212E";
const SPRING = { damping: 28, stiffness: 320, mass: 0.68 };

type Closer = () => void;
let openCloser: Closer | null = null;

export function closeOpenSwipeRow() {
  openCloser?.();
}

function claimOpen(close: Closer) {
  if (openCloser && openCloser !== close) openCloser();
  openCloser = close;
}

export function SwipeDeleteRow({
  enabled = true,
  action = "delete",
  onDelete,
  children,
}: {
  enabled?: boolean;
  /**
   * What the swipe actually does.
   *
   * A group is LEFT, not deleted — the membership is retired and everything
   * said in it stays. Labelling that "Delete" would promise something the app
   * does not do, on the one control where a wrong verb costs the most.
   */
  action?: "delete" | "leave";
  /** Return false when the user cancelled the confirm, so the row can spring back. */
  onDelete: () => boolean | void | Promise<boolean | void>;
  children: ReactNode;
}) {
  const { width: screenW } = useWindowDimensions();
  const tx = useSharedValue(0);
  const start = useSharedValue(0);
  const widthSv = useSharedValue(screenW);
  const [revealed, setRevealed] = useState(false);

  const close = useCallback(() => {
    tx.value = withSpring(0, SPRING);
    setRevealed(false);
    openCloser = null;
  }, [tx]);

  useEffect(() => () => {
    if (openCloser === close) openCloser = null;
  }, [close]);

  const opened = useCallback(() => {
    setRevealed(true);
    claimOpen(close);
    haptic("selection");
  }, [close]);

  const closed = useCallback(() => {
    setRevealed(false);
    if (openCloser === close) openCloser = null;
  }, [close]);

  const commit = useCallback(() => {
    haptic("warning");
    claimOpen(close);
    void Promise.resolve(onDelete()).then((kept) => {
      if (kept === false) {
        tx.value = withSpring(0, SPRING);
        closed();
      }
    });
  }, [close, closed, onDelete, tx]);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .activeOffsetX(-10)
    .failOffsetX(16)
    .failOffsetY([-12, 12])
    .onBegin(() => {
      start.value = tx.value;
    })
    .onUpdate((e) => {
      const next = Math.min(0, start.value + e.translationX);
      tx.value = Math.max(next, -widthSv.value);
    })
    .onEnd((e) => {
      const x = tx.value;
      const w = widthSv.value;
      const v = e.velocityX;
      if (x < -w * 0.42 || v < -950) {
        tx.value = withTiming(-w, { duration: 170 }, (finished) => {
          if (finished) runOnJS(commit)();
        });
      } else if (x < -ACTION * 0.48 || v < -420) {
        tx.value = withSpring(-ACTION, SPRING);
        runOnJS(opened)();
      } else {
        tx.value = withSpring(0, SPRING);
        runOnJS(closed)();
      }
    });

  const fgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }],
  }));

  const iconStyle = useAnimatedStyle(() => {
    const revealedW = Math.max(0, -tx.value);
    const scale = interpolate(tx.value, [-ACTION * 1.8, -ACTION, -12], [1.12, 1, 0.72]);
    return {
      width: Math.max(revealedW, 0),
      transform: [{ scale: Math.min(1.18, Math.max(0.7, scale)) }],
    };
  });

  const leaving = action === "leave";

  if (!enabled) return <>{children}</>;

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => {
        widthSv.value = e.nativeEvent.layout.width;
      }}
    >
      <Animated.View style={[styles.action, iconStyle]} pointerEvents="box-none">
        <Pressable
          onPress={() => {
            haptic("warning");
            void Promise.resolve(onDelete()).then((kept) => {
              if (kept === false) close();
            });
          }}
          style={styles.actionHit}
          accessibilityRole="button"
          accessibilityLabel={leaving ? "Leave conversation" : "Delete conversation"}
        >
          {leaving ? (
            <LogOut size={20} color="#FFFFFF" strokeWidth={2} />
          ) : (
            <Trash2 size={20} color="#FFFFFF" strokeWidth={2} />
          )}
          <Text style={styles.actionLabel}>{leaving ? "Leave" : "Delete"}</Text>
        </Pressable>
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View style={fgStyle}>
          {children}
          {revealed ? (
            <Pressable
              onPress={close}
              style={StyleSheet.absoluteFill}
              accessibilityLabel="Close delete action"
            />
          ) : null}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: "hidden",
    backgroundColor: X_RED,
  },
  action: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: X_RED,
  },
  actionHit: {
    minWidth: ACTION,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  actionLabel: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
});
