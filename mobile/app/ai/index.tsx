/**
 * Unik AI — mobile business assistant (web /ai parity).
 *
 * Chat-first, like the ChatGPT / Gemini / Claude / Grok apps: a calm greeting,
 * four business prompts, and one composer pinned to the bottom. Modules,
 * agents and named personas live behind the composer's "+" as Tools; the one
 * in use shows as a chip above the input. History is a left drawer.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedKeyboard,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import {
  AppIcon,
  ArrowUp,
  ChevronLeft,
  Copy,
  Menu,
  Plus,
  RotateCw,
  Share2,
  Sparkles,
  X,
} from "@/components/ui/app-icon";
import * as Clipboard from "expo-clipboard";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandFill } from "@/components/ui/premium";
import {
  AI_AGENTS,
  AI_MODULES,
  askUnikAi,
  listAiPersonas,
  makeAiMessage,
  makeUserMessage,
  type AiMessage,
  type AiPersona,
  type AiRef,
} from "@/lib/ai";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSession } from "@/providers/session-provider";
import { AiMarkdown } from "@/components/ai-markdown";
import { AiRefCards } from "@/components/ai-ref-cards";
import { AiHistorySheet } from "@/components/ai-history-sheet";
import { TypingDots } from "@/components/typing-dots";
import { loadAiThread, streamAiAnswer } from "@/lib/ai-history";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { useGoBack } from "@/providers/back-provider";
import { haptic } from "@/lib/haptics";
import { toastInfo, toastSuccess } from "@/lib/feedback";

type AccentKey = "brand" | "market" | "events" | "learn" | "gold" | "ai" | "green";

/** A prompt tool picked from the "+" sheet (module or agent shortcut). */
type Tool = { id: string; title: string; icon: string; accent: AccentKey; prompt: string };

const TOOLS: Tool[] = [
  ...AI_MODULES.map((m) => ({ id: m.id, title: m.title, icon: m.icon, accent: m.accent, prompt: m.prompt, desc: m.desc })),
];
const AGENT_TOOLS = AI_AGENTS.map((a) => ({
  id: `agent-${a.id}`,
  title: a.name,
  desc: a.desc,
  icon: a.icon === "handshake-outline" ? "people-outline" : a.icon,
  accent: a.accent as AccentKey,
  prompt: a.prompt,
}));

/** The four empty-state prompts — the modules that read the member's own business. */
const SUGGESTIONS = ["advisor", "leads", "health", "content"]
  .map((id) => AI_MODULES.find((m) => m.id === id))
  .filter((m): m is (typeof AI_MODULES)[number] => !!m);

const HEADER_ROW = 52;

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Working late";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function useAccentMap() {
  const { colors } = useTheme();
  return (a: AccentKey) => {
    switch (a) {
      case "market":
        return { fg: colors.market, bg: colors.softGold };
      case "events":
        return { fg: colors.events, bg: colors.softTeal };
      case "learn":
        return { fg: colors.learn, bg: colors.softPurple };
      case "gold":
        return { fg: colors.gold, bg: colors.softGold };
      case "ai":
        return { fg: colors.ai, bg: colors.softPurple };
      case "green":
        return { fg: colors.green, bg: colors.softMint };
      default:
        return { fg: colors.blue, bg: colors.blueSoft };
    }
  };
}

