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
  Linking,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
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
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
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
import Check from "reicon-react-native/icons/Check";
import CheckRead from "reicon-react-native/icons/CheckRead";
import ClockCircle from "reicon-react-native/icons/ClockCircle";
import AlertCircle from "reicon-react-native/icons/AlertCircle";
import Play from "reicon-react-native/icons/Play";
import Pause from "reicon-react-native/icons/Pause";
import Mic from "reicon-react-native/icons/Microphone";
import Send from "reicon-react-native/icons/Send";
import Plus from "reicon-react-native/icons/Plus";
import Trash from "reicon-react-native/icons/Trash";
import Copy from "reicon-react-native/icons/Copy";
import X from "reicon-react-native/icons/X";
import ChevronLeft from "reicon-react-native/icons/ChevronLeft";
import InfoCircle from "reicon-react-native/icons/InfoCircle";
import FaceSmile from "reicon-react-native/icons/FaceSmile";
import Ban from "reicon-react-native/icons/Ban";
import CheckCircle from "reicon-react-native/icons/CheckCircle";
import ChatRoundDots from "reicon-react-native/icons/ChatRoundDots";
import Sparkles from "reicon-react-native/icons/Sparkles";
import { Avatar } from "@/components/avatar";
import { ChatMediaViewer, type ChatMediaItem } from "@/components/chat-media-viewer";
import { GlassSurface } from "@/components/glass-surface";
import {
  applyReadReceipts,
  deleteMessageRemote,
  getPeerLastReadAt,
  loadConversationPeer,
  loadMessages,
  mergeThread,
  mapDbMessage,
  markConversationRead,
  refreshConversationPreview,
  sendChatAttachment,
  sendChatKind,
  sendTextMessage,
  uploadChatAudioUri,
  type ChatKind,
  type ChatMsg,
  type ChatPeer,
  type LiveConv,
} from "@/lib/chat";
import { Touchable } from "@/components/ui/press";
import { TypingDots } from "@/components/typing-dots";
import { AiMarkdown } from "@/components/ai-markdown";
import {
  agentKeyOf,
  isAgentConv,
  latestAgentThreadId,
  listAiPersonas,
  shortTime,
  MIN_TYPING_MS,
  type AiPersona,
} from "@/lib/agent-chat";
import { askUnikAi } from "@/lib/ai";
import { loadAiThread } from "@/lib/ai-history";
import { key, peek, put, update } from "@/lib/query-cache";
import {
  loadAnchor,
  loadDraft,
  saveAnchor,
  saveDraft,
  setActiveConversation,
} from "@/lib/chat-ui-state";
import { useCached } from "@/lib/use-cached";
import { gradientFor, onColor } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import {
  fetchProfileProducts,
  fetchMyProfile,
  fetchProfileBusinesses,
  profilePath,
} from "@/lib/profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { supabase } from "@/lib/supabase";
import { confirm, toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";

/** Quick reactions row (tap to send alone or append). */
const QUICK_EMOJIS = ["👍", "❤️", "😂", "🔥", "👏", "🙏", "💯", "🎉"];

const EMOJI_CATS: { id: string; label: string; emojis: string[] }[] = [
  {
    id: "smile",
    label: "Smileys",
    emojis: [
      "😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤩",
      "🤔", "😅", "🥲", "😇", "🙃", "😉", "😋", "🤗", "🫡", "😴",
    ],
  },
  {
    id: "hands",
    label: "Gestures",
    emojis: [
      "👍", "👎", "👏", "🙌", "🤝", "💪", "✌️", "🤞", "🤟", "👋",
      "🙏", "👌", "🤙", "👊", "✊", "🖐️", "✋", "💅", "🧠", "👀",
    ],
  },
  {
    id: "biz",
    label: "Biz",
    emojis: [
      "💼", "📈", "💰", "🧾", "📦", "🏭", "🚚", "🏢", "💡", "📊",
      "🗓️", "⏰", "📞", "📍", "✉️", "🔗", "📝", "🛒", "💳", "🚀",
    ],
  },
  {
    id: "react",
    label: "React",
    emojis: [
      "❤️", "💙", "💚", "💜", "🧡", "✨", "🔥", "💯", "⭐", "🌟",
      "🎉", "🎊", "✅", "❌", "⚡", "🎯", "🏆", "☕", "🌈", "💎",
    ],
  },
];

/**
 * WhatsApp-style delivery ticks for outbound messages.
 * single ✓ = sent · double ✓✓ = delivered · double blue = read
 * `onBubble` = light ticks for blue bubbles; false for emoji-only / light bg.
 */
function MessageTicks({
  status,
  mine,
  onBubble = true,
}: {
  status?: ChatMsg["status"];
  mine: boolean;
  onBubble?: boolean;
}) {
  if (!mine) return null;
  const dim = onBubble ? "rgba(255,255,255,0.72)" : "#94A3B8";
  const read = onBubble ? "#7DD3FC" : "#1D9BF0";
  if (status === "sending") {
    return <ClockCircle size={13} color={dim} weight="Outline" />;
  }
  if (status === "failed") {
    return <AlertCircle size={13} color={onBubble ? "#FECACA" : "#EF4444"} weight="Filled" />;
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

  /**
   * Seeded from cache rather than driven by useCached.
   *
   * Unlike the list screens, realtime owns this state: the postgres_changes
   * subscription, optimistic sends and read receipts all patch `items` directly.
   * Routing every one of those through the cache would buy one round trip and risk
   * dropping a live message, so instead the last known thread paints immediately
   * and load() replaces it — the conversation opens on content instead of a
   * spinner, and the realtime path is untouched.
  */
  /**
   * Synthetic threads: the welcome shell, and the named agents.
   *
   * Neither has a row in `conversations`, so everything below that talks to the
   * messaging tables — the cache key, drafts, the realtime channel, read
   * receipts — has to sit behind this. An agent conversation lives in
   * `ai_threads` instead (see lib/agent-chat).
   */
  const isAgent = isAgentConv(id);
  const serverThread = !!id && id !== "welcome" && !isAgent;
  const CHAT_KEY = serverThread && myId ? key("chat", String(id), myId) : null;
  const INBOX_KEY = myId ? key("conversations", myId) : null;
  const cachedThread = CHAT_KEY
    ? peek<{ messages: ChatMsg[]; peer: ChatPeer | null }>(CHAT_KEY)
    : undefined;
  const [peer, setPeer] = useState<ChatPeer | null>(cachedThread?.peer ?? null);
  const [items, setItems] = useState<ChatMsg[]>(cachedThread?.messages ?? []);
  /**
   * Seeded from the saved draft, not empty.
   *
   * This screen is a stack route, so opening someone's profile from a chat and
   * coming back unmounts and remounts it. With the draft in plain useState,
   * that round trip silently threw away whatever was being typed.
   */
  const [text, setText] = useState(() =>
    serverThread ? loadDraft(String(id)) : "",
  );
  // Only a genuine cold open shows the spinner. Held in a ref as well as state so
  // load() can consult it without listing it as a dependency — reading
  // cachedThread directly inside that useCallback would capture the first render's
  // value and go stale once the cache fills.
  const [loading, setLoading] = useState(!cachedThread);
  const hasContentRef = useRef(!!cachedThread);
  // Persist as it changes so the draft survives navigation and a restart.
  // Cheap: the cache batches its disk writes.
  useEffect(() => {
    if (!serverThread) return;
    saveDraft(String(id), text);
  }, [id, text]);

  const [sending, setSending] = useState(false);
  /** The agent behind this thread, when it is one. Names the header. */
  const [persona, setPersona] = useState<AiPersona | null>(null);
  /** The ai_threads row this agent conversation is appending to. */
  const agentThreadRef = useRef<string | null>(null);
  /** They are composing — drives the dots in the thread and the header. */
  const [agentTyping, setAgentTyping] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [peerLastRead, setPeerLastRead] = useState<string | null>(null);
  // Mirrored into a ref so the realtime handler can read the latest value
  // without peerLastRead being an effect dependency — it was, so every read
  // receipt tore the channel down and resubscribed under a new topic.
  const peerLastReadRef = useRef<string | null>(null);
  useEffect(() => {
    peerLastReadRef.current = peerLastRead;
  }, [peerLastRead]);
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
  /** Open attachment — images and files both, so a document is not a dead bubble. */
  const [viewerItem, setViewerItem] = useState<ChatMediaItem | null>(null);
  /** Is the reader at the live end of the thread? Drives auto-scroll. */
  const atBottomRef = useRef(true);
  /** Last known scroll offset, saved on unmount so we can come back to it. */
  const offsetRef = useRef(0);
  const didInitialScroll = useRef(false);

  const clearInboxUnread = useCallback(() => {
    if (!INBOX_KEY || !serverThread) return;
    update<{ convs: LiveConv[] }>(
      INBOX_KEY,
      (current) => ({
        ...current,
        convs: current.convs.map((conv) =>
          conv.id === id && conv.unread !== 0
            ? { ...conv, unread: 0 }
            : conv,
        ),
      }),
      { persist: true },
    );
  }, [INBOX_KEY, id]);

  const recSecs = recording
    ? Math.floor((recState.durationMillis || 0) / 1000)
    : 0;

  const load = useCallback(async () => {
    if (!serverThread || !myId) {
      setLoading(false);
      return;
    }
    // Keep whatever is on screen while refreshing — never blank an open thread.
    if (!hasContentRef.current) setLoading(true);
    const [msgs, p, peerRead] = await Promise.all([
      loadMessages(id, myId),
      loadConversationPeer(id, myId),
      getPeerLastReadAt(id),
    ]);
    setPeerLastRead(peerRead);
    /**
     * Merge, never replace.
     *
     * load() and the realtime subscription both start on mount, so a message
     * arriving mid-fetch used to be wiped by the fetch resolving after it — the
     * thread sat there missing its newest message until something forced another
     * reload. Merging also keeps row identity stable, which stops
     * itemLayoutAnimation re-running its spring over the whole thread (the
     * flicker) every time this ran.
     */
    let merged: ChatMsg[] = [];
    setItems((prev) => {
      merged = applyReadReceipts(mergeThread(prev, msgs.messages), peerRead);
      return merged;
    });
    setPeer(p);
    setLoading(false);
    hasContentRef.current = true;
    // Persist so reopening this conversation paints instantly next time.
    if (CHAT_KEY) put(CHAT_KEY, { messages: merged, peer: p }, { persist: true });
    loadedAt.current = Date.now();
    clearInboxUnread();
    void markConversationRead(id);
  }, [id, myId, clearInboxUnread]);

  /**
   * Tell the notification layer which thread is open.
   *
   * An incoming message for THIS conversation should not raise a banner over
   * the conversation itself — it is already arriving on screen. Cleared on
   * unmount so leaving the thread restores normal banners.
   */
  useEffect(() => {
    if (!serverThread) return;
    setActiveConversation(String(id));
    return () => {
      setActiveConversation(null);
      // Where they were reading, so returning does not dump them at the bottom.
      saveAnchor(String(id), {
        offsetY: offsetRef.current,
        atBottom: atBottomRef.current,
      });
    };
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Open an agent thread.
   *
   * History comes from `ai_threads` — the same rows the Unik AI screen writes —
   * so this is one continuous conversation with the agent rather than a second
   * one that forgets the first. The greeting stands in when there is no history
   * yet, so the chat is never a blank screen with a stranger's name on it.
   */
  useEffect(() => {
    if (!isAgent) return;
    let alive = true;
    const agentKey = agentKeyOf(id);
    if (!agentKey) return;
    setLoading(true);
    void (async () => {
      const personas = await listAiPersonas();
      const p = personas.find((x) => x.key === agentKey) ?? null;
      if (!alive) return;
      if (p) {
        setPersona(p);
        setPeer({ id: "", name: p.name, company: p.tagline, verified: true });
      }
      const threadId = await latestAgentThreadId(agentKey);
      if (!alive) return;
      agentThreadRef.current = threadId;
      const rows = threadId ? await loadAiThread(threadId) : [];
      if (!alive) return;
      const history: ChatMsg[] = rows.map((r) => ({
        id: r.id,
        from: r.role === "user" ? ("me" as const) : ("them" as const),
        kind: "text" as const,
        text: r.content,
        time: r.createdAt ? shortTime(r.createdAt) : "",
        createdAt: r.createdAt,
        status: r.role === "user" ? ("read" as const) : undefined,
        /* Personas answer in Markdown — bold lines, numbered steps. Plain, it
           arrives full of asterisks and hashes. */
        markdown: r.role !== "user",
      }));
      if (!history.length && p?.greeting) {
        history.push({
          id: `${id}_greeting`,
          from: "them",
          kind: "text",
          text: p.greeting,
          time: "",
          markdown: true,
        });
      }
      setItems(history);
      setLoading(false);
      loadedAt.current = Date.now();
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
    })();
    return () => {
      alive = false;
    };
  }, [id, isAgent]);

  useEffect(() => {
    const client = supabase;
    if (!client || !serverThread || !myId) return;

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
            // mergeThread sorts by created_at — appending assumed arrival order
            // matches send order, which is what put messages out of sequence.
            return applyReadReceipts(mergeThread(cleaned, [mapped]), peerLastReadRef.current);
          });
          requestAnimationFrame(() =>
            listRef.current?.scrollToEnd({ animated: true }),
          );
          if (mapped.from === "them") {
            haptic("light");
            clearInboxUnread();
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
    // peerLastRead is deliberately NOT a dependency — the handler reads it via
    // peerLastReadRef. With it here, each read receipt removed the channel and
    // resubscribed under a fresh `chat-<id>-<Date.now()>` topic, churning a
    // realtime subscription per receipt for the whole conversation.
  }, [id, myId, clearInboxUnread]);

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

    if (isAgent) {
      await sendToAgent(draft, optimistic.id);
      return;
    }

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

  /**
   * Ask the agent and let them reply.
   *
   * The typing indicator is the point of this path: the answer is fetched whole
   * rather than streamed, and the dots run for as long as it takes, so the
   * exchange has the rhythm of a person composing a reply instead of a console
   * printing one.
   */
  async function sendToAgent(draft: string, optimisticId: string) {
    const agentKey = agentKeyOf(id);
    if (!agentKey) {
      setSending(false);
      return;
    }
    const startedAt = Date.now();
    setItems((prev) =>
      prev.map((m) => (m.id === optimisticId ? { ...m, status: "read" as const } : m)),
    );
    setAgentTyping(true);
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));

    const res = await askUnikAi({
      prompt: draft,
      userId: myId,
      threadId: agentThreadRef.current,
      agent: agentKey,
    });

    /* Never blink: if the reply beat the indicator, hold the dots long enough
       to be seen. A floor, not an added wait on a slow answer. */
    const elapsed = Date.now() - startedAt;
    if (elapsed < MIN_TYPING_MS) {
      await new Promise((r) => setTimeout(r, MIN_TYPING_MS - elapsed));
    }

    if (res.threadId) agentThreadRef.current = res.threadId;
    setAgentTyping(false);
    setSending(false);

    const reply = res.message?.text?.trim();
    if (!reply) {
      toastError("Could not reach the agent", res.error);
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        id: `agent_${Date.now()}`,
        from: "them",
        kind: "text",
        text: reply,
        time: "now",
        createdAt: new Date().toISOString(),
        markdown: true,
      },
    ]);
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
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
          <Touchable
            onPress={() => setSelected(null)}
            style={s.headerBtn}
            hitSlop={12}
            scaleTo={0.85}
            accessibilityLabel="Clear selection"
          >
            <X size={22} color={colors.text as string} weight="Outline" />
          </Touchable>
          <Text style={s.selCount}>1 selected</Text>
          <View style={s.selActions}>
            {selected.kind === "text" && !!selected.text && !selected.audioUrl ? (
              <Touchable
                onPress={() => copyMessage(selected)}
                style={s.headerBtn}
                hitSlop={12}
                scaleTo={0.85}
                accessibilityLabel="Copy message"
              >
                <Copy size={20} color={colors.text as string} weight="Outline" />
              </Touchable>
            ) : null}
            {selected.from === "me" && !selected.deleted ? (
              <Touchable
                onPress={() => deleteForEveryone(selected)}
                style={[s.headerBtn, s.headerDangerBtn]}
                hitSlop={12}
                scaleTo={0.85}
                haptics="warning"
                accessibilityLabel="Delete for everyone"
              >
                <Trash size={20} color={colors.danger as string} weight="Outline" />
              </Touchable>
            ) : null}
          </View>
        </Animated.View>
      ) : (
      <View style={[s.header, { paddingTop: Math.max(insets.top, 8) }]}>
        <Touchable onPress={() => backOr("/(tabs)/messages")} style={s.headerBtn} hitSlop={12} scaleTo={0.85} haptics="selection" accessibilityLabel="Back">
          <ChevronLeft size={24} color={colors.text as string} weight="Outline" />
        </Touchable>

        <Touchable
          style={s.identity}
          scaleTo={1}
          dimTo={0.6}
          accessibilityLabel={
            isAgent ? (peer?.name ?? "Agent") : `Open ${peer?.name ?? "profile"}`
          }
          onPress={() => {
            if (isAgent || !peer?.id) return;
            router.push(
              profilePath({
                id: peer.id,
                handle: undefined,
                selfId: myId,
              }) as never,
            );
          }}
        >
          <View>
            <Avatar name={title} uri={peer?.avatarUrl} size={40} />
            {isAgent ? (
              <View style={s.headerAgentMarker}>
                <Ionicons name="sparkles" size={9} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
          <View style={s.identityMeta}>
            <View style={s.nameRow}>
              <Text style={s.headerName} numberOfLines={1}>
                {title}
              </Text>
              {peer?.verified ? (
                <CheckCircle size={14} color={colors.blue as string} weight="Filled" />
              ) : null}
            </View>
            {/* Mid-reply the status line says so and nothing else — the same
                swap every messenger makes. */}
            {agentTyping ? (
              <View style={s.headerTyping}>
                <TypingDots color={colors.blue as string} size={5} />
                <Text style={s.headerTypingText}>typing…</Text>
              </View>
            ) : (
              <Text style={s.headerSub} numberOfLines={1}>
                {[peer?.role, peer?.company].filter(Boolean).join(" · ") ||
                  "Unikbiz chat"}
              </Text>
            )}
          </View>
        </Touchable>

        {isAgent ? (
          <View style={s.headerBtn} />
        ) : (
          <Touchable
            style={s.headerBtn}
            hitSlop={12}
            scaleTo={0.85}
            accessibilityLabel="View profile"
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
            <InfoCircle size={22} color={colors.muted as string} weight="Outline" />
          </Touchable>
        )}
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
          /* "never", like every other scroller in the app: the header is an
             absolutely-positioned glass surface and the list already pads for
             the inset manually — "automatic" added the inset a second time on
             iOS, so threads opened with a double gap above the first message. */
          contentInsetAdjustmentBehavior="never"
          /* The most media-heavy list in the app (images, audio players) had no
             windowing at all; both community chat lists tune this. */
          windowSize={7}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          removeClippedSubviews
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
          /**
           * Pin to the bottom only when the reader is already there.
           *
           * This used to scrollToEnd on EVERY content-size change. Content size
           * changes throughout a spring layout animation, so each frame yanked the
           * offset — that is the flicker — and it also dragged the view back down
           * while someone was reading history.
           */
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            const fromBottom = contentSize.height - contentOffset.y - layoutMeasurement.height;
            atBottomRef.current = fromBottom < 120;
            offsetRef.current = contentOffset.y;
          }}
          scrollEventThrottle={64}
          onContentSizeChange={() => {
            if (!didInitialScroll.current) {
              didInitialScroll.current = true;
              /**
               * Land where they left off.
               *
               * Being at the live end is the usual case and still means the
               * bottom. Only someone who had scrolled up to read history gets
               * their offset back — previously that was thrown away and every
               * return jumped to the newest message.
               */
              const anchor = id ? loadAnchor(String(id)) : null;
              if (anchor && !anchor.atBottom && anchor.offsetY > 0) {
                listRef.current?.scrollToOffset({
                  offset: anchor.offsetY,
                  animated: false,
                });
              } else {
                listRef.current?.scrollToEnd({ animated: false });
              }
              return;
            }
            if (atBottomRef.current) listRef.current?.scrollToEnd({ animated: false });
          }}
          /* The dots sit where the reply will appear, shaped as an incoming
             bubble, so the message grows out of the indicator rather than
             turning up somewhere else on screen. */
          ListFooterComponent={
            agentTyping ? (
              <Animated.View entering={FadeInUp.duration(160)} style={s.typingRow}>
                <View style={s.typingBubble}>
                  <TypingDots color={colors.muted as string} />
                </View>
              </Animated.View>
            ) : null
          }
          ListEmptyComponent={
            <View style={s.emptyThread}>
              <View style={s.emptyOrb}>
                <ChatRoundDots size={30} color={colors.blue as string} weight="Filled" />
              </View>
              <Text style={s.emptyTitle}>Say hello</Text>
              <Text style={s.emptySub}>
                Share a quote, product note, or meeting invite to get started.
              </Text>
              <View style={s.quickReactRow}>
                {QUICK_EMOJIS.slice(0, 6).map((em) => (
                  <Touchable
                    key={em}
                    onPress={() => send(em)}
                    scaleTo={0.86}
                    haptics="selection"
                    accessibilityLabel={`Send ${em}`}
                    style={s.quickReactChip}
                  >
                    <Text style={s.quickReactText}>{em}</Text>
                  </Touchable>
                ))}
              </View>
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
                      : (item.kind === "image" || item.kind === "file") && item.mediaUrl
                        ? () =>
                            setViewerItem({
                              url: item.mediaUrl as string,
                              isImage: item.kind === "image",
                              name: item.fileName,
                              mime: item.mimeType,
                            })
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
          <EmojiPanel
            onPick={(em) => {
              setText((t) => t + em);
            }}
            onSendSolo={(em) => {
              setEmojiOpen(false);
              void send(em);
            }}
          />
        ) : null}
        {recording ? (
          <Animated.View entering={FadeInUp.duration(160)} style={s.recBar}>
            <Touchable
              onPress={() => finishRecording("discard")}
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
                  style={[
                    s.recWaveBar,
                    {
                      height: 5 + ((i * 7 + recSecs * 3) % 9) * 2.2,
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={s.recLabel}>
              {Math.floor(recSecs / 60)}:
              {String(recSecs % 60).padStart(2, "0")}
            </Text>
            <Touchable onPress={() => toggleRecord()} style={s.recSend} scaleTo={0.9} haptics="success" accessibilityLabel="Send voice note">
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
                setEmojiOpen(false);
                setAttachOpen(true);
                }}
              accessibilityLabel="Share business content"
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
              onPress={() => {
                setEmojiOpen((v) => !v);
                }}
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
                onChangeText={setText}
                placeholder="Message…"
                placeholderTextColor={colors.muted3}
                style={s.input}
                multiline
                maxLength={4000}
              />
            </View>
            {!text.trim() ? (
              <Touchable
                onPress={() => toggleRecord()}
                disabled={sending}
                style={s.micBtn}
                hitSlop={12}
                scaleTo={0.85}
                // Recording start fires its own medium tick once the recorder is
                // actually live. prepareToRecordAsync outlasts the haptic
                // debounce, so a press tick here would double-buzz.
                haptics={null}
                accessibilityLabel="Record voice note"
              >
                <Mic size={20} color={colors.blue as string} weight="Filled" />
              </Touchable>
            ) : (
              <Animated.View entering={FadeIn.duration(120)}>
                <Touchable
                  onPress={send}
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
                      <Send size={17} color="#fff" weight="Filled" />
                    </LinearGradient>
                  )}
                </Touchable>
              </Animated.View>
            )}
          </View>
        )}
      </View>

      {/* Attachment viewer: pinch zoom, pan, double-tap, and a download that saves
          photos to the gallery / opens files in the system handler.

          The previous one was an Image at height: "82%" inside a transparent Modal.
          A percentage height only resolves against a parent with a definite height,
          so it computed to zero and every attachment opened blank. */}
      <ChatMediaViewer item={viewerItem} onClose={() => setViewerItem(null)} />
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
      // Only the first is used below, but the catalogue is small and the cover
      // lookup is one extra query — not worth a second code path.
      const prods = await fetchProfileProducts(biz, { includeInactive: true, limit: 5 });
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

  /**
   * Pick a photo and post it.
   *
   * Closes the sheet before uploading so the thread is visible while it happens —
   * a modal sitting over a progress state reads as a hang.
   */
  async function pickPhoto() {
    if (busy) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    onClose();
    setBusy(true);
    const out = await sendChatAttachment(conversationId, {
      uri: a.uri,
      mime: a.mimeType || "image/jpeg",
      name: a.fileName || "Photo.jpg",
      size: a.fileSize,
      width: a.width,
      height: a.height,
    });
    setBusy(false);
    if (out.error) toastError("Could not send photo", out.error);
    else onScrollEnd();
  }

  /** Pick any document. copyToCacheDirectory so the uri survives the picker closing. */
  async function pickFile() {
    if (busy) return;
    const res = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      multiple: false,
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    // 25 MB: R2 costs money and a chat is not a file server. Checked before the
    // upload starts so the user is told immediately rather than after a long wait.
    if (a.size && a.size > 25 * 1024 * 1024) {
      toastError("File too large", "Attachments are capped at 25 MB.");
      return;
    }
    onClose();
    setBusy(true);
    const out = await sendChatAttachment(conversationId, {
      uri: a.uri,
      mime: a.mimeType || "application/octet-stream",
      name: a.name || "File",
      size: a.size ?? undefined,
    });
    setBusy(false);
    if (out.error) toastError("Could not send file", out.error);
    else onScrollEnd();
  }
  async function run(kind: ChatKind, body: Record<string, unknown>, needsProduct?: boolean) {
    if (busy) return;
    if (needsProduct && !ctx?.productTitle) {
      toastInfo("No products yet", "Add a product in your catalogue first.");
      return;
    }
    setBusy(true);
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
      label: "Photo",
      hint: "From your gallery",
      icon: "image-outline",
      tint: colors.blue,
      onPress: pickPhoto,
    },
    {
      label: "File",
      hint: "PDF, doc, sheet, zip…",
      icon: "document-attach-outline",
      tint: colors.events,
      onPress: pickFile,
    },
    // Only offered when the catalogue actually has something. It used to appear
    // always and silently return when there was no product — a menu row that did
    // nothing at all when tapped.
    ...(c?.productTitle
      ? [{
          label: "Product",
          hint: "Share from your catalogue",
          icon: "cube-outline" as keyof typeof Ionicons.glyphMap,
          tint: colors.market,
          onPress: () =>
            run("product", {
              title: c.productTitle,
              price: c.productPrice,
              seller: c.company,
            }),
        }]
      : []),
    /* Quotation / Invoice / Meeting used to live here. Each one fabricated its
       own content — a quote with total "TBD" and terms "As discussed", an invoice
       due "Net 15 days", and a meeting confirmed for "Tomorrow · 4:00 PM" that
       nobody had scheduled. Sending an invented commitment to a customer under the
       user's name is worse than not offering the button. The message kinds still
       render, so existing threads are unaffected, and real quotes are raised from
       the RFQ flow where the numbers actually exist. */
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
    <Modal visible transparent statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.attachScrim} onPress={onClose} />
      <View style={[s.attachSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.attachHandle} />
        <Text style={s.attachTitle}>Share into this chat</Text>
        <Text style={s.attachSub}>Turn the conversation into business</Text>
        <View style={s.attachGrid}>
          {items.map((it) => (
            <Touchable
              key={it.label}
              style={s.attachItem}
              scaleTo={0.94}
              accessibilityLabel={it.label}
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
            </Touchable>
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

/** Categorized emoji tray — quick reactions + scrollable packs. */
function EmojiPanel({
  onPick,
  onSendSolo,
}: {
  onPick: (em: string) => void;
  onSendSolo: (em: string) => void;
}) {
  const s = useStyles();
  const [cat, setCat] = useState(EMOJI_CATS[0].id);
  const active = EMOJI_CATS.find((c) => c.id === cat) ?? EMOJI_CATS[0];

  return (
    <Animated.View entering={FadeInUp.duration(180)} exiting={FadeOut.duration(120)} style={s.emojiPanel}>
      <View style={s.quickReactRow}>
        {QUICK_EMOJIS.map((em) => (
          <Touchable
            key={`q-${em}`}
            onPress={() => onSendSolo(em)}
            onLongPress={() => onPick(em)}
            style={s.quickReactChip}
            scaleTo={0.86}
            haptics="selection"
            accessibilityLabel={`Send ${em}`}
          >
            <Text style={s.quickReactText}>{em}</Text>
          </Touchable>
        ))}
      </View>
      <Text style={s.emojiHint}>Tap to send · hold to insert</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.emojiCats}>
        {EMOJI_CATS.map((c) => {
          const on = c.id === cat;
          return (
            <Touchable
              key={c.id}
              haptics={on ? null : "selection"}
              scaleTo={0.94}
              dimTo={on ? 1 : 0.65}
              selected={on}
              accessibilityRole="tab"
              accessibilityLabel={c.label}
              onPress={() => {
                setCat(c.id);
              }}
              style={[s.emojiCat, on && s.emojiCatOn]}
            >
              <Text style={[s.emojiCatText, on && s.emojiCatTextOn]}>{c.label}</Text>
            </Touchable>
          );
        })}
      </ScrollView>
      <View style={s.emojiGrid}>
        {active.emojis.map((em) => (
          <Touchable
            key={`${cat}-${em}`}
            onPress={() => onPick(em)}
            style={s.emojiBtn}
            scaleTo={0.86}
            haptics="selection"
            accessibilityLabel={em}
          >
            <Text style={s.emojiText}>{em}</Text>
          </Touchable>
        ))}
      </View>
    </Animated.View>
  );
}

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
              <ActivityIndicator size="small" color="#fff" />
            ) : playing ? (
              <Pause size={16} color="#fff" weight="Filled" />
            ) : (
              <View style={{ marginLeft: 2 }}>
                <Play size={16} color="#fff" weight="Filled" />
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
              {
                boxShadow: isDark
                  ? "0 3px 12px rgba(59,130,246,0.4)"
                  : "0 3px 12px rgba(29,78,216,0.32)",
              },
            ]}
          >
            {buffering && !playing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : playing ? (
              <Pause size={16} color="#fff" weight="Filled" />
            ) : (
              <View style={{ marginLeft: 2 }}>
                <Play size={16} color="#fff" weight="Filled" />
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
                        ? "rgba(255,255,255,0.98)"
                        : "rgba(255,255,255,0.26)"
                      : filled
                        ? colors.blue
                        : isDark
                          ? "rgba(255,255,255,0.16)"
                          : "rgba(15,23,42,0.12)",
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
                color={mine ? "rgba(255,255,255,0.55)" : (colors.muted3 as string)}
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
  const bubbleMax = Math.round(width * (m.markdown ? 0.9 : 0.78));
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
              color={mine ? "rgba(255,255,255,0.7)" : (colors.muted3 as string)}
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
          <Sparkles size={13} color={colors.ai as string} weight="Filled" />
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
          <Ionicons name="person-outline" size={14} color={colors.blue} />
          <Text style={s.bizKicker}>Business card</Text>
        </View>
        <Text style={s.bizTitle}>{m.name}</Text>
        <Text style={s.bizMeta}>
          {[m.role, m.company].filter(Boolean).join(" · ")}
        </Text>
        <View style={s.bizAction}>
          <Ionicons name="person-circle-outline" size={13} color={colors.blue} />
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
          <Ionicons name="document-text-outline" size={20} color={colors.blue} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.fileName} numberOfLines={1}>
            {m.fileName || "File"}
          </Text>
          <Text style={s.fileMeta}>
            {[fileSizeLabel(m.fileSize), m.time].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Ionicons name="download-outline" size={18} color={colors.muted} />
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
          <Ionicons name="location-outline" size={14} color={colors.danger} />
          <Text style={s.bizKicker}>Location</Text>
        </View>
        <Text style={s.bizTitle}>{m.place}</Text>
        {m.city ? <Text style={s.bizMeta}>{m.city}</Text> : null}
        <View style={s.bizAction}>
          <Ionicons name="navigate-outline" size={13} color={colors.blue} />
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
                <Ionicons name="refresh" size={12} color="#fff" />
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

  // Swipe → modern trash action (delete for everyone)
  return (
    <Swipeable
      ref={swipeRef}
      friction={2}
      overshootRight={false}
      rightThreshold={40}
      renderRightActions={() => (
        <Touchable
          haptics="warning"
          scaleTo={0.92}
          onPress={() => {
            swipeRef.current?.close();
            onDelete?.();
          }}
          style={s.swipeDelete}
          accessibilityLabel="Delete message"
        >
          <LinearGradient
            colors={["#FB7185", "#E11D48", "#BE123C"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.swipeDeleteInner}
          >
            <Trash size={18} color="#fff" weight="Filled" />
            <Text style={s.swipeDeleteText}>Delete</Text>
          </LinearGradient>
        </Touchable>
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
    gap: 6,
    paddingHorizontal: 8,
    paddingBottom: 10,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  headerDangerBtn: {
    backgroundColor: c.softRed,
  },
  identity: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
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
    gap: 10,
  },
  emptyOrb: {
    width: 68,
    height: 68,
    borderRadius: 22,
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
    letterSpacing: -0.3,
  },
  emptySub: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    maxWidth: 260,
    lineHeight: 18,
  },
  quickReactRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    justifyContent: "center" as const,
    gap: 8,
    marginTop: 6,
  },
  quickReactChip: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    boxShadow: "0 2px 8px rgba(15,23,42,0.06)",
  },
  quickReactText: { fontSize: 20 },

  dayPillWrap: {
    alignItems: "center" as const,
    marginVertical: 12,
  },
  dayPill: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
    backgroundColor: c.card2,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: "hidden" as const,
    letterSpacing: 0.15,
  },

  bubbleRow: {
    flexDirection: "row" as const,
    justifyContent: "flex-start" as const,
    marginBottom: 5,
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
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderCurve: "continuous" as const,
  },
  /** Soft fill only — no hairline border chrome */
  bubbleThem: {
    backgroundColor: c.card2,
  },
  /* Same surface and corner as an incoming bubble, so the reply that follows
     takes exactly this place. */
  headerAgentMarker: {
    position: "absolute" as const,
    left: -2,
    top: -2,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: c.ai,
    borderWidth: 2,
    borderColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  headerTyping: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  headerTypingText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.blue,
  },
  typingRow: {
    flexDirection: "row" as const,
    marginTop: 6,
  },
  typingBubble: {
    backgroundColor: c.card2,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderBottomLeftRadius: 6,
    borderCurve: "continuous" as const,
  },
  bubbleMine: {
    backgroundColor: c.blue,
  },
  /** Soft lift — modern messenger depth without heavy chrome */
  bubbleMineElev: {
    boxShadow: "0 4px 14px rgba(29,78,216,0.28)",
  },
  bubbleThemElev: {
    boxShadow: "0 1px 4px rgba(15,23,42,0.07)",
  },
  /** Voice notes need horizontal room for play + waveform + duration */
  bubbleVoice: {
    minWidth: 228,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 9,
  },
  bubbleEmojiOnly: {
    backgroundColor: "transparent",
    boxShadow: "none",
    paddingHorizontal: 6,
    paddingTop: 4,
    paddingBottom: 2,
  },
  bubbleFailed: {
    opacity: 0.78,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 21.5,
    fontWeight: "400" as const,
    letterSpacing: -0.2,
    color: c.text,
  },
  bubbleTextMine: {
    color: "#fff",
  },
  bubbleTextEmoji: {
    fontSize: 40,
    lineHeight: 54,
    letterSpacing: 2,
  },
  bubbleMeta: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "flex-end" as const,
    gap: 5,
    marginTop: 4,
  },
  bubbleMetaVoice: {
    marginTop: 6,
  },
  bubbleTime: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as const,
  },
  bubbleTimeMine: {
    color: "rgba(255,255,255,0.68)",
  },
  bubbleTimeEmoji: {
    color: "#94A3B8",
  },
  retryRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  retryText: {
    fontSize: 11,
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
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "500" as const,
    color: c.text,
  },

  /* ---- attachments ---- */
  mediaBubble: {
    maxWidth: "78%",
    alignSelf: "flex-start" as const,
    marginBottom: 6,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
    borderBottomLeftRadius: 6,
  },
  mediaBubbleMine: {
    alignSelf: "flex-end" as const,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 6,
  },
  mediaCaption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: c.text,
  },
  fileBubble: {
    maxWidth: "86%",
    alignSelf: "flex-start" as const,
    marginBottom: 6,
    padding: 12,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderBottomLeftRadius: 6,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  fileBubbleMine: {
    alignSelf: "flex-end" as const,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 6,
  },
  fileIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blue + "1A",
  },
  fileName: { fontSize: 14, fontWeight: "700" as const, color: c.text },
  fileMeta: { fontSize: 11, color: c.muted, marginTop: 1 },
  bizAction: { flexDirection: "row" as const, alignItems: "center" as const, gap: 5, marginTop: 8 },
  bizActionText: { fontSize: 12, fontWeight: "700" as const, color: c.blue },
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
    fontSize: 14,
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
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border + "66",
    gap: 8,
  },
  composerRow: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 8,
  },
  attachBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 2,
    backgroundColor: c.card2,
  },
  attachBtnOn: {
    backgroundColor: c.blueSoft,
  },
  /** Borderless soft pill — no double-ring field */
  inputWrap: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
    paddingHorizontal: 16,
    paddingVertical: process.env.EXPO_OS === "ios" ? 10 : 7,
    justifyContent: "center" as const,
  },
  input: {
    fontSize: 14,
    fontWeight: "400" as const,
    letterSpacing: -0.15,
    color: c.text,
    maxHeight: 100,
    padding: 0,
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: "hidden" as const,
    marginBottom: 1,
    boxShadow: "0 4px 12px rgba(29,78,216,0.36)",
  },
  sendGrad: {
    width: 42,
    height: 42,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sendOff: { opacity: 0.35 },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 1,
    backgroundColor: c.blueSoft,
  },
  emojiPanel: {
    gap: 8,
    padding: 10,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emojiHint: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
    textAlign: "center" as const,
  },
  emojiCats: {
    flexDirection: "row" as const,
    gap: 6,
    paddingBottom: 2,
  },
  emojiCat: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.card,
  },
  emojiCatOn: {
    backgroundColor: c.blue,
  },
  emojiCatText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  emojiCatTextOn: {
    color: "#fff",
  },
  emojiGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 2,
  },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emojiBtnPressed: {
    backgroundColor: c.blueSoft,
  },
  emojiText: { fontSize: 24 },
  recBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 24,
    borderCurve: "continuous" as const,
    backgroundColor: c.softRed,
    minHeight: 52,
  },
  recCancel: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
  },
  recDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: c.danger,
  },
  recWave: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 2,
    height: 26,
  },
  recWaveBar: {
    width: 2.5,
    borderRadius: 2,
    backgroundColor: c.danger + "CC",
  },
  recLabel: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.danger,
    fontVariant: ["tabular-nums"] as const,
    minWidth: 40,
    textAlign: "right" as const,
  },
  recSend: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: "hidden" as const,
    boxShadow: "0 4px 12px rgba(29,78,216,0.36)",
  },
  recSendGrad: {
    width: 42,
    height: 42,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  voiceRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    minWidth: 200,
    maxWidth: 280,
  },
  voicePlay: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  voicePlayMine: {
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  voicePlayThem: {
    // gradient applied inline
  },
  voiceWaveCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  voiceWave: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 1.5,
    height: 30,
    paddingVertical: 1,
  },
  voiceBar: {
    flex: 1,
    minWidth: 2,
    maxWidth: 3.5,
    borderRadius: 999,
  },
  voiceBarHead: {
    maxWidth: 4.5,
  },
  voiceFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
    minHeight: 16,
  },
  voiceDur: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as const,
    letterSpacing: 0.2,
  },
  voiceDurMine: {
    color: "rgba(255,255,255,0.75)",
  },
  voiceMicHint: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  voiceHint: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
    letterSpacing: 0.1,
  },
  voiceHintMine: {
    color: "rgba(255,255,255,0.55)",
  },
  speedChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderCurve: "continuous" as const,
  },
  speedChipMine: {
    backgroundColor: "rgba(255,255,255,0.26)",
  },
  speedChipThem: {
    backgroundColor: c.blueSoft,
  },
  speedText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.blue,
    fontVariant: ["tabular-nums"] as const,
  },
  speedTextMine: {
    color: "#fff",
  },
  bubbleRowSelected: {
    backgroundColor: c.blue + "22",
    marginHorizontal: -12,
    paddingHorizontal: 12,
    borderRadius: 0,
  },
  swipeDelete: {
    width: 80,
    marginVertical: 2,
    marginLeft: 8,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
  },
  swipeDeleteInner: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 3,
    paddingHorizontal: 8,
  },
  swipeDeleteText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  tombstoneBubble: {
    opacity: 0.9,
    minWidth: 176,
  },
  tombstoneRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
  },
  tombstoneText: {
    fontSize: 14,
    fontStyle: "italic" as const,
    color: c.muted3,
    fontWeight: "500" as const,
  },
  tombstoneTextMine: {
    color: "rgba(255,255,255,0.82)",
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
    gap: 4,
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
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  attachSub: {
    marginTop: 2,
    fontSize: 12,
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
    fontSize: 14,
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
