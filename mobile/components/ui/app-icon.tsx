/**
 * Uniklife 2026 Modern Vector Iconography Suite.
 *
 * Built with precision vector strokes, rounded joints, optical alignments,
 * and seamless outline/filled state transitions — matching the 2026 design
 * language of Google Material 3 Expressive, X, and Meta Threads.
 */
import React, { ComponentType } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import Ionicons from "@expo/vector-icons/Ionicons";
import { REICON, hasReicon } from "./reicon-glyphs";
import * as Lucide from "lucide-react-native";
import {
  Airplane as RcAirplane,
  Diamonds as RcDiamonds,
  Flask as RcFlask,
  Hospital as RcHospital,
  Industry as RcIndustry,
  Leaf as RcLeaf,
  Ruler as RcRuler,
  Truck as RcTruck,
  Tshirt as RcTshirt,
} from "reicon-react-native";

/**
 * Reicon glyphs the generated reicon-glyphs.tsx doesn't carry, reached by a
 * direct named import instead of hand-editing that generated file. AppIcon
 * resolves `name="reicon:<key>"` here (used by the business-category
 * table), so those icons stay in the same family as everything else.
 */
const REICON_DIRECT: Record<string, ComponentType<any>> = {
  airplane: RcAirplane,
  diamonds: RcDiamonds,
  flask: RcFlask,
  hospital: RcHospital,
  industry: RcIndustry,
  leaf: RcLeaf,
  ruler: RcRuler,
  truck: RcTruck,
  tshirt: RcTshirt,
};

/** The installed Ionicons set, so an unknown name falls through instead of
 *  rendering an empty box. */
const IONICON_GLYPHS: Record<string, number> = Ionicons.glyphMap as never;

export type IconSize = "xs" | "sm" | "md" | "lg" | "xl" | number;

export const ICON_SIZES: Record<"xs" | "sm" | "md" | "lg" | "xl", number> = {
  xs: 14,
  sm: 18,
  md: 22,
  lg: 26,
  xl: 32,
};

export function resolveIconSize(size?: IconSize): number {
  if (typeof size === "number") return size;
  if (typeof size === "string" && size in ICON_SIZES) {
    return ICON_SIZES[size as keyof typeof ICON_SIZES];
  }
  return 22;
}

export type IconWeight = "outline" | "filled" | "Outline" | "Filled";

