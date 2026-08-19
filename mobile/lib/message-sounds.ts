/**
 * Short send / receive cues for DMs — the same class of click X and iMessage
 * play, not a voice-note player. Fail silent: a missing asset or a busy
 * audio session must never block sending.
 */
import { useCallback } from "react";
import { useAudioPlayer, type AudioPlayer } from "expo-audio";

import sendWav from "@/assets/sounds/message-send.wav";
import receiveWav from "@/assets/sounds/message-receive.wav";

function playCue(player: AudioPlayer | null, volume: number) {
  if (!player) return;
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

export function useMessageSounds() {
  const sendPlayer = useAudioPlayer(sendWav);
  const receivePlayer = useAudioPlayer(receiveWav);

  const playSend = useCallback(() => {
    playCue(sendPlayer, 0.55);
  }, [sendPlayer]);

  const playReceive = useCallback(() => {
    playCue(receivePlayer, 0.4);
  }, [receivePlayer]);

  return { playSend, playReceive };
}
