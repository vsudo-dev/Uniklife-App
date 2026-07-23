/**
 * Chat thread — web ChatThread + ChatHeader + ChatComposer density.
 * Realtime inserts + deletes, grouped mine/theirs bubbles, rich card kinds,
 * voice notes with playback speed, swipe-to-delete (tombstone “This message
 * was deleted”), long-press copy, modern composer.
 * Styled per the expo-native-ui skill: continuous corners, boxShadow, haptics,
 * selectable text, tabular-nums, entering/exiting animations.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Swipeable } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Avatar } from "@/components/avatar";
import { GlassSurface } from "@/components/glass-surface";
import {
  applyReadReceipts,
  deleteMessageRemote,
  getPeerLastReadAt,
  loadConversationPeer,
  loadMessages,
  mapDbMessage,
  markConversationRead,
  refreshConversationPreview,
  sendChatKind,
  sendTextMessage,
  uploadChatAudioUri,
  type ChatKind,
  type ChatMsg,
  type ChatPeer,
} from "@/lib/chat";
import { haptic } from "@/lib/haptics";
import {
  fetchMyProducts,
  fetchMyProfile,
  fetchProfileBusinesses,
  profilePath,
} from "@/lib/profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { supabase } from "@/lib/supabase";
import { confirm, toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";

const EMOJIS = [
  "😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😎", "🤝", "👍",
  "🙏", "👏", "💪", "🔥", "✨", "💯", "🎉", "❤️", "💙", "🚀",
  "✅", "❌", "📦", "💼", "📈", "💰", "🧾", "🏭", "🚚", "⏰",
  "📞", "📍", "🤔", "😅", "🙌", "🫡", "🤞", "😄", "☕", "🌟",
];

/** Two messages join a visual group when same sender within 5 minutes. */
function sameGroup(a?: ChatMsg, b?: ChatMsg): boolean {
  if (!a || !b) return false;
  if (a.deleted || b.deleted) return false;
  if (a.from !== b.from) return false;
  if (a.kind !== "text" || b.kind !== "text") return false;
  if (!a.createdAt || !b.createdAt) return false;
  return Math.abs(+new Date(a.createdAt) - +new Date(b.createdAt)) < 5 * 60 * 1000;
}

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const listRef = useRef<FlatList<ChatMsg>>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  // Live meter from the recorder itself (authoritative duration).
  const recState = useAudioRecorderState(recorder, 100);

  const [peer, setPeer] = useState<ChatPeer | null>(null);
  const [items, setItems] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [peerLastRead, setPeerLastRead] = useState<string | null>(null);
  /** WhatsApp-style selection: long-press highlights, actions go to the top bar. */
  const [selected, setSelected] = useState<ChatMsg | null>(null);
  /**
   * Intent for the in-flight stop():
   * - 'send' → upload + post
   * - 'discard' → trash/cancel, never send
   * - null → idle
   */
  const stopIntent = useRef<"send" | "discard" | null>(null);
  const stopping = useRef(false);
  /** Bubbles mounted after initial load animate in; history doesn't. */
  const loadedAt = useRef<number>(Infinity);

  const recSecs = recording
    ? Math.floor((recState.durationMillis || 0) / 1000)
    : 0;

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
    loadedAt.current = Date.now();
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
          if (mapped.from === "them") {
            haptic("light");
            void markConversationRead(id);
          }
        },
      )
      .on(
        // Hard-delete (legacy / moderation purge).
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          const old = payload.old as Record<string, unknown>;
          const gone = String(old.id ?? "");
          if (gone) setItems((prev) => prev.filter((m) => m.id !== gone));
        },
      )
      .on(
        // Soft-delete → tombstone “This message was deleted”.
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const mapped = mapDbMessage(row, myId);
          if (!mapped.deleted) return;
          setItems((prev) =>
            prev.map((m) => (m.id === mapped.id ? mapped : m)),
          );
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
    haptic("light");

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

  /** Soft-delete for everyone — WhatsApp / Hangouts tombstone. */
  async function deleteForEveryone(m: ChatMsg) {
    setSelected(null);
    if (m.deleted) return;
    const ok = await confirm({
      title: "Delete message?",
      message:
        "This message will be deleted for everyone. They’ll see “This message was deleted”.",
      confirmLabel: "Delete",
      tone: "danger",
      icon: "trash-outline",
    });
    if (!ok) return;
    haptic("warning");
    const snapshot = m;
    // Optimistic local tombstone (or drop pure local bubbles).
    if (m.id.startsWith("local_")) {
      setItems((prev) => prev.filter((x) => x.id !== m.id));
      return;
    }
    setItems((prev) =>
      prev.map((x) =>
        x.id === m.id
          ? {
              id: x.id,
              from: x.from,
              kind: "text" as const,
              text: "",
              time: x.time,
              createdAt: x.createdAt,
              senderId: x.senderId,
              status: x.status,
              deleted: true,
            }
          : x,
      ),
    );
    const res = await deleteMessageRemote(m.id);
    if (!res.ok) {
      setItems((prev) => prev.map((x) => (x.id === m.id ? snapshot : x)));
      toastError("Could not delete", res.error);
      return;
    }
    // Keep the inbox preview in sync when the last message was the one deleted.
    if (id) void refreshConversationPreview(id);
    toastSuccess("Message deleted");
  }

  /** Re-send a failed bubble (text or voice) — WhatsApp "Tap to retry". */
  async function retry(m: ChatMsg) {
    if (m.status !== "failed") return;
    setItems((prev) => prev.filter((x) => x.id !== m.id));
    if (m.audioUrl) {
      await send(m.text, { url: m.audioUrl, durationSec: m.durationSec ?? 1 });
    } else {
      await send(m.text);
    }
  }

  async function copyMessage(m: ChatMsg) {
    setSelected(null);
    const value = m.kind === "text" ? m.text : "";
    if (!value) return;
    await Clipboard.setStringAsync(value);
    haptic("success");
    toastInfo("Copied");
  }

  async function finishRecording(intent: "send" | "discard") {
    // Trash always wins — even if send is already stopping/uploading.
    if (intent === "discard") {
      stopIntent.current = "discard";
    } else if (stopIntent.current !== "discard") {
      stopIntent.current = "send";
    }

    if (stopping.current) return;
    if (!recording) return;

    stopping.current = true;
    setRecording(false);
    haptic(intent === "send" ? "medium" : "light");

    try {
      // Snapshot duration before stop flushes status on some platforms.
      const preMs = recorder.getStatus().durationMillis || recState.durationMillis || 0;
      await recorder.stop();
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });

      // Cancel/trash must never upload.
      if (stopIntent.current !== "send") {
        return;
      }

      const postMs = recorder.getStatus().durationMillis || preMs;
      const durationSec = Math.max(1, Math.round(postMs / 1000));
      const uri = recorder.uri;

      if (!uri || postMs < 800) {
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
      // Trash can flip intent while we were uploading.
      if (stopIntent.current !== "send") {
        return;
      }
      if (up.error || !up.url) {
        toastError("Upload failed", up.error);
        return;
      }
      await send("Voice message", { url: up.url, durationSec });
    } catch {
      setRecording(false);
      setSending(false);
      if (stopIntent.current === "send") toastError("Could not finish recording");
    } finally {
      stopping.current = false;
      stopIntent.current = null;
    }
  }

  async function toggleRecord() {
    if (recording) {
      await finishRecording("send");
      return;
    }
    if (stopping.current || sending) return;
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        toastWarn("Microphone needed", "Allow mic access for voice notes");
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      stopIntent.current = null;
      recorder.record();
      haptic("medium");
      setRecording(true);
    } catch {
      toastError("Could not start recording");
    }
  }

  const title = peer?.name || "Conversation";

  return (
    <KeyboardAvoidingView
      style={s.page}
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={0}
    >
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header — morphs into a WhatsApp-style selection action bar */}
      <GlassSurface>
      {selected ? (
        <Animated.View
          entering={FadeIn.duration(140)}
          style={[s.header, { paddingTop: Math.max(insets.top, 8) }]}
        >
          <Pressable
            onPress={() => setSelected(null)}
            style={s.headerBtn}
            hitSlop={8}
            accessibilityLabel="Clear selection"
          >
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
          <Text style={s.selCount}>1 selected</Text>
          <View style={s.selActions}>
            {selected.kind === "text" && !!selected.text && !selected.audioUrl ? (
              <Pressable
                onPress={() => void copyMessage(selected)}
                style={s.headerBtn}
                hitSlop={8}
                accessibilityLabel="Copy message"
              >
                <Ionicons name="copy-outline" size={21} color={colors.text} />
              </Pressable>
            ) : null}
            {selected.from === "me" && !selected.deleted ? (
              <Pressable
                onPress={() => void deleteForEveryone(selected)}
                style={s.headerBtn}
                hitSlop={8}
                accessibilityLabel="Delete for everyone"
              >
                <Ionicons name="trash-outline" size={21} color={colors.danger} />
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : (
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
      )}
      </GlassSurface>

      {/* Messages */}
      {loading ? (
        <View style={s.loading}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : (
        <Animated.FlatList
          contentInsetAdjustmentBehavior="automatic"
          ref={listRef as never}
          data={items}
          keyExtractor={(m) => m.id}
          itemLayoutAnimation={LinearTransition.springify().damping(24).stiffness(280)}
          contentContainerStyle={[
            s.thread,
            { paddingTop: Math.max(insets.top, 8) + 58 },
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
            const next = items[index + 1];
            const showDay =
              !prev ||
              (item.createdAt &&
                prev.createdAt &&
                item.createdAt.slice(0, 10) !== prev.createdAt.slice(0, 10));
            const isNew =
              !!item.createdAt && +new Date(item.createdAt) > loadedAt.current;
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
                <Bubble
                  m={item}
                  groupTop={sameGroup(prev, item) && !showDay}
                  groupBottom={sameGroup(item, next)}
                  animateIn={isNew}
                  isSelected={selected?.id === item.id}
                  onLongPress={() => {
                    if (item.deleted) return;
                    haptic("medium");
                    setSelected(item);
                  }}
                  onPress={
                    selected
                      ? () => setSelected(selected.id === item.id ? null : item)
                      : undefined
                  }
                  onDelete={
                    item.from === "me" && !item.deleted
                      ? () => void deleteForEveryone(item)
                      : undefined
                  }
                  onRetry={
                    item.from === "me" && item.status === "failed"
                      ? () => void retry(item)
                      : undefined
                  }
                />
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
          <Animated.View entering={FadeInUp.duration(180)} exiting={FadeOut.duration(120)} style={s.emojiPanel}>
            {EMOJIS.map((em) => (
              <Pressable
                key={em}
                onPress={() => {
                  haptic("selection");
                  setText((t) => t + em);
                }}
                style={({ pressed }) => [s.emojiBtn, pressed && s.emojiBtnPressed]}
              >
                <Text style={s.emojiText}>{em}</Text>
              </Pressable>
            ))}
          </Animated.View>
        ) : null}
        {recording ? (
          <Animated.View entering={FadeInUp.duration(160)} style={s.recBar}>
            <Pressable
              onPress={() => void finishRecording("discard")}
              style={s.recCancel}
              hitSlop={6}
              accessibilityLabel="Delete recording"
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
            <PulsingDot />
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
          </Animated.View>
        ) : (
          <View style={s.composerRow}>
            <Pressable
              style={s.attachBtn}
              hitSlop={6}
              onPress={() => {
                haptic("selection");
                setEmojiOpen(false);
                setAttachOpen(true);
              }}
              accessibilityLabel="Share business content"
            >
              <Ionicons name="add-circle-outline" size={24} color={colors.muted} />
            </Pressable>
            <Pressable
              style={s.attachBtn}
              hitSlop={6}
              onPress={() => {
                haptic("selection");
                setEmojiOpen((v) => !v);
              }}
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
                accessibilityLabel="Record voice note"
              >
                <Ionicons name="mic" size={22} color={colors.blue} />
              </Pressable>
            ) : (
              <Animated.View entering={FadeIn.duration(120)}>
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
              </Animated.View>
            )}
          </View>
        )}
      </View>

      {attachOpen ? (
        <AttachSheet
          conversationId={id ?? ""}
          myId={myId}
          onClose={() => setAttachOpen(false)}
          onScrollEnd={() =>
            requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }))
          }
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

/* Attach menu — share business content into the chat (web AttachMenu parity). */
function AttachSheet({
  conversationId,
  myId,
  onClose,
  onScrollEnd,
}: {
  conversationId: string;
  myId: string | null;
  onClose: () => void;
  onScrollEnd: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState<{
    company: string;
    city: string;
    role: string;
    name: string;
    productTitle?: string;
    productPrice?: string;
    address?: string;
  } | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (!myId) {
        setCtx({ company: "My business", city: "", role: "", name: "You" });
        return;
      }
      const [biz, profile] = await Promise.all([
        fetchProfileBusinesses(myId),
        fetchMyProfile(myId),
      ]);
      const prods = await fetchMyProducts(
        myId,
        biz.map((x) => x.name).filter(Boolean),
      );
      if (!live) return;
      const b = biz[0];
      const p = prods[0];
      setCtx({
        company: b?.name || profile?.company || "My business",
        city: b?.city || profile?.city || "",
        role: profile?.role || "",
        name: profile?.name || "You",
        productTitle: p?.title,
        productPrice: p?.price,
        address: b?.city || "",
      });
    })();
    return () => {
      live = false;
    };
  }, [myId]);

  async function run(kind: ChatKind, body: Record<string, unknown>, needsProduct?: boolean) {
    if (busy) return;
    if (needsProduct && !ctx?.productTitle) {
      toastInfo("No products yet", "Add a product in your catalogue first.");
      return;
    }
    setBusy(true);
    haptic("selection");
    const res = await sendChatKind(conversationId, kind, body);
    setBusy(false);
    if (res.error) {
      toastError("Could not share", res.error);
      return;
    }
    onClose();
    onScrollEnd();
  }

  const c = ctx;
  const stamp = () => Date.now().toString().slice(-4);
  const items: {
    label: string;
    hint: string;
    icon: keyof typeof Ionicons.glyphMap;
    tint: string;
    onPress: () => void;
  }[] = [
    {
      label: "Product",
      hint: c?.productTitle ? "Share from your catalogue" : "Add products first",
      icon: "cube-outline",
      tint: colors.market,
      onPress: () =>
        run(
          "product",
          { title: c?.productTitle, price: c?.productPrice, seller: c?.company },
          true,
        ),
    },
    {
      label: "Quotation",
      hint: "Attach a formal quote",
      icon: "document-text-outline",
      tint: colors.market,
      onPress: () =>
        run("quote", {
          ref: `QT-${stamp()}`,
          item: c?.productTitle || "Catalogue item",
          terms: "As discussed",
          total: c?.productPrice || "TBD",
          lead: "—",
        }),
    },
    {
      label: "Invoice",
      hint: "Request payment",
      icon: "receipt-outline",
      tint: colors.blue,
      onPress: () =>
        run("invoice", {
          ref: `INV-${stamp()}`,
          item: c?.productTitle || "Services",
          total: c?.productPrice || "TBD",
          due: "Net 15 days",
        }),
    },
    {
      label: "Meeting",
      hint: "Propose a call",
      icon: "calendar-outline",
      tint: colors.events,
      onPress: () =>
        run("meeting", {
          title: "Intro & pricing call",
          when: "Tomorrow · 4:00 PM",
          mode: "Video call",
        }),
    },
    {
      label: "Business card",
      hint: "Share your details",
      icon: "person-outline",
      tint: colors.blue,
      onPress: () =>
        run("card", { name: c?.name, company: c?.company, role: c?.role }),
    },
    {
      label: "Location",
      hint: c?.city ? `${c.company} · ${c.city}` : "Share your location",
      icon: "location-outline",
      tint: colors.danger,
      onPress: () =>
        run("location", { place: c?.company || "My business", city: c?.city || "India" }),
    },
  ];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.attachScrim} onPress={onClose} />
      <View style={[s.attachSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.attachHandle} />
        <Text style={s.attachTitle}>Share into this chat</Text>
        <Text style={s.attachSub}>Turn the conversation into business</Text>
        <View style={s.attachGrid}>
          {items.map((it) => (
            <Pressable
              key={it.label}
              style={({ pressed }) => [s.attachItem, pressed && s.pressedItem]}
              onPress={it.onPress}
              disabled={busy}
            >
              <View style={[s.attachIcon, { backgroundColor: it.tint + "1A" }]}>
                <Ionicons name={it.icon} size={20} color={it.tint} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.attachLabel}>{it.label}</Text>
                <Text style={s.attachHint} numberOfLines={1}>
                  {it.hint}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

/** Soft pulsing record indicator. */
function PulsingDot() {
  const s = useStyles();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(0.25, { duration: 620, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [pulse]);
  const anim = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Animated.View style={[s.recDot, anim]} />;
}

/** Deterministic waveform heights from URL seed — denser bars for modern chrome. */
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
  const s = useStyles();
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
      haptic("selection");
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
    haptic("selection");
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
      <Pressable
        onPress={() => void toggle()}
        style={[
          s.voicePlay,
          mine ? s.voicePlayMine : s.voicePlayThem,
          !mine && {
            boxShadow: isDark
              ? "0 2px 8px rgba(59,130,246,0.35)"
              : "0 2px 10px rgba(29,78,216,0.28)",
          },
        ]}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause voice note" : "Play voice note"}
      >
        {buffering && !playing ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Ionicons
            name={playing ? "pause" : "play"}
            size={17}
            color="#fff"
            style={!playing ? { marginLeft: 2 } : undefined}
          />
        )}
      </Pressable>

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
                      3,
                      Math.round(h * 26 * (atHead ? 1.22 : 1)),
                    ),
                    backgroundColor: mine
                      ? filled
                        ? "rgba(255,255,255,0.98)"
                        : "rgba(255,255,255,0.28)"
                      : filled
                        ? colors.blue
                        : isDark
                          ? "rgba(255,255,255,0.18)"
                          : colors.borderStrong,
                    opacity: atHead ? 1 : filled ? 1 : 0.88,
                  },
                ]}
              />
            );
          })}
        </Pressable>

        <View style={s.voiceFoot}>
          <Text style={[s.voiceDur, mine && s.voiceDurMine]}>{display}</Text>
          {playing || speedIdx > 0 ? (
            <Pressable
              onPress={cycleSpeed}
              hitSlop={10}
              style={[s.speedChip, mine ? s.speedChipMine : s.speedChipThem]}
              accessibilityLabel={`Playback speed ${speedLabel}`}
            >
              <Text style={[s.speedText, mine && s.speedTextMine]}>
                {speedLabel}
              </Text>
            </Pressable>
          ) : (
            <Text style={[s.voiceHint, mine && s.voiceHintMine]}>Voice</Text>
          )}
        </View>
      </View>
    </View>
  );
}

