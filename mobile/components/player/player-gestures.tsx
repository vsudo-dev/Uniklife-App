/**
 * The shortcuts — everything you do to the video without aiming at a button.
 *
 *   single tap            show / hide the chrome
 *   double tap left/right seek ∓10s, and again to keep adding (YouTube)
 *   long press            2× while held, back to normal on release
 *   swipe up/down left    screen brightness (Hotstar)
 *   swipe up/down right   volume
 *   drag horizontally     scrub, with the time under your thumb
 *
 * Built on Gesture Handler rather than PanResponder. The old player used
 * PanResponder for the swipes and a bare responder for the scrubber, which
 * meant the JS thread arbitrated every touch: a drag during buffering stuttered
 * because the same thread was parsing a segment. These run on the UI thread and
 * only cross to JS at the points that must — the seek, the haptic, the toast.
 *
 * The gestures are composed with `Race`, so exactly one wins: a vertical swipe
 * cannot also scrub, and a double tap cannot also toggle the chrome.
 */
import { useMemo } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, type SharedValue } from "react-native-reanimated";

export type GestureHandlers = {
  onSingleTap: () => void;
  /** side is where the finger landed, count is the cumulative multiplier. */
  onDoubleSeek: (side: "left" | "right", count: number) => void;
  onLongPressStart: () => void;
  onLongPressEnd: () => void;
  onBrightness: (delta: number) => void;
  onVolume: (delta: number) => void;
  onScrubStart: () => void;
  onScrubMove: (ratio: number) => void;
  onScrubEnd: (ratio: number) => void;
  /** True while the controls are locked — every gesture but the tap is inert. */
  locked: boolean;
};

/** Fraction of the screen a full-height swipe covers, so it takes a deliberate drag. */
const SWIPE_RANGE = 0.6;

export function usePlayerGestures(
  h: GestureHandlers,
  layout: { width: number; height: number },
  scrubActive: SharedValue<number>,
) {
  const { width, height } = layout;
  const {
    onSingleTap, onDoubleSeek, onLongPressStart, onLongPressEnd,
    onBrightness, onVolume, onScrubStart, onScrubMove, onScrubEnd, locked,
  } = h;

  return useMemo(() => {
    const single = Gesture.Tap()
      .maxDuration(250)
      .onEnd(() => {
        runOnJS(onSingleTap)();
      });

    const double = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(280)
      .onEnd((e) => {
        if (locked) return;
        const side = e.x < width / 2 ? "left" : "right";
        runOnJS(onDoubleSeek)(side as "left" | "right", 1);
      });

    /* Held anywhere: 2× until release. `maxDistance` keeps it from firing when
       the finger was really starting a drag. */
    const hold = Gesture.LongPress()
      .minDuration(320)
      .maxDistance(18)
      .onStart(() => {
        if (locked) return;
        runOnJS(onLongPressStart)();
      })
      .onFinalize(() => {
        if (locked) return;
        runOnJS(onLongPressEnd)();
      });

    /*
     * One pan for three jobs, decided by the direction of the first movement.
     * `activeOffset` keeps it from stealing a tap, and the axis is latched on
     * activation so a drifting finger cannot flip from scrubbing to brightness
     * halfway through.
     */
    const pan = Gesture.Pan()
      .activeOffsetX([-14, 14])
      .activeOffsetY([-14, 14])
      .onStart((e) => {
        if (locked) return;
        const horizontal = Math.abs(e.velocityX) > Math.abs(e.velocityY);
        if (horizontal) {
          scrubActive.value = 1;
          runOnJS(onScrubStart)();
        }
      })
      /* onChange, not onUpdate: changeX/changeY (the delta since the last
         frame) only exist on the change event, and a swipe wants the delta —
         using translationY would re-apply the whole drag distance every frame. */
      .onChange((e) => {
        if (locked) return;
        if (scrubActive.value === 1) {
          const ratio = Math.max(0, Math.min(1, e.x / Math.max(width, 1)));
          runOnJS(onScrubMove)(ratio);
          return;
        }
        const horizontal = Math.abs(e.translationX) > Math.abs(e.translationY);
        if (horizontal) return;
        // Up is more, so the delta is inverted against screen coordinates.
        const delta = -e.changeY / (Math.max(height, 1) * SWIPE_RANGE);
        if (e.x < width / 2) runOnJS(onBrightness)(delta);
        else runOnJS(onVolume)(delta);
      })
      .onEnd((e) => {
        if (locked) return;
        if (scrubActive.value === 1) {
          const ratio = Math.max(0, Math.min(1, e.x / Math.max(width, 1)));
          runOnJS(onScrubEnd)(ratio);
        }
      })
      .onFinalize(() => {
        scrubActive.value = 0;
      });

    /* Order matters: the double tap must be offered the touch before the
       single, or every double registers as two singles and the chrome blinks. */
    return Gesture.Race(pan, hold, Gesture.Exclusive(double, single));
  }, [
    width, height, locked, scrubActive,
    onSingleTap, onDoubleSeek, onLongPressStart, onLongPressEnd,
    onBrightness, onVolume, onScrubStart, onScrubMove, onScrubEnd,
  ]);
}
