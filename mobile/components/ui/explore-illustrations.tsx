import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { shadow } from "@/lib/shadow";

export type ExploreIllustrationId =
  | "marketplace"
  | "directory"
  | "communities"
  | "events"
  | "ai"
  | "learning"
  | "leaderboard"
  | "refer"
  | "post-requirement"
  | "find-supplier"
  | "list-sell"
  | "rfq-live"
  | "business-live"
  | "event-live";

type IllustrationConfig = {
  gradient: [string, string];
  darkGradient: [string, string];
  glowColor: string;
  badgeTag?: string;
  badgeColor?: string;
};

export const ILLUSTRATION_CONFIG: Record<ExploreIllustrationId, IllustrationConfig> = {
  marketplace: {
    gradient: ["#F59E0B", "#EA580C"],
    darkGradient: ["#451A03", "#7C2D12"],
    glowColor: "rgba(234, 88, 12, 0.4)",
    badgeTag: "SHOP",
    badgeColor: "#F59E0B",
  },
  directory: {
    gradient: ["#3B82F6", "#1D4ED8"],
    darkGradient: ["#0F1D3A", "#1E3A8A"],
    glowColor: "rgba(37, 99, 235, 0.4)",
    badgeTag: "GST",
    badgeColor: "#3B82F6",
  },
  communities: {
    gradient: ["#10B981", "#0D9488"],
    darkGradient: ["#064E3B", "#115E59"],
    glowColor: "rgba(16, 185, 129, 0.4)",
    badgeTag: "CLUBS",
    badgeColor: "#10B981",
  },
  events: {
    gradient: ["#F43F5E", "#BE123C"],
    darkGradient: ["#4C0519", "#881337"],
    glowColor: "rgba(244, 63, 94, 0.4)",
    badgeTag: "LIVE",
    badgeColor: "#F43F5E",
  },
  ai: {
    gradient: ["#8B5CF6", "#6D28D9"],
    darkGradient: ["#2E1065", "#4C1D95"],
    glowColor: "rgba(139, 92, 246, 0.45)",
    badgeTag: "AI",
    badgeColor: "#8B5CF6",
  },
  learning: {
    gradient: ["#6366F1", "#4338CA"],
    darkGradient: ["#1E1B4B", "#312E81"],
    glowColor: "rgba(99, 102, 241, 0.4)",
    badgeTag: "COURSES",
    badgeColor: "#6366F1",
  },
  leaderboard: {
    gradient: ["#F59E0B", "#D97706"],
    darkGradient: ["#451A03", "#78350F"],
    glowColor: "rgba(245, 158, 11, 0.45)",
    badgeTag: "RANKS",
    badgeColor: "#F59E0B",
  },
  refer: {
    gradient: ["#EC4899", "#BE185D"],
    darkGradient: ["#500724", "#831843"],
    glowColor: "rgba(236, 72, 153, 0.4)",
    badgeTag: "EARN",
    badgeColor: "#EC4899",
  },
  "post-requirement": {
    gradient: ["#F97316", "#C2410C"],
    darkGradient: ["#431407", "#7C2D12"],
    glowColor: "rgba(249, 115, 22, 0.45)",
    badgeTag: "FAST MATCH",
    badgeColor: "#F97316",
  },
  "find-supplier": {
    gradient: ["#2563EB", "#1E40AF"],
    darkGradient: ["#172554", "#1E3A8A"],
    glowColor: "rgba(37, 99, 235, 0.45)",
    badgeTag: "VERIFIED",
    badgeColor: "#2563EB",
  },
  "list-sell": {
    gradient: ["#EAB308", "#CA8A04"],
    darkGradient: ["#422006", "#713F12"],
    glowColor: "rgba(234, 179, 8, 0.4)",
    badgeTag: "CATALOGUE",
    badgeColor: "#EAB308",
  },
  "rfq-live": {
    gradient: ["#F97316", "#EA580C"],
    darkGradient: ["#431407", "#7C2D12"],
    glowColor: "rgba(249, 115, 22, 0.35)",
    badgeTag: "RFQ",
    badgeColor: "#F97316",
  },
  "business-live": {
    gradient: ["#3B82F6", "#2563EB"],
    darkGradient: ["#0F1D3A", "#1E3A8A"],
    glowColor: "rgba(37, 99, 235, 0.35)",
    badgeTag: "BIZ",
    badgeColor: "#3B82F6",
  },
  "event-live": {
    gradient: ["#F43F5E", "#E11D48"],
    darkGradient: ["#4C0519", "#881337"],
    glowColor: "rgba(244, 63, 94, 0.35)",
    badgeTag: "EVENT",
    badgeColor: "#F43F5E",
  },
};

