import { useCallback } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { useAudioPlayer, type AudioPlayer } from "expo-audio";
import tickWav from "../assets/sounds/tick.wav";
import dropWav from "../assets/sounds/drop.wav";
import pageWav from "../assets/sounds/page.wav";
import completeWav from "../assets/sounds/complete.wav";
import goalWav from "../assets/sounds/goal.wav";
import streakWav from "../assets/sounds/streak.wav";

export type Cue = "tick" | "drop" | "page" | "complete" | "goal" | "streak";
export type Buzz = "light" | "medium" | "success" | "error" | "selection";

/**
 * Whether this module may buzz and beep at all.
 *
 * Module-level rather than config, because `buzz` is a plain function called
 * from event handlers all over `widgets.tsx` — turning it into a hook would
 * mean threading it through eight call sites to answer a yes/no question. The
 * host sets these once; `mobile/lib/haptics.ts` keeps its own global the same
 * way, for the same reason.
 *
 * Haptics default on and are then driven by the platform's own toggle
 * (`system_settings.mobile_app → features.haptics`). Sound defaults on too,
 * but it is a separate switch on purpose: the two are not the same promise.
 * Haptics are private to the hand holding the phone; sound is not.
 */
let allowHaptics = true;
let allowSound = true;

export function setTrackerFx(next: { haptics?: boolean; sound?: boolean }) {
  if (typeof next.haptics === "boolean") allowHaptics = next.haptics;
  if (typeof next.sound === "boolean") allowSound = next.sound;
}

function playCue(player: AudioPlayer | null, volume: number) {
  if (!player || !allowSound) return;
  try {
    player.volume = volume;
    void player.seekTo(0).then(() => {
      try {
        player.play();
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* ignore */
  }
}

export function buzz(kind: Buzz = "light") {
  if (!allowHaptics) return;
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  void (async () => {
    try {
      if (kind === "success") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      else if (kind === "error") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      else if (kind === "selection") await Haptics.selectionAsync();
      else if (kind === "medium") await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      else await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      /* simulator / missing module */
    }
  })();
}

/** One hook owns every tracker cue so screens do not each create players. */
export function useTrackerCues() {
  const tick = useAudioPlayer(tickWav);
  const drop = useAudioPlayer(dropWav);
  const page = useAudioPlayer(pageWav);
  const complete = useAudioPlayer(completeWav);
  const goal = useAudioPlayer(goalWav);
  const streak = useAudioPlayer(streakWav);

  const play = useCallback(
    (cue: Cue) => {
      if (cue === "tick") playCue(tick, 0.45);
      else if (cue === "drop") playCue(drop, 0.5);
      else if (cue === "page") playCue(page, 0.42);
      else if (cue === "complete") playCue(complete, 0.55);
      else if (cue === "goal") playCue(goal, 0.6);
      else playCue(streak, 0.55);
    },
    [tick, drop, page, complete, goal, streak],
  );

  return { play, buzz };
}
