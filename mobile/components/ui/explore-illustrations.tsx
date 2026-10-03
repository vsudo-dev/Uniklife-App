/**
 * Explore scene icons.
 *
 * The reference is a clinic home: each destination is a glossy 3D object sitting
 * on a white tile — a tooth, a heart, a brain — not a white glyph in a coloured
 * squircle. These drawings follow that language: two or three tones, a specular
 * highlight, a coloured ground shadow. They are the colour; the tile stays white.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

export const EXPLORE_3D_ASSETS: Partial<Record<ExploreIllustrationId, any>> = {
  ai: require("@/assets/explore/ai.webp"),
  communities: require("@/assets/explore/communities.webp"),
  directory: require("@/assets/explore/directory.webp"),
  events: require("@/assets/explore/events.webp"),
  refer: require("@/assets/explore/refer.webp"),
  learning: require("@/assets/explore/learning.webp"),
  leaderboard: require("@/assets/explore/leaderboard.webp"),
  "business-live": require("@/assets/explore/directory.webp"),
  "event-live": require("@/assets/explore/events.webp"),
  /* No "more" entry: reusing ai.webp put the Unik AI object on the More tile
     too. It falls through to its own drawn grid scene below. */
};

export type ExploreIllustrationId =
  | "directory"
  | "communities"
  | "events"
  | "ai"
  | "learning"
  | "leaderboard"
  | "refer"
  /* No 3D asset for this one, so it falls through to the drawn scene below —
     which is why EXPLORE_3D_ASSETS is Partial. Reusing the communities render
     would have put the same object on two tiles side by side. */
  | "channels"
  | "more"
  | "business-live"
  | "event-live";

type IllustrationConfig = {
  /** Accent used by stamps, status and CTAs that sit next to this icon. */
  accent: string;
  gradient: [string, string];
  darkGradient: [string, string];
  glowColor: string;
  badgeColor?: string;
};

export const ILLUSTRATION_CONFIG: Record<ExploreIllustrationId, IllustrationConfig> = {
  directory: {
    accent: "#14406E",
    gradient: ["#5B9BFF", "#14406E"],
    darkGradient: ["#0F1D3A", "#1E3A8A"],
    glowColor: "rgba(20, 64, 110, 0.35)",
    badgeColor: "#14406E",
  },
  communities: {
    accent: "#14406E",
    gradient: ["#2DD4A0", "#14406E"],
    darkGradient: ["#064E3B", "#115E59"],
    glowColor: "rgba(18, 183, 106, 0.35)",
    badgeColor: "#14406E",
  },
  channels: {
    accent: "#4338CA",
    gradient: ["#A5B4FC", "#4338CA"],
    darkGradient: ["#1E1B4B", "#4338CA"],
    glowColor: "rgba(67, 56, 202, 0.35)",
    badgeColor: "#4338CA",
  },
  events: {
    accent: "#8A6A1F",
    gradient: ["#FB7185", "#8A6A1F"],
    darkGradient: ["#4C0519", "#881337"],
    glowColor: "rgba(244, 63, 94, 0.35)",
    badgeColor: "#8A6A1F",
  },
  ai: {
    accent: "#14406E",
    gradient: ["#C4B5FD", "#14406E"],
    darkGradient: ["#2E1065", "#4C1D95"],
    glowColor: "rgba(20, 64, 110, 0.4)",
    badgeColor: "#14406E",
  },
  learning: {
    accent: "#14406E",
    gradient: ["#A5B4FC", "#14406E"],
    darkGradient: ["#1E1B4B", "#312E81"],
    glowColor: "rgba(20, 64, 110, 0.35)",
    badgeColor: "#14406E",
  },
  leaderboard: {
    accent: "#F5A523",
    gradient: ["#8A6A1F", "#8A6A1F"],
    darkGradient: ["#451A03", "#78350F"],
    glowColor: "rgba(245, 165, 35, 0.4)",
    badgeColor: "#F5A523",
  },
  refer: {
    accent: "#8A6A1F",
    gradient: ["#F9A8D4", "#8A6A1F"],
    darkGradient: ["#500724", "#831843"],
    glowColor: "rgba(236, 72, 153, 0.35)",
    badgeColor: "#8A6A1F",
  },
  more: {
    accent: "#14406E",
    gradient: ["#C4B5FD", "#14406E"],
    darkGradient: ["#2E1065", "#4C1D95"],
    glowColor: "rgba(20, 64, 110, 0.35)",
    badgeColor: "#14406E",
  },
  "business-live": {
    accent: "#14406E",
    gradient: ["#5B9BFF", "#14406E"],
    darkGradient: ["#0F1D3A", "#1E3A8A"],
    glowColor: "rgba(20, 64, 110, 0.3)",
    badgeColor: "#14406E",
  },
  "event-live": {
    accent: "#8A6A1F",
    gradient: ["#FB7185", "#8A6A1F"],
    darkGradient: ["#4C0519", "#881337"],
    glowColor: "rgba(244, 63, 94, 0.3)",
    badgeColor: "#8A6A1F",
  },
};

