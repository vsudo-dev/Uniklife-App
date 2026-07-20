/**
 * Chat thread — web ChatThread + ChatHeader + ChatComposer density.
 * Realtime inserts, mine/theirs bubbles, rich card kinds, modern composer.
 */
import { useCallback, useEffect, useRef, useState } from "react";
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

      {/* Composer */}
      <View
        style={[
          s.composer,
          {
            paddingBottom: Math.max(insets.bottom, 10),
            borderTopColor: colors.border,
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
            <View style={s.recDot} />
            <Text style={s.recLabel}>
              Recording {Math.floor(recSecs / 60)}:
              {String(recSecs % 60).padStart(2, "0")}
            </Text>
            <Pressable onPress={() => void toggleRecord()} style={s.recStop}>
              <Ionicons name="stop" size={16} color="#fff" />
              <Text style={s.recStopText}>Send</Text>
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
                placeholder="Write a message…"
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
              >
                <Ionicons name="mic" size={20} color={colors.blue} />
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
                  <Ionicons name="arrow-up" color="#fff" size={20} />
                )}
              </Pressable>
            )}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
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
          <View style={s.voiceRow}>
            <Ionicons
              name="mic"
              size={16}
              color={mine ? "#fff" : colors.blue}
            />
            <Text style={[s.bubbleText, mine && s.bubbleTextMine]}>
              Voice ·{" "}
              {m.durationSec
                ? `${Math.floor(m.durationSec / 60)}:${String(m.durationSec % 60).padStart(2, "0")}`
                : "note"}
            </Text>
          </View>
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
    borderBottomColor: c.border,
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
    gap: 6,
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
    marginBottom: 4,
  },
  bubbleRowMine: {
    justifyContent: "flex-end" as const,
  },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderRadius: 18,
  },
  bubbleThem: {
    backgroundColor: c.card,
    borderBottomLeftRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  bubbleMine: {
    backgroundColor: c.blue,
    borderBottomRightRadius: 6,
  },
  bubbleFailed: {
    opacity: 0.75,
    borderWidth: 1,
    borderColor: c.danger,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "500" as const,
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
    marginTop: 4,
  },
  bubbleTime: {
    fontSize: 10.5,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  bubbleTimeMine: {
    color: "rgba(255,255,255,0.72)",
  },

  aiCard: {
    alignSelf: "center" as const,
    maxWidth: "90%",
    marginVertical: 8,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.softPurple,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.ai + "33",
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
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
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
    gap: 6,
  },
  composerRow: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 8,
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 2,
  },
  inputWrap: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 18,
    backgroundColor: c.inputBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 10 : 6,
    justifyContent: "center" as const,
  },
  input: {
    fontSize: 15,
    fontWeight: "500" as const,
    color: c.text,
    maxHeight: 100,
    padding: 0,
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 2,
  },
  sendOff: { opacity: 0.4 },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 2,
  },
  emojiPanel: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 4,
    padding: 8,
    borderRadius: 14,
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
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: c.softRed,
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.danger,
  },
  recLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.danger,
  },
  recStop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: c.danger,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  recStopText: {
    color: "#fff",
    fontWeight: "800" as const,
    fontSize: 12,
  },
  voiceRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
}));