export default function UnikAiScreen() {
  const { colors } = useTheme();
  const t = useT();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const goBack = useGoBack();
  /*
    The keyboard is tracked on the UI thread, frame by frame, on both OSes, so
    the composer rides the keyboard instead of snapping after it (Android
    edge-to-edge only reports keyboardDidShow once the slide has finished).
  */
  const keyboard = useAnimatedKeyboard({
    isStatusBarTranslucentAndroid: true,
    isNavigationBarTranslucentAndroid: true,
  });
  const safeBottom = insets.bottom;
  const kbLift = useAnimatedStyle(() => ({ paddingBottom: keyboard.height.value }));
  /* Safe-area padding melts away as the keyboard rises, continuously. */
  const composerPad = useAnimatedStyle(() => ({
    paddingBottom: Math.max(8, safeBottom - keyboard.height.value),
  }));
  const { session, me } = useSession();
  const myId = session?.user?.id ?? null;
  const accentOf = useAccentMap();
  const listRef = useRef<FlatList<AiMessage>>(null);
  const inputRef = useRef<TextInput>(null);

  /** True while the reader is at (or near) the newest message. Auto-scroll
   *  only follows the answer while this holds. */
  const pinned = useSharedValue(true);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      pinned.value =
        e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 96;
    },
  });

  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  /** Tokens arriving right now, before they become a finished message. */
  const [live, setLive] = useState("");
  const liveRef = useRef("");
  const [streaming, setStreaming] = useState(false);
  const [progress, setProgress] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  /** Conversation the gateway is appending to, so a chat stays one thread. */
  const [threadId, setThreadId] = useState<string | null>(null);
  /** Link cards per answer, keyed by message id. */
  const [refs, setRefs] = useState<Record<string, AiRef[]>>({});
  const refsFor = (id: string) => refs[id] ?? [];
  const [offline, setOffline] = useState(false);
  /** The named agent this conversation is with — held for the whole thread. */
  const [agent, setAgent] = useState<AiPersona | null>(null);
  const [personas, setPersonas] = useState<AiPersona[]>([]);
  /** Tool picked from "+" — shown as a chip; cleared once its prompt is sent. */
  const [tool, setTool] = useState<Tool | null>(null);
  /** Answer that ended without the gateway's done event (stall, drop, error). */
  const [interruptedId, setInterruptedId] = useState<string | null>(null);

  /** Each request takes a ticket; Stop (or a new chat) voids it, so a late
   *  answer from a cancelled request is dropped instead of appended. */
  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    void listAiPersonas().then((rows) => {
      if (alive) setPersonas(rows);
    });
    return () => {
      alive = false;
    };
  }, []);

  const started = messages.length > 0 || thinking;
  const firstName = (me?.name ?? "").trim().split(/\s+/)[0] ?? "";

  const scrollEnd = useCallback(
    (force = true) => {
      if (force) pinned.value = true;
      requestAnimationFrame(() => {
        if (pinned.value) listRef.current?.scrollToEnd({ animated: true });
      });
    },
    [pinned],
  );

  /* Content grew or the viewport shrank. Snap — not animate — so overlapping
     scroll animations never fight while an answer streams. */
  const followEnd = useCallback(() => {
    if (pinned.value) listRef.current?.scrollToEnd({ animated: false });
  }, [pinned]);

  useEffect(() => {
    if (started) scrollEnd(false);
  }, [messages.length, thinking, started, scrollEnd]);

  const bubbleToText = (m: AiMessage) =>
    m.bullets?.length ? m.bullets.map((b) => `• ${b}`).join("\n") : m.text;

  function resetLive() {
    liveRef.current = "";
    setLive("");
    setStreaming(false);
    setProgress(0);
  }

  /** Stream first; fall back to the buffered gateway call if streaming fails. */
  async function answer(
    prompt: string,
    history: { role: "user" | "assistant"; content: string }[],
  ) {
    const run = ++runRef.current;
    setInterruptedId(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    resetLive();
    setProgress(0.05);
    try {
      let first = true;
      const streamed = await streamAiAnswer({
        prompt,
        threadId,
        agent: agent?.key ?? null,
        signal: ctrl.signal,
        onDelta: (delta) => {
          if (runRef.current !== run) return;
          if (first) {
            first = false;
            setStreaming(true);
          }
          liveRef.current += delta;
          setLive(liveRef.current);
          setProgress((p) => Math.min(0.92, p + 0.02));
        },
      });
      if (runRef.current !== run) return;
      const msg = makeAiMessage(streamed.text);
      setMessages((m) => [...m, msg]);
      if (streamed.interrupted) setInterruptedId(msg.id);
      if (streamed.threadId) setThreadId(streamed.threadId);
      if (streamed.refs?.length) setRefs((r) => ({ ...r, [msg.id]: streamed.refs }));
      resetLive();
      setThinking(false);
      setOffline(false);
      scrollEnd(false);
      return;
    } catch {
      if (runRef.current !== run) return;
      resetLive();
    }

    const res = await askUnikAi({
      prompt,
      userId: myId,
      history,
      threadId,
      agent: agent?.key ?? null,
    });
    if (runRef.current !== run) return;
    setThinking(false);
    setMessages((m) => [...m, res.message]);
    if (res.threadId) setThreadId(res.threadId);
    if (res.refs?.length) setRefs((r) => ({ ...r, [res.message.id]: res.refs! }));
    setOffline(!!res.offline);
    scrollEnd(false);
  }

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || thinking) return;
    haptic("light");
    const userMsg = makeUserMessage(text);
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setTool(null);
    setThinking(true);
    scrollEnd();
    const history = [...messages, userMsg].map((m) => ({
      role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
      content: bubbleToText(m),
    }));
    await answer(text, history);
  }

  /** Stop the answer in flight; whatever was already written is kept. */
  function stop() {
    if (!thinking) return;
    haptic("selection");
    runRef.current++;
    abortRef.current?.abort();
    const partial = liveRef.current.trim();
    if (partial) setMessages((m) => [...m, makeAiMessage(liveRef.current)]);
    resetLive();
    setThinking(false);
    abortRef.current = null;
  }

  /** Re-ask the last user prompt, replacing the trailing AI reply. */
  async function regenerate() {
    if (thinking) return;
    let idx = messages.length - 1;
    while (idx >= 0 && messages[idx].role !== "user") idx--;
    if (idx < 0) return;
    const prompt = messages[idx].text;
    const upto = messages.slice(0, idx + 1);
    setMessages(upto);
    setThinking(true);
    haptic("selection");
    scrollEnd();
    await answer(
      prompt,
      upto.map((m) => ({
        role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
        content: bubbleToText(m),
      })),
    );
  }

  function newChat() {
    runRef.current++;
    abortRef.current?.abort();
    resetLive();
    setMessages([]);
    setAgent(null);
    setTool(null);
    setThreadId(null);
    setRefs({});
    setThinking(false);
    setInput("");
    setInterruptedId(null);
  }

  /** Open a conversation with a named agent, on their greeting. */
  function startAgent(p: AiPersona) {
    haptic("light");
    newChat();
    setAgent(p);
    setMessages(p.greeting ? [makeAiMessage(p.greeting)] : []);
    scrollEnd();
  }

  /** Pick a tool: it becomes the active chip and drafts its prompt to edit or send. */
  function pickTool(tl: Tool) {
    haptic("selection");
    setTool(tl);
    setInput(tl.prompt);
    setToolsOpen(false);
    setTimeout(() => inputRef.current?.focus(), 250);
  }

  async function copyMessage(m: AiMessage) {
    const text = bubbleToText(m);
    if (!text.trim()) return;
    await Clipboard.setStringAsync(text);
    haptic("success");
    toastSuccess("Copied");
  }

  function shareMessage(m: AiMessage) {
    const text = bubbleToText(m);
    if (!text.trim()) return;
    void Share.share({ message: text }).catch(() => {});
  }

  const agentIcon = agent?.icon ?? "sparkles";
  const agentColor = agent ? accentOf(agent.accent as AccentKey).fg : null;

  /** Mark + name above every answer — identical for live and finished
   *  answers, so the hand-over between them does not move. */
  const answerHead = (extra?: ReactNode) => (
    <View style={s.aiHead}>
      {agentColor ? (
        <View style={[s.aiMark, { backgroundColor: agentColor }]}>
          <AppIcon name={agentIcon} size={12} color="#fff" strokeWidth={2.2} />
        </View>
      ) : (
        <BrandFill radius={11} style={s.aiMark}>
          <AppIcon name="sparkles" size={12} color="#fff" strokeWidth={2.2} />
        </BrandFill>
      )}
      <Text style={s.aiLabel}>{agent?.name ?? "Unik AI"}</Text>
      {extra}
    </View>
  );

  const canSend = !!input.trim() && !thinking;
  const placeholder = agent
    ? `Message ${agent.name}…`
    : started
      ? "Ask a follow-up…"
      : "Ask about your business…";

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header — back · history · title · new chat. Neutral, like the chat apps. */}
      <View style={[s.header, { paddingTop: insets.top }]}>
        <Touchable onPress={() => goBack()} hitSlop={8} style={s.headBtn} accessibilityLabel="Go back">
          <ChevronLeft size={22} color={colors.text} strokeWidth={2.2} />
        </Touchable>
        <Touchable
          onPress={() => setHistoryOpen(true)}
          hitSlop={8}
          style={s.headBtn}
          accessibilityLabel="Chat history"
        >
          <Menu size={20} color={colors.text} strokeWidth={2.1} />
        </Touchable>
        <View style={s.headTitleWrap}>
          <Text style={s.headTitle} numberOfLines={1}>
            {t("Unik AI")}
          </Text>
          <Text style={s.headSub} numberOfLines={1}>
            {offline ? "Offline mode · practical tips" : agent ? agent.name : "Business assistant"}
          </Text>
        </View>
        <Touchable
          onPress={() => {
            haptic("light");
            newChat();
          }}
          hitSlop={8}
          style={[s.headBtn, !started && !agent && s.headBtnOff]}
          disabled={!started && !agent}
          accessibilityLabel="New chat"
        >
          <AppIcon name="create-outline" size={20} color={colors.text} strokeWidth={2.1} />
        </Touchable>
      </View>

      {/* One animated bottom padding, driven by the keyboard on the UI thread,
          lifts empty state and chat alike. No KeyboardAvoidingView on top. */}
      <Animated.View style={[{ flex: 1 }, kbLift]}>
        {!started ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={s.emptyWrap}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <Animated.View entering={FadeIn.duration(260)} style={s.greetBlock}>
              <BrandFill radius={18} style={s.greetMark}>
                <Sparkles size={18} color="#fff" strokeWidth={2.2} />
              </BrandFill>
              <Text style={s.greetTitle}>
                {greeting()}
                {firstName ? `, ${firstName}` : ""}
              </Text>
              <Text style={s.greetSub}>
                How can I help your business today? I read your live profile,
                catalogue, RFQs and network.
              </Text>
            </Animated.View>

            <View style={s.suggestGrid}>
              {SUGGESTIONS.map((m, i) => {
                const ac = accentOf(m.accent);
                return (
                  <Animated.View
                    key={m.id}
                    entering={FadeInDown.delay(60 + 40 * i).duration(240)}
                    style={s.suggestHalf}
                  >
                    <Touchable
                      onPress={() => void send(m.prompt)}
                      scaleTo={0.97}
                      haptics="selection"
                      style={s.suggestCard}
                      accessibilityLabel={m.prompt}
                    >
                      <AppIcon name={m.icon} size={17} color={ac.fg} strokeWidth={2} />
                      <Text style={s.suggestTitle} numberOfLines={1}>
                        {m.title}
                      </Text>
                      <Text style={s.suggestText} numberOfLines={3}>
                        {m.prompt}
                      </Text>
                    </Touchable>
                  </Animated.View>
                );
              })}
            </View>

            {/* Named personas — one tap starts a conversation in their voice. */}
            {personas.length > 0 ? (
              /* A plain wrapping row. A nested horizontal ScrollView here
                 inherited ScrollView's default flexGrow:1 inside the
                 flexGrow/flex-end empty-state column, swelling to fill the
                 free space and stretching each pill into a tall capsule. */
              <View style={s.personaStrip}>
                {personas.map((p) => {
                  const ac = accentOf(p.accent as AccentKey);
                  return (
                    <Touchable
                      key={p.key}
                      onPress={() => startAgent(p)}
                      style={s.personaPill}
                      accessibilityLabel={`Talk to ${p.name}`}
                    >
                      <View style={[s.personaDot, { backgroundColor: ac.fg }]}>
                        <Text style={s.personaDotText}>{initialsOf(p.name)}</Text>
                      </View>
                      <Text style={s.personaPillText} numberOfLines={1}>
                        Talk to {p.name}
                      </Text>
                    </Touchable>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        ) : (
          <Animated.FlatList
            contentInsetAdjustmentBehavior="never"
            ref={listRef as never}
            style={{ flex: 1 }}
            data={messages}
            keyExtractor={(m) => m.id}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={9}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onContentSizeChange={followEnd}
            onLayout={followEnd}
            contentContainerStyle={s.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            ListFooterComponent={
              thinking ? (
                /* Same layout as a finished answer (head + body), so the moment
                   the stream becomes a message nothing moves. */
                <View style={s.aiBlock}>
                  {answerHead(
                    !streaming ? (
                      <Text style={s.aiProgress}>
                        {Math.round(Math.max(progress, 0.05) * 100)}%
                      </Text>
                    ) : null,
                  )}
                  {streaming ? (
                    <AiMarkdown text={live} />
                  ) : (
                    <View style={s.typingRow}>
                      <TypingDots color={colors.muted} />
                    </View>
                  )}
                </View>
              ) : null
            }
            renderItem={({ item, index }) =>
              item.role === "user" ? (
                <Animated.View entering={FadeIn.duration(140)} style={s.userBubble}>
                  <Text selectable style={s.userText}>
                    {item.text}
                  </Text>
                </Animated.View>
              ) : (
                <View style={s.aiBlock}>
                  {answerHead()}
                  <AiMarkdown text={bubbleToText(item)} />
                  <AiRefCards refs={refsFor(item.id)} />
                  {item.id === interruptedId && index === messages.length - 1 && !thinking ? (
                    <Touchable
                      onPress={() => void regenerate()}
                      style={s.interrupted}
                      accessibilityLabel="Answer interrupted. Retry"
                    >
                      <Text style={s.interruptedText}>Answer interrupted · </Text>
                      <Text style={[s.interruptedText, { color: colors.blue, fontWeight: "800" }]}>Retry</Text>
                    </Touchable>
                  ) : null}
                  <View style={s.aiActions}>
                    <Touchable
                      onPress={() => void copyMessage(item)}
                      style={s.aiActionBtn}
                      hitSlop={6}
                      accessibilityLabel="Copy answer"
                    >
                      <Copy size={16} color={colors.muted} strokeWidth={2} />
                    </Touchable>
                    <Touchable
                      onPress={() => shareMessage(item)}
                      style={s.aiActionBtn}
                      hitSlop={6}
                      accessibilityLabel="Share answer"
                    >
                      <Share2 size={16} color={colors.muted} strokeWidth={2} />
                    </Touchable>
                    {index === messages.length - 1 && !thinking ? (
                      <Touchable
                        onPress={() => void regenerate()}
                        style={s.aiActionBtn}
                        hitSlop={6}
                        accessibilityLabel="Regenerate answer"
                      >
                        <RotateCw size={16} color={colors.muted} strokeWidth={2} />
                      </Touchable>
                    ) : null}
                  </View>
                </View>
              )
            }
          />
        )}

        {/* Composer — pinned; its height only changes with the text. */}
        <Animated.View style={[s.composer, composerPad]}>
          {tool || agent ? (
            <View style={s.chipRow}>
              {agent ? (
                <View style={s.modeChip}>
                  <View style={[s.modeDot, { backgroundColor: agentColor ?? colors.blue }]} />
                  <Text style={s.modeChipText} numberOfLines={1}>
                    {agent.name}
                  </Text>
                  <Touchable
                    onPress={() => setAgent(null)}
                    hitSlop={8}
                    accessibilityLabel={`Stop talking to ${agent.name}`}
                  >
                    <X size={13} color={colors.muted} strokeWidth={2.4} />
                  </Touchable>
                </View>
              ) : null}
              {tool ? (
                <View style={s.modeChip}>
                  <AppIcon name={tool.icon} size={13} color={accentOf(tool.accent).fg} strokeWidth={2.2} />
                  <Text style={s.modeChipText} numberOfLines={1}>
                    {tool.title}
                  </Text>
                  <Touchable
                    onPress={() => {
                      if (input === tool.prompt) setInput("");
                      setTool(null);
                    }}
                    hitSlop={8}
                    accessibilityLabel={`Remove ${tool.title}`}
                  >
                    <X size={13} color={colors.muted} strokeWidth={2.4} />
                  </Touchable>
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={s.pill}>
            <Touchable
              onPress={() => setToolsOpen(true)}
              style={s.plusBtn}
              hitSlop={6}
              accessibilityLabel="Tools and agents"
            >
              <Plus size={20} color={colors.text} strokeWidth={2.1} />
            </Touchable>
            <TextInput
              ref={inputRef}
              value={input}
              onChangeText={setInput}
              placeholder={placeholder}
              placeholderTextColor={colors.muted3}
              style={s.composerInput}
              multiline
              maxLength={2000}
            />
            {thinking ? (
              <Touchable onPress={stop} accessibilityLabel="Stop answering">
                <View style={[s.sendBtn, { backgroundColor: colors.text }]}>
                  <View style={[s.stopSquare, { backgroundColor: colors.bg }]} />
                </View>
              </Touchable>
            ) : canSend ? (
              <Touchable onPress={() => void send(input)} accessibilityLabel="Send">
                <BrandFill radius={18} style={s.sendBtn}>
                  <ArrowUp size={18} color="#fff" strokeWidth={2.6} />
                </BrandFill>
              </Touchable>
            ) : (
              <View style={[s.sendBtn, s.sendOff]}>
                <ArrowUp size={18} color={colors.muted3} strokeWidth={2.6} />
              </View>
            )}
          </View>
          {!myId ? (
            <Touchable
              onPress={() => {
                toastInfo("Sign in", "Sign in for personalised AI answers.");
                router.push("/(auth)/login" as never);
              }}
              style={s.footHint}
            >
              <Text style={[s.footHintText, { color: colors.blue }]}>
                Sign in for personalised answers →
              </Text>
            </Touchable>
          ) : (
            <Text style={s.footNote}>Unik AI can make mistakes. Every decision stays yours.</Text>
          )}
        </Animated.View>
      </Animated.View>

      <ToolsSheet
        visible={toolsOpen}
        onClose={() => setToolsOpen(false)}
        onPickTool={pickTool}
        personas={personas}
        activeAgent={agent?.key ?? null}
        onPickPersona={(p) => {
          setToolsOpen(false);
          startAgent(p);
        }}
      />

      <AiHistorySheet
        visible={historyOpen}
        activeThreadId={threadId}
        onClose={() => setHistoryOpen(false)}
        onNewChat={newChat}
        onOpenThread={(id, savedAgent) => {
          void loadAiThread(id).then((rows) => {
            newChat();
            setThreadId(id);
            /* Resume in the voice the chat was held in. */
            setAgent(savedAgent ? (personas.find((p) => p.key === savedAgent) ?? null) : null);
            setMessages(
              rows.map((r) =>
                r.role === "user" ? makeUserMessage(r.content) : makeAiMessage(r.content),
              ),
            );
            scrollEnd();
          });
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * Tools sheet — the "+" menu: modules, agents, personas.
 * ------------------------------------------------------------------ */

function ToolsSheet({
  visible,
  onClose,
  onPickTool,
  personas,
  activeAgent,
  onPickPersona,
}: {
  visible: boolean;
  onClose: () => void;
  onPickTool: (t: Tool) => void;
  personas: AiPersona[];
  activeAgent: string | null;
  onPickPersona: (p: AiPersona) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const accentOf = useAccentMap();

  const sections = useMemo(
    () => [
      { label: "Tools", items: TOOLS as (Tool & { desc?: string })[] },
      { label: "Agents", items: AGENT_TOOLS as (Tool & { desc?: string })[] },
    ],
    [],
  );

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom + 10, 18) }]}>
        <View style={s.handle} />
        <ScrollView showsVerticalScrollIndicator={false}>
          {personas.length > 0 ? (
            <View style={s.sheetSection}>
              <Text style={s.sheetLabel}>TALK TO</Text>
              {personas.map((p) => {
                const ac = accentOf(p.accent as AccentKey);
                const active = p.key === activeAgent;
                return (
                  <Touchable
                    key={p.key}
                    onPress={() => onPickPersona(p)}
                    style={[s.sheetRow, active && { backgroundColor: colors.blueSoft }]}
                    accessibilityLabel={`Talk to ${p.name}`}
                  >
                    <View style={[s.sheetAvatar, { backgroundColor: ac.fg }]}>
                      <Text style={s.personaDotText}>{initialsOf(p.name)}</Text>
                    </View>
                    <View style={s.sheetBody}>
                      <Text style={s.sheetTitle} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={s.sheetDesc} numberOfLines={1}>
                        {p.tagline}
                      </Text>
                    </View>
                  </Touchable>
                );
              })}
            </View>
          ) : null}
          {sections.map((sec) => (
            <View key={sec.label} style={s.sheetSection}>
              <Text style={s.sheetLabel}>{sec.label.toUpperCase()}</Text>
              {sec.items.map((tl) => {
                const ac = accentOf(tl.accent);
                return (
                  <Touchable
                    key={tl.id}
                    onPress={() => onPickTool(tl)}
                    style={s.sheetRow}
                    accessibilityLabel={tl.title}
                  >
                    <View style={[s.sheetIcon, { backgroundColor: ac.bg }]}>
                      <AppIcon name={tl.icon} size={17} color={ac.fg} strokeWidth={2} />
                    </View>
                    <View style={s.sheetBody}>
                      <Text style={s.sheetTitle} numberOfLines={1}>
                        {tl.title}
                      </Text>
                      {tl.desc ? (
                        <Text style={s.sheetDesc} numberOfLines={1}>
                          {tl.desc}
                        </Text>
                      ) : null}
                    </View>
                  </Touchable>
                );
              })}
            </View>
          ))}
          <Text style={s.sheetNote}>
            Answers are written against your live account — profile, business,
            catalogue, RFQs & quotes, network. Message text is never read.
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },

  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 6,
    backgroundColor: c.bg,
  },
  headBtn: {
    width: 40,
    height: HEADER_ROW,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  headBtnOff: { opacity: 0.35 },
  headTitleWrap: { flex: 1, alignItems: "center" as const, minWidth: 0 },
  headTitle: { fontSize: 16.5, fontWeight: "800" as const, color: c.text, letterSpacing: -0.2 },
  headSub: { fontSize: 11.5, fontWeight: "600" as const, color: c.muted3, marginTop: 1 },

  emptyWrap: {
    flexGrow: 1,
    justifyContent: "flex-end" as const,
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 12,
  },
  greetBlock: { paddingHorizontal: 4, marginBottom: 22 },
  greetMark: {
    width: 36,
    height: 36,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 14,
  },
  greetTitle: {
    fontSize: 28,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.8,
    lineHeight: 34,
  },
  greetSub: {
    marginTop: 6,
    fontSize: 15,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 21,
  },
  suggestGrid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 10 },
  suggestHalf: { width: "48%", flexGrow: 1, minWidth: "46%" },
  suggestCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 13,
    minHeight: 112,
    gap: 6,
  },
  suggestTitle: { fontSize: 13.5, fontWeight: "800" as const, color: c.text },
  suggestText: { fontSize: 12.5, fontWeight: "500" as const, color: c.muted, lineHeight: 17 },
  personaStrip: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingTop: 14,
  },
  personaPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingLeft: 5,
    paddingRight: 13,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: c.card2,
    alignSelf: "flex-start" as const,
    maxWidth: "100%",
  },
  personaDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  personaDotText: { fontSize: 11, fontWeight: "900" as const, color: "#fff" },
  personaPillText: { fontSize: 12.5, fontWeight: "700" as const, color: c.text },

  listContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 22 },
  userBubble: {
    alignSelf: "flex-end" as const,
    maxWidth: "84%",
    backgroundColor: c.card2,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 22,
    borderCurve: "continuous" as const,
  },
  userText: { fontSize: 15.5, fontWeight: "500" as const, color: c.text, lineHeight: 22 },
  /* Assistant answers run full width with no bubble: long markdown and tables
     get the whole line. */
  aiBlock: { alignSelf: "stretch" as const },
  aiHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
    height: 22,
    marginBottom: 8,
  },
  aiMark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  aiLabel: { fontSize: 12.5, fontWeight: "800" as const, color: c.text, letterSpacing: 0.1 },
  aiProgress: {
    fontSize: 11.5,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums" as const],
  },
  typingRow: { height: 23, justifyContent: "center" as const },
  interrupted: { flexDirection: "row" as const, alignItems: "center" as const, marginTop: 8, alignSelf: "flex-start" as const },
  interruptedText: { fontSize: 12.5, fontWeight: "600" as const, color: c.muted },
  aiActions: { flexDirection: "row" as const, gap: 2, marginTop: 8, marginLeft: -8 },
  aiActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  composer: { backgroundColor: c.bg, paddingHorizontal: 12, paddingTop: 6 },
  chipRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginBottom: 6 },
  modeChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    maxWidth: 240,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  modeDot: { width: 8, height: 8, borderRadius: 4 },
  modeChipText: { fontSize: 12.5, fontWeight: "700" as const, color: c.text, flexShrink: 1 },
  pill: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 4,
    backgroundColor: c.card,
    borderRadius: 26,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 6,
    minHeight: 52,
  },
  plusBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  composerInput: {
    flex: 1,
    maxHeight: 132,
    fontSize: 15.5,
    fontWeight: "500" as const,
    color: c.text,
    paddingHorizontal: 6,
    paddingTop: 9,
    paddingBottom: 9,
    textAlignVertical: "center" as const,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sendOff: { backgroundColor: c.card2 },
  stopSquare: { width: 12, height: 12, borderRadius: 2.5 },
  footHint: { marginTop: 6, alignItems: "center" as const },
  footHintText: { fontSize: 12, fontWeight: "700" as const },
  footNote: {
    marginTop: 6,
    textAlign: "center" as const,
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted3,
  },

  backdrop: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 12,
    paddingTop: 8,
    maxHeight: "80%",
  },
  handle: {
    alignSelf: "center" as const,
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginBottom: 8,
  },
  sheetSection: { marginTop: 10 },
  sheetLabel: {
    color: c.muted3,
    fontSize: 10.5,
    fontWeight: "900" as const,
    letterSpacing: 1.1,
    marginBottom: 4,
    paddingHorizontal: 8,
  },
  sheetRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 9,
    borderRadius: 14,
  },
  sheetIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sheetAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sheetBody: { flex: 1, minWidth: 0, gap: 1 },
  sheetTitle: { fontSize: 14.5, fontWeight: "700" as const, color: c.text },
  sheetDesc: { fontSize: 12.5, fontWeight: "500" as const, color: c.muted },
  sheetNote: {
    fontSize: 11.5,
    lineHeight: 16,
    color: c.muted3,
    paddingHorizontal: 8,
    marginTop: 14,
    marginBottom: 4,
  },
}));