/**
 * Custom vector graphics for each Explore illustration
 */
function RenderIllustrationSvg({
  id,
  size,
}: {
  id: ExploreIllustrationId;
  size: number;
}) {
  const iconSize = Math.round(size * 0.58);
  const strokeColor = "#FFFFFF";

  switch (id) {
    case "marketplace":
      // 3D Shopping Bag + Storefront Awning + Star Sparkle
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          <Defs>
            <SvgGradient id="gradBag" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#FFF" stopOpacity="0.95" />
              <Stop offset="100%" stopColor="#FED7AA" stopOpacity="0.85" />
            </SvgGradient>
          </Defs>
          {/* Awning stripes */}
          <Path
            d="M4 11L6 4H26L28 11C28 12.65 26.65 14 25 14C23.35 14 22 12.65 22 11C22 12.65 20.65 14 19 14C17.35 14 16 12.65 16 11C16 12.65 14.65 14 13 14C11.35 14 10 12.65 10 11C10 12.65 8.65 14 7 14C5.35 14 4 12.65 4 11Z"
            fill="url(#gradBag)"
          />
          {/* Main store body */}
          <Rect x="5.5" y="14" width="21" height="14" rx="2.5" fill="#FFFFFF" fillOpacity="0.25" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Store door / window */}
          <Rect x="12" y="19" width="8" height="9" rx="1.5" fill="#FFFFFF" />
          {/* Sparkle star */}
          <Path d="M26 4L27 6.5L29.5 7.5L27 8.5L26 11L25 8.5L22.5 7.5L25 6.5L26 4Z" fill="#FFFBEB" />
        </Svg>
      );

    case "directory":
      // Modern High-Rise Corporate Towers + Geo Pin + Verified Shield
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Left Tower */}
          <Rect x="4" y="10" width="10" height="18" rx="2" fill="#FFFFFF" fillOpacity="0.3" stroke="#FFFFFF" strokeWidth="1.4" />
          {/* Tower Windows */}
          <Rect x="6.5" y="13" width="2" height="2" rx="0.5" fill="#FFFFFF" />
          <Rect x="10.5" y="13" width="2" height="2" rx="0.5" fill="#FFFFFF" />
          <Rect x="6.5" y="17" width="2" height="2" rx="0.5" fill="#FFFFFF" />
          <Rect x="10.5" y="17" width="2" height="2" rx="0.5" fill="#FFFFFF" />
          <Rect x="6.5" y="21" width="2" height="2" rx="0.5" fill="#FFFFFF" />
          <Rect x="10.5" y="21" width="2" height="2" rx="0.5" fill="#FFFFFF" />

          {/* Right Main Tower */}
          <Rect x="16" y="5" width="12" height="23" rx="2" fill="#FFFFFF" fillOpacity="0.5" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Main Tower Windows */}
          <Rect x="19" y="8" width="2.5" height="2.5" rx="0.5" fill="#FFFFFF" />
          <Rect x="23.5" y="8" width="2.5" height="2.5" rx="0.5" fill="#FFFFFF" />
          <Rect x="19" y="12.5" width="2.5" height="2.5" rx="0.5" fill="#FFFFFF" />
          <Rect x="23.5" y="12.5" width="2.5" height="2.5" rx="0.5" fill="#FFFFFF" />
          <Rect x="19" y="17" width="2.5" height="2.5" rx="0.5" fill="#FFFFFF" />
          <Rect x="23.5" y="17" width="2.5" height="2.5" rx="0.5" fill="#FFFFFF" />

          {/* Verified Check Badge */}
          <Circle cx="23" cy="23" r="5.5" fill="#60A5FA" stroke="#FFFFFF" strokeWidth="1.2" />
          <Path d="M21 23L22.5 24.5L25.5 21.5" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );

    case "communities":
      // Collaborative Network Circle + Interconnected Nodes
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Center Leader Node */}
          <Circle cx="16" cy="11" r="4.5" fill="#FFFFFF" />
          <Path d="M10 24C10 20.68 12.68 18 16 18C19.32 18 22 20.68 22 24" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />

          {/* Left Peer Node */}
          <Circle cx="6.5" cy="14" r="3" fill="#FFFFFF" fillOpacity="0.6" />
          <Path d="M2.5 24C2.5 21.5 4.5 19.5 7 19.5" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.7" />

          {/* Right Peer Node */}
          <Circle cx="25.5" cy="14" r="3" fill="#FFFFFF" fillOpacity="0.6" />
          <Path d="M29.5 24C29.5 21.5 27.5 19.5 25 19.5" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.7" />

          {/* Connecting Orbit / Network Line */}
          <Path d="M9 13C11 11.5 14 10.5 16 10.5C18 10.5 21 11.5 23 13" stroke="#A7F3D0" strokeWidth="1.2" strokeDasharray="2 2" />
        </Svg>
      );

    case "events":
      // Event Ticket Stub + Calendar Star Badge
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Ticket Body */}
          <Rect x="4" y="6" width="24" height="20" rx="3" fill="#FFFFFF" fillOpacity="0.25" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Top Date Header */}
          <Rect x="4" y="6" width="24" height="6" rx="2" fill="#FFFFFF" />
          <Circle cx="9" cy="4" r="1.5" fill="#FFFFFF" />
          <Circle cx="23" cy="4" r="1.5" fill="#FFFFFF" />

          {/* Perforated ticket punch notches */}
          <Circle cx="4" cy="17" r="2.5" fill="#BE123C" />
          <Circle cx="28" cy="17" r="2.5" fill="#BE123C" />
          <Path d="M8 17H24" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="2 2" strokeOpacity="0.7" />

          {/* Event Star */}
          <Path d="M16 20L17.2 22.5L20 22.8L17.9 24.7L18.5 27.5L16 26.1L13.5 27.5L14.1 24.7L12 22.8L14.8 22.5L16 20Z" fill="#FFF1F2" stroke="#FFFFFF" strokeWidth="0.8" />
        </Svg>
      );

    case "ai":
      // Magic Neural AI Wand + Multidimensional Starburst
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Magic Wand Stick */}
          <Path d="M7 25L17 15" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          <Rect x="15" y="13" width="4" height="4" rx="1" fill="#DDD6FE" transform="rotate(45 15 13)" />

          {/* Major Glowing Starburst */}
          <Path
            d="M23 4C23 7.86 26.14 11 30 11C26.14 11 23 14.14 23 18C23 14.14 19.86 11 16 11C19.86 11 23 7.86 23 4Z"
            fill="#FFFFFF"
          />
          {/* Secondary AI Sparkle */}
          <Path
            d="M9 7C9 8.65 10.35 10 12 10C10.35 10 9 11.35 9 13C9 11.35 7.65 10 6 10C7.65 10 9 8.65 9 7Z"
            fill="#EDE9FE"
          />
          {/* Tertiary Sparkle */}
          <Circle cx="25" cy="23" r="2" fill="#FFFFFF" fillOpacity="0.8" />
        </Svg>
      );

    case "learning":
      // Academic Open Book + Graduation Cap
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Graduation Cap Diamond */}
          <Path d="M16 4L27 9.5L16 15L5 9.5L16 4Z" fill="#FFFFFF" />
          <Path d="M24 11V16C24 16 21 18.5 16 18.5C11 18.5 8 16 8 16V11" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
          {/* Cap Tassel */}
          <Path d="M26 10V18" stroke="#E0E7FF" strokeWidth="1.5" strokeLinecap="round" />
          <Circle cx="26" cy="19" r="1.2" fill="#E0E7FF" />

          {/* Open Book Wings */}
          <Path
            d="M5 21C9 20 14 21 16 23C18 21 23 20 27 21V28C23 27 18 28 16 30C14 28 9 27 5 28V21Z"
            fill="#FFFFFF"
            fillOpacity="0.35"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case "leaderboard":
      // Champion Trophy Cup + Laurel Stars
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Cup Bowl */}
          <Path d="M9 7H23V15C23 18.86 19.86 22 16 22C12.14 22 9 18.86 9 15V7Z" fill="#FFFFFF" />
          {/* Cup Rim Top */}
          <Rect x="8" y="5" width="16" height="3" rx="1.5" fill="#FEF3C7" />
          {/* Left Handle */}
          <Path d="M9 9H6C4.9 9 4 9.9 4 11V13C4 15.2 5.8 17 8 17H9" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
          {/* Right Handle */}
          <Path d="M23 9H26C27.1 9 28 9.9 28 11V13C28 15.2 26.2 17 24 17H23" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
          {/* Cup Stem & Base */}
          <Rect x="14.5" y="22" width="3" height="4" fill="#FEF3C7" />
          <Rect x="10" y="26" width="12" height="3" rx="1.5" fill="#FFFFFF" />
          {/* Star Emblem on Cup */}
          <Path d="M16 11L17 13.5L19.5 13.8L17.5 15.5L18.2 18L16 16.7L13.8 18L14.5 15.5L12.5 13.8L15 13.5L16 11Z" fill="#D97706" />
        </Svg>
      );

    case "refer":
      // 3D Gift Box + Ribbon + Floating Reward Coins
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Box Bottom */}
          <Rect x="6" y="14" width="20" height="14" rx="2.5" fill="#FFFFFF" fillOpacity="0.35" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Box Lid */}
          <Rect x="4" y="10" width="24" height="5" rx="1.5" fill="#FFFFFF" />
          {/* Vertical Ribbon */}
          <Rect x="14" y="10" width="4" height="18" fill="#FCE7F3" />
          {/* Ribbon Bow Loops */}
          <Path
            d="M16 10C16 10 13.5 5 11 5C9 5 8 6.5 8.5 8C9 9.5 13 10 16 10ZM16 10C16 10 18.5 5 21 5C23 5 24 6.5 23.5 8C23 9.5 19 10 16 10Z"
            fill="#FFFFFF"
          />
          {/* Floating Gold Coin Sparkle */}
          <Circle cx="26" cy="6" r="3.5" fill="#FBBF24" stroke="#FFFFFF" strokeWidth="1" />
          <Path d="M26 4.5V7.5M24.5 6H27.5" stroke="#FFFFFF" strokeWidth="0.8" strokeLinecap="round" />
        </Svg>
      );

    case "post-requirement":
    case "rfq-live":
      // Broadcast Megaphone + Checklist Sheet
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Requirement Document */}
          <Rect x="4" y="5" width="18" height="23" rx="2.5" fill="#FFFFFF" fillOpacity="0.3" stroke="#FFFFFF" strokeWidth="1.4" />
          {/* Check lines */}
          <Path d="M8 10H17M8 14H15M8 18H13" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />

          {/* Megaphone / Bullhorn */}
          <Path d="M15 17L25 12V24L15 19V17Z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="1.2" strokeLinejoin="round" />
          <Rect x="13" y="16.5" width="2.5" height="3" rx="0.5" fill="#FED7AA" />
          <Path d="M18 20.5V26C18 26.5 18.5 27 19 27H20.5C21 27 21.5 26.5 21.5 26V19" fill="#FFFFFF" />
          {/* Broadcast Sound Wave */}
          <Path d="M27 15C28.5 16.5 28.5 19.5 27 21" stroke="#FFFBEB" strokeWidth="1.6" strokeLinecap="round" />
        </Svg>
      );

    case "find-supplier":
      // Compass Radar + Verified Business Tower
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Radar circle */}
          <Circle cx="16" cy="16" r="12" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="3 3" fill="#FFFFFF" fillOpacity="0.15" />
          {/* Compass / Magnifier Lens */}
          <Circle cx="15" cy="14" r="7" stroke="#FFFFFF" strokeWidth="2" fill="#3B82F6" fillOpacity="0.4" />
          {/* Handle */}
          <Path d="M20.5 19.5L26 25" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          {/* Center Verified check */}
          <Path d="M12.5 14L14.5 16L17.5 12" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );

    case "list-sell":
      // Retail Catalogue Package + Star Badge
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          {/* Product Box */}
          <Rect x="5" y="10" width="22" height="17" rx="2.5" fill="#FFFFFF" fillOpacity="0.3" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Box top flap */}
          <Path d="M5 14L16 19L27 14" stroke="#FFFFFF" strokeWidth="1.5" />
          <Path d="M16 19V27" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Price Tag */}
          <Path d="M13 5L20 5L24 9L17 9L13 5Z" fill="#FFFFFF" />
          <Circle cx="16" cy="7" r="1" fill="#CA8A04" />
          {/* Sparkle */}
          <Path d="M26 6L27 8L29 9L27 10L26 12L25 10L23 9L25 8L26 6Z" fill="#FFFDE7" />
        </Svg>
      );

    case "business-live":
      // Storefront with GST badge
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          <Rect x="5" y="8" width="22" height="19" rx="2.5" fill="#FFFFFF" fillOpacity="0.3" stroke="#FFFFFF" strokeWidth="1.5" />
          <Path d="M4 12H28" stroke="#FFFFFF" strokeWidth="1.5" />
          <Rect x="12" y="17" width="8" height="10" rx="1.5" fill="#FFFFFF" />
          <Circle cx="22" cy="7" r="4" fill="#60A5FA" stroke="#FFFFFF" strokeWidth="1" />
          <Path d="M20.5 7L21.5 8L23.5 6" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );

    case "event-live":
      // Calendar Ticket with clock
      return (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none">
          <Rect x="5" y="7" width="22" height="19" rx="3" fill="#FFFFFF" fillOpacity="0.3" stroke="#FFFFFF" strokeWidth="1.5" />
          <Rect x="5" y="7" width="22" height="6" rx="2" fill="#FFFFFF" />
          <Circle cx="16" cy="19" r="4.5" stroke="#FFFFFF" strokeWidth="1.4" fill="#BE123C" />
          <Path d="M16 16.5V19L18 20" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
        </Svg>
      );

    default:
      return null;
  }
}

