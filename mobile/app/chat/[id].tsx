/**
 * A conversation — direct, group or channel.
 *
 * WHAT THIS SCREEN KNOWS ABOUT THE THREE KINDS
 *
 * Almost nothing, deliberately. `loadConversationDetail` answers one question —
 * what is this, and what am I allowed to do in it — and everything else follows
 * from `canPost` and `kind`. A broadcast channel is not a special screen; it is
 * this screen with the composer replaced by the sentence that explains why
 * there isn't one.
 *
 * WHAT MOVED OUT
 *
 * This file was ~3,100 lines: bubbles, voice notes, an emoji tray, an attach
 * sheet and a composer, all inline. They are components now (see
 * `components/chat/`), because a screen nobody can read is a screen nobody can
 * safely change. What stayed is what genuinely belongs to the screen: the
 * message list and its ordering, realtime, the recorder, and the send path —
 * splitting a stop()/upload across a component boundary is how a cancelled
 * recording gets sent anyway.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as Clipboard from "expo-clipboard";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInUp, LinearTransition } from "react-native-reanimated";
import { AppIcon, ChatRoundDots } from "@/components/ui/app-icon";
import { ChatMediaViewer, type ChatMediaItem } from "@/components/chat-media-viewer";
import { TypingDots } from "@/components/typing-dots";
import { Touchable } from "@/components/ui/press";
import { AttachSheet } from "@/components/chat/attach-sheet";
import { Bubble, sameGroup } from "@/components/chat/message-bubble";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatHeader } from "@/components/chat/chat-header";
import { fetchPinned } from "@/lib/rooms";
import { ConversationDetailSheet } from "@/components/chat/conversation-detail-sheet";
import { QUICK_EMOJIS } from "@/components/chat/emoji-panel";
import { useChatStyles } from "@/components/chat/styles";
import {
  applyReadReceipts,
  deleteMessageRemote,
  getPeerLastReadAt,
  loadConversationDetail,
  loadMessages,
  loadSenderProfiles,
  mapDbMessage,
  markConversationRead,
  mergeThread,
  readOnlyReason,
  refreshConversationPreview,
  sendTextMessage,
  uploadChatAudioUri,
  type ChatMsg,
  type ChatPeer,
  type ConversationDetail,
  type LiveConv,
} from "@/lib/chat";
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
import { backOr } from "@/lib/navigation";
import {
  loadAnchor,
  loadDraft,
  saveAnchor,
  saveDraft,
  setActiveConversation,
} from "@/lib/chat-ui-state";
import { key, peek, put, update } from "@/lib/query-cache";
import { haptic } from "@/lib/haptics";
import { useMessageSounds } from "@/lib/message-sounds";
import { profilePath } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { confirm, toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

type ThreadCache = { messages: ChatMsg[]; detail: ConversationDetail | null };

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const s = useChatStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const { playSend, playReceive } = useMessageSounds();
  const playReceiveRef = useRef(playReceive);
  playReceiveRef.current = playReceive;
  const listRef = useRef<FlatList<ChatMsg>>(null);

  /* Announcements an admin pinned. The point of pinning is that it does not
     scroll away, so this cannot live in the thread — a pinned notice forty
     messages up is an ordinary message. Mirrors the web Channels page. */
  const [pins, setPins] = useState<{ id: string; text: string; at: string }[]>([]);
  useEffect(() => {
    let alive = true;
    setPins([]);
    void fetchPinned(id).then((rows) => {
      if (alive) setPins(rows);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  // Live meter from the recorder itself (authoritative duration).
  const recState = useAudioRecorderState(recorder, 100);

  /**
   * Synthetic threads: the welcome shell, and the named agents.
   *
   * Neither has a row in `conversations`, so everything below that talks to the
   * messaging tables — the cache key, drafts, the realtime channel, read
   * receipts — sits behind this. An agent conversation lives in `ai_threads`
   * instead (see lib/agent-chat).
   */
  const isAgent = isAgentConv(id);
  const serverThread = !!id && id !== "welcome" && !isAgent;
  const CHAT_KEY = serverThread && myId ? key("chat", String(id), myId) : null;
  const INBOX_KEY = myId ? key("conversations", myId) : null;
  const cachedThread = CHAT_KEY ? peek<ThreadCache>(CHAT_KEY) : undefined;

  const [detail, setDetail] = useState<ConversationDetail | null>(
    cachedThread?.detail ?? null,
  );
  /**
   * Has the server said what this thread is yet?
   *
   * The composer cannot be drawn before that answer without guessing, and both
   * guesses are bad: an input that vanishes on a broadcast channel, or a
   * read-only notice that flashes over an ordinary chat. So the composer waits,
   * which the cache usually makes instantaneous.
   */
  const [detailResolved, setDetailResolved] = useState(!!cachedThread?.detail);
  const [items, setItems] = useState<ChatMsg[]>(cachedThread?.messages ?? []);
  /** Agent persona behind this thread, when it is one. Names the header. */
  const [persona, setPersona] = useState<AiPersona | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  /** Names for group senders — a bubble in a room of forty needs one. */
  const [senders, setSenders] = useState<Map<string, ChatPeer>>(new Map());

  /**
   * Seeded from the saved draft, not empty.
   *
   * This screen is a stack route, so opening someone's profile from a chat and
   * coming back unmounts and remounts it. With the draft in plain useState,
   * that round trip silently threw away whatever was being typed.
   */
  const [text, setText] = useState(() => (serverThread ? loadDraft(String(id)) : ""));
  const [loading, setLoading] = useState(!cachedThread);
  const hasContentRef = useRef(!!cachedThread);

  useEffect(() => {
    if (!serverThread) return;
    saveDraft(String(id), text);
  }, [id, text, serverThread]);

  const [sending, setSending] = useState(false);
  const agentThreadRef = useRef<string | null>(null);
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
   * 'send' → upload + post · 'discard' → trash, never send · null → idle
   */
  const stopIntent = useRef<"send" | "discard" | null>(null);
  const stopping = useRef(false);
  /** Bubbles mounted after initial load animate in; history doesn't. */
  const loadedAt = useRef<number>(Infinity);
  const [viewerItem, setViewerItem] = useState<ChatMediaItem | null>(null);
  /** Is the reader at the live end of the thread? Drives auto-scroll. */
  const atBottomRef = useRef(true);
  const offsetRef = useRef(0);
  const didInitialScroll = useRef(false);

  const room = detail?.kind === "group" || detail?.kind === "channel";

  const clearInboxUnread = useCallback(() => {
    if (!INBOX_KEY || !serverThread) return;
    update<{ convs: LiveConv[] }>(
      INBOX_KEY,
      (current) => ({
        ...current,
        convs: current.convs.map((conv) =>
          conv.id === id && conv.unread !== 0 ? { ...conv, unread: 0 } : conv,
        ),
      }),
      { persist: true },
    );
  }, [INBOX_KEY, id, serverThread]);

  const recSecs = recording ? Math.floor((recState.durationMillis || 0) / 1000) : 0;

  const load = useCallback(async () => {
    if (!serverThread || !myId) {
      setLoading(false);
      return;
    }
    // Keep whatever is on screen while refreshing — never blank an open thread.
    if (!hasContentRef.current) setLoading(true);
    const [msgs, meta] = await Promise.all([
      loadMessages(id, myId),
      loadConversationDetail(id, myId),
    ]);

    /* Read receipts are a two-person idea. In a room of forty a tick meaning
       "somebody read it" means nothing, so groups and channels get none. */
    const peerRead = meta?.kind === "direct" ? await getPeerLastReadAt(id) : null;
    setPeerLastRead(peerRead);

    /**
     * Merge, never replace.
     *
     * load() and the realtime subscription both start on mount, so a message
     * arriving mid-fetch used to be wiped by the fetch resolving after it.
     * Merging also keeps row identity stable, which stops itemLayoutAnimation
     * re-running its spring over the whole thread every time this runs.
     */
    let merged: ChatMsg[] = [];
    setItems((prev) => {
      merged = applyReadReceipts(mergeThread(prev, msgs.messages), peerRead);
      return merged;
    });
    setDetail(meta);
    setDetailResolved(true);
    setLoading(false);
    hasContentRef.current = true;
    if (CHAT_KEY) put(CHAT_KEY, { messages: merged, detail: meta }, { persist: true });
    loadedAt.current = Date.now();
    clearInboxUnread();
    void markConversationRead(id);
  }, [id, myId, serverThread, CHAT_KEY, clearInboxUnread]);

  /**
   * Tell the notification layer which thread is open.
   *
   * An incoming message for THIS conversation should not raise a banner over
   * the conversation itself. Cleared on unmount so leaving restores banners.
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
  }, [id, serverThread]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Names for the people talking in a room.
   *
   * Only for groups and channels, only for senders not already known, and one
   * lookup for the whole visible thread rather than one per bubble.
   */
  useEffect(() => {
    if (!room) return;
    const missing = [
      ...new Set(
        items
          .filter((m) => m.from === "them" && m.kind !== "system" && m.senderId)
          .map((m) => m.senderId as string),
      ),
    ].filter((sid) => !senders.has(sid));
    if (!missing.length) return;
    let alive = true;
    void loadSenderProfiles(missing).then((found) => {
      if (!alive || !found.size) return;
      setSenders((prev) => {
        const next = new Map(prev);
        for (const [k, v] of found) next.set(k, v);
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [items, room, senders]);

  /**
   * Open an agent thread.
   *
   * History comes from `ai_threads` — the same rows the Unik AI screen writes —
   * so this is one continuous conversation with the agent rather than a second
   * one that forgets the first.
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
      if (p) setPersona(p);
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
            // Drop the matching optimistic bubble (prevents double sends showing).
            const cleaned = prev.filter((m) => {
              if (m.status !== "sending" || m.from !== "me") return true;
              if (m.kind !== mapped.kind) return true;
              if (m.kind === "text") {
                if (m.audioUrl || mapped.audioUrl) return m.audioUrl !== mapped.audioUrl;
                return m.text !== mapped.text;
              }
              return true;
            });
            // mergeThread sorts by created_at — appending assumed arrival order
            // matches send order, which is what put messages out of sequence.
            return applyReadReceipts(
              mergeThread(cleaned, [mapped]),
              peerLastReadRef.current,
            );
          });
          requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
          /* A system note is nobody's message: no sound, no haptic. It is the
             record of something that already happened. */
          if (mapped.from === "them" && mapped.kind !== "system") {
            haptic("light");
            playReceiveRef.current();
          }
          if (mapped.from === "them") {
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
        // Soft-delete → tombstone "This message was deleted".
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
          setItems((prev) => prev.map((m) => (m.id === mapped.id ? mapped : m)));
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
          /* My own row changing means my role, my mute or my departure — all of
             which change what this screen may do, so re-read the thread. */
          if (String(row.user_id) === myId) {
            void load();
            return;
          }
          const at = row.last_read_at ? String(row.last_read_at) : null;
          setPeerLastRead(at);
          setItems((prev) => applyReadReceipts(prev, at));
        },
      )
      .on(
        /* The thread itself changed — renamed, archived, or switched between a
           group and a broadcast channel. The last of those changes whether the
           composer should be there at all. */
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${id}`,
        },
        () => {
          if (myId) void loadConversationDetail(id, myId).then(setDetail);
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
    // peerLastRead is deliberately NOT a dependency — the handler reads it via
    // peerLastReadRef. With it here, each read receipt removed the channel and
    // resubscribed under a fresh topic, churning a subscription per receipt.
  }, [id, myId, serverThread, clearInboxUnread, load]);

  async function send(draftText?: string, audio?: { url: string; durationSec: number }) {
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
    playSend();
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));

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
        prev.map((m) => (m.id === optimistic.id ? { ...m, status: "failed" } : m)),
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
   * exchange has the rhythm of a person composing a reply.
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
    playReceive();
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }

  /** Soft-delete for everyone — WhatsApp / Hangouts tombstone. */
  async function deleteForEveryone(m: ChatMsg) {
    setSelected(null);
    if (m.deleted) return;
    const ok = await confirm({
      title: "Delete message?",
      message:
        "This message will be deleted for everyone. They'll see “This message was deleted”.",
      confirmLabel: "Delete",
      tone: "danger",
      icon: "trash-outline",
    });
    if (!ok) return;
    haptic("warning");
    const snapshot = m;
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
      if (stopIntent.current !== "send") return;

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
      if (stopIntent.current !== "send") return;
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
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      stopIntent.current = null;
      recorder.record();
      haptic("medium");
      setRecording(true);
    } catch {
      toastError("Could not start recording");
    }
  }

  const title = isAgent
    ? persona?.name || "Agent"
    : room
      ? detail?.title || "Conversation"
      : detail?.peer?.name || detail?.title || "Conversation";

  const avatarUrl = isAgent
    ? undefined
    : room
      ? detail?.avatarUrl
      : detail?.peer?.avatarUrl;

  /**
   * The composer waits for the answer.
   *
   * A synthetic thread can always post. A server thread cannot be drawn with an
   * input until `detail` says whether there should be one — a composer that
   * appears and then vanishes on a broadcast channel is worse than a beat of
   * nothing, and the cache means that beat is usually zero.
   */
  const canPost = !serverThread || (detail ? detail.canPost : false);
  const composerReady = !serverThread || detailResolved;
  const readOnlyText = detail
    ? readOnlyReason(detail) || "You cannot post in this conversation"
    : "This conversation is no longer available";

  const openIdentity = useCallback(() => {
    if (isAgent) return;
    if (room) {
      setDetailOpen(true);
      return;
    }
    const peerId = detail?.peer?.id;
    if (!peerId) return;
    router.push(profilePath({ id: peerId, handle: undefined, selfId: myId }) as never);
  }, [isAgent, room, detail, myId]);

  const openSender = useCallback(
    (senderId?: string) => {
      if (!senderId) return;
      router.push(profilePath({ id: senderId, handle: undefined, selfId: myId }) as never);
    },
    [myId],
  );

  /* Agent replies still show a typing footer; a real thread never does. */
  const footer = useMemo(
    () =>
      agentTyping ? (
        <Animated.View entering={FadeInUp.duration(160)} style={s.typingRow}>
          <View style={s.typingBubble}>
            <TypingDots color={colors.muted as string} />
          </View>
        </Animated.View>
      ) : null,
    [agentTyping, colors.muted, s],
  );

  return (
    /*
      A plain View, lifted by the measured keyboard height.

      KeyboardAvoidingView cannot do this job here: the app runs edge-to-edge, so
      the window is NOT resized when the IME opens and the keyboard simply draws
      on top of the composer. Reading the IME height and moving the composer
      ourselves is the only thing that survives that.
    */
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      <ChatHeader
        topInset={insets.top}
        title={title}
        avatarUrl={avatarUrl}
        detail={detail}
        isAgent={isAgent}
        agentTyping={agentTyping}
        selected={selected}
        onClearSelection={() => setSelected(null)}
        onCopy={(m) => void copyMessage(m)}
        onDelete={(m) => void deleteForEveryone(m)}
        onBack={() => backOr("/messages")}
        onOpenIdentity={openIdentity}
      />

      {pins.length > 0 ? (
        <View
          style={[
            pinStyles.strip,
            {
              marginTop: Math.max(insets.top, 8) + 58,
              backgroundColor: colors.softBlue,
              borderColor: colors.hairline,
            },
          ]}
        >
          {pins.map((pin) => (
            <View key={pin.id} style={pinStyles.row}>
              <AppIcon name="megaphone" size={13} color={colors.blue} />
              <Text style={[pinStyles.text, { color: colors.text }]} numberOfLines={4}>
                {pin.text}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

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
            /* The strip already cleared the header, so clearing it again here
               would open a second gap the width of the whole bar. */
            { paddingTop: pins.length > 0 ? 10 : Math.max(insets.top, 8) + 58 },
            items.length === 0 && s.threadEmpty,
          ]}
          showsVerticalScrollIndicator={false}
          /**
           * Pin to the bottom only when the reader is already there — this used
           * to scrollToEnd on EVERY content-size change, which yanked the offset
           * through every frame of a spring and dragged the view back down while
           * someone was reading history.
           */
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            const fromBottom =
              contentSize.height - contentOffset.y - layoutMeasurement.height;
            atBottomRef.current = fromBottom < 120;
            offsetRef.current = contentOffset.y;
          }}
          scrollEventThrottle={64}
          onContentSizeChange={() => {
            if (!didInitialScroll.current) {
              didInitialScroll.current = true;
              /* Land where they left off. Being at the live end is the usual
                 case and still means the bottom; only someone who had scrolled
                 up to read history gets their offset back. */
              const anchor = id ? loadAnchor(String(id)) : null;
              if (anchor && !anchor.atBottom && anchor.offsetY > 0) {
                listRef.current?.scrollToOffset({ offset: anchor.offsetY, animated: false });
              } else {
                listRef.current?.scrollToEnd({ animated: false });
              }
              return;
            }
            if (atBottomRef.current) listRef.current?.scrollToEnd({ animated: false });
          }}
          ListFooterComponent={footer}
          ListEmptyComponent={
            <View style={s.emptyThread}>
              <View style={s.emptyOrb}>
                <ChatRoundDots size={30} color={colors.blue as string} weight="Filled" />
              </View>
              <Text style={s.emptyTitle}>
                {canPost ? "Say hello" : "Nothing posted yet"}
              </Text>
              <Text style={s.emptySub}>
                {canPost
                  ? "Send a message, a photo, or a voice note to get started."
                  : "When the team posts an announcement, it appears here."}
              </Text>
              {canPost ? (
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
              ) : null}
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
            /* A name goes above the first incoming bubble of a run, and only in
               a room. Repeating it down a paragraph is noise; putting it on a
               two-person thread is nonsense. */
            const showSender =
              room &&
              item.from === "them" &&
              item.kind !== "system" &&
              !(prev && prev.from === "them" && prev.senderId === item.senderId && !showDay);
            const senderName = showSender
              ? senders.get(item.senderId ?? "")?.name || "Member"
              : undefined;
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
                  senderName={senderName}
                  onSenderPress={() => openSender(item.senderId)}
                  onLongPress={() => {
                    if (item.deleted || item.kind === "system") return;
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

      {composerReady ? (
      <ChatComposer
        text={text}
        onChangeText={setText}
        onSend={(value) => void send(value)}
        sending={sending}
        emojiOpen={emojiOpen}
        onToggleEmoji={setEmojiOpen}
        onAttach={() => setAttachOpen(true)}
        recording={recording}
        recSecs={recSecs}
        onToggleRecord={() => void toggleRecord()}
        onDiscardRecording={() => void finishRecording("discard")}
        canPost={canPost}
        readOnlyMessage={readOnlyText}
        keyboardInset={kb}
        bottomInset={insets.bottom}
      />
      ) : null}

      {/* Attachment viewer: pinch zoom, pan, double-tap, and a download that
          saves photos to the gallery / opens files in the system handler. */}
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

      {detailOpen && detail && room ? (
        <ConversationDetailSheet
          detail={detail}
          myId={myId}
          onClose={() => setDetailOpen(false)}
          onChanged={() => void load()}
          onLeft={() => {
            setDetailOpen(false);
            backOr("/messages");
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Announcements an admin pinned, held above the scroll.
 *
 * The point of pinning is that it does NOT scroll away with the chat, so this
 * cannot live in the thread — a pinned notice sitting forty messages up is an
 * ordinary message. It mirrors the strip on the web Channels page.
 *
 * A direct message never has one, and the query simply comes back empty; there
 * is no kind check here because "has someone pinned anything" is the question
 * that actually matters, and a pinned message in a DM would be worth showing
 * too if the product ever allows it.
 */
const pinStyles = StyleSheet.create({
  strip: {
    marginHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  row: { flexDirection: "row", gap: 7, alignItems: "flex-start" },
  text: { flex: 1, fontSize: 12, lineHeight: 17 },
});
