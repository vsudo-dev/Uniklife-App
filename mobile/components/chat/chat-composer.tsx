/**
 * The composer — and its replacement when this thread is read-only.
 *
 * A member of a broadcast channel gets no input at all, only the sentence that
 * explains why. A disabled text field would be worse: it invites a tap, accepts
 * focus on some platforms, raises the keyboard, and then refuses the message —
 * three interactions to learn what one line of text can say up front.
 *
 * The recorder itself stays on the screen: it owns permissions, the audio mode
 * and the upload, and splitting a stop() across a component boundary is how a
 * cancelled recording ends up sent anyway.
 */
import { useEffect } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { Bullhorn, FaceSmile, Mic, Plus, Send, Trash, X } from "@/components/ui/app-icon";
import { EmojiPanel } from "@/components/chat/emoji-panel";
import { Touchable } from "@/components/ui/press";
import { useChatStyles } from "@/components/chat/styles";
import { gradientFor, onColor } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";

/** Soft pulsing record indicator. */
function PulsingDot() {
  const s = useChatStyles();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(0.25, { duration: 620, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);
  const anim = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Animated.View style={[s.recDot, anim]} />;
}

export function ChatComposer({
  text,
  onChangeText,
  onSend,
  sending,
  emojiOpen,
  onToggleEmoji,
  onAttach,
  recording,
  recSecs,
  onToggleRecord,
  onDiscardRecording,
  canPost,
  readOnlyMessage,
  keyboardInset,
  bottomInset,
}: {
  text: string;
  onChangeText: (value: string) => void;
  onSend: (text?: string) => void;
  sending: boolean;
  emojiOpen: boolean;
  onToggleEmoji: (open: boolean) => void;
  onAttach: () => void;
  recording: boolean;
  recSecs: number;
  onToggleRecord: () => void;
  onDiscardRecording: () => void;
  canPost: boolean;
  readOnlyMessage: string;
  keyboardInset: number;
  bottomInset: number;
}) {
  const { colors, isDark } = useTheme();
  const s = useChatStyles();

  const frame = {
    marginBottom: keyboardInset,
    paddingBottom: keyboardInset > 0 ? 10 : Math.max(bottomInset, 10),
    backgroundColor: isDark ? colors.surface : colors.card,
  };

  if (!canPost) {
    return (
      <View style={[s.composer, frame]}>
        <View style={s.readOnlyBar}>
          <Bullhorn size={16} color={colors.muted3 as string} weight="Outline" />
          <Text style={s.readOnlyText}>{readOnlyMessage}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[s.composer, frame]}>
      {emojiOpen ? (
        <EmojiPanel
          onPick={(em) => onChangeText(text + em)}
          onSendSolo={(em) => {
            onToggleEmoji(false);
            onSend(em);
          }}
        />
      ) : null}

      {recording ? (
        <Animated.View entering={FadeInUp.duration(160)} style={s.recBar}>
          <Touchable
            onPress={onDiscardRecording}
            style={s.recCancel}
            hitSlop={12}
            scaleTo={0.85}
            haptics="warning"
            accessibilityLabel="Delete recording"
          >
            <Trash size={18} color={colors.danger as string} weight="Outline" />
          </Touchable>
          <PulsingDot />
          <View style={s.recWave}>
            {Array.from({ length: 22 }).map((_, i) => (
              <View
                key={i}
                style={[s.recWaveBar, { height: 5 + ((i * 7 + recSecs * 3) % 9) * 2.2 }]}
              />
            ))}
          </View>
          <Text style={s.recLabel}>
            {Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, "0")}
          </Text>
          <Touchable
            onPress={onToggleRecord}
            style={s.recSend}
            scaleTo={0.9}
            haptics="success"
            accessibilityLabel="Send voice note"
          >
            <LinearGradient
              colors={gradientFor(colors.blue)}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.recSendGrad}
            >
              <Send size={16} color={onColor(colors.blue)} weight="Filled" />
            </LinearGradient>
          </Touchable>
        </Animated.View>
      ) : (
        <View style={s.composerRow}>
          <Touchable
            style={s.attachBtn}
            hitSlop={12}
            scaleTo={0.85}
            haptics="selection"
            onPress={() => {
              onToggleEmoji(false);
              onAttach();
            }}
            accessibilityLabel="Attach a photo, file or your details"
          >
            <Plus size={22} color={colors.muted as string} weight="Outline" />
          </Touchable>

          <Touchable
            style={[s.attachBtn, emojiOpen && s.attachBtnOn]}
            hitSlop={12}
            scaleTo={0.85}
            haptics="selection"
            selected={emojiOpen}
            accessibilityLabel="Emoji"
            onPress={() => onToggleEmoji(!emojiOpen)}
          >
            {emojiOpen ? (
              <X size={20} color={colors.blue as string} weight="Outline" />
            ) : (
              <FaceSmile size={22} color={colors.muted as string} weight="Outline" />
            )}
          </Touchable>

          <View style={s.inputWrap}>
            <TextInput
              value={text}
              onChangeText={onChangeText}
              placeholder="Message…"
              placeholderTextColor={colors.muted3}
              style={s.input}
              multiline
              maxLength={4000}
            />
          </View>

          {!text.trim() ? (
            <Touchable
              onPress={onToggleRecord}
              disabled={sending}
              style={s.micBtn}
              hitSlop={12}
              scaleTo={0.85}
              // Recording start fires its own medium tick once the recorder is
              // actually live. prepareToRecordAsync outlasts the haptic debounce,
              // so a press tick here would double-buzz.
              haptics={null}
              accessibilityLabel="Record voice note"
            >
              <Mic size={20} color={colors.blue as string} weight="Filled" />
            </Touchable>
          ) : (
            <Animated.View entering={FadeIn.duration(120)}>
              <Touchable
                onPress={() => onSend()}
                disabled={!text.trim() || sending}
                scaleTo={0.9}
                haptics="success"
                accessibilityLabel="Send message"
                style={[s.send, (!text.trim() || sending) && s.sendOff]}
              >
                {sending ? (
                  <ActivityIndicator color={onColor(colors.blue)} size="small" />
                ) : (
                  <LinearGradient
                    colors={gradientFor(colors.blue)}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={s.sendGrad}
                  >
                    <Send size={17} color={onColor(colors.blue)} weight="Filled" />
                  </LinearGradient>
                )}
              </Touchable>
            </Animated.View>
          )}
        </View>
      )}
    </View>
  );
}
