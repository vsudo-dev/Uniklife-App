/**
 * Unik AI — mobile copilot (web /ai parity).
 * Launchpad modules · agents · chat · ai-gateway with offline fallback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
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
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Sparkles from "reicon-react-native/icons/Sparkles";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  AI_AGENTS,
  AI_MEMORY_CHIPS,
  AI_MODULES,
  AI_STARTERS,
  askUnikAi,
  makeUserMessage,
  type AiAgent,
  type AiMessage,
  type AiModule,
} from "@/lib/ai";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSession } from "@/providers/session-provider";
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
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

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

    const res = await askUnikAi({
      prompt: text,
      userId: myId,
      history,
    });

    setThinking(false);
    setMessages((m) => [...m, res.message]);
    if (res.providerLabel) setProviderLabel(res.providerLabel);
    if (res.offline) {
      setOffline(true);
    } else {
      setOffline(false);
    }
    scrollEnd();
  }

  function newChat() {
    setMessages([]);
    setThinking(false);
    setInput("");
    scrollY.value = 0;
  }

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
    const res = await askUnikAi({ prompt, userId: myId, history });
    setThinking(false);
    setMessages((m) => [...m, res.message]);
    if (res.providerLabel) setProviderLabel(res.providerLabel);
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

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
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
                  ? ["#1A1230", "#0C0C0E", "#0F1C33"]
                  : ["#F5F3FF", "#FFFFFF", "#EAF2FF"]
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
                <Ionicons name="sparkles" size={16} color={colors.ai} />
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
                  <Ionicons name="send" size={16} color="#fff" />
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
                          <Ionicons
                            name={m.icon as keyof typeof Ionicons.glyphMap}
                            size={18}
                            color={ac.fg}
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
                          <Ionicons
                            name="arrow-forward"
                            size={12}
                            color={ac.fg}
                          />
                        </View>
                      </Touchable>
                    </Animated.View>
                  );
                })}
              </View>
            </View>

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
                        <Ionicons
                          name={
                            (a.icon === "handshake-outline"
                              ? "people-outline"
                              : a.icon) as keyof typeof Ionicons.glyphMap
                          }
                          size={20}
                          color={ac.fg}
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

            {/* Memory */}
            <View style={[s.section, s.memoryCard]}>
              <Text style={s.sectionTitle}>What Unik AI remembers</Text>
              <Text style={s.memorySub}>
                You control AI memory — edit or clear it anytime in settings.
              </Text>
              <View style={s.memoryWrap}>
                {AI_MEMORY_CHIPS.map((m) => (
                  <View key={m} style={s.memoryChip}>
                    <Text style={s.memoryChipText}>{m}</Text>
                  </View>
                ))}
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
                      <Ionicons name="sparkles" size={12} color={colors.ai} />
                      <Text style={s.aiLabel}>Unik AI</Text>
                    </View>
                    <TypingDots color={colors.ai} />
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
                      <View style={s.aiHead}>
                        <Ionicons name="sparkles" size={12} color={colors.ai} />
                        <Text style={s.aiLabel}>Unik AI</Text>
                      </View>
                      {item.bullets?.length ? (
                        <View style={s.bulletList}>
                          {item.bullets.map((b, i) => (
                            <Text key={i} selectable style={s.bulletText}>
                              {"•  "}
                              {b}
                            </Text>
                          ))}
                        </View>
                      ) : (
                        <Text selectable style={s.aiText}>{item.text}</Text>
                      )}
                    </View>
                    <View style={s.aiActions}>
                      <Touchable onPress={() => void copyMessage(item)} style={s.aiActionBtn} hitSlop={6}>
                        <Ionicons name="copy-outline" size={13} color={colors.muted} />
                        <Text style={s.aiActionText}>Copy</Text>
                      </Touchable>
                      {index === messages.length - 1 && !thinking ? (
                        <Touchable onPress={() => void regenerate()} style={s.aiActionBtn} hitSlop={6}>
                          <Ionicons name="refresh" size={13} color={colors.muted} />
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
                { paddingBottom: Math.max(insets.bottom, 10) },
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
                    <Ionicons name="send" size={16} color="#fff" />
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
      </KeyboardAvoidingView>

      <GlassHeader
        title={t("Unik AI")}
        subtitle={
          offline
            ? "Offline mode · practical tips"
            : providerLabel || "Business copilot"
        }
        back
        icon={Sparkles}
        tint="violet"
        scrollY={scrollY}
        actions={
          started ? (
            <GlassHeaderAction
              name="add"
              onPress={newChat}
              label="New chat"
              color={colors.ai}
            />
          ) : null
        }
      />
    </View>
  );
}

function TypingDots({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 5, alignItems: "center", height: 14 }}>
      {[0, 1, 2].map((i) => (
        <TypingDot key={i} delay={i * 160} color={color} />
      ))}
    </View>
  );
}

function TypingDot({ delay, color }: { delay: number; color: string }) {
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 480, easing: Easing.inOut(Easing.quad) }), -1, true),
    );
  }, [v, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [{ scale: 0.7 + v.value * 0.5 }],
  }));
  return (
    <Animated.View
      style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }, style]}
    />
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
    fontSize: 10,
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
    fontSize: 13.5,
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
    fontSize: 15,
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
    fontSize: 13.5,
    fontWeight: "800" as const,
    color: c.text,
  },
  moduleDesc: {
    fontSize: 11.5,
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
    fontSize: 13.5,
    fontWeight: "800" as const,
    color: c.text,
  },
  agentDesc: {
    fontSize: 11.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 15,
  },
  agentRun: {
    marginTop: 6,
    fontSize: 11.5,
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
    fontSize: 11.5,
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
    fontSize: 14.5,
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
    fontSize: 10.5,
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
    fontSize: 13.5,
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
  aiActionText: { fontSize: 11.5, fontWeight: "700" as const, color: c.muted },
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
    fontSize: 15,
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
