/**
 * One identity mark for a business, used wherever businesses are listed
 * (directory cards + map preview, the Businesses list, the business page).
 *
 * - A real logo wins, drawn as a squircle (a circle reads as a person here).
 * - No logo: a premium fallback — the business's category bucket
 *   (lib/business-categories.ts) picks a fixed gradient pair and its icon,
 *   so "Textiles" is always the same rose gradient + shirt glyph on every
 *   screen, on Android and iOS alike (pure RN + expo-linear-gradient).
 *
 * The gradient pairs are spelled out per bucket rather than derived, so
 * neighbouring categories with similar base colours still read as distinct.
 */
import { memo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { AppIcon } from "@/components/ui/app-icon";
import { bucketOf, categoryByKey, type BusinessCategory } from "@/lib/business-categories";
import { gradientFor } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";

const CATEGORY_GRADIENTS: Record<string, [string, string]> = {
  realestate: ["#14B8A6", "#0F766E"],
  healthcare: ["#F87171", "#DC2626"],
  education: ["#60A5FA", "#1D4ED8"],
  finance: ["#34D399", "#047857"],
  automotive: ["#22D3EE", "#0E7490"],
  electronics: ["#FACC15", "#CA8A04"],
  technology: ["#818CF8", "#4338CA"],
  jewellery: ["#F2C94C", "#B7791F"],
  textiles: ["#FB7185", "#BE123C"],
  manufacturing: ["#3B82F6", "#14406E"],
  chemicals: ["#A78BFA", "#6D28D9"],
  agriculture: ["#4ADE80", "#15803D"],
  construction: ["#FBBF24", "#C2410C"],
  logistics: ["#A8A29E", "#57534E"],
  hospitality: ["#F472B6", "#BE185D"],
  retail: ["#FB923C", "#C2410C"],
  media: ["#C084FC", "#7E22CE"],
  services: ["#94A3B8", "#334155"],
  other: ["#94A3B8", "#475569"],
};

/** The category bucket + its gradient, for any free-text category. */
export function categoryLook(
  category: string | null | undefined,
  bucketKey?: string | null,
): { bucket: BusinessCategory; stops: [string, string] } {
  const bucket = (bucketKey ? categoryByKey(bucketKey) : null) ?? bucketOf(category);
  return { bucket, stops: CATEGORY_GRADIENTS[bucket.key] ?? gradientFor(bucket.color) };
}

export const BusinessAvatar = memo(function BusinessAvatar({
  name,
  logoUrl,
  category,
  bucketKey,
  size = 46,
  ring = false,
  style,
}: {
  name?: string | null;
  logoUrl?: string | null;
  /** The business's own free-text category; classified into a bucket. */
  category?: string | null;
  /** Skip classification when the caller already knows the bucket. */
  bucketKey?: string | null;
  size?: number;
  /** A card-coloured border, for marks that overlap a cover. */
  ring?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const radius = Math.round(size * 0.28);
  const border = ring ? { borderWidth: Math.max(2, Math.round(size / 24)), borderColor: colors.card } : null;

  if (logoUrl) {
    return (
      <View style={[{ borderRadius: radius, overflow: "hidden", backgroundColor: colors.card }, border, style]}>
        <Image
          source={logoUrl}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={logoUrl}
          transition={0}
          accessibilityLabel={name ? `${name} logo` : "Business logo"}
          style={{ width: size, height: size, backgroundColor: colors.border }}
        />
      </View>
    );
  }

  const { bucket, stops } = categoryLook(category, bucketKey);
  return (
    <View style={[{ borderRadius: radius, overflow: "hidden" }, border, style]}>
      <LinearGradient
        colors={stops}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      >
        {/* soft sheen for depth */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: -size * 0.35,
            right: -size * 0.3,
            width: size * 0.9,
            height: size * 0.9,
            borderRadius: size,
            backgroundColor: "#FFFFFF",
            opacity: 0.16,
          }}
        />
        <AppIcon name={bucket.icon} size={Math.round(size * 0.48)} color="#FFFFFF" strokeWidth={2.1} />
      </LinearGradient>
    </View>
  );
});