function SceneSvg({
  id,
  size,
}: {
  id: ExploreIllustrationId;
  size: number;
}) {
  const uid = `${id}-${Math.round(size)}`;
  const vb = 48;

  switch (id) {
    case "channels":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Defs>
            <SvgGradient id={`${uid}-horn`} x1="16" y1="10" x2="38" y2="34" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#A5B4FC" />
              <Stop offset="100%" stopColor="#4338CA" />
            </SvgGradient>
          </Defs>
          <Ellipse cx="24" cy="42.5" rx="13" ry="3" fill="#4338CA" opacity="0.2" />
          <Path
            d="M34 11.5a2 2 0 0 1 3.2 1.6v21.8a2 2 0 0 1-3.2 1.6l-8.2-6.2a8 8 0 0 0-4.8-1.6H20V19.3h1a8 8 0 0 0 4.8-1.6L34 11.5Z"
            fill={`url(#${uid}-horn)`}
          />
          <Path d="M10 20.8a3 3 0 0 1 3-3h5.6v12.4H13a3 3 0 0 1-3-3v-6.4Z" fill="#818CF8" />
          <Path d="M15 31.6h4.4l1.7 5.4a2 2 0 0 1-1.9 2.6h-.6a2 2 0 0 1-1.9-1.4L15 31.6Z" fill="#6366F1" />
          <Path d="M31.4 15.6 34 13.6v5.2l-2.6-1.4v-1.8Z" fill="#FFFFFF" opacity="0.5" />
        </Svg>
      );
    case "directory":
    case "business-live":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Defs>
            <SvgGradient id={`${uid}-tow`} x1="14" y1="8" x2="34" y2="40" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#93C5FD" />
              <Stop offset="100%" stopColor="#14406E" />
            </SvgGradient>
          </Defs>
          <Ellipse cx="24" cy="42.5" rx="13" ry="3" fill="#14406E" opacity="0.2" />
          <Rect x="10" y="18" width="12" height="22" rx="2.2" fill="#7DB0FF" />
          <Rect x="20" y="8" width="18" height="32" rx="2.6" fill={`url(#${uid}-tow)`} />
          <Rect x="13" y="22" width="2.4" height="2.4" rx="0.5" fill="#FFFFFF" opacity="0.9" />
          <Rect x="16.6" y="22" width="2.4" height="2.4" rx="0.5" fill="#FFFFFF" opacity="0.9" />
          <Rect x="13" y="27" width="2.4" height="2.4" rx="0.5" fill="#FFFFFF" opacity="0.9" />
          <Rect x="16.6" y="27" width="2.4" height="2.4" rx="0.5" fill="#FFFFFF" opacity="0.9" />
          <Rect x="24.5" y="13" width="3" height="3" rx="0.6" fill="#FFFFFF" />
          <Rect x="29.5" y="13" width="3" height="3" rx="0.6" fill="#FFFFFF" />
          <Rect x="24.5" y="19" width="3" height="3" rx="0.6" fill="#FFFFFF" />
          <Rect x="29.5" y="19" width="3" height="3" rx="0.6" fill="#FFFFFF" />
          <Rect x="24.5" y="25" width="3" height="3" rx="0.6" fill="#FFFFFF" />
          <Rect x="29.5" y="25" width="3" height="3" rx="0.6" fill="#FFFFFF" />
          <Rect x="26.2" y="32" width="5.6" height="8" rx="1.2" fill="#DBEAFE" />
          <Circle cx="35.5" cy="35.5" r="6" fill="#14406E" />
          <Path d="M33.2 35.6L34.8 37.2L38 33.8" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );

    case "communities":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Ellipse cx="24" cy="43" rx="14" ry="3" fill="#14406E" opacity="0.2" />
          <Circle cx="15" cy="18" r="6.2" fill="#86EFB5" />
          <Path d="M7.5 34.5C7.5 29.8 11 26.4 15.4 26.4C19.8 26.4 23.3 29.8 23.3 34.5" fill="#BBF7D0" />
          <Circle cx="33" cy="17.5" r="6.2" fill="#14406E" />
          <Path d="M24.8 34.2C24.8 29.6 28.3 26.2 32.8 26.2C37.3 26.2 40.8 29.6 40.8 34.2" fill="#6EE7B7" />
          <Circle cx="24" cy="15" r="7.4" fill="#14406E" />
          <Ellipse cx="22.2" cy="12.6" rx="2.4" ry="1.5" fill="#FFFFFF" opacity="0.35" />
          <Path d="M14.2 36.8C14.2 31.2 18.4 27 24 27C29.6 27 33.8 31.2 33.8 36.8" fill="#14406E" />
        </Svg>
      );

    case "events":
    case "event-live":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Defs>
            <SvgGradient id={`${uid}-cal`} x1="10" y1="10" x2="38" y2="40" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="100%" stopColor="#FFE4E6" />
            </SvgGradient>
          </Defs>
          <Ellipse cx="24" cy="43" rx="13" ry="3" fill="#8A6A1F" opacity="0.2" />
          <Rect x="10" y="12" width="28" height="28" rx="6" fill={`url(#${uid}-cal)`} />
          <Path d="M10 18H38V22C38 22 10 22 10 22V18Z" fill="#8A6A1F" />
          <Path d="M10 12H38C38 12 38 18 38 18H10V14C10 12.9 10.9 12 12 12Z" fill="#FB7185" />
          <Circle cx="16.5" cy="10.5" r="2.1" fill="#8A6A1F" />
          <Circle cx="31.5" cy="10.5" r="2.1" fill="#8A6A1F" />
          <Rect x="15" y="26" width="5" height="5" rx="1.2" fill="#FDA4AF" />
          <Rect x="21.5" y="26" width="5" height="5" rx="1.2" fill="#8A6A1F" />
          <Rect x="28" y="26" width="5" height="5" rx="1.2" fill="#FECDD3" />
          <Rect x="15" y="33" width="5" height="4" rx="1.1" fill="#FECDD3" />
          <Rect x="21.5" y="33" width="5" height="4" rx="1.1" fill="#FDA4AF" />
        </Svg>
      );

    case "ai":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Defs>
            <SvgGradient id={`${uid}-orb`} x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#DDD6FE" />
              <Stop offset="50%" stopColor="#14406E" />
              <Stop offset="100%" stopColor="#14406E" />
            </SvgGradient>
          </Defs>
          <Ellipse cx="24" cy="42.5" rx="12" ry="3" fill="#14406E" opacity="0.22" />
          <Circle cx="24" cy="24" r="13" fill={`url(#${uid}-orb)`} />
          <Ellipse cx="19.5" cy="19" rx="5" ry="3.4" fill="#FFFFFF" opacity="0.4" />
          <Path
            d="M24 8C24 12.4 27.6 16 32 16C27.6 16 24 19.6 24 24C24 19.6 20.4 16 16 16C20.4 16 24 12.4 24 8Z"
            fill="#FFFFFF"
            opacity="0.95"
          />
          <Path
            d="M34 28C34 30.2 35.8 32 38 32C35.8 32 34 33.8 34 36C34 33.8 32.2 32 30 32C32.2 32 34 30.2 34 28Z"
            fill="#EDE9FE"
          />
          <Circle cx="13" cy="31" r="2.2" fill="#F5D0FE" />
        </Svg>
      );

    case "learning":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Ellipse cx="24" cy="43" rx="13" ry="3" fill="#14406E" opacity="0.2" />
          <Path d="M8 20C13.5 17.6 19 19.2 24 22.2C29 19.2 34.5 17.6 40 20V36.5C34.5 34.2 29 35.8 24 38.8C19 35.8 13.5 34.2 8 36.5V20Z" fill="#A5B4FC" />
          <Path d="M24 22.2V38.8" stroke="#14406E" strokeWidth="1.6" strokeLinecap="round" />
          <Path d="M8 20C13.5 17.6 19 19.2 24 22.2C29 19.2 34.5 17.6 40 20L37.5 17C32.5 15 27.5 16.4 24 19C20.5 16.4 15.5 15 10.5 17L8 20Z" fill="#14406E" />
          <Path d="M14 24.5C17 23.4 20.5 24.2 24 26" stroke="#EEF2FF" strokeWidth="1.3" strokeLinecap="round" />
          <Path d="M34 24.5C31 23.4 27.5 24.2 24 26" stroke="#EEF2FF" strokeWidth="1.3" strokeLinecap="round" />
          <Rect x="22.4" y="8" width="3.2" height="8" rx="1.2" fill="#8A6A1F" />
        </Svg>
      );

    case "leaderboard":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Defs>
            <SvgGradient id={`${uid}-cup`} x1="16" y1="8" x2="32" y2="30" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#FDE68A" />
              <Stop offset="100%" stopColor="#8A6A1F" />
            </SvgGradient>
          </Defs>
          <Ellipse cx="24" cy="43" rx="13" ry="3" fill="#F5A523" opacity="0.22" />
          <Path d="M15 10H33V20C33 25 29 29 24 29C19 29 15 25 15 20V10Z" fill={`url(#${uid}-cup)`} />
          <Rect x="14" y="8" width="20" height="4.2" rx="2" fill="#FDE68A" />
          <Path d="M15 12H10.5C9.1 12 8 13.1 8 14.5V16.5C8 19.5 10.5 22 13.5 22H15" stroke="#8A6A1F" strokeWidth="2.2" fill="none" />
          <Path d="M33 12H37.5C38.9 12 40 13.1 40 14.5V16.5C40 19.5 37.5 22 34.5 22H33" stroke="#8A6A1F" strokeWidth="2.2" fill="none" />
          <Rect x="22" y="29" width="4" height="6" fill="#8A6A1F" />
          <Rect x="16" y="35" width="16" height="4.2" rx="2" fill="#8A6A1F" />
          <Path d="M24 14.5L25.1 17.2L28 17.5L25.8 19.4L26.4 22.2L24 20.8L21.6 22.2L22.2 19.4L20 17.5L22.9 17.2L24 14.5Z" fill="#8A6A1F" />
        </Svg>
      );

    case "refer":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Ellipse cx="24" cy="43" rx="13" ry="3" fill="#8A6A1F" opacity="0.2" />
          <Rect x="11" y="20" width="26" height="20" rx="4" fill="#F472B6" />
          <Rect x="11" y="20" width="26" height="20" rx="4" fill="#8A6A1F" opacity="0.25" />
          <Rect x="9" y="15" width="30" height="7" rx="2.4" fill="#F9A8D4" />
          <Rect x="22" y="15" width="4" height="25" fill="#FCE7F3" />
          <Path d="M24 15C24 15 20.2 8.5 16.5 8.5C14.2 8.5 13 10.4 13.6 12.4C14.3 14.6 19.5 15 24 15Z" fill="#FBCFE8" />
          <Path d="M24 15C24 15 27.8 8.5 31.5 8.5C33.8 8.5 35 10.4 34.4 12.4C33.7 14.6 28.5 15 24 15Z" fill="#FBCFE8" />
          <Circle cx="36.5" cy="11" r="4" fill="#8A6A1F" />
          <Path d="M36.5 9.2V12.8M34.8 11H38.2" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
        </Svg>
      );

    case "more":
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Ellipse cx="24" cy="43" rx="12" ry="3" fill="#14406E" opacity="0.18" />
          {[0, 1, 2].flatMap((row) =>
            [0, 1, 2].map((col) => {
              const x = 12 + col * 10;
              const y = 11 + row * 10;
              const mid = row === 1 && col === 1;
              return (
                <Rect
                  key={`${row}-${col}`}
                  x={x}
                  y={y}
                  width="8"
                  height="8"
                  rx="2.4"
                  fill={mid ? "#14406E" : "#C4B5FD"}
                />
              );
            }),
          )}
        </Svg>
      );

    default:
      return (
        <Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`} fill="none">
          <Circle cx="24" cy="24" r="12" fill="#93C5FD" />
        </Svg>
      );
  }
}

/**
 * Colourful 3D object, no chrome. Sits on the white tile the way the clinic
 * icons sit on theirs. Uses high-fidelity WebP 3D rendered assets with SVG fallback.
 */
export function SceneIcon({
  id,
  size = 56,
  style,
}: {
  id: ExploreIllustrationId;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const asset = EXPLORE_3D_ASSETS[id];
  if (asset) {
    return (
      <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, style]}>
        <Image
          source={asset}
          style={{ width: size, height: size }}
          contentFit="contain"
          transition={150}
        />
      </View>
    );
  }
  return (
    <View style={[{ width: size, height: size }, style]}>
      <SceneSvg id={id} size={size} />
    </View>
  );
}

/**
 * Compact mark for list rows: the same object, slightly smaller. Kept so search
 * hits and the live cards can share one drawing with the tiles.
 */
export function IllustrativeIconBadge({
  id,
  size = 48,
  isDark = false,
  glow = false,
  style,
}: {
  id: ExploreIllustrationId;
  size?: number;
  isDark?: boolean;
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const cfg = ILLUSTRATION_CONFIG[id] || ILLUSTRATION_CONFIG.directory;
  const radius = Math.round(size * 0.32);
  const asset = EXPLORE_3D_ASSETS[id];
  const iconSize = Math.round(size * 0.88);

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: isDark ? "rgba(255,255,255,0.06)" : cfg.accent + "18",
        },
        glow
          ? {
              boxShadow: `0px 6px 14px ${cfg.glowColor}`,
            }
          : null,
        style,
      ]}
    >
      {asset ? (
        <Image
          source={asset}
          style={{ width: iconSize, height: iconSize }}
          contentFit="contain"
        />
      ) : (
        <SceneSvg id={id} size={Math.round(size * 0.92)} />
      )}
    </View>
  );
}

/**
 * Stylised street-map wash for the nearby-businesses card. Not a real map —
 * a clinic-home device: pale streets, a river, room for avatar pins on top.
 */
export function ExploreMapBackdrop({
  isDark,
  style,
}: {
  isDark?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const land = isDark ? "#1A2433" : "#E7EEF4";
  const block = isDark ? "#243044" : "#F7FAFC";
  const road = isDark ? "#2E3C52" : "#FFFFFF";
  const river = isDark ? "#1D4E63" : "#8EC8D6";
  const riverDeep = isDark ? "#164055" : "#6BB3C6";

  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }, style]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 220 120" preserveAspectRatio="xMidYMid slice">
        <Rect width="220" height="120" fill={land} />
        <Rect x="8" y="10" width="52" height="28" rx="4" fill={block} />
        <Rect x="70" y="8" width="40" height="36" rx="4" fill={block} />
        <Rect x="160" y="6" width="50" height="30" rx="4" fill={block} />
        <Rect x="12" y="70" width="46" height="34" rx="4" fill={block} />
        <Rect x="150" y="68" width="58" height="40" rx="4" fill={block} />
        <Path d="M0 52H220" stroke={road} strokeWidth="7" />
        <Path d="M0 96H220" stroke={road} strokeWidth="5" />
        <Path d="M58 0V120" stroke={road} strokeWidth="6" />
        <Path d="M128 0V120" stroke={road} strokeWidth="5" />
        <Path d="M188 0V120" stroke={road} strokeWidth="4" />
        <Path
          d="M-10 40C30 48 48 62 70 74C98 90 122 78 150 62C176 48 200 50 230 58"
          stroke={river}
          strokeWidth="14"
          fill="none"
          strokeLinecap="round"
        />
        <Path
          d="M-10 40C30 48 48 62 70 74C98 90 122 78 150 62C176 48 200 50 230 58"
          stroke={riverDeep}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          opacity="0.55"
        />
      </Svg>
    </View>
  );
}
