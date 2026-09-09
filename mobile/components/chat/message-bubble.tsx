/**
 * Message bubbles — every kind a thread can contain, in one place.
 *
 * Lifted out of `app/chat/[id].tsx` when that screen passed three thousand
 * lines. Nothing about the rendering changed in the move except two things the
 * new schema needs: a centred, unattributed note for `kind = 'system'`, and a
 * sender name above the first bubble of a run in a group, where a bubble with
 * no name on it is unreadable.
 *
 * The marketplace kinds — quote, invoice, product — can no longer be COMPOSED,
 * but they are still rendered here: real messages of those kinds exist in real
 * threads, and history that stops rendering is history that is lost.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { router } from "expo-router";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import {
  AppIcon,
  AlertCircle,
  Ban,
  Calendar,
  Check,
  CheckRead,
  ClockCircle,
  Download,
  FileText,
  InfoCircle,
  MapPin,
  Mic,
  Navigation,
  Package,
  Pause,
  Play,
  Receipt,
  RotateCw,
  User,
} from "@/components/ui/app-icon";
import { AiMarkdown } from "@/components/ai-markdown";
import { Touchable } from "@/components/ui/press";
import { useChatStyles } from "@/components/chat/styles";
import { gradientFor } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import { profilePath } from "@/lib/profiles";
import { useTheme } from "@/providers/theme-provider";
import type { ChatMsg } from "@/lib/chat";

/**
 * A note the platform wrote — "Priya was added by the Uniklife team".
 *
 * `messages.sender_id` is null for these, so there is nobody to attribute it
 * to and no side of the thread it belongs on. Rendered as centred text rather
 * than a bubble, because a bubble is a claim that a person said something.
 */
export function SystemNote({ text }: { text: string }) {
  const { colors } = useTheme();
  const s = useChatStyles();
  if (!text.trim()) return null;
  return (
    <View style={s.systemRow}>
      <View style={s.systemPill}>
        <InfoCircle size={12} color={colors.muted3 as string} weight="Outline" />
        <Text style={s.systemText}>{text}</Text>
      </View>
    </View>
  );
}

export function MessageTicks({
  status,
  mine,
  onBubble = true,
}: {
  status?: ChatMsg["status"];
  mine: boolean;
  onBubble?: boolean;
}) {
  if (!mine) return null;
  const { colors } = useTheme();
  /* Tokens, with an alpha suffix where a tick sits on the blue bubble and has to
     read as secondary without inventing a second palette. */
  const dim = onBubble ? (colors.white as string) + "B8" : (colors.muted3 as string);
  const read = onBubble ? (colors.white as string) : (colors.blue as string);
  if (status === "sending") {
    return <ClockCircle size={13} color={dim} weight="Outline" />;
  }
  if (status === "failed") {
    return <AlertCircle size={13} color={colors.danger as string} weight="Filled" />;
  }
  if (status === "read") {
    return <CheckRead size={15} color={read} weight="Filled" />;
  }
  if (status === "delivered") {
    return <CheckRead size={15} color={dim} weight="Outline" />;
  }
  // sent — single tick
  return <Check size={13} color={dim} weight="Outline" />;
}

/** Two messages join a visual group when same sender within 5 minutes. */
export function sameGroup(a?: ChatMsg, b?: ChatMsg): boolean {
  if (!a || !b) return false;
  if (a.deleted || b.deleted) return false;
  if (a.from !== b.from) return false;
  if (a.kind !== "text" || b.kind !== "text") return false;
  if (!a.createdAt || !b.createdAt) return false;
  return Math.abs(+new Date(a.createdAt) - +new Date(b.createdAt)) < 5 * 60 * 1000;
}

function voiceBars(src: string, count = 32): number[] {
  let h = 0;
  for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const t = i / (count - 1);
    const envelope = 0.52 + 0.48 * Math.sin(t * Math.PI);
    const noise = 0.32 + ((h % 100) / 100) * 0.68;
    out.push(Math.min(1, Math.max(0.22, envelope * noise)));
  }
  return out;
}

