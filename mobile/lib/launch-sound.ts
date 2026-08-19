/**
 * Premium startup chime for the splash screen using expo-audio.
 * Fail-silent: a muted device or missing audio session must never block opening.
 */
import { useCallback, useRef } from "react";
import { useAudioPlayer, type AudioPlayer } from "expo-audio";
import chimeWav from "@/assets/sounds/launch-chime.wav";

function playChimeSafe(player: AudioPlayer | null, volume = 0.65) {
  if (!player) return;
  try {
    player.volume = volume;
    void player.seekTo(0).then(() => {
      try {
        player.play();
      } catch {
        /* ignore muted / simulator errors */
      }
    });
  } catch {
    /* ignore */
  }
}

export function useLaunchSound() {
  const chimePlayer = useAudioPlayer(chimeWav);
  const playedRef = useRef(false);

  const playLaunchChime = useCallback(() => {
    if (playedRef.current) return;
    playedRef.current = true;
    playChimeSafe(chimePlayer, 0.7);
  }, [chimePlayer]);

  return { playLaunchChime };
}
