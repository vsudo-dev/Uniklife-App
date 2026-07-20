/**
 * Unik AI — mobile copilot (web /ai parity).
 * Launchpad modules · agents · chat · ai-gateway with offline fallback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { toastInfo } from "@/lib/feedback";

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
  }

  function onModule(m: AiModule) {
    void send(m.prompt);
  }

  function onAgent(a: AiAgent) {
    void send(a.prompt);
  }

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Chrome */}
      <View style={s.topBar}>
        <Pressable onPress={() => router.back()} style={s.iconBtn} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={s.topTitles}>
          <View style={s.brandRow}>
            <View style={s.aiMark}>
              <Ionicons name="sparkles" size={14} color="#fff" />
            </View>
            <Text style={s.topTitle}>{t("Unik AI")}</Text>
          </View>
          <Text style={s.topSub} numberOfLines={1}>
            {offline
              ? "Offline mode · practical tips"
              : providerLabel || "Business copilot"}
          </Text>
        </View>
        {started ? (
          <Pressable onPress={newChat} style={s.newChatBtn} hitSlop={8}>
            <Ionicons name="add" size={18} color={colors.ai} />
            <Text style={s.newChatText}>New</Text>
          </Pressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        {!started ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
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
                <Pressable
                  onPress={() => void send(input)}
                  disabled={!input.trim() || thinking}
                  style={[
                    s.sendFab,
                    (!input.trim() || thinking) && { opacity: 0.4 },
                  ]}
                >
                  <Ionicons name="send" size={16} color="#fff" />
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.starterRow}
              >
                {AI_STARTERS.map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => void send(p)}
                    style={s.starterChip}
                  >
                    <Text style={s.starterText} numberOfLines={1}>
                      {p}
                    </Text>
                  </Pressable>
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
                      <Pressable
                        onPress={() => onModule(m)}
                        style={({ pressed }) => [
                          s.moduleCard,
                          pressed && { opacity: 0.9 },
                        ]}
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
                      </Pressable>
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
                    <Pressable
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
                    </Pressable>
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
          </ScrollView>
        ) : (
          <>
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(m) => m.id}
              contentContainerStyle={{
                paddingHorizontal: 14,
                paddingTop: 12,
                paddingBottom: 12,
                gap: 10,
              }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              ListFooterComponent={
                thinking ? (
                  <Animated.View entering={FadeInUp} style={s.thinking}>
                    <View style={s.thinkingDot} />
                    <Text style={s.thinkingText}>Unik AI is thinking…</Text>
                  </Animated.View>
                ) : (
                  <View style={{ height: 8 }} />
                )
              }
              renderItem={({ item }) =>
                item.role === "user" ? (
                  <View style={s.userBubble}>
                    <Text style={s.userText}>{item.text}</Text>
                  </View>
                ) : (
                  <View style={s.aiBubble}>
                    <View style={s.aiHead}>
                      <Ionicons name="sparkles" size={12} color={colors.ai} />
                      <Text style={s.aiLabel}>Unik AI</Text>
                    </View>
                    {item.bullets?.length ? (
                      <View style={s.bulletList}>
                        {item.bullets.map((b, i) => (
                          <View key={i} style={s.bulletRow}>
                            <Ionicons
                              name="sparkles"
                              size={12}
                              color={colors.ai}
                              style={{ marginTop: 3 }}
                            />
                            <Text style={s.bulletText}>{b}</Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={s.aiText}>{item.text}</Text>
                    )}
                  </View>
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
                <Pressable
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
                </Pressable>
              </View>
              {!myId ? (
                <Pressable
                  onPress={() => {
                    toastInfo("Sign in", "Sign in for personalised AI answers.");
                    router.push("/(auth)/login" as never);
                  }}
                  style={s.signInHint}
                >
                  <Text style={s.signInHintText}>
                    Sign in for personalised answers →
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  topBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
    backgroundColor: c.surface,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  topTitles: { flex: 1, minWidth: 0 },
  brandRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  aiMark: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: c.ai,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  topSub: {
    marginTop: 1,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },
  newChatBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: c.softPurple,
  },
  newChatText: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.ai,
  },

  hero: {
    margin: 14,
    padding: 18,
    borderRadius: 22,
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
    ...Platform.select({
      ios: {
        shadowColor: c.ai,
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 2 },
    }),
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
  bulletList: { gap: 8 },
  bulletRow: {
    flexDirection: "row" as const,
    gap: 8,
    alignItems: "flex-start" as const,
  },
  bulletText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.text,
    lineHeight: 19,
  },
  thinking: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    alignSelf: "flex-start" as const,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: c.softPurple,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.ai + "33",
    marginTop: 4,
  },
  thinkingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.ai,
  },
  thinkingText: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.ai,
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
