/**
 * Legal document viewer — renders a policy from lib/legal-content.ts with a
 * tiny native markdown renderer (## / ### headings, - bullets, **bold**).
 */
import { Fragment } from "react";
import { Text, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Document from "reicon-react-native/icons/Document";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { LEGAL_DOCS, type LegalDocId } from "@/lib/legal-content";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/** Split "a **b** c" into segments; odd indices are bold. */
function boldSegments(text: string): string[] {
  return text.split(/\*\*(.+?)\*\*/g);
}

function InlineText({
  text,
  style,
  boldStyle,
}: {
  text: string;
  style: object;
  boldStyle: object;
}) {
  const parts = boldSegments(text);
  return (
    <Text style={style}>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={boldStyle}>
            {part}
          </Text>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </Text>
  );
}

export default function LegalDocScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ slug?: string }>();
  const slug = (Array.isArray(params.slug) ? params.slug[0] : params.slug) as
    | LegalDocId
    | undefined;
  const doc = slug ? LEGAL_DOCS[slug] : undefined;

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const headerH = glassHeaderHeight(insets.top);

  if (!doc) {
    return (
      <View style={s.page}>
        <View style={[s.missing, { paddingTop: headerH + 40 }]}>
          <Ionicons name="document-outline" size={28} color={colors.muted} />
          <Text style={s.missingTitle}>Page not found</Text>
          <Text style={s.missingCopy} onPress={() => backOr("/legal")}>
            Go back
          </Text>
        </View>
        <GlassHeader title="Legal" icon={Document} tint="blue" />
      </View>
    );
  }

  const lines = doc.body.split("\n");

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerH + 14,
          paddingBottom: 56 + insets.bottom,
          paddingHorizontal: 18,
        }}
      >
        <Text style={s.title}>{doc.title}</Text>
        <Text style={s.summary}>{doc.summary}</Text>
        <Text style={s.updated}>Last updated: {doc.updated}</Text>

        <View style={s.body}>
          {lines.map((raw, i) => {
            const line = raw.trim();
            if (!line) return null;
            if (line.startsWith("### ")) {
              return (
                <Text key={i} style={s.h3}>
                  {line.slice(4)}
                </Text>
              );
            }
            if (line.startsWith("## ")) {
              return (
                <Text key={i} style={s.h2}>
                  {line.slice(3)}
                </Text>
              );
            }
            if (line.startsWith("- ")) {
              return (
                <View key={i} style={s.bulletRow}>
                  <Text style={s.bulletDot}>•</Text>
                  <InlineText
                    text={line.slice(2)}
                    style={s.bulletText}
                    boldStyle={s.bold}
                  />
                </View>
              );
            }
            return (
              <InlineText key={i} text={line} style={s.p} boldStyle={s.bold} />
            );
          })}
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title={doc.title}
        icon={Document}
        tint="blue"
        scrollY={scrollY}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  title: {
    fontSize: 24,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
  },
  summary: {
    marginTop: 6,
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
  },
  updated: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  body: { marginTop: 18, gap: 10 },
  h2: {
    marginTop: 14,
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  h3: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  p: {
    fontSize: 13.5,
    fontWeight: "400" as const,
    color: c.muted,
    lineHeight: 21,
  },
  bold: { fontWeight: "800" as const, color: c.text },
  bulletRow: {
    flexDirection: "row" as const,
    gap: 8,
    paddingLeft: 4,
  },
  bulletDot: {
    fontSize: 13.5,
    lineHeight: 21,
    color: c.muted3,
  },
  bulletText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "400" as const,
    color: c.muted,
    lineHeight: 21,
  },
  missing: {
    flex: 1,
    alignItems: "center" as const,
    gap: 8,
    padding: 32,
  },
  missingTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
  },
  missingCopy: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.blue,
  },
}));