/**
 * IllustrativeIconBadge
 *
 * Rich, dual-tone vector illustration badge designed for the Explore desk.
 * Features ambient gradient aura, continuous squircle shape, specular highlight,
 * and high-contrast iconography.
 */
export function IllustrativeIconBadge({
  id,
  size = 48,
  isDark = false,
  glow = true,
  style,
}: {
  id: ExploreIllustrationId;
  size?: number;
  isDark?: boolean;
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const config = ILLUSTRATION_CONFIG[id] || ILLUSTRATION_CONFIG.marketplace;
  const [lightFrom, lightTo] = config.gradient;
  const [darkFrom, darkTo] = config.darkGradient;

  const borderRadius = Math.round(size * 0.3);

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      {/* Outer ambient glow */}
      {glow && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius,
              backgroundColor: isDark ? "rgba(0,0,0,0.4)" : config.glowColor,
              boxShadow: shadow(
                0,
                Math.round(size * 0.1),
                Math.round(size * 0.28),
                isDark ? "#000000" : lightFrom,
                isDark ? 0.5 : 0.42,
              ),
            },
          ]}
        />
      )}

      {/* Main Squircle Badge with Gradient */}
      <LinearGradient
        colors={isDark ? [darkFrom, darkTo] : [lightFrom, lightTo]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.4)",
            overflow: "hidden",
          },
        ]}
      >
        {/* Top Specular Inner Rim */}
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "40%",
            backgroundColor: "rgba(255,255,255,0.18)",
            borderTopLeftRadius: borderRadius,
            borderTopRightRadius: borderRadius,
          }}
        />
      </LinearGradient>

      {/* Centered Vector Illustration Graphic */}
      <RenderIllustrationSvg id={id} size={size} />
    </View>
  );
}
