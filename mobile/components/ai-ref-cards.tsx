/**
 * Link cards under an assistant answer (native).
 *
 * Mirrors the web AiRefs: when a question is about the platform, the gateway
 * matches real listings and returns them with the reply, so the answer ends on
 * something tappable instead of a name to go and search for.
 *
 * Hrefs come from the query that grounded the answer, never from the model —
 * a route a model writes is a route that can 404.
 */
import { useSurfaces } from "@/lib/surfaces";
import { Text, View } from "react-native";
import { AppIcon, ExternalLink } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { Touchable } from "@/components/ui/press";
import type { AiRef } from "@/lib/ai";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import type { AppColors } from "@/lib/theme";

function metaFor(type: AiRef["type"], c: AppColors) {
  switch (type) {
    case "product":
      return { icon: "cube-outline" as const, fg: c.market, bg: c.softGold, label: "Product" };
    case "rfq":
      return { icon: "clipboard-outline" as const, fg: c.orange, bg: c.softOrange, label: "Requirement" };
    case "event":
      return { icon: "calendar-outline" as const, fg: c.events, bg: c.softTeal, label: "Event" };
    case "course":
      return { icon: "school-outline" as const, fg: c.learn, bg: c.softOrange, label: "Course" };
    case "community":
      return { icon: "people-outline" as const, fg: c.green, bg: c.softMint, label: "Community" };
    default:
      return { icon: "business-outline" as const, fg: c.blue, bg: c.softBlue, label: "Business" };
  }
}

/**
 * Chips, not cards.
 *
 * They close an answer with "here is the thing I mentioned — tap it", so they
 * have to stay out of the way of the reply. A wrapped row of pills does that
 * in a fraction of the height a stack of cards took.
 */
export function AiRefCards({ refs: allRefs }: { refs: AiRef[] }) {
  const s = useStyles();
  const { colors } = useTheme();
  // Communities is opt-in (lib/surfaces.ts): no chip into a hidden section.
  const communitiesOn = useSurfaces().communities;
  const refs = (allRefs ?? []).filter((r) => r.type !== "community" || communitiesOn);
  if (!refs.length) return null;

  return (
    <View style={s.wrap}>
      <Text style={s.kicker}>From Uniklife</Text>
      <View style={s.row}>
        {refs.map((r, i) => {
          const m = metaFor(r.type, colors);
          return (
            <Touchable
              key={`${r.href}-${i}`}
              style={s.chip}
              scaleTo={0.96}
              onPress={() => router.push(r.href as never)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${r.title}${r.subtitle ? `, ${r.subtitle}` : ""}`}
            >
              <View style={[s.icon, { backgroundColor: m.bg }]}>
                <AppIcon name={m.icon} size={11} color={m.fg} strokeWidth={2.4} />
              </View>
              <Text style={s.title} numberOfLines={1}>
                {r.title}
              </Text>
              <ExternalLink size={11} color={colors.muted3} strokeWidth={2.4} />
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  wrap: { marginTop: 10, gap: 6 },
  kicker: {
    color: colors.muted3,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    backgroundColor: colors.card,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 4,
  },
  icon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 12, fontWeight: "800", flexShrink: 1 },
}));