function Bubble({
  m,
  groupTop,
  groupBottom,
  animateIn,
  isSelected,
  onLongPress,
  onPress,
  onDelete,
  onRetry,
}: {
  m: ChatMsg;
  groupTop: boolean;
  groupBottom: boolean;
  animateIn: boolean;
  isSelected: boolean;
  onLongPress: () => void;
  onPress?: () => void;
  onDelete?: () => void;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  // Numeric cap (not a %) — a percentage maxWidth inside the animated wrapper
  // collapses the bubble to one word per line on some devices.
  const bubbleMax = Math.round(width * 0.78);
  const mine = m.from === "me";
  const pressed = useSharedValue(1);
  const swipeRef = useRef<Swipeable | null>(null);
  const pressAnim = useAnimatedStyle(() => ({
    transform: [{ scale: pressed.value }],
  }));
  const canSwipeDelete =
    mine && !m.deleted && m.status !== "sending" && !!onDelete;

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
              borderTopLeftRadius: 18,
              borderTopRightRadius: 18,
              borderBottomLeftRadius: mine ? 18 : 5,
              borderBottomRightRadius: mine ? 5 : 18,
            },
          ]}
        >
          <View style={s.tombstoneRow}>
            <Ionicons
              name="ban-outline"
              size={14}
              color={mine ? "rgba(255,255,255,0.75)" : colors.muted3}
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
          <Ionicons name="sparkles" size={12} color={colors.ai} />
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
          <Ionicons name="document-text-outline" size={14} color={colors.orange} />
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
          <Ionicons name="cube-outline" size={14} color={colors.market} />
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
          <Ionicons name="calendar-outline" size={14} color={colors.events} />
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
          <Ionicons name="receipt-outline" size={14} color={colors.blue} />
          <Text style={s.bizKicker}>Invoice {m.ref}</Text>
        </View>
        <Text selectable style={s.bizTitle}>{m.item || "Invoice"}</Text>
        <Text selectable style={s.bizPrice}>{m.total}</Text>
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
        <Text selectable style={s.bizTitle}>{m.name}</Text>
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
        <Text selectable style={s.bizTitle}>{m.place}</Text>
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

  const corner = {
    borderTopLeftRadius: !mine && groupTop ? 6 : 18,
    borderBottomLeftRadius: mine ? 18 : groupBottom ? 6 : 5,
    borderTopRightRadius: mine && groupTop ? 6 : 18,
    borderBottomRightRadius: !mine ? 18 : groupBottom ? 6 : 5,
  };
  const isVoice = !!m.audioUrl;
  // Voice notes always show the meta row so duration + clock stay legible.
  const showMeta = isVoice || !groupBottom || m.status === "failed";
  const isFailed = m.status === "failed";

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
        ) : (
          <Text
            selectable
            style={[s.bubbleText, mine && s.bubbleTextMine]}
          >
            {m.text || "Message"}
          </Text>
        )}
        {showMeta ? (
          <View style={[s.bubbleMeta, isVoice && s.bubbleMetaVoice]}>
            {isFailed && mine && onRetry ? (
              <Pressable onPress={onRetry} hitSlop={6} style={s.retryRow}>
                <Ionicons name="refresh" size={12} color="#fff" />
                <Text style={s.retryText}>Failed · Tap to retry</Text>
              </Pressable>
            ) : (
              <>
                <Text style={[s.bubbleTime, mine && s.bubbleTimeMine]}>
                  {m.time}
                </Text>
                {mine ? (
                  <Ionicons name={tickName} size={13} color={tickColor} />
                ) : null}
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

  const row = (
    <Animated.View
      entering={entering}
      style={[
        s.bubbleRow,
        mine && s.bubbleRowMine,
        groupBottom ? s.bubbleRowGrouped : null,
        isSelected && s.bubbleRowSelected,
      ]}
    >
      {content}
    </Animated.View>
  );

  if (!canSwipeDelete) return row;

  // Simple swipe (original style): slide bubble → red Delete chip
  return (
    <Swipeable
      ref={swipeRef}
      friction={2}
      overshootRight={false}
      rightThreshold={40}
      renderRightActions={() => (
        <Pressable
          onPress={() => {
            swipeRef.current?.close();
            onDelete?.();
          }}
          style={s.swipeDelete}
          accessibilityLabel="Delete message"
        >
          <Ionicons name="trash" size={18} color="#fff" />
          <Text style={s.swipeDeleteText}>Delete</Text>
        </Pressable>
      )}
    >
      {row}
    </Swipeable>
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
    borderCurve: "continuous" as const,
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
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: "hidden" as const,
    letterSpacing: 0.1,
  },

  bubbleRow: {
    flexDirection: "row" as const,
    justifyContent: "flex-start" as const,
    marginBottom: 4,
  },
  bubbleRowMine: {
    justifyContent: "flex-end" as const,
  },
  /** Grouped neighbours sit tighter together. */
  bubbleRowGrouped: {
    marginBottom: 2,
  },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 13,
    paddingTop: 9,
    paddingBottom: 7,
    borderCurve: "continuous" as const,
  },
  /** Soft fill only — no hairline border chrome */
  bubbleThem: {
    backgroundColor: c.card2,
  },
  bubbleMine: {
    backgroundColor: c.blue,
  },
  /** Soft lift — modern messenger depth without heavy chrome */
  bubbleMineElev: {
    boxShadow: "0 2px 10px rgba(29,78,216,0.22)",
  },
  bubbleThemElev: {
    boxShadow: "0 1px 3px rgba(10,10,11,0.05)",
  },
  /** Voice notes need horizontal room for play + waveform + duration */
  bubbleVoice: {
    minWidth: 210,
    paddingHorizontal: 11,
    paddingTop: 10,
    paddingBottom: 8,
  },
  bubbleFailed: {
    opacity: 0.75,
  },
  bubbleText: {
    fontSize: 15.5,
    lineHeight: 21.5,
    fontWeight: "400" as const,
    letterSpacing: -0.2,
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
  bubbleMetaVoice: {
    marginTop: 5,
  },
  bubbleTime: {
    fontSize: 10.5,
    fontWeight: "600" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as const,
  },
  bubbleTimeMine: {
    color: "rgba(255,255,255,0.65)",
  },
  retryRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  retryText: {
    fontSize: 10.5,
    fontWeight: "800" as const,
    color: "#fff",
    textDecorationLine: "underline" as const,
  },

  aiCard: {
    alignSelf: "center" as const,
    maxWidth: "90%",
    marginVertical: 8,
    padding: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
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
    borderCurve: "continuous" as const,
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
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
    paddingHorizontal: 14,
    paddingVertical: process.env.EXPO_OS === "ios" ? 9 : 6,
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
    boxShadow: "0 3px 10px rgba(29,78,216,0.32)",
  },
  sendOff: { opacity: 0.35 },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 1,
    backgroundColor: c.blueSoft,
  },
  emojiPanel: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 2,
    padding: 8,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  emojiBtn: {
    width: 33,
    height: 33,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emojiBtnPressed: {
    backgroundColor: c.blueSoft,
  },
  emojiText: { fontSize: 20 },
  recBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 22,
    borderCurve: "continuous" as const,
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
    width: 8,
    height: 8,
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
    boxShadow: "0 3px 10px rgba(29,78,216,0.32)",
  },
  voiceRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
    minWidth: 188,
    maxWidth: 268,
  },
  voicePlay: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  voicePlayMine: {
    backgroundColor: "rgba(255,255,255,0.24)",
  },
  voicePlayThem: {
    backgroundColor: c.blue,
  },
  voiceWaveCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  voiceWave: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 1.5,
    height: 28,
    paddingVertical: 1,
  },
  voiceBar: {
    flex: 1,
    minWidth: 2,
    maxWidth: 3.5,
    borderRadius: 2,
  },
  voiceBarHead: {
    maxWidth: 4,
  },
  voiceFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
    minHeight: 16,
  },
  voiceDur: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as const,
    letterSpacing: 0.2,
  },
  voiceDurMine: {
    color: "rgba(255,255,255,0.72)",
  },
  voiceHint: {
    fontSize: 10,
    fontWeight: "600" as const,
    color: c.muted3,
    letterSpacing: 0.1,
  },
  voiceHintMine: {
    color: "rgba(255,255,255,0.5)",
  },
  speedChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderCurve: "continuous" as const,
  },
  speedChipMine: {
    backgroundColor: "rgba(255,255,255,0.24)",
  },
  speedChipThem: {
    backgroundColor: c.blueSoft,
  },
  speedText: {
    fontSize: 10.5,
    fontWeight: "800" as const,
    color: c.blue,
    fontVariant: ["tabular-nums"] as const,
  },
  speedTextMine: {
    color: "#fff",
  },
  bubbleRowSelected: {
    backgroundColor: c.blue + "1F",
    marginHorizontal: -12,
    paddingHorizontal: 12,
    borderRadius: 0,
  },
  swipeDelete: {
    width: 76,
    marginVertical: 2,
    marginLeft: 8,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.danger,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 2,
  },
  swipeDeleteText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  tombstoneBubble: {
    opacity: 0.92,
    minWidth: 168,
  },
  tombstoneRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  tombstoneText: {
    fontSize: 13,
    fontStyle: "italic" as const,
    color: c.muted3,
    fontWeight: "500" as const,
  },
  tombstoneTextMine: {
    color: "rgba(255,255,255,0.8)",
  },
  selCount: {
    flex: 1,
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  selActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 2,
  },

  attachScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.overlay,
  },
  attachSheet: {
    marginTop: "auto" as const,
    backgroundColor: c.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 16,
  },
  attachHandle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginTop: 10,
    marginBottom: 10,
  },
  attachTitle: {
    fontSize: 17,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  attachSub: {
    marginTop: 2,
    fontSize: 12.5,
    fontWeight: "500" as const,
    color: c.muted,
    marginBottom: 14,
  },
  attachGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  attachItem: {
    width: "47%" as const,
    flexGrow: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  pressedItem: { opacity: 0.7 },
  attachIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  attachLabel: {
    fontSize: 13.5,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  attachHint: {
    marginTop: 1,
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted,
  },
}));
