/**
 * Unik AI — mobile copilot (web /ai parity).
 * Launchpad modules · agents · chat · ai-gateway with offline fallback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  Sparkles,
  Send,
  ArrowRight,
  MessageSquare,
  Copy,
  RotateCw,
} from "@/components/ui/app-icon";
import * as Clipboard from "expo-clipboard";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  AI_AGENTS,
  listAiPersonas,
  type AiPersona,
  AI_MODULES,
  AI_STARTERS,
  askUnikAi,
  type AiRef,
  makeAiMessage,
  makeUserMessage,
  type AiAgent,
  type AiMessage,
  type AiModule,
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
import { haptic } from "@/lib/haptics";
import { toastInfo, toastSuccess } from "@/lib/feedback";

type AccentKey =
  | "brand"
  | "market"
  | "events"
  | "learn"
  | "gold"
  | "ai"
  | "green";

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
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
  const { colors, isDark } = useTheme();
  const t = useT();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const accentOf = useAccentMap();
  const listRef = useRef<FlatList<AiMessage>>(null);
  const scrollY = useSharedValue(0);
  const headerH = glassHeaderHeight(insets.top);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  /** Tokens arriving right now, before they become a finished message. */
  const [live, setLive] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [progress, setProgress] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Conversation the gateway is appending to, so a chat stays one thread. */
  const [threadId, setThreadId] = useState<string | null>(null);
  /** Link cards per answer, keyed by message id. */
  const [refs, setRefs] = useState<Record<string, AiRef[]>>({});
  const refsFor = (id: string) => refs[id] ?? [];
  const [offline, setOffline] = useState(false);
  /**
   * The named agent this conversation is with, if any.
   *
   * Held for the whole thread, not just the opening turn: a character that
   * answers in voice once and reverts to the house assistant on the next
   * message is worse than no character at all.
   */
  const [agent, setAgent] = useState<AiPersona | null>(null);
  const [personas, setPersonas] = useState<AiPersona[]>([]);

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

  const scrollEnd = useCallback(() => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  useEffect(() => {
    if (started) scrollEnd();
  }, [messages.length, thinking, started, scrollEnd]);

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || thinking) return;

    const userMsg = makeUserMessage(text);
    // Launchpad and chat share one scrollY; the chat list mounts at offset 0,
    // so drop any leftover launchpad offset or the header stays densified.
    if (!started) scrollY.value = 0;
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setThinking(true);
    scrollEnd();

    const history = [...messages, userMsg].map((m) => ({
      role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
      content:
        m.text ||
        (m.bullets?.length ? m.bullets.map((b) => `• ${b}`).join("\n") : ""),
    }));

    /*
      Streamed first, exactly as on web: the answer appears as it is written.
      React Native's own fetch cannot read a response body as it arrives, so
      this path goes through expo/fetch (see lib/ai-history). If the provider
      or the platform will not stream, it falls through to the buffered call
      below — an answer is never lost to the attempt.
    */
    setLive("");
    setProgress(0.05);
    try {
      let first = true;
      const streamed = await streamAiAnswer({
        prompt: text,
        threadId,
        agent: agent?.key ?? null,
        onDelta: (delta) => {
          if (first) {
            first = false;
            setStreaming(true);
          }
          setLive((prev) => prev + delta);
          setProgress((p) => Math.min(0.92, p + 0.02));
          scrollEnd();
        },
      });
      const msg = makeAiMessage(streamed.text);
      setMessages((m) => [...m, msg]);
      if (streamed.threadId) setThreadId(streamed.threadId);
      if (streamed.refs?.length) setRefs((r) => ({ ...r, [msg.id]: streamed.refs }));
      setLive("");
      setStreaming(false);
      setProgress(0);
      setThinking(false);
      setOffline(false);
      scrollEnd();
      return;
    } catch {
      setLive("");
      setStreaming(false);
      setProgress(0);
    }

    const res = await askUnikAi({
      prompt: text,
      userId: myId,
      history,
      threadId,
      agent: agent?.key ?? null,
    });

    setThinking(false);
    setMessages((m) => [...m, res.message]);
    if (res.threadId) setThreadId(res.threadId);
    if (res.refs?.length) setRefs((r) => ({ ...r, [res.message.id]: res.refs! }));
    if (res.offline) {
      setOffline(true);
    } else {
      setOffline(false);
    }
    scrollEnd();
  }

  function newChat() {
    setMessages([]);
    setAgent(null);
    setThreadId(null);
    setRefs({});
    setThinking(false);
    setInput("");
    scrollY.value = 0;
  }

  /** Open a conversation with a named agent, on their greeting. */
  function startAgent(p: AiPersona) {
    haptic("light");
    setAgent(p);
    setThreadId(null);
    setRefs({});
    setThinking(false);
    setInput("");
    setMessages(p.greeting ? [makeAiMessage(p.greeting)] : []);
    scrollY.value = 0;
    scrollEnd();
  }

  /* The mark beside every answer: the persona's own icon and accent when one
     is speaking, the assistant's sparkles otherwise. */
  const agentIcon = agent?.icon ?? "sparkles";
  const agentColor = agent
    ? accentOf(agent.accent as AccentKey).fg
    : colors.ai;

  const bubbleToText = (m: AiMessage) =>
    m.bullets?.length ? m.bullets.map((b) => `• ${b}`).join("\n") : m.text;

  async function copyMessage(m: AiMessage) {
    const text = bubbleToText(m);
    if (!text.trim()) return;
    await Clipboard.setStringAsync(text);
    haptic("success");
    toastSuccess("Copied");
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
    const history = upto.map((m) => ({
      role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
      content: bubbleToText(m),
    }));
    const res = await askUnikAi({ prompt, userId: myId, history, threadId });
    setThinking(false);
    if (res.threadId) setThreadId(res.threadId);
    if (res.refs?.length) setRefs((r) => ({ ...r, [res.message.id]: res.refs! }));
    setMessages((m) => [...m, res.message]);
    setOffline(!!res.offline);
    scrollEnd();
  }

  function onModule(m: AiModule) {
    void send(m.prompt);
  }

  function onAgent(a: AiAgent) {
    void send(a.prompt);
  }

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Plain View: the composer below is already lifted by useKeyboardInset().
          KeyboardAvoidingView was inert on Android anyway, and stacking both
          corrections would double the lift on iOS. */}
      <View style={{ flex: 1 }}>
        {!started ? (
          <Animated.ScrollView
            contentInsetAdjustmentBehavior="never"
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingTop: headerH,
              paddingBottom: 24 + insets.bottom,
            }}
          >
            {/* Hero */}
            <LinearGradient
              colors={
                isDark
                  ? [colors.card2, colors.bg, colors.surface]
                  : [colors.blueSoft, colors.surface, colors.card2]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.hero}
            >
              <View style={s.heroOrb} />
              <Text style={s.heroEye}>UNIK AI</Text>
              <Text style={s.heroTitle}>Your business{"\n"}operating system</Text>
              <Text style={s.heroSub}>
                Ask anything, run an agent, or start from a module. AI assists —
                you decide.
              </Text>

              <View style={s.heroInput}>
                <Sparkles size={16} color={colors.ai} strokeWidth={2} />
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder='Ask Unik AI — "which products this quarter?"'
                  placeholderTextColor={colors.muted3}
                  style={s.heroField}
                  onSubmitEditing={() => void send(input)}
                  returnKeyType="send"
                />
                <Touchable
                  onPress={() => void send(input)}
                  disabled={!input.trim() || thinking}
                  style={[
                    s.sendFab,
                    (!input.trim() || thinking) && { opacity: 0.4 },
                  ]}
                >
                  <Send size={16} color="#fff" strokeWidth={2} />
                </Touchable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.starterRow}
              >
                {AI_STARTERS.map((p) => (
                  <Touchable
                    key={p}
                    onPress={() => void send(p)}
                    style={s.starterChip}
                  >
                    <Text style={s.starterText} numberOfLines={1}>
                      {p}
                    </Text>
                  </Touchable>
                ))}
              </ScrollView>
            </LinearGradient>

            {/* Modules */}
            <View style={s.section}>
              <Text style={s.sectionTitle}>AI modules</Text>
              <View style={s.moduleGrid}>
                {AI_MODULES.map((m, i) => {
                  const ac = accentOf(m.accent);
                  return (
                    <Animated.View
                      key={m.id}
                      entering={FadeInDown.delay(40 * i)
                        .springify()
                        .damping(16)}
                      style={s.moduleHalf}
                    >
                      <Touchable
                        onPress={() => onModule(m)}
                        scaleTo={0.97}
                        accessibilityLabel={m.title}
                        style={s.moduleCard}
                      >
                        <View
                          style={[s.moduleIcon, { backgroundColor: ac.bg }]}
                        >
                          <AppIcon
                            name={m.icon}
                            size={18}
                            color={ac.fg}
                            strokeWidth={2}
                          />
                        </View>
                        <Text style={s.moduleTitle} numberOfLines={1}>
                          {m.title}
                        </Text>
                        <Text style={s.moduleDesc} numberOfLines={2}>
                          {m.desc}
                        </Text>
                        <View style={s.moduleGo}>
                          <Text style={[s.moduleGoText, { color: ac.fg }]}>
                            Run
                          </Text>
                          <ArrowRight
                            size={12}
                            color={ac.fg}
                            strokeWidth={2.2}
                          />
                        </View>
                      </Touchable>
                    </Animated.View>
                  );
                })}
              </View>
            </View>

            {/* Named agents — people you talk to, not prompts you fire.
                Full-width rows rather than another horizontal card strip: a
                persona owns the whole conversation once opened, so it should
                not read as one more shortcut in the same tray. */}
            {personas.length > 0 && (
              <View style={s.section}>
                <Text style={s.sectionTitle}>Talk to</Text>
                <View style={s.personaList}>
                  {personas.map((p) => {
                    const ac = accentOf(p.accent as AccentKey);
                    return (
                      <Touchable
                        key={p.key}
                        onPress={() => startAgent(p)}
                        style={s.personaCard}
                      >
                        <View
                          style={[s.personaAvatar, { backgroundColor: ac.bg }]}
                        >
                          <Text style={[s.personaInitials, { color: ac.fg }]}>
                            {initialsOf(p.name)}
                          </Text>
                        </View>
                        <View style={s.personaBody}>
                          <Text style={s.personaName} numberOfLines={1}>
                            {p.name}
                          </Text>
                          <Text style={s.personaTagline} numberOfLines={1}>
                            {p.tagline}
                          </Text>
                        </View>
                        <MessageSquare
                          size={16}
                          color={ac.fg}
                          strokeWidth={2}
                        />
                      </Touchable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Agents */}
            <View style={s.section}>
              <Text style={s.sectionTitle}>AI agents</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.agentRow}
              >
                {AI_AGENTS.map((a) => {
                  const ac = accentOf(a.accent);
                  return (
                    <Touchable
                      key={a.id}
                      onPress={() => onAgent(a)}
                      style={s.agentCard}
                    >
                      <View
                        style={[s.agentIcon, { backgroundColor: ac.bg }]}
                      >
                        <AppIcon
                          name={
                            a.icon === "handshake-outline"
                              ? "people-outline"
                              : a.icon
                          }
                          size={20}
                          color={ac.fg}
                          strokeWidth={2}
                        />
                      </View>
                      <Text style={s.agentName}>{a.name}</Text>
                      <Text style={s.agentDesc} numberOfLines={2}>
                        {a.desc}
                      </Text>
                      <Text style={[s.agentRun, { color: colors.ai }]}>
                        Run agent →
                      </Text>
                    </Touchable>
                  );
                })}
              </ScrollView>
            </View>

            {/* What the assistant actually reads — the same facts the gateway
                sends the model, not a hardcoded list. */}
            <View style={[s.section, s.memoryCard]}>
              <Text style={s.sectionTitle}>What Unik AI knows about you</Text>
              <Text style={s.memorySub}>
                Every answer is written against your live account — profile, business,
                catalogue, RFQs, network. Message text is never read.
              </Text>
              <View style={s.memoryWrap}>
                {["Your profile", "Your business", "Catalogue", "RFQs & quotes", "Network"].map(
                  (m) => (
                    <View key={m} style={s.memoryChip}>
                      <Text style={s.memoryChipText}>{m}</Text>
                    </View>
                  ),
                )}
              </View>
            </View>

            <Text style={s.footerNote}>
              AI never interrupts. Every output is editable and every decision
              stays yours.
            </Text>
          </Animated.ScrollView>
        ) : (
          <>
            <Animated.FlatList
              contentInsetAdjustmentBehavior="never"
              ref={listRef as never}
              data={messages}
              keyExtractor={(m) => m.id}
              onScroll={onScroll}
              scrollEventThrottle={16}
              contentContainerStyle={{
                paddingHorizontal: 14,
                paddingTop: headerH + 12,
                paddingBottom: 12,
                gap: 10,
              }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              ListFooterComponent={
                thinking ? (
                  <Animated.View entering={FadeInUp} style={s.thinking}>
                    <View style={s.aiHead}>
                      <AppIcon
                        name={agentIcon}
                        size={12}
                        color={agentColor}
                        strokeWidth={2}
                      />
                      <Text style={s.aiLabel}>{agent?.name ?? "Unik AI"}</Text>
                      {!streaming ? (
                        <Text style={[s.aiLabel, { color: colors.ai }]}>
                          {Math.round(Math.max(progress, 0.05) * 100)}%
                        </Text>
                      ) : null}
                    </View>
                    {streaming ? (
                      /* The answer as it is written. Markdown renders live, so a
                         table or heading takes shape rather than arriving as raw
                         pipes and hashes. */
                      <AiMarkdown text={live} />
                    ) : (
                      <TypingDots color={colors.ai} />
                    )}
                  </Animated.View>
                ) : (
                  <View style={{ height: 8 }} />
                )
              }
              renderItem={({ item, index }) =>
                item.role === "user" ? (
                  <View style={s.userBubble}>
                    <Text selectable style={s.userText}>{item.text}</Text>
                  </View>
                ) : (
                  <Animated.View entering={FadeIn.duration(160)}>
                    <View style={s.aiBubble}>
                      {/* Who answered. A persona's reply reads nothing like
                          the house assistant's, so the label has to say which
                          of the two is speaking. */}
                      <View style={s.aiHead}>
                        <AppIcon
                          name={agentIcon}
                          size={12}
                          color={agentColor}
                          strokeWidth={2}
                        />
                        <Text style={s.aiLabel}>{agent?.name ?? "Unik AI"}</Text>
                      </View>
                      <AiMarkdown text={item.text} />
                      <AiRefCards refs={refsFor(item.id)} />
                    </View>
                    <View style={s.aiActions}>
                      <Touchable onPress={() => void copyMessage(item)} style={s.aiActionBtn} hitSlop={6}>
                        <Copy size={13} color={colors.muted} strokeWidth={2} />
                        <Text style={s.aiActionText}>Copy</Text>
                      </Touchable>
                      {index === messages.length - 1 && !thinking ? (
                        <Touchable onPress={() => void regenerate()} style={s.aiActionBtn} hitSlop={6}>
                          <RotateCw size={13} color={colors.muted} strokeWidth={2} />
                          <Text style={s.aiActionText}>Regenerate</Text>
                        </Touchable>
                      ) : null}
                    </View>
                  </Animated.View>
                )
              }
            />

            {/* Composer */}
            <View
              style={[
                s.composer,
                { marginBottom: kb, paddingBottom: kb > 0 ? 10 : Math.max(insets.bottom, 10) },
              ]}
            >
              <View style={s.composerInner}>
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder="Ask a follow-up…"
                  placeholderTextColor={colors.muted3}
                  style={s.composerInput}
                  multiline
                  maxLength={2000}
                  onSubmitEditing={() => void send(input)}
                />
                <Touchable
                  onPress={() => void send(input)}
                  disabled={!input.trim() || thinking}
                  style={[
                    s.sendFab,
                    (!input.trim() || thinking) && { opacity: 0.4 },
                  ]}
                >
                  {thinking ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Send size={16} color="#fff" strokeWidth={2} />
                  )}
                </Touchable>
              </View>
              {!myId ? (
                <Touchable
                  onPress={() => {
                    toastInfo("Sign in", "Sign in for personalised AI answers.");
                    router.push("/(auth)/login" as never);
                  }}
                  style={s.signInHint}
                >
                  <Text style={s.signInHintText}>
                    Sign in for personalised answers →
                  </Text>
                </Touchable>
              ) : null}
            </View>
          </>
        )}
      </View>

      <GlassHeader
        title={t("Unik AI")}
        subtitle={
          offline
            ? "Offline mode · practical tips"
            : "Business copilot"
        }
        back
        scrollY={scrollY}
        actions={
          <>
            <GlassHeaderAction
              name="time-outline"
              onPress={() => setHistoryOpen(true)}
              label="Chat history"
              color={colors.ai}
            />
            {started ? (
              <GlassHeaderAction
                name="add"
                onPress={newChat}
                label="New chat"
                color={colors.ai}
              />
            ) : null}
          </>
        }
      />

      {/* History lives in a sheet on a phone — there is no room for the rail
          the web uses, and nothing is fetched until it opens. */}
      <AiHistorySheet
        visible={historyOpen}
        activeThreadId={threadId}
        onClose={() => setHistoryOpen(false)}
        onNewChat={newChat}
        onOpenThread={(id, savedAgent) => {
          void loadAiThread(id).then((rows) => {
            setThreadId(id);
            setRefs({});
            /* Resume in the voice the chat was held in — otherwise a thread
               full of Venu's replies answers the next question as Unik AI. */
            setAgent(
              savedAgent ? (personas.find((p) => p.key === savedAgent) ?? null) : null,
            );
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


const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },

  hero: {
    margin: 14,
    padding: 18,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  heroOrb: {
    position: "absolute" as const,
    right: -40,
    top: -50,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: c.ai + "22",
  },
  heroEye: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 1.2,
    color: c.ai,
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.7,
    lineHeight: 30,
  },
  heroSub: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
    maxWidth: 320,
  },
  heroInput: {
    marginTop: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 50,
    boxShadow: shadow(0, 4, 12, c.ai, 0.08),
  },
  heroField: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.text,
    paddingVertical: 12,
  },
  sendFab: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.ai,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  starterRow: {
    gap: 8,
    marginTop: 12,
    paddingRight: 8,
  },
  starterChip: {
    maxWidth: 220,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  starterText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.text,
  },

  section: { paddingHorizontal: 14, marginTop: 8, marginBottom: 8 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "900" as const,
    color: c.text,
    marginBottom: 10,
    letterSpacing: -0.2,
  },
  moduleGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  moduleHalf: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
  },
  moduleCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    minHeight: 132,
    gap: 4,
  },
  moduleIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  moduleTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  moduleDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 15,
    flex: 1,
  },
  moduleGo: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    marginTop: 4,
  },
  moduleGoText: { fontSize: 12, fontWeight: "800" as const },

  personaList: { gap: 8 },
  personaCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  personaAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  personaInitials: { fontSize: 14, fontWeight: "900" as const },
  personaBody: { flex: 1, gap: 2 },
  personaName: { fontSize: 14.5, fontWeight: "800" as const, color: c.text },
  personaTagline: { fontSize: 12, fontWeight: "500" as const, color: c.muted },

  agentRow: { gap: 10, paddingRight: 8 },
  agentCard: {
    width: 160,
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 4,
  },
  agentIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  agentName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  agentDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 15,
  },
  agentRun: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: "800" as const,
  },

  memoryCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 14,
    marginHorizontal: 14,
  },
  memorySub: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    marginTop: -4,
    marginBottom: 10,
  },
  memoryWrap: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  memoryChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  memoryChipText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  footerNote: {
    textAlign: "center" as const,
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted3,
    marginTop: 12,
    marginHorizontal: 28,
    lineHeight: 16,
  },

  userBubble: {
    alignSelf: "flex-end" as const,
    maxWidth: "82%",
    backgroundColor: c.blue,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomRightRadius: 6,
  },
  userText: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: "#fff",
    lineHeight: 20,
  },
  aiBubble: {
    alignSelf: "flex-start" as const,
    maxWidth: "90%",
    backgroundColor: c.softPurple,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.ai + "33",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
  },
  aiHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    marginBottom: 6,
  },
  aiLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.ai,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
  },
  aiText: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
    lineHeight: 20,
  },
  bulletList: { gap: 9 },
  bulletRow: {
    flexDirection: "row" as const,
    gap: 9,
    alignItems: "flex-start" as const,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.ai,
    marginTop: 7,
  },
  bulletText: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
    lineHeight: 20,
  },
  aiActions: {
    flexDirection: "row" as const,
    gap: 6,
    marginTop: 6,
    marginLeft: 4,
  },
  aiActionBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: c.card2,
  },
  aiActionText: { fontSize: 12, fontWeight: "700" as const, color: c.muted },
  thinking: {
    alignSelf: "flex-start" as const,
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    backgroundColor: c.softPurple,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.ai + "33",
    marginTop: 4,
  },

  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  composerInner: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 8,
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 48,
  },
  composerInput: {
    flex: 1,
    maxHeight: 100,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
    paddingVertical: 8,
  },
  signInHint: { marginTop: 8, alignItems: "center" as const },
  signInHintText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.ai,
  },
}));
