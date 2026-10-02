/**
 * A faint, drifting watermark with the viewer's own email, drawn over encrypted
 * lesson video. A deterrent: a leaked screen recording points back to the
 * account that made it. It moves every 20 s (fading out and in) so it cannot be
 * cropped out of one fixed corner, and never takes a touch.
 *
 * It is drawn by the app over the video surface, so it appears in fullscreen
 * and in recordings. It is not drawn in picture-in-picture, which is why PiP is
 * switched off for these lessons.
 */
import { memo, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet } from "react-native";

const OPACITY = 0.15;
const MOVE_EVERY_MS = 20_000;

function pick(): { top: number; left: number } {
  return { top: 8 + Math.random() * 74, left: 4 + Math.random() * 40 };
}

function SecureWatermarkImpl({ text }: { text: string }) {
  const [pos, setPos] = useState(pick);
  const fade = useRef(new Animated.Value(OPACITY)).current;

  useEffect(() => {
    const id = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 400, useNativeDriver: true }).start(() => {
        setPos(pick());
        Animated.timing(fade, { toValue: OPACITY, duration: 600, useNativeDriver: true }).start();
      });
    }, MOVE_EVERY_MS);
    return () => clearInterval(id);
  }, [fade]);

  if (!text) return null;
  return (
    <Animated.Text
      pointerEvents="none"
      numberOfLines={1}
      style={[styles.mark, { top: `${pos.top}%`, left: `${pos.left}%`, opacity: fade }]}
    >
      {text}
    </Animated.Text>
  );
}

export const SecureWatermark = memo(SecureWatermarkImpl);

const styles = StyleSheet.create({
  mark: {
    position: "absolute",
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
    textShadowColor: "rgba(0,0,0,0.9)",
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 0 },
  },
});