export interface ModernIconProps {
  name?: string;
  icon?: ComponentType<any>;
  size?: IconSize;
  color?: string;
  weight?: IconWeight;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Filled SVG silhouettes for active states (Heart, Bookmark, Bell, Home, User, Star, etc.)
 * engineered with 2026 rounded continuous bezier contours.
 */
export function FilledHeart({ size = 22, color = "#8A6A1F" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledBookmark({ size = 22, color = "#8A6A1F" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledBell({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledHome({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledUser({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledStar({ size = 22, color = "#8A6A1F" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledShieldCheck({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"
        fill={color}
      />
    </Svg>
  );
}


export function FilledMessage({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledCrown({ size = 22, color = "#8A6A1F" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .55-.45 1-1 1H6c-.55 0-1-.45-1-1v-1h14v1z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledLock({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledCheckCircle({ size = 22, color = "#14406E" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"
        fill={color}
      />
    </Svg>
  );
}

/** Legacy icon name mapping dictionary to modern 2026 Lucide/SVG components */
const NAME_MAP: Record<string, { outline: ComponentType<any>; filled?: ComponentType<any> }> = {
  // Navigation & Core
  "home": { outline: Lucide.Home, filled: FilledHome },
  "home-outline": { outline: Lucide.Home, filled: FilledHome },
  "compass": { outline: Lucide.Compass },
  "compass-outline": { outline: Lucide.Compass },
  "search": { outline: Lucide.Search },
  "search-outline": { outline: Lucide.Search },
  "notifications": { outline: Lucide.Bell, filled: FilledBell },
  "notifications-outline": { outline: Lucide.Bell, filled: FilledBell },
  "bell": { outline: Lucide.Bell, filled: FilledBell },
  "bell-outline": { outline: Lucide.Bell, filled: FilledBell },
  "person": { outline: Lucide.User, filled: FilledUser },
  "person-outline": { outline: Lucide.User, filled: FilledUser },
  "user": { outline: Lucide.User, filled: FilledUser },
  "user-outline": { outline: Lucide.User, filled: FilledUser },
  "people": { outline: Lucide.Users },
  "people-outline": { outline: Lucide.Users },
  "users": { outline: Lucide.Users },
  "users-outline": { outline: Lucide.Users },

  /*
    Names that were reaching the CircleDot fallback.

    AppIcon renders Lucide.CircleDot for any name it does not know, which is a
    dot inside a ring — so 36 icons across the composer, the workspace, the
    marketplace, learning and the leaderboard were all silently drawing the same
    placeholder. It never threw, so nothing caught it: the screens looked built,
    and only reading them side by side showed every glyph was the same one.
  */
  "apps-outline": { outline: Lucide.LayoutGrid },
  "grid-outline": { outline: Lucide.LayoutGrid },
  "bar-chart-outline": { outline: Lucide.BarChart3 },
  "stats-chart-outline": { outline: Lucide.BarChart3 },
  "trending-up-outline": { outline: Lucide.TrendingUp },
  "briefcase-outline": { outline: Lucide.Briefcase },
  "bulb-outline": { outline: Lucide.Lightbulb },
  "calendar-clear-outline": { outline: Lucide.Calendar },
  "car-outline": { outline: Lucide.Car },
  "clipboard-outline": { outline: Lucide.ClipboardList },
  "create-outline": { outline: Lucide.SquarePen },
  "crop": { outline: Lucide.Crop },
  "cube": { outline: Lucide.Box },
  "cube-outline": { outline: Lucide.Box },
  "document-attach-outline": { outline: Lucide.Paperclip },
  "earth-outline": { outline: Lucide.Globe },
  "flame": { outline: Lucide.Flame },
  "flash": { outline: Lucide.Zap },
  "handshake-outline": { outline: Lucide.Handshake },
  "images-outline": { outline: Lucide.Images },
  "locate-outline": { outline: Lucide.LocateFixed },
  "menu-outline": { outline: Lucide.Menu },
  "navigation": { outline: Lucide.Navigation },
  "newspaper-outline": { outline: Lucide.Newspaper },
  "open-outline": { outline: Lucide.ExternalLink },
  "palette": { outline: Lucide.Palette },
  "people-circle-outline": { outline: Lucide.UsersRound },
  "person-add-outline": { outline: Lucide.UserPlus },
  "person-circle-outline": { outline: Lucide.CircleUserRound },
  "podium-outline": { outline: Lucide.Trophy },
  "ribbon-outline": { outline: Lucide.Award },
  "rocket-outline": { outline: Lucide.Rocket },
  "sliders": { outline: Lucide.SlidersHorizontal },
  "storefront-outline": { outline: Lucide.Store },
  "ticket-outline": { outline: Lucide.Ticket },
  "logo-whatsapp": { outline: Lucide.MessageCircle },

  "add": { outline: Lucide.Plus },
  "add-outline": { outline: Lucide.Plus },
  "plus": { outline: Lucide.Plus },
  "close": { outline: Lucide.X },
  "close-outline": { outline: Lucide.X },
  "close-circle": { outline: Lucide.XCircle },
  "close-circle-outline": { outline: Lucide.XCircle },

  // Social & Actions (X & Threads style)
  "heart": { outline: Lucide.Heart, filled: FilledHeart },
  "heart-outline": { outline: Lucide.Heart, filled: FilledHeart },
  "bookmark": { outline: Lucide.Bookmark, filled: FilledBookmark },
  "bookmark-outline": { outline: Lucide.Bookmark, filled: FilledBookmark },
  "repeat": { outline: Lucide.Repeat2 },
  "repeat-outline": { outline: Lucide.Repeat2 },
  "sync": { outline: Lucide.RefreshCw },
  "sync-outline": { outline: Lucide.RefreshCw },
  "chatbubble": { outline: Lucide.MessageCircle, filled: FilledMessage },
  "chatbubble-outline": { outline: Lucide.MessageCircle, filled: FilledMessage },
  "chatbubbles": { outline: Lucide.MessageSquare, filled: FilledMessage },
  "chatbubbles-outline": { outline: Lucide.MessageSquare, filled: FilledMessage },
  "chatbubble-ellipses": { outline: Lucide.MessageSquareMore, filled: FilledMessage },
  "chatbubble-ellipses-outline": { outline: Lucide.MessageSquareMore, filled: FilledMessage },
  "share-social": { outline: Lucide.Share2 },
  "share-social-outline": { outline: Lucide.Share2 },
  "share": { outline: Lucide.Share2 },
  "share-outline": { outline: Lucide.Share2 },
  "send": { outline: Lucide.Send },
  "send-outline": { outline: Lucide.Send },
  "ellipsis-horizontal": { outline: Lucide.MoreHorizontal },
  "ellipsis-vertical": { outline: Lucide.MoreVertical },

  // Settings, Admin & Tools
  "settings": { outline: Lucide.Settings },
  "settings-outline": { outline: Lucide.Settings },
  "options": { outline: Lucide.SlidersHorizontal },
  "options-outline": { outline: Lucide.SlidersHorizontal },
  "filter": { outline: Lucide.Filter },
  "filter-outline": { outline: Lucide.Filter },
  "shield": { outline: Lucide.Shield, filled: FilledShieldCheck },
  "shield-checkmark": { outline: Lucide.ShieldCheck, filled: FilledShieldCheck },
  "shield-checkmark-outline": { outline: Lucide.ShieldCheck, filled: FilledShieldCheck },
  "lock-closed": { outline: Lucide.Lock, filled: FilledLock },
  "lock-closed-outline": { outline: Lucide.Lock, filled: FilledLock },
  "lock-open": { outline: Lucide.Unlock },
  "lock-open-outline": { outline: Lucide.Unlock },
  "key": { outline: Lucide.KeyRound },
  "key-outline": { outline: Lucide.KeyRound },
  "finger-print": { outline: Lucide.Fingerprint },
  "finger-print-outline": { outline: Lucide.Fingerprint },
  "eye": { outline: Lucide.Eye },
  "eye-outline": { outline: Lucide.Eye },
  "eye-off": { outline: Lucide.EyeOff },
  "eye-off-outline": { outline: Lucide.EyeOff },
  "diamond": { outline: Lucide.Crown, filled: FilledCrown },
  "diamond-outline": { outline: Lucide.Crown, filled: FilledCrown },
  "crown": { outline: Lucide.Crown, filled: FilledCrown },
  "crown-outline": { outline: Lucide.Crown, filled: FilledCrown },
  "sparkles": { outline: Lucide.Sparkles },
  "sparkles-outline": { outline: Lucide.Sparkles },
  "globe": { outline: Lucide.Globe },
  "globe-outline": { outline: Lucide.Globe },
  "cloud": { outline: Lucide.Cloud },
  "cloud-outline": { outline: Lucide.Cloud },
  "cloud-download": { outline: Lucide.CloudDownload },
  "cloud-download-outline": { outline: Lucide.CloudDownload },
  "download": { outline: Lucide.Download },
  "download-outline": { outline: Lucide.Download },
  "business": { outline: Lucide.Building2 },
  "business-outline": { outline: Lucide.Building2 },
  "mail": { outline: Lucide.Mail },
  "mail-outline": { outline: Lucide.Mail },
  "call": { outline: Lucide.Phone },
  "call-outline": { outline: Lucide.Phone },
  "phone-portrait": { outline: Lucide.Smartphone },
  "phone-portrait-outline": { outline: Lucide.Smartphone },
  "gift": { outline: Lucide.Gift },
  "gift-outline": { outline: Lucide.Gift },
  "volume-high": { outline: Lucide.Volume2 },
  "volume-medium": { outline: Lucide.Volume2 },
  "volume-medium-outline": { outline: Lucide.Volume2 },
  "volume-mute": { outline: Lucide.VolumeX },
  "volume-mute-outline": { outline: Lucide.VolumeX },
  "trophy": { outline: Lucide.Trophy },
  "trophy-outline": { outline: Lucide.Trophy },
  "help-circle": { outline: Lucide.HelpCircle },
  "help-circle-outline": { outline: Lucide.HelpCircle },
  "document-text": { outline: Lucide.FileText },
  "document-text-outline": { outline: Lucide.FileText },
  "cash": { outline: Lucide.Wallet },
  "cash-outline": { outline: Lucide.Wallet },
  "scale": { outline: Lucide.Scale },
  "scale-outline": { outline: Lucide.Scale },
  "receipt": { outline: Lucide.Receipt },
  "receipt-outline": { outline: Lucide.Receipt },
  "time": { outline: Lucide.Clock },
  "time-outline": { outline: Lucide.Clock },
  "location": { outline: Lucide.MapPin },
  "location-outline": { outline: Lucide.MapPin },
  "pulse": { outline: Lucide.Activity },
  "pulse-outline": { outline: Lucide.Activity },
  "megaphone": { outline: Lucide.Megaphone },
  "megaphone-outline": { outline: Lucide.Megaphone },
  "analytics": { outline: Lucide.BarChart3 },
  "analytics-outline": { outline: Lucide.BarChart3 },
  "hardware-chip": { outline: Lucide.Cpu },
  "hardware-chip-outline": { outline: Lucide.Cpu },
  "text": { outline: Lucide.Type },
  "text-outline": { outline: Lucide.Type },
  "wifi": { outline: Lucide.Wifi },
  "wifi-outline": { outline: Lucide.Wifi },
  "battery-half": { outline: Lucide.BatteryCharging },
  "battery-half-outline": { outline: Lucide.BatteryCharging },
  "log-out": { outline: Lucide.LogOut },
  "log-out-outline": { outline: Lucide.LogOut },
  "trash": { outline: Lucide.Trash2 },
  "trash-outline": { outline: Lucide.Trash2 },
  "checkmark-circle": { outline: Lucide.CheckCircle2, filled: FilledCheckCircle },
  "checkmark-circle-outline": { outline: Lucide.CheckCircle2, filled: FilledCheckCircle },
  "checkmark": { outline: Lucide.Check },
  "checkmark-outline": { outline: Lucide.Check },
  "chevron-forward": { outline: Lucide.ChevronRight },
  "chevron-forward-outline": { outline: Lucide.ChevronRight },
  "chevron-back": { outline: Lucide.ChevronLeft },
  "chevron-back-outline": { outline: Lucide.ChevronLeft },
  "chevron-down": { outline: Lucide.ChevronDown },
  "chevron-up": { outline: Lucide.ChevronUp },
  "arrow-up": { outline: Lucide.ArrowUp },
  "arrow-up-outline": { outline: Lucide.ArrowUp },
  "arrow-forward": { outline: Lucide.ArrowRight },
  "arrow-back": { outline: Lucide.ArrowLeft },
  "alert-circle": { outline: Lucide.AlertCircle },
  "alert-circle-outline": { outline: Lucide.AlertCircle },
  "image": { outline: Lucide.Image },
  "image-outline": { outline: Lucide.Image },
  "camera": { outline: Lucide.Camera },
  "camera-outline": { outline: Lucide.Camera },
  "videocam": { outline: Lucide.Video },
  "videocam-outline": { outline: Lucide.Video },
  "mic": { outline: Lucide.Mic },
  "mic-outline": { outline: Lucide.Mic },
  "link": { outline: Lucide.Link },
  "link-outline": { outline: Lucide.Link },
  "attach": { outline: Lucide.Paperclip },
  "attach-outline": { outline: Lucide.Paperclip },
  "star": { outline: Lucide.Star, filled: FilledStar },
  "star-outline": { outline: Lucide.Star, filled: FilledStar },
  "flag": { outline: Lucide.Flag },
  "flag-outline": { outline: Lucide.Flag },
  "pricetag": { outline: Lucide.Tag },
  "pricetag-outline": { outline: Lucide.Tag },
  "cart": { outline: Lucide.ShoppingCart },
  "cart-outline": { outline: Lucide.ShoppingCart },
  "bag-handle": { outline: Lucide.ShoppingBag },
  "bag-handle-outline": { outline: Lucide.ShoppingBag },
  "school": { outline: Lucide.GraduationCap },
  "school-outline": { outline: Lucide.GraduationCap },
  "calendar": { outline: Lucide.Calendar },
  "calendar-outline": { outline: Lucide.Calendar },
  "play": { outline: Lucide.Play },
  "play-circle": { outline: Lucide.PlayCircle },
  "pause": { outline: Lucide.Pause },
  "qr-code": { outline: Lucide.QrCode },
  "qr-code-outline": { outline: Lucide.QrCode },
  "copy": { outline: Lucide.Copy },
  "copy-outline": { outline: Lucide.Copy },
};

/**
 * Universal Modern Icon Component.
 * Automatically adapts names, shapes, active fills, and continuous stroke geometry.
 */
export function AppIcon({
  name,
  icon: CustomIcon,
  size = 22,
  color = "#64748B",
  weight = "outline",
  strokeWidth = 2,
  style,
}: ModernIconProps) {
  const numericSize = resolveIconSize(size);
  const isFilled = weight === "filled" || weight === "Filled";

  if (CustomIcon) {
    return (
      <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
        <CustomIcon
          size={numericSize}
          color={color}
          strokeWidth={strokeWidth}
          weight={weight}
        />
      </View>
    );
  }

  if (name) {
    const cleanName = name.toLowerCase().trim();

    if (cleanName.startsWith("reicon:")) {
      const Direct = REICON_DIRECT[cleanName.slice(7)];
      if (Direct) {
        return (
          <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
            <Direct size={numericSize} color={color} weight={isFilled ? "Filled" : "Outline"} />
          </View>
        );
      }
    }

    /*
     * Ionicons first. These names were ALREADY Ionicons vocabulary —
     * "school-outline", "chatbubbles", "person-outline" — they were just
     * being looked up in a table that returned Lucide glyphs. Asking
     * Ionicons directly means the whole app draws one family.
     *
     * Colour is whatever the caller passed, which is where the theme lives.
     */
    const ionName = isFilled ? cleanName.replace(/-outline$/, "") : cleanName;

    /* Reicon first, then Ionicons. The generated map carries both the exact
       name and its variant-stripped form, so "school-outline" and "school"
       both land. */
    const reiconKey = hasReicon(cleanName)
      ? cleanName
      : hasReicon(ionName)
        ? ionName
        : null;
    if (reiconKey) {
      return (
        <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
          <Glyph name={reiconKey} size={numericSize} color={color} />
        </View>
      );
    }

    if (ionName in IONICON_GLYPHS) {
      return (
        <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
          <Ionicons name={ionName as never} size={numericSize} color={color} />
        </View>
      );
    }

    const entry = NAME_MAP[cleanName];
    if (entry) {
      if (isFilled && entry.filled) {
        const FilledComp = entry.filled;
        return (
          <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
            <FilledComp size={numericSize} color={color} />
          </View>
        );
      }
      const OutlineComp = entry.outline;
      return (
        <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
          <OutlineComp
            size={numericSize}
            color={color}
            strokeWidth={strokeWidth}
            fill={isFilled ? color : "none"}
          />
        </View>
      );
    }
  }

  // Fallback to crisp Lucide Circle / Help
  return (
    <View style={[styles.wrap, { width: numericSize, height: numericSize }, style]}>
      <Lucide.CircleDot size={numericSize} color={color} strokeWidth={strokeWidth} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
});

/* ── Ionicons-backed named icons ──────────────────────────────────────
 *
 * Generated from a mapping validated against the installed glyphmap, so a
 * mistyped name cannot ship as a blank square.
 *
 * Every one takes the same props the old Lucide/reicon components took —
 * size, color, weight, strokeWidth, fill — so no call site changed. Colour
 * still arrives from the caller, which is where the theme lives; nothing
 * here hard-codes one.
 */
const GLYPH: Record<string, { base: string; outline: string }> = {
  AlertCircle: { base: "alert-circle", outline: "alert-circle-outline" },
  Apps: { base: "apps", outline: "apps-outline" },
  ArrowLeftRight: { base: "swap-horizontal", outline: "swap-horizontal-outline" },
  ArrowRight: { base: "arrow-forward", outline: "arrow-forward-outline" },
  ArrowUp: { base: "arrow-up", outline: "arrow-up-outline" },
  ArrowsRotate: { base: "refresh", outline: "refresh-outline" },
  Award: { base: "medal", outline: "medal-outline" },
  Ban: { base: "ban", outline: "ban-outline" },
  BatteryHalf: { base: "battery-half", outline: "battery-half-outline" },
  Bell: { base: "notifications", outline: "notifications-outline" },
  Book: { base: "book", outline: "book-outline" },
  BookOpen: { base: "book", outline: "book-outline" },
  Bookmark: { base: "bookmark", outline: "bookmark-outline" },
  Box: { base: "cube", outline: "cube-outline" },
  Briefcase: { base: "briefcase", outline: "briefcase-outline" },
  Building2: { base: "business", outline: "business-outline" },
  Buildings: { base: "business", outline: "business-outline" },
  Bullhorn: { base: "megaphone", outline: "megaphone-outline" },
  Calendar: { base: "calendar", outline: "calendar-outline" },
  CalendarAdd: { base: "calendar-clear", outline: "calendar-clear-outline" },
  CalendarDays: { base: "calendar-number", outline: "calendar-number-outline" },
  Call: { base: "call", outline: "call-outline" },
  Camera: { base: "camera", outline: "camera-outline" },
  ChartBar: { base: "bar-chart", outline: "bar-chart-outline" },
  ChartBarTrendUp: { base: "trending-up", outline: "trending-up-outline" },
  ChatRoundDots: { base: "chatbubbles", outline: "chatbubbles-outline" },
  Check: { base: "checkmark", outline: "checkmark-outline" },
  CheckCircle: { base: "checkmark-circle", outline: "checkmark-circle-outline" },
  CheckCircle2: { base: "checkmark-circle", outline: "checkmark-circle-outline" },
  CheckRead: { base: "checkmark-done", outline: "checkmark-done-outline" },
  CheckSquare: { base: "checkbox", outline: "checkbox-outline" },
  ChevronDown: { base: "chevron-down", outline: "chevron-down-outline" },
  ChevronLeft: { base: "chevron-back", outline: "chevron-back-outline" },
  ChevronRight: { base: "chevron-forward", outline: "chevron-forward-outline" },
  ChevronUp: { base: "chevron-up", outline: "chevron-up-outline" },
  Circle: { base: "ellipse", outline: "ellipse-outline" },
  Clock: { base: "time", outline: "time-outline" },
  ClockCircle: { base: "time", outline: "time-outline" },
  Cloud: { base: "cloud", outline: "cloud-outline" },
  CloudDownload: { base: "cloud-download", outline: "cloud-download-outline" },
  Compass: { base: "compass", outline: "compass-outline" },
  Copy: { base: "copy", outline: "copy-outline" },
  Cpu: { base: "hardware-chip", outline: "hardware-chip-outline" },
  Crosshair: { base: "locate", outline: "locate-outline" },
  Crown: { base: "ribbon", outline: "ribbon-outline" },
  Diamonds: { base: "diamond", outline: "diamond-outline" },
  Document: { base: "document", outline: "document-outline" },
  DocumentText: { base: "document-text", outline: "document-text-outline" },
  Download: { base: "download", outline: "download-outline" },
  Edit3: { base: "create", outline: "create-outline" },
  ExternalLink: { base: "open", outline: "open-outline" },
  Eye: { base: "eye", outline: "eye-outline" },
  EyeOff: { base: "eye-off", outline: "eye-off-outline" },
  FaceSmile: { base: "happy", outline: "happy-outline" },
  FastForward: { base: "play-forward", outline: "play-forward-outline" },
  File: { base: "document", outline: "document-outline" },
  FileText: { base: "document-text", outline: "document-text-outline" },
  Filters: { base: "funnel", outline: "funnel-outline" },
  Fingerprint: { base: "finger-print", outline: "finger-print-outline" },
  Fire: { base: "flame", outline: "flame-outline" },
  Flag: { base: "flag", outline: "flag-outline" },
  Flame: { base: "flame", outline: "flame-outline" },
  FolderOpen: { base: "folder-open", outline: "folder-open-outline" },
  GemSparkle: { base: "diamond", outline: "diamond-outline" },
  Gift: { base: "gift", outline: "gift-outline" },
  Globe: { base: "globe", outline: "globe-outline" },
  GraduationCap: { base: "school", outline: "school-outline" },
  Heart: { base: "heart", outline: "heart-outline" },
  HelpCircle: { base: "help-circle", outline: "help-circle-outline" },
  Home: { base: "home", outline: "home-outline" },
  Hourglass: { base: "hourglass", outline: "hourglass-outline" },
  Image: { base: "image", outline: "image-outline" },
  Image2: { base: "image", outline: "image-outline" },
  ImageIcon: { base: "image", outline: "image-outline" },
  Info: { base: "information-circle", outline: "information-circle-outline" },
  InfoCircle: { base: "information-circle", outline: "information-circle-outline" },
  Instagram: { base: "logo-instagram", outline: "logo-instagram" },
  Judge: { base: "hammer", outline: "hammer-outline" },
  Key: { base: "key", outline: "key-outline" },
  Laptop: { base: "laptop", outline: "laptop-outline" },
  Layers: { base: "layers", outline: "layers-outline" },
  LayoutGrid: { base: "grid", outline: "grid-outline" },
  Lightbulb: { base: "bulb", outline: "bulb-outline" },
  Link2: { base: "link", outline: "link-outline" },
  Lock: { base: "lock-closed", outline: "lock-closed-outline" },
  LockKeyhole: { base: "lock-closed", outline: "lock-closed-outline" },
  LogOut: { base: "log-out", outline: "log-out-outline" },
  Logout: { base: "log-out", outline: "log-out-outline" },
  Mail: { base: "mail", outline: "mail-outline" },
  Mailbox: { base: "mail", outline: "mail-outline" },
  MapPin: { base: "location", outline: "location-outline" },
  MapPoint: { base: "location", outline: "location-outline" },
  Maximize2: { base: "expand", outline: "expand-outline" },
  Menu: { base: "menu", outline: "menu-outline" },
  MessageCircle: { base: "chatbubble", outline: "chatbubble-outline" },
  MessageSquare: { base: "chatbubbles", outline: "chatbubbles-outline" },
  Mic: { base: "mic", outline: "mic-outline" },
  Minimize2: { base: "contract", outline: "contract-outline" },
  Minus: { base: "remove", outline: "remove-outline" },
  Moon: { base: "moon", outline: "moon-outline" },
  MoreHorizontal: { base: "ellipsis-horizontal", outline: "ellipsis-horizontal-outline" },
  Navigation: { base: "navigate", outline: "navigate-outline" },
  Package: { base: "cube", outline: "cube-outline" },
  PartyPopper: { base: "balloon", outline: "balloon-outline" },
  Pause: { base: "pause", outline: "pause-outline" },
  Pencil: { base: "create", outline: "create-outline" },
  Phone: { base: "phone-portrait", outline: "phone-portrait-outline" },
  Pin: { base: "pin", outline: "pin-outline" },
  Play: { base: "play", outline: "play-outline" },
  Plus: { base: "add", outline: "add-outline" },
  PlusCircle: { base: "add-circle", outline: "add-circle-outline" },
  Pulse: { base: "pulse", outline: "pulse-outline" },
  Receipt: { base: "receipt", outline: "receipt-outline" },
  RefreshCw: { base: "refresh", outline: "refresh-outline" },
  Rewind: { base: "play-back", outline: "play-back-outline" },
  Rocket: { base: "rocket", outline: "rocket-outline" },
  RotateCcw: { base: "arrow-undo", outline: "arrow-undo-outline" },
  RotateCw: { base: "refresh", outline: "refresh-outline" },
  Scale: { base: "scale", outline: "scale-outline" },
  Search: { base: "search", outline: "search-outline" },
  Send: { base: "send", outline: "send-outline" },
  Settings: { base: "settings", outline: "settings-outline" },
  Settings2: { base: "settings", outline: "settings-outline" },
  Share: { base: "share-social", outline: "share-social-outline" },
  Share2: { base: "share-social", outline: "share-social-outline" },
  Share3: { base: "share", outline: "share-outline" },
  ShareCircle: { base: "share-social", outline: "share-social-outline" },
  ShieldAlert: { base: "shield-half", outline: "shield-half-outline" },
  ShieldCheck: { base: "shield-checkmark", outline: "shield-checkmark-outline" },
  Shirt: { base: "shirt", outline: "shirt-outline" },
  SkipBack: { base: "play-skip-back", outline: "play-skip-back-outline" },
  SkipForward: { base: "play-skip-forward", outline: "play-skip-forward-outline" },
  Sliders: { base: "options", outline: "options-outline" },
  Smartphone: { base: "phone-portrait", outline: "phone-portrait-outline" },
  Sparkles: { base: "sparkles", outline: "sparkles-outline" },
  Square: { base: "square", outline: "square-outline" },
  Star: { base: "star", outline: "star-outline" },
  Subtitles: { base: "text", outline: "text-outline" },
  Sun: { base: "sunny", outline: "sunny-outline" },
  Tag: { base: "pricetag", outline: "pricetag-outline" },
  Teacher: { base: "school", outline: "school-outline" },
  Text: { base: "text", outline: "text-outline" },
  ThumbsDown: { base: "thumbs-down", outline: "thumbs-down-outline" },
  ThumbsUp: { base: "thumbs-up", outline: "thumbs-up-outline" },
  Ticket: { base: "ticket", outline: "ticket-outline" },
  Trash: { base: "trash", outline: "trash-outline" },
  Trash2: { base: "trash", outline: "trash-outline" },
  TrendingUp: { base: "trending-up", outline: "trending-up-outline" },
  Trophy: { base: "trophy", outline: "trophy-outline" },
  Tuning2: { base: "options", outline: "options-outline" },
  Unlock: { base: "lock-open", outline: "lock-open-outline" },
  Upload: { base: "cloud-upload", outline: "cloud-upload-outline" },
  User: { base: "person", outline: "person-outline" },
  UserMinus: { base: "person-remove", outline: "person-remove-outline" },
  UserPlus: { base: "person-add", outline: "person-add-outline" },
  Users: { base: "people", outline: "people-outline" },
  UsersGroup: { base: "people", outline: "people-outline" },
  Verified: { base: "checkmark-circle", outline: "checkmark-circle-outline" },
  Video: { base: "videocam", outline: "videocam-outline" },
  VideoPlay: { base: "videocam", outline: "videocam-outline" },
  Volume: { base: "volume-high", outline: "volume-high-outline" },
  Volume2: { base: "volume-high", outline: "volume-high-outline" },
  VolumeX: { base: "volume-mute", outline: "volume-mute-outline" },
  Wallet: { base: "wallet", outline: "wallet-outline" },
  Wifi: { base: "wifi", outline: "wifi-outline" },
  Wrench: { base: "construct", outline: "construct-outline" },
  X: { base: "close", outline: "close-outline" },
  XCircle: { base: "close-circle", outline: "close-circle-outline" },
  Youtube: { base: "logo-youtube", outline: "logo-youtube" },
  Zap: { base: "flash", outline: "flash-outline" },
};

/** One wrapper shape for every named icon. */
/**
 * Renders a reicon glyph at a given size and colour.
 *
 * Reicon paths are authored on a 24×24 canvas and fill with the colour passed
 * in — there is no stroke to widen, which is why `strokeWidth` is accepted and
 * ignored throughout this file.
 */
function Glyph({ name, size, color }: { name: string; size: number; color: string }) {
  const draw = REICON[name];
  if (!draw) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {draw(color)}
    </Svg>
  );
}

function ionic(key: string) {
  const entry = GLYPH[key];
  function IonIcon({
    size = 22,
    color = "#64748B",
    weight,
    fill,
    style,
  }: {
    size?: IconSize;
    color?: string;
    weight?: IconWeight;
    /** Lucide callers pass a colour here to mean "solid". */
    fill?: string;
    /** Accepted and ignored: Ionicons glyphs have a fixed stroke. */
    strokeWidth?: number;
    style?: StyleProp<ViewStyle>;
  }) {
    const solid =
      weight === "filled" ||
      weight === "Filled" ||
      (!!fill && fill !== "none");
    const px = resolveIconSize(size);

    /* Reicon first. Ionicons remains only for the handful of names reicon has
       no equivalent for — a mixed row is better than an empty box, and the
       fallback list is short enough to read (see scripts/generate-icons.mjs). */
    /* Solid callers (saved, liked, wishlisted) get the filled glyph: the
       kebab "base" key in the generated map is the filled variant, while the
       PascalCase key is the outline drawing. */
    if (solid && hasReicon(entry.base)) {
      return (
        <View style={[styles.wrap, { width: px, height: px }, style]}>
          <Glyph name={entry.base} size={px} color={color} />
        </View>
      );
    }
    if (hasReicon(key)) {
      return (
        <View style={[styles.wrap, { width: px, height: px }, style]}>
          <Glyph name={key} size={px} color={color} />
        </View>
      );
    }

    return (
      <Ionicons
        name={(solid ? entry.base : entry.outline) as never}
        size={px}
        color={color}
        style={style as never}
      />
    );
  }
  IonIcon.displayName = key;
  return IonIcon;
}

export const AlertCircle = ionic("AlertCircle");
export const Apps = ionic("Apps");
export const ArrowLeftRight = ionic("ArrowLeftRight");
export const ArrowRight = ionic("ArrowRight");
export const ArrowUp = ionic("ArrowUp");
export const ArrowsRotate = ionic("ArrowsRotate");
export const Award = ionic("Award");
export const Ban = ionic("Ban");
export const BatteryHalf = ionic("BatteryHalf");
export const Bell = ionic("Bell");
export const Book = ionic("Book");
export const BookOpen = ionic("BookOpen");
export const Bookmark = ionic("Bookmark");
export const Box = ionic("Box");
export const Briefcase = ionic("Briefcase");
export const Building2 = ionic("Building2");
export const Buildings = ionic("Buildings");
export const Bullhorn = ionic("Bullhorn");
export const Calendar = ionic("Calendar");
export const CalendarAdd = ionic("CalendarAdd");
export const CalendarDays = ionic("CalendarDays");
export const Call = ionic("Call");
export const Camera = ionic("Camera");
export const ChartBar = ionic("ChartBar");
export const ChartBarTrendUp = ionic("ChartBarTrendUp");
export const ChatRoundDots = ionic("ChatRoundDots");
export const Check = ionic("Check");
export const CheckCircle = ionic("CheckCircle");
export const CheckCircle2 = ionic("CheckCircle2");
export const CheckRead = ionic("CheckRead");
export const CheckSquare = ionic("CheckSquare");
export const ChevronDown = ionic("ChevronDown");
export const ChevronLeft = ionic("ChevronLeft");
export const ChevronRight = ionic("ChevronRight");
export const ChevronUp = ionic("ChevronUp");
export const Circle = ionic("Circle");
export const Clock = ionic("Clock");
export const ClockCircle = ionic("ClockCircle");
export const Cloud = ionic("Cloud");
export const CloudDownload = ionic("CloudDownload");
export const Compass = ionic("Compass");
export const Copy = ionic("Copy");
export const Cpu = ionic("Cpu");
export const Crosshair = ionic("Crosshair");
export const Crown = ionic("Crown");
export const Diamonds = ionic("Diamonds");
export const Document = ionic("Document");
export const DocumentText = ionic("DocumentText");
export const Download = ionic("Download");
export const Edit3 = ionic("Edit3");
export const ExternalLink = ionic("ExternalLink");
export const Eye = ionic("Eye");
export const EyeOff = ionic("EyeOff");
export const FaceSmile = ionic("FaceSmile");
export const FastForward = ionic("FastForward");
export const File = ionic("File");
export const FileText = ionic("FileText");
export const Filters = ionic("Filters");
export const Fingerprint = ionic("Fingerprint");
export const Fire = ionic("Fire");
export const Flag = ionic("Flag");
export const Flame = ionic("Flame");
export const FolderOpen = ionic("FolderOpen");
export const GemSparkle = ionic("GemSparkle");
export const Gift = ionic("Gift");
export const Globe = ionic("Globe");
export const GraduationCap = ionic("GraduationCap");
export const Heart = ionic("Heart");
export const HelpCircle = ionic("HelpCircle");
export const Home = ionic("Home");
export const Hourglass = ionic("Hourglass");
export const Image = ionic("Image");
export const Image2 = ionic("Image2");
export const ImageIcon = ionic("ImageIcon");
export const Info = ionic("Info");
export const InfoCircle = ionic("InfoCircle");
export const Instagram = ionic("Instagram");
export const Judge = ionic("Judge");
export const Key = ionic("Key");
export const Laptop = ionic("Laptop");
export const Layers = ionic("Layers");
export const LayoutGrid = ionic("LayoutGrid");
export const Lightbulb = ionic("Lightbulb");
export const Link2 = ionic("Link2");
export const Lock = ionic("Lock");
export const LockKeyhole = ionic("LockKeyhole");
export const LogOut = ionic("LogOut");
export const Logout = ionic("Logout");
export const Mail = ionic("Mail");
export const Mailbox = ionic("Mailbox");
export const MapPin = ionic("MapPin");
export const MapPoint = ionic("MapPoint");
export const Maximize2 = ionic("Maximize2");
export const Menu = ionic("Menu");
export const MessageCircle = ionic("MessageCircle");
export const MessageSquare = ionic("MessageSquare");
export const Mic = ionic("Mic");
export const Minimize2 = ionic("Minimize2");
export const Minus = ionic("Minus");
export const Moon = ionic("Moon");
export const MoreHorizontal = ionic("MoreHorizontal");
export const Navigation = ionic("Navigation");
export const Package = ionic("Package");
export const PartyPopper = ionic("PartyPopper");
export const Pause = ionic("Pause");
export const Pencil = ionic("Pencil");
export const Phone = ionic("Phone");
export const Pin = ionic("Pin");
export const Play = ionic("Play");
export const Plus = ionic("Plus");
export const PlusCircle = ionic("PlusCircle");
export const Pulse = ionic("Pulse");
export const Receipt = ionic("Receipt");
export const RefreshCw = ionic("RefreshCw");
export const Rewind = ionic("Rewind");
export const Rocket = ionic("Rocket");
export const RotateCcw = ionic("RotateCcw");
export const RotateCw = ionic("RotateCw");
export const Scale = ionic("Scale");
export const Search = ionic("Search");
export const Send = ionic("Send");
export const Settings = ionic("Settings");
export const Settings2 = ionic("Settings2");
export const Share = ionic("Share");
export const Share2 = ionic("Share2");
export const Share3 = ionic("Share3");
export const ShareCircle = ionic("ShareCircle");
export const ShieldAlert = ionic("ShieldAlert");
export const ShieldCheck = ionic("ShieldCheck");
export const Shirt = ionic("Shirt");
export const SkipBack = ionic("SkipBack");
export const SkipForward = ionic("SkipForward");
export const Sliders = ionic("Sliders");
export const Smartphone = ionic("Smartphone");
export const Sparkles = ionic("Sparkles");
export const Square = ionic("Square");
export const Star = ionic("Star");
export const Subtitles = ionic("Subtitles");
export const Sun = ionic("Sun");
export const Tag = ionic("Tag");
export const Teacher = ionic("Teacher");
export const Text = ionic("Text");
export const ThumbsDown = ionic("ThumbsDown");
export const ThumbsUp = ionic("ThumbsUp");
export const Ticket = ionic("Ticket");
export const Trash = ionic("Trash");
export const Trash2 = ionic("Trash2");
export const TrendingUp = ionic("TrendingUp");
export const Trophy = ionic("Trophy");
export const Tuning2 = ionic("Tuning2");
export const Unlock = ionic("Unlock");
export const Upload = ionic("Upload");
export const User = ionic("User");
export const UserMinus = ionic("UserMinus");
export const UserPlus = ionic("UserPlus");
export const Users = ionic("Users");
export const UsersGroup = ionic("UsersGroup");
export const Verified = ionic("Verified");
export const Video = ionic("Video");
export const VideoPlay = ionic("VideoPlay");
export const Volume = ionic("Volume");
export const Volume2 = ionic("Volume2");
export const VolumeX = ionic("VolumeX");
export const Wallet = ionic("Wallet");
export const Wifi = ionic("Wifi");
export const Wrench = ionic("Wrench");
export const X = ionic("X");
export const XCircle = ionic("XCircle");
export const Youtube = ionic("Youtube");
export const Zap = ionic("Zap");

