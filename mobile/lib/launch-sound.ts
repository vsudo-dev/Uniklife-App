import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useAudioPlayer } from "expo-audio";
import chimeWav from "@/assets/sounds/launch-chime.wav";

/** Quiet, one-shot bundled chime; never overrides the app-wide audio mode. */
export function useLaunchSound() {
  const player = useAudioPlayer(chimeWav);
  const played = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const playLaunchChime = useCallback(() => {
    if (played.current || AppState.currentState !== "active") return;
    played.current = true;
    void (async () => {
      try {
        player.volume = 0.24;
        await player.seekTo(0);
        if (mounted.current && AppState.currentState === "active") player.play();
      } catch {
        // Missing audio session or disposed player must never block entry.
      }
    })();
  }, [player]);
  return { playLaunchChime };
}