function fmtSec(sec: number, mode: "floor" | "round" = "floor") {
  const raw = Math.max(0, sec || 0);
  const s = mode === "round" ? Math.round(raw) : Math.floor(raw);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const SPEEDS = [1, 1.5, 2] as const;

/**
 * Only one voice note should play at a time (WhatsApp / iMessage behaviour).
 * Each player registers a pause handle while mounted.
 */
let pauseActiveVoice: (() => void) | null = null;

function VoiceNote({
  url,
  durationSec,
  mine,
}: {
  url: string;
  durationSec?: number;
  mine: boolean;
}) {
  const { colors, isDark } = useTheme();
  const s = useChatStyles();
  // downloadFirst so duration is known before play; 50ms ticks keep bar on the audio clock.
  const player = useAudioPlayer(
    { uri: url },
    { updateInterval: 50, downloadFirst: true },
  );
  const status = useAudioPlayerStatus(player);
  const bars = useMemo(() => voiceBars(url), [url]);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [buffering, setBuffering] = useState(false);
  /** Optimistic scrub position while seeking — avoids bar jumping back to clock. */
  const [scrub, setScrub] = useState<number | null>(null);
  const waveW = useRef(0);
  /** Latest pause impl (player identity can change); stable handle for exclusivity. */
  const pauseImpl = useRef(() => {
    try {
      player.pause();
    } catch {
      /* ignore */
    }
  });
  pauseImpl.current = () => {
    try {
      player.pause();
    } catch {
      /* ignore */
    }
  };
  const stablePause = useRef(() => {
    pauseImpl.current();
  });

  const metaDur = durationSec && durationSec > 0 ? durationSec : 0;
  const mediaDur =
    status.duration > 0 && Number.isFinite(status.duration) ? status.duration : 0;
  // Real media length wins once known — never mix with a wrong meta that desyncs the bar.
  const duration = mediaDur > 0 ? mediaDur : metaDur;
  const playing = status.playing;
  const finished = status.didJustFinish;
  const clockPos = finished ? 0 : status.currentTime || 0;
  const position = scrub != null ? scrub : clockPos;
  const progress =
    finished && scrub == null
      ? 0
      : duration <= 0
        ? 0
        : Math.min(1, Math.max(0, position / duration));
  const active = playing || position > 0.04;
  // Idle → full length (rounded). Active → elapsed. Unknown → placeholder.
  const display =
    duration <= 0
      ? "0:00"
      : active && !finished
        ? fmtSec(position, "floor")
        : fmtSec(duration, "round");

  // Clear buffering + scrub once the clock catches up.
  useEffect(() => {
    if (playing || finished) setBuffering(false);
  }, [playing, finished]);

  useEffect(() => {
    if (scrub == null) return;
    if (Math.abs(clockPos - scrub) < 0.12 || finished) setScrub(null);
  }, [clockPos, scrub, finished]);

  // Drop exclusive lock when this bubble unmounts mid-play.
  useEffect(() => {
    const handle = stablePause.current;
    return () => {
      if (pauseActiveVoice === handle) pauseActiveVoice = null;
    };
  }, []);

  async function seekToRatio(ratio: number) {
    if (duration <= 0) return;
    const next = Math.min(duration, Math.max(0, ratio * duration));
    setScrub(next);
    try {
      await player.seekTo(next);
    } catch {
      setScrub(null);
    }
  }

  function onWavePress(x: number) {
    if (waveW.current <= 0 || duration <= 0) return;
    haptic("selection");
    void seekToRatio(x / waveW.current);
  }

  async function toggle() {
    try {
      if (playing) {
        player.pause();
        if (pauseActiveVoice === stablePause.current) pauseActiveVoice = null;
        return;
      }
      // Stop any other voice note first.
      if (pauseActiveVoice && pauseActiveVoice !== stablePause.current) {
        pauseActiveVoice();
      }
      pauseActiveVoice = stablePause.current;

      if (!status.isLoaded) setBuffering(true);
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "doNotMix",
      });
      if (
        finished ||
        (duration > 0 && (status.currentTime || 0) >= duration - 0.05)
      ) {
        await player.seekTo(0);
        setScrub(0);
      }
      // Re-apply speed (some platforms reset rate after seek/end).
      try {
        player.setPlaybackRate(SPEEDS[speedIdx], "medium");
      } catch {
        try {
          player.setPlaybackRate(SPEEDS[speedIdx]);
        } catch {
          /* 1× */
        }
      }
      player.play();
    } catch {
      setBuffering(false);
    }
  }

  function cycleSpeed() {
    const next = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(next);
    try {
      player.setPlaybackRate(SPEEDS[next], "medium");
    } catch {
      try {
        player.setPlaybackRate(SPEEDS[next]);
      } catch {
        /* older runtimes: speed stays 1× */
      }
    }
  }

  const speedLabel =
    SPEEDS[speedIdx] === 1
      ? "1×"
      : SPEEDS[speedIdx] === 1.5
        ? "1.5×"
        : "2×";

  return (
    <View style={s.voiceRow}>
      <Touchable
        onPress={() => toggle()}
        hitSlop={12}
        scaleTo={0.88}
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause voice note" : "Play voice note"}
      >
        {mine ? (
          <View style={[s.voicePlay, s.voicePlayMine]}>
            {buffering && !playing ? (
              <ActivityIndicator size="small" color={colors.white as string} />
            ) : playing ? (
              <Pause size={16} color={colors.white as string} weight="Filled" />
            ) : (
              <View style={{ marginLeft: 2 }}>
                <Play size={16} color={colors.white as string} weight="Filled" />
              </View>
            )}
          </View>
        ) : (
          <LinearGradient
            colors={gradientFor(colors.blue)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              s.voicePlay,
              s.voicePlayThem,
            ]}
          >
            {buffering && !playing ? (
              <ActivityIndicator size="small" color={colors.white as string} />
            ) : playing ? (
              <Pause size={16} color={colors.white as string} weight="Filled" />
            ) : (
              <View style={{ marginLeft: 2 }}>
                <Play size={16} color={colors.white as string} weight="Filled" />
              </View>
            )}
          </LinearGradient>
        )}
      </Touchable>

      <View style={s.voiceWaveCol}>
        <Pressable
          onLayout={(e) => {
            waveW.current = e.nativeEvent.layout.width;
          }}
          onPress={(e) => onWavePress(e.nativeEvent.locationX)}
          style={s.voiceWave}
          accessibilityRole="adjustable"
          accessibilityLabel="Seek voice note"
          accessibilityValue={{
            min: 0,
            max: Math.round(duration),
            now: Math.round(position),
          }}
        >
          {bars.map((h, i) => {
            const t = (i + 0.5) / bars.length;
            const filled = t <= progress;
            const atHead =
              (playing || scrub != null) &&
              Math.abs(t - progress) <= 0.55 / bars.length;
            return (
              <View
                key={i}
                style={[
                  s.voiceBar,
                  atHead && s.voiceBarHead,
                  {
                    height: Math.max(
                      4,
                      Math.round(h * 28 * (atHead ? 1.28 : 1)),
                    ),
                    backgroundColor: mine
                      ? filled
                        ? (colors.white as string) + "FA"
                        : (colors.white as string) + "42"
                      : filled
                        ? colors.blue
                        : isDark
                          ? (colors.white as string) + "29"
                          : (colors.borderStrong as string),
                    opacity: atHead ? 1 : filled ? 1 : 0.9,
                  },
                ]}
              />
            );
          })}
        </Pressable>

        <View style={s.voiceFoot}>
          <Text style={[s.voiceDur, mine && s.voiceDurMine]}>{display}</Text>
          {playing || speedIdx > 0 ? (
            <Touchable
              onPress={cycleSpeed}
              hitSlop={12}
              scaleTo={0.9}
              haptics="selection"
              style={[s.speedChip, mine ? s.speedChipMine : s.speedChipThem]}
              accessibilityLabel={`Playback speed ${speedLabel}`}
            >
              <Text style={[s.speedText, mine && s.speedTextMine]}>
                {speedLabel}
              </Text>
            </Touchable>
          ) : (
            <View style={s.voiceMicHint}>
              <Mic
                size={10}
                color={mine ? (colors.white as string) + "8C" : (colors.muted3 as string)}
                weight="Filled"
              />
              <Text style={[s.voiceHint, mine && s.voiceHintMine]}>Voice</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

/** "2.4 MB". Empty string when unknown, so the meta row just omits it. */
function fileSizeLabel(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "";
  const u = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i += 1; }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}
export function Bubble({
  m,
  groupTop,
  groupBottom,
  animateIn,
  isSelected,
  onLongPress,
  onPress,
  onRetry,
  senderName,
  onSenderPress,
}: {
  m: ChatMsg;
  groupTop: boolean;
  groupBottom: boolean;
  animateIn: boolean;
  isSelected: boolean;
  onLongPress: () => void;
  onPress?: () => void;
  onRetry?: () => void;
  /**
   * Who said it, in a room where that is not obvious.
   *
   * Set only for incoming messages in a group or channel and only on the first
   * bubble of a run — a name repeated above every line of a paragraph is
   * noise, and a name on a two-person thread is nonsense.
   */
  senderName?: string;
  onSenderPress?: () => void;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  const { width } = useWindowDimensions();
  // Numeric cap (not a %) — a percentage maxWidth inside the animated wrapper
  // collapses the bubble to one word per line on some devices.
  const bubbleMax = Math.round(width * (m.markdown ? 0.9 : 0.78));
  const mine = m.from === "me";
  const pressed = useSharedValue(1);
  const pressAnim = useAnimatedStyle(() => ({
    transform: [{ scale: pressed.value }],
  }));

  /* Not a bubble at all: the database wrote it and it belongs to neither side. */
  if (m.kind === "system") {
    return <SystemNote text={m.text || ""} />;
  }

  if (m.deleted) {
    return (
      <Animated.View
        entering={animateIn ? FadeIn.duration(160) : undefined}
        style={[
          s.bubbleRow,
          mine && s.bubbleRowMine,
          groupBottom ? s.bubbleRowGrouped : null,
        ]}
      >
        <View
          style={[
            s.bubble,
            { maxWidth: bubbleMax },
            mine ? s.bubbleMine : s.bubbleThem,
            s.tombstoneBubble,
            {
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              borderBottomLeftRadius: mine ? 20 : 6,
              borderBottomRightRadius: mine ? 6 : 20,
              borderCurve: "continuous",
            },
          ]}
        >
          <View style={s.tombstoneRow}>
            <Ban
              size={14}
              color={mine ? (colors.white as string) + "B3" : (colors.muted3 as string)}
              weight="Outline"
            />
            <Text style={[s.tombstoneText, mine && s.tombstoneTextMine]}>
              This message was deleted
            </Text>
          </View>
          <Text style={[s.bubbleTime, mine && s.bubbleTimeMine]}>{m.time}</Text>
        </View>
      </Animated.View>
    );
  }

  if (m.kind === "ai") {
    return (
      <View style={s.aiCard}>
        <View style={s.aiHead}>
          <AppIcon name="sparkles" size={13} color={colors.ai as string} weight="Filled" />
          <Text style={s.aiLabel}>Unik AI</Text>
        </View>
        <Text selectable style={s.aiText}>{m.text}</Text>
      </View>
    );
  }

  if (m.kind === "quote") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <FileText size={14} color={colors.orange} strokeWidth={2} />
          <Text style={s.bizKicker}>Quotation {m.ref}</Text>
        </View>
        <Text selectable style={s.bizTitle}>{m.item || "Quote"}</Text>
        {m.terms ? <Text style={s.bizMeta}>{m.terms}</Text> : null}
        <View style={s.bizFoot}>
          <Text style={s.bizMeta}>Lead {m.lead || "—"}</Text>
          <Text selectable style={s.bizPrice}>{m.total || "—"}</Text>
        </View>
      </View>
    );
  }

  if (m.kind === "product") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Package size={14} color={colors.market} strokeWidth={2} />
          <Text style={[s.bizKicker, { color: colors.market }]}>Product</Text>
        </View>
        <Text selectable style={s.bizTitle}>{m.title}</Text>
        <Text selectable style={s.bizPrice}>{m.price}</Text>
      </View>
    );
  }

  if (m.kind === "meeting") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Calendar size={14} color={colors.events} strokeWidth={2} />
          <Text style={[s.bizKicker, { color: colors.events }]}>Meeting</Text>
        </View>
        <Text selectable style={s.bizTitle}>{m.title}</Text>
        <Text style={s.bizMeta}>
          {[m.when, m.mode].filter(Boolean).join(" · ")}
        </Text>
      </View>
    );
  }

  if (m.kind === "invoice") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Receipt size={14} color={colors.blue} strokeWidth={2} />
          <Text style={s.bizKicker}>Invoice {m.ref}</Text>
        </View>
        <Text selectable style={s.bizTitle}>{m.item || "Invoice"}</Text>
        <Text selectable style={s.bizPrice}>{m.total}</Text>
      </View>
    );
  }

  if (m.kind === "card") {
    // Also inert before. A shared card is an introduction, so it should lead to the
    // person — falls back to doing nothing visible only when the sender is unknown.
    return (
      <Touchable
        style={[s.bizCard, mine && s.bizCardMine]}
        scaleTo={0.98}
        haptics="selection"
        accessibilityLabel={`Open ${m.name || "profile"}`}
        onPress={() => {
          if (!m.senderId) return;
          // selfId from `mine`: profilePath sends you to your own profile tab when the
          // two match, so tapping a card you sent does not open a public view of you.
          router.push(
            profilePath({ id: m.senderId, selfId: mine ? m.senderId : null }) as never,
          );
        }}
      >
        <View style={s.bizHead}>
          <User size={14} color={colors.blue} strokeWidth={2} />
          <Text style={s.bizKicker}>Business card</Text>
        </View>
        <Text style={s.bizTitle}>{m.name}</Text>
        <Text style={s.bizMeta}>
          {[m.role, m.company].filter(Boolean).join(" · ")}
        </Text>
        <View style={s.bizAction}>
          <User size={13} color={colors.blue} strokeWidth={2} />
          <Text style={s.bizActionText}>View profile</Text>
        </View>
      </Touchable>
    );
  }

  /**
   * Photo bubble.
   *
   * The box is reserved from the stored intrinsic size before the image loads, so
   * the thread does not jump as pictures arrive — the same reflow-on-load problem
   * that made this screen feel unstable. Falls back to 4:5 when the sender was an
   * older client that did not record dimensions.
   */
  if (m.kind === "image" && m.mediaUrl) {
    const ratio =
      m.mediaWidth && m.mediaHeight ? m.mediaWidth / m.mediaHeight : 4 / 5;
    // Clamped so a panorama stays readable and a tall shot cannot fill the screen.
    const shown = Math.min(Math.max(ratio, 0.6), 1.9);
    return (
      <Touchable
        style={[s.mediaBubble, mine && s.mediaBubbleMine]}
        scaleTo={0.98}
        accessibilityLabel="Open photo"
        onPress={onPress}
      >
        <Image
          source={{ uri: m.mediaUrl }}
          style={{ width: "100%", aspectRatio: shown }}
          contentFit="cover"
          transition={140}
          accessibilityLabel={m.fileName || "Photo"}
        />
        {m.text ? <Text style={s.mediaCaption}>{m.text}</Text> : null}
      </Touchable>
    );
  }

  if (m.kind === "file" && m.mediaUrl) {
    return (
      <Touchable
        style={[s.fileBubble, mine && s.fileBubbleMine]}
        scaleTo={0.97}
        accessibilityLabel={`Open ${m.fileName || "file"}`}
        onPress={onPress}
      >
        <View style={s.fileIcon}>
          <FileText size={20} color={colors.blue} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.fileName} numberOfLines={1}>
            {m.fileName || "File"}
          </Text>
          <Text style={s.fileMeta}>
            {[fileSizeLabel(m.fileSize), m.time].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Download size={18} color={colors.muted} strokeWidth={2} />
      </Touchable>
    );
  }
  if (m.kind === "location") {
    // Was a plain View with no handler — a shared location you could read but not
    // act on, which is the only thing anyone wants to do with one.
    const query = [m.place, m.city].filter(Boolean).join(", ");
    return (
      <Touchable
        style={[s.bizCard, mine && s.bizCardMine]}
        scaleTo={0.98}
        haptics="selection"
        accessibilityLabel={`Open ${query || "location"} in maps`}
        onPress={() => {
          if (!query) return;
          // geo: is handled by whichever maps app the user actually has; the https
          // form is the fallback for devices with no geo: handler.
          const q = encodeURIComponent(query);
          void Linking.openURL(`geo:0,0?q=${q}`).catch(() =>
            Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`),
          );
        }}
      >
        <View style={s.bizHead}>
          <MapPin size={14} color={colors.danger} strokeWidth={2} />
          <Text style={s.bizKicker}>Location</Text>
        </View>
        <Text style={s.bizTitle}>{m.place}</Text>
        {m.city ? <Text style={s.bizMeta}>{m.city}</Text> : null}
        <View style={s.bizAction}>
          <Navigation size={13} color={colors.blue} strokeWidth={2} />
          <Text style={s.bizActionText}>Open in maps</Text>
        </View>
      </Touchable>
    );
  }

  const corner = {
    borderTopLeftRadius: !mine && groupTop ? 8 : 20,
    borderBottomLeftRadius: mine ? 20 : groupBottom ? 8 : 6,
    borderTopRightRadius: mine && groupTop ? 8 : 20,
    borderBottomRightRadius: !mine ? 20 : groupBottom ? 8 : 6,
    borderCurve: "continuous" as const,
  };
  const isVoice = !!m.audioUrl;
  // Voice notes always show the meta row so duration + clock stay legible.
  const showMeta = isVoice || !groupBottom || m.status === "failed";
  const isFailed = m.status === "failed";
  // Emoji-only bubbles get a larger glyph size (iMessage style).
  const emojiOnly =
    !isVoice &&
    !!m.text &&
    m.text.length <= 8 &&
    /^[\p{Emoji}\p{Emoji_Presentation}\s]+$/u.test(m.text);

  const content = (
    <Animated.View style={pressAnim}>
      <Pressable
        onLongPress={onLongPress}
        onPress={onPress}
        delayLongPress={280}
        onPressIn={() => {
          pressed.value = withSpring(0.97, { damping: 24, stiffness: 380 });
        }}
        onPressOut={() => {
          pressed.value = withSpring(1, { damping: 24, stiffness: 380 });
        }}
        style={[
          s.bubble,
          { maxWidth: bubbleMax },
          mine ? s.bubbleMine : s.bubbleThem,
          mine ? s.bubbleMineElev : s.bubbleThemElev,
          isVoice && s.bubbleVoice,
          emojiOnly && s.bubbleEmojiOnly,
          corner,
          m.status === "failed" && s.bubbleFailed,
        ]}
      >
        {isVoice ? (
          <VoiceNote
            url={m.audioUrl!}
            durationSec={m.durationSec}
            mine={mine}
          />
        ) : m.markdown ? (
          /* Agent replies arrive as Markdown — bold contrast lines, numbered
             steps. Rendered plain they land full of asterisks and hashes. */
          <AiMarkdown text={m.text || ""} />
        ) : (
          <Text
            selectable
            style={[
              s.bubbleText,
              mine && s.bubbleTextMine,
              emojiOnly && s.bubbleTextEmoji,
            ]}
          >
            {m.text || "Message"}
          </Text>
        )}
        {showMeta ? (
          <View style={[s.bubbleMeta, isVoice && s.bubbleMetaVoice]}>
            {isFailed && mine && onRetry ? (
              <Touchable onPress={onRetry} hitSlop={12} scaleTo={0.94} haptics="medium" accessibilityLabel="Retry sending" style={s.retryRow}>
                <RotateCw size={12} color={colors.white as string} strokeWidth={2} />
                <Text style={s.retryText}>Failed · Tap to retry</Text>
              </Touchable>
            ) : (
              <>
                <Text
                  style={[
                    s.bubbleTime,
                    mine && !emojiOnly && s.bubbleTimeMine,
                    emojiOnly && s.bubbleTimeEmoji,
                  ]}
                >
                  {m.time}
                </Text>
                <MessageTicks
                  status={m.status}
                  mine={mine}
                  onBubble={mine && !emojiOnly}
                />
              </>
            )}
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );

  const entering = animateIn
    ? mine
      ? FadeInDown.springify().damping(22).stiffness(300)
      : FadeInUp.springify().damping(22).stiffness(300)
    : undefined;

  return (
    <Animated.View
      entering={entering}
      style={[
        s.bubbleRow,
        mine && s.bubbleRowMine,
        groupBottom ? s.bubbleRowGrouped : null,
        isSelected && s.bubbleRowSelected,
      ]}
    >
      {senderName && !mine ? (
        <View>
          <Text
            style={s.senderName}
            numberOfLines={1}
            onPress={onSenderPress}
            suppressHighlighting={!onSenderPress}
          >
            {senderName}
          </Text>
          {content}
        </View>
      ) : (
        content
      )}
    </Animated.View>
  );
}
