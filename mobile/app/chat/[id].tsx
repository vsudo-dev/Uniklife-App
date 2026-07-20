/**
 * Chat thread — web ChatThread + ChatHeader + ChatComposer density.
 * Realtime inserts, mine/theirs bubbles, rich card kinds, modern composer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Audio } from "expo-av";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import {
  applyReadReceipts,
  getPeerLastReadAt,
  loadConversationPeer,
  loadMessages,
  mapDbMessage,
  markConversationRead,
  sendTextMessage,
  uploadChatAudioUri,
  type ChatMsg,
  type ChatPeer,
} from "@/lib/chat";
import { profilePath } from "@/lib/profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { supabase } from "@/lib/supabase";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";

const EMOJIS = [
  "😀", "😁", "😂", "😍", "🥰", "😎", "👍", "🙏", "🔥", "✨",
  "💯", "🎉", "❤️", "💙", "🤝", "✅", "📦", "💼", "📈", "🚀",
];

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const listRef = useRef<FlatList<ChatMsg>>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);

  const [peer, setPeer] = useState<ChatPeer | null>(null);
  const [items, setItems] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [peerLastRead, setPeerLastRead] = useState<string | null>(null);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    if (!id || id === "welcome" || !myId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [msgs, p, peerRead] = await Promise.all([
      loadMessages(id, myId),
      loadConversationPeer(id, myId),
      getPeerLastReadAt(id),
    ]);
    setPeerLastRead(peerRead);
    setItems(applyReadReceipts(msgs.messages, peerRead));
    setPeer(p);
    setLoading(false);
    void markConversationRead(id);
  }, [id, myId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !id || id === "welcome" || !myId) return;

    const channel = client
      .channel(`chat-${id}-${Date.now()}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const mapped = mapDbMessage(row, myId);
          setItems((prev) => {
            if (prev.some((m) => m.id === mapped.id)) return prev;
            // Drop matching optimistic bubble (prevents double attachments/text)
            const cleaned = prev.filter((m) => {
              if (m.status !== "sending" || m.from !== "me") return true;
              if (m.kind !== mapped.kind) return true;
              if (m.kind === "text") {
                if (m.audioUrl || mapped.audioUrl)
                  return m.audioUrl !== mapped.audioUrl;
                return m.text !== mapped.text;
              }
              return true;
            });
            return applyReadReceipts([...cleaned, mapped], peerLastRead);
          });
          requestAnimationFrame(() =>
            listRef.current?.scrollToEnd({ animated: true }),
          );
          if (mapped.from === "them") void markConversationRead(id);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversation_participants",
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (String(row.user_id) === myId) return;
          const at = row.last_read_at ? String(row.last_read_at) : null;
          setPeerLastRead(at);
          setItems((prev) => applyReadReceipts(prev, at));
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [id, myId, peerLastRead]);

  async function send(
    draftText?: string,
    audio?: { url: string; durationSec: number },
  ) {
    const draft = (draftText ?? text).trim();
    if ((!draft && !audio) || !id || sending) return;
    if (!audio) setText("");
    setEmojiOpen(false);
    setSending(true);

    const optimistic: ChatMsg = {
      id: `local_${Date.now()}`,
      from: "me",
      kind: "text",
      text: draft || "Voice message",
      time: "now",
      status: "sending",
      createdAt: new Date().toISOString(),
      audioUrl: audio?.url,
      durationSec: audio?.durationSec,
    };
    setItems((prev) => [...prev, optimistic]);
    requestAnimationFrame(() =>
      listRef.current?.scrollToEnd({ animated: true }),
    );

    const res = await sendTextMessage(id, draft || "Voice message", {
      audioUrl: audio?.url,
      durationSec: audio?.durationSec,
    });
    setSending(false);
    if (res.error || !res.message) {
      setItems((prev) =>
        prev.map((m) =>
          m.id === optimistic.id ? { ...m, status: "failed" } : m,
        ),
      );
      toastError("Could not send", res.error);
      return;
    }
    setItems((prev) => {
      const without = prev.filter(
        (m) => m.id !== optimistic.id && m.id !== res.message!.id,
      );
      return applyReadReceipts([...without, res.message!], peerLastRead);
    });
  }

  async function toggleRecord() {
    if (recording) {
      try {
        if (recTimer.current) clearInterval(recTimer.current);
        recTimer.current = null;
        const rec = recordingRef.current;
        setRecording(false);
        if (!rec) return;
        await rec.stopAndUnloadAsync();
        const uri = rec.getURI();
        recordingRef.current = null;
        const secs = recSecs;
        setRecSecs(0);
        if (!uri || secs < 1) {
          toastInfo("Recording too short");
          return;
        }
        if (!myId) {
          toastWarn("Sign in", "Sign in to send voice notes");
          return;
        }
        setSending(true);
        const up = await uploadChatAudioUri(uri, myId, "audio/m4a");
        setSending(false);
        if (up.error || !up.url) {
          toastError("Upload failed", up.error);
          return;
        }
        await send("Voice message", { url: up.url, durationSec: secs });
      } catch {
        setRecording(false);
        setSending(false);
        toastError("Could not finish recording");
      }
      return;
    }
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        toastWarn("Microphone needed", "Allow mic access for voice notes");
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
      );
      recordingRef.current = rec;
      setRecording(true);
      setRecSecs(0);
      recTimer.current = setInterval(() => setRecSecs((n) => n + 1), 1000);
    } catch {
      toastError("Could not start recording");
    }
  }

  const title = peer?.name || "Conversation";

  return (
    <KeyboardAvoidingView
      style={s.page}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
    >
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={[s.header, { paddingTop: Math.max(insets.top, 8) }]}>
        <Pressable onPress={() => router.back()} style={s.headerBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>

        <Pressable
          style={s.identity}
          onPress={() => {
            if (!peer?.id) return;
            router.push(
              profilePath({
                id: peer.id,
                handle: undefined,
                selfId: myId,
              }) as never,
            );
          }}
        >
          <Avatar name={title} uri={peer?.avatarUrl} size={38} />
          <View style={s.identityMeta}>
            <View style={s.nameRow}>
              <Text style={s.headerName} numberOfLines={1}>
                {title}
              </Text>
              {peer?.verified ? (
                <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
              ) : null}
            </View>
            <Text style={s.headerSub} numberOfLines={1}>
              {[peer?.role, peer?.company].filter(Boolean).join(" · ") ||
                "Unikbiz chat"}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={s.headerBtn}
          onPress={() => {
            if (!peer?.id) return;
            router.push(
              profilePath({
                id: peer.id,
                handle: undefined,
                selfId: myId,
              }) as never,
            );
          }}
          hitSlop={8}
        >
          <Ionicons name="information-circle-outline" size={22} color={colors.muted} />
        </Pressable>
      </View>

      {/* Messages */}
      {loading ? (
        <View style={s.loading}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={items}
          keyExtractor={(m) => m.id}
          contentContainerStyle={[
            s.thread,
            items.length === 0 && s.threadEmpty,
          ]}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: false })
          }
          ListEmptyComponent={
            <View style={s.emptyThread}>
              <View style={s.emptyOrb}>
                <Ionicons name="chatbubble-ellipses-outline" size={28} color={colors.blue} />
              </View>
              <Text style={s.emptyTitle}>Say hello</Text>
              <Text style={s.emptySub}>
                Share a quote, product note, or meeting invite to get started.
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const prev = items[index - 1];
            const showDay =
              !prev ||
              (item.createdAt &&
                prev.createdAt &&
                item.createdAt.slice(0, 10) !== prev.createdAt.slice(0, 10));
            return (
              <View>
                {showDay && item.createdAt ? (
                  <View style={s.dayPillWrap}>
                    <Text style={s.dayPill}>
                      {new Date(item.createdAt).toLocaleDateString([], {
                        month: "short",
                        day: "numeric",
                      })}
                    </Text>
                  </View>
                ) : null}
                <Bubble m={item} />
              </View>
            );
          }}
        />
      )}

      {/* Composer — soft pill field, mic↔send, recording strip */}
      <View
        style={[
          s.composer,
          {
            paddingBottom: Math.max(insets.bottom, 10),
            backgroundColor: isDark ? colors.surface : colors.card,
          },
        ]}
      >
        {emojiOpen ? (
          <View style={s.emojiPanel}>
            {EMOJIS.map((em) => (
              <Pressable
                key={em}
                onPress={() => {
                  setText((t) => t + em);
                  setEmojiOpen(false);
                }}
                style={s.emojiBtn}
              >
                <Text style={s.emojiText}>{em}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {recording ? (
          <View style={s.recBar}>
            <Pressable
              onPress={() => {
                // Cancel: stop without upload
                void (async () => {
                  try {
                    if (recTimer.current) clearInterval(recTimer.current);
                    recTimer.current = null;
                    const rec = recordingRef.current;
                    setRecording(false);
                    setRecSecs(0);
                    if (rec) {
                      await rec.stopAndUnloadAsync();
                      recordingRef.current = null;
                    }
                  } catch {
                    setRecording(false);
                  }
                })();
              }}
              style={s.recCancel}
              hitSlop={6}
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
            <View style={s.recDot} />
            <View style={s.recWave}>
              {Array.from({ length: 14 }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    s.recWaveBar,
                    {
                      height: 6 + ((i * 5 + recSecs) % 7) * 2,
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={s.recLabel}>
              {Math.floor(recSecs / 60)}:
              {String(recSecs % 60).padStart(2, "0")}
            </Text>
            <Pressable onPress={() => void toggleRecord()} style={s.recSend}>
              <Ionicons name="send" size={16} color="#fff" />
            </Pressable>
          </View>
        ) : (
          <View style={s.composerRow}>
            <Pressable
              style={s.attachBtn}
              hitSlop={6}
              onPress={() => setEmojiOpen((v) => !v)}
            >
              <Ionicons
                name={emojiOpen ? "close" : "happy-outline"}
                size={22}
                color={emojiOpen ? colors.blue : colors.muted}
              />
            </Pressable>
            <View style={s.inputWrap}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Message"
                placeholderTextColor={colors.muted3}
                style={s.input}
                multiline
                maxLength={4000}
              />
            </View>
            {!text.trim() ? (
              <Pressable
                onPress={() => void toggleRecord()}
                disabled={sending}
                style={s.micBtn}
                hitSlop={4}
              >
                <Ionicons name="mic" size={22} color={colors.muted} />
              </Pressable>
            ) : (
              <Pressable
                onPress={() => void send()}
                disabled={!text.trim() || sending}
                style={[s.send, (!text.trim() || sending) && s.sendOff]}
              >
                {sending ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Ionicons name="send" color="#fff" size={18} />
                )}
              </Pressable>
            )}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Deterministic waveform heights from URL seed. */
function voiceBars(src: string, count = 22): number[] {
  let h = 0;
  for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const t = i / (count - 1);
    const envelope = 0.55 + 0.45 * Math.sin(t * Math.PI);
    const noise = 0.35 + ((h % 100) / 100) * 0.65;
    out.push(Math.min(1, Math.max(0.28, envelope * noise)));
  }
  return out;
}

function fmtSec(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function VoiceNote({
  url,
  durationSec,
  mine,
}: {
  url: string;
  durationSec?: number;
  mine: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const soundRef = useRef<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const bars = useMemo(() => voiceBars(url), [url]);

  useEffect(() => {
    return () => {
      void soundRef.current?.unloadAsync();
      soundRef.current = null;
    };
  }, [url]);

  async function toggle() {
    try {
      if (!soundRef.current) {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
        });
        const { sound } = await Audio.Sound.createAsync(
          { uri: url },
          { shouldPlay: true },
          (status) => {
            if (!status.isLoaded) return;
            if (status.didJustFinish) {
              setPlaying(false);
              setProgress(0);
              void soundRef.current?.setPositionAsync(0);
              return;
            }
            const dur = status.durationMillis || (durationSec || 1) * 1000;
            setProgress(Math.min(1, (status.positionMillis || 0) / dur));
            setPlaying(status.isPlaying);
          },
        );
        soundRef.current = sound;
        setPlaying(true);
        return;
      }
      const st = await soundRef.current.getStatusAsync();
      if (!st.isLoaded) return;
      if (st.isPlaying) {
        await soundRef.current.pauseAsync();
        setPlaying(false);
      } else {
        if ((st.positionMillis || 0) >= (st.durationMillis || 1) - 40) {
          await soundRef.current.setPositionAsync(0);
        }
        await soundRef.current.playAsync();
        setPlaying(true);
      }
    } catch {
      setPlaying(false);
    }
  }

  const display = playing || progress > 0
    ? fmtSec((durationSec || 0) * progress)
    : fmtSec(durationSec || 0);

  return (
    <View style={s.voiceRow}>
      <Pressable
        onPress={() => void toggle()}
        style={[s.voicePlay, mine ? s.voicePlayMine : s.voicePlayThem]}
        hitSlop={4}
      >
        <Ionicons
          name={playing ? "pause" : "play"}
          size={16}
          color={mine ? "#fff" : "#fff"}
          style={!playing ? { marginLeft: 2 } : undefined}
        />
      </Pressable>
      <View style={s.voiceWaveCol}>
        <View style={s.voiceWave}>
          {bars.map((h, i) => {
            const filled = i / bars.length <= progress;
            return (
              <View
                key={i}
                style={[
                  s.voiceBar,
                  {
                    height: Math.max(3, Math.round(h * 22)),
                    backgroundColor: mine
                      ? filled
                        ? "rgba(255,255,255,0.95)"
                        : "rgba(255,255,255,0.32)"
                      : filled
                        ? colors.blue
                        : colors.borderStrong,
                  },
                ]}
              />
            );
          })}
        </View>
        <Text style={[s.voiceDur, mine && s.voiceDurMine]}>{display}</Text>
      </View>
    </View>
  );
}

function Bubble({ m }: { m: ChatMsg }) {
  const { colors } = useTheme();
  const s = useStyles();
  const mine = m.from === "me";

  if (m.kind === "ai") {
    return (
      <View style={s.aiCard}>
        <View style={s.aiHead}>
          <Ionicons name="sparkles" size={12} color={colors.ai} />
          <Text style={s.aiLabel}>Unik AI</Text>
        </View>
        <Text style={s.aiText}>{m.text}</Text>
      </View>
    );
  }

  if (m.kind === "quote") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Ionicons name="document-text-outline" size={14} color={colors.orange} />
          <Text style={s.bizKicker}>Quotation {m.ref}</Text>
        </View>
        <Text style={s.bizTitle}>{m.item || "Quote"}</Text>
        {m.terms ? <Text style={s.bizMeta}>{m.terms}</Text> : null}
        <View style={s.bizFoot}>
          <Text style={s.bizMeta}>Lead {m.lead || "—"}</Text>
          <Text style={s.bizPrice}>{m.total || "—"}</Text>
        </View>
      </View>
    );
  }

  if (m.kind === "product") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Ionicons name="cube-outline" size={14} color={colors.market} />
          <Text style={[s.bizKicker, { color: colors.market }]}>Product</Text>
        </View>
        <Text style={s.bizTitle}>{m.title}</Text>
        <Text style={s.bizPrice}>{m.price}</Text>
      </View>
    );
  }

  if (m.kind === "meeting") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Ionicons name="calendar-outline" size={14} color={colors.events} />
          <Text style={[s.bizKicker, { color: colors.events }]}>Meeting</Text>
        </View>
        <Text style={s.bizTitle}>{m.title}</Text>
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
          <Ionicons name="receipt-outline" size={14} color={colors.blue} />
          <Text style={s.bizKicker}>Invoice {m.ref}</Text>
        </View>
        <Text style={s.bizTitle}>{m.item || "Invoice"}</Text>
        <Text style={s.bizPrice}>{m.total}</Text>
      </View>
    );
  }

  if (m.kind === "card") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Ionicons name="person-outline" size={14} color={colors.blue} />
          <Text style={s.bizKicker}>Business card</Text>
        </View>
        <Text style={s.bizTitle}>{m.name}</Text>
        <Text style={s.bizMeta}>
          {[m.role, m.company].filter(Boolean).join(" · ")}
        </Text>
      </View>
    );
  }

  if (m.kind === "location") {
    return (
      <View style={[s.bizCard, mine && s.bizCardMine]}>
        <View style={s.bizHead}>
          <Ionicons name="location-outline" size={14} color={colors.danger} />
          <Text style={s.bizKicker}>Location</Text>
        </View>
        <Text style={s.bizTitle}>{m.place}</Text>
        {m.city ? <Text style={s.bizMeta}>{m.city}</Text> : null}
      </View>
    );
  }

  const tickColor =
    m.status === "failed"
      ? colors.danger
      : m.status === "read"
        ? "#7DD3FC"
        : "rgba(255,255,255,0.75)";
  const tickName =
    m.status === "sending"
      ? "time-outline"
      : m.status === "failed"
        ? "alert-circle"
        : m.status === "sent" || m.status === "delivered" || m.status === "read"
          ? "checkmark-done"
          : "checkmark";

  return (
    <View style={[s.bubbleRow, mine && s.bubbleRowMine]}>
      <View
        style={[
          s.bubble,
          mine ? s.bubbleMine : s.bubbleThem,
          m.status === "failed" && s.bubbleFailed,
        ]}
      >
        {m.audioUrl ? (
          <VoiceNote
            url={m.audioUrl}
            durationSec={m.durationSec}
            mine={mine}
          />
        ) : (
          <Text style={[s.bubbleText, mine && s.bubbleTextMine]}>
            {m.text || "Message"}
          </Text>
        )}
        <View style={s.bubbleMeta}>
          <Text style={[s.bubbleTime, mine && s.bubbleTimeMine]}>{m.time}</Text>
          {mine ? (
            <Ionicons name={tickName} size={13} color={tickColor} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },

  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 6,
    paddingBottom: 10,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border + "88",
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  identity: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minWidth: 0,
  },
  identityMeta: { flex: 1, minWidth: 0 },
  nameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  headerName: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  headerSub: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },

  loading: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  thread: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 4,
    flexGrow: 1,
  },
  threadEmpty: {
    justifyContent: "center" as const,
  },
  emptyThread: {
    alignItems: "center" as const,
    paddingVertical: 48,
    gap: 8,
  },
  emptyOrb: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptySub: {
    fontSize: 13,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    maxWidth: 240,
    lineHeight: 18,
  },

  dayPillWrap: {
    alignItems: "center" as const,
    marginVertical: 10,
  },
  dayPill: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
    backgroundColor: c.card2,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden" as const,
  },

  bubbleRow: {
    flexDirection: "row" as const,
    justifyContent: "flex-start" as const,
    marginBottom: 3,
  },
  bubbleRowMine: {
    justifyContent: "flex-end" as const,
  },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 7,
  },
  /** Soft fill only — no hairline border chrome */
  bubbleThem: {
    backgroundColor: c.card2,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    borderBottomLeftRadius: 5,
  },
  bubbleMine: {
    backgroundColor: c.blue,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 5,
  },
  bubbleFailed: {
    opacity: 0.75,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "400" as const,
    letterSpacing: -0.15,
    color: c.text,
  },
  bubbleTextMine: {
    color: "#fff",
  },
  bubbleMeta: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "flex-end" as const,
    gap: 4,
    marginTop: 3,
  },
  bubbleTime: {
    fontSize: 10.5,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  bubbleTimeMine: {
    color: "rgba(255,255,255,0.65)",
  },

  aiCard: {
    alignSelf: "center" as const,
    maxWidth: "90%",
    marginVertical: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.softPurple,
  },
  aiHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  aiLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.ai,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
  },
  aiText: {
    marginTop: 8,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "500" as const,
    color: c.text,
  },

  bizCard: {
    maxWidth: "86%",
    alignSelf: "flex-start" as const,
    marginBottom: 6,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.card2,
    borderBottomLeftRadius: 6,
  },
  bizCardMine: {
    alignSelf: "flex-end" as const,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 6,
  },
  bizHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  bizKicker: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.orange,
    letterSpacing: 0.3,
    textTransform: "uppercase" as const,
  },
  bizTitle: {
    marginTop: 8,
    fontSize: 14.5,
    fontWeight: "800" as const,
    color: c.text,
  },
  bizMeta: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  bizFoot: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "baseline" as const,
  },
  bizPrice: {
    fontSize: 14,
    fontWeight: "900" as const,
    color: c.text,
  },

  composer: {
    paddingHorizontal: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border + "66",
    gap: 6,
  },
  composerRow: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 6,
  },
  attachBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 3,
  },
  /** Borderless soft pill — no double-ring field */
  inputWrap: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 22,
    backgroundColor: c.inputBg,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 9 : 6,
    justifyContent: "center" as const,
  },
  input: {
    fontSize: 15.5,
    fontWeight: "400" as const,
    letterSpacing: -0.15,
    color: c.text,
    maxHeight: 100,
    padding: 0,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 1,
  },
  sendOff: { opacity: 0.35 },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 1,
  },
  emojiPanel: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 4,
    padding: 8,
    borderRadius: 16,
    backgroundColor: c.card2,
  },
  emojiBtn: {
    width: 34,
    height: 34,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emojiText: { fontSize: 20 },
  recBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 22,
    backgroundColor: c.softRed,
    minHeight: 48,
  },
  recCancel: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  recDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.danger,
  },
  recWave: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 2.5,
    height: 22,
  },
  recWaveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: c.danger + "CC",
  },
  recLabel: {
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.danger,
    fontVariant: ["tabular-nums"] as const,
    minWidth: 36,
    textAlign: "right" as const,
  },
  recSend: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  voiceRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minWidth: 168,
    maxWidth: 240,
  },
  voicePlay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  voicePlayMine: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  voicePlayThem: {
    backgroundColor: c.blue,
  },
  voiceWaveCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  voiceWave: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 2,
    height: 22,
  },
  voiceBar: {
    width: 2.5,
    borderRadius: 2,
  },
  voiceDur: {
    fontSize: 10,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as const,
  },
  voiceDurMine: {
    color: "rgba(255,255,255,0.68)",
  },
}));
