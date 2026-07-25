/**
 * Legal & policies hub — Terms, Privacy, Cancellation & Refunds, FAQ.
 * Native mirror of the web /legal page (store review requires in-app access).
 */
import { Linking, Pressable, Text, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Judge from "reicon-react-native/icons/Judge";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { LEGAL_CONTACT, LEGAL_DOC_LIST } from "@/lib/legal-content";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export default function LegalHubScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const headerH = glassHeaderHeight(insets.top);

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerH + 12,
          paddingBottom: 48 + insets.bottom,
          paddingHorizontal: 14,
          gap: 12,
        }}
      >
        <Text style={s.intro}>
          Everything that governs your use of Unikbiz on the web and in this
          app.
        </Text>

        {LEGAL_DOC_LIST.map((doc) => (
          <Touchable
            key={doc.slug}
            style={s.card}
            onPress={() => router.push(`/legal/${doc.slug}` as never)}
          >
            <View style={s.cardIcon}>
              <Ionicons
                name={doc.icon as keyof typeof Ionicons.glyphMap}
                size={20}
                color={colors.blue}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{doc.title}</Text>
              <Text style={s.cardSub}>{doc.summary}</Text>
              <Text style={s.cardMeta}>Last updated: {doc.updated}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={colors.muted3} />
          </Touchable>
        ))}

        <View style={s.contact}>
          <Text style={s.contactTitle}>Contact</Text>
          <Text style={s.contactLine}>
            {LEGAL_CONTACT.company} · {LEGAL_CONTACT.country}
          </Text>
          <Touchable
            onPress={() =>
              void Linking.openURL(`mailto:${LEGAL_CONTACT.email}`)
            }
          >
            <Text style={[s.contactLine, { color: colors.blue }]}>
              {LEGAL_CONTACT.email}
            </Text>
          </Touchable>
          <Touchable
            onPress={() => void Linking.openURL(LEGAL_CONTACT.website)}
          >
            <Text style={[s.contactLine, { color: colors.blue }]}>
              {LEGAL_CONTACT.website}
            </Text>
          </Touchable>
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title="Legal & Policies"
        subtitle="Terms, privacy, refunds"
        icon={Judge}
        tint="blue"
        scrollY={scrollY}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  intro: {
    fontSize: 13,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
    paddingHorizontal: 2,
  },
  card: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  cardSub: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 17,
  },
  cardMeta: {
    marginTop: 4,
    fontSize: 10.5,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  contact: {
    marginTop: 6,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    gap: 4,
  },
  contactTitle: {
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.text,
    marginBottom: 2,
  },
  contactLine: {
    fontSize: 12.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 18,
  },
}));
