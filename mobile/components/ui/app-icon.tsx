/**
 * Unikbiz 2026 Modern Vector Iconography Suite.
 *
 * Built with precision vector strokes, rounded joints, optical alignments,
 * and seamless outline/filled state transitions — matching the 2026 design
 * language of Google Material 3 Expressive, X, and Meta Threads.
 */
import React, { ComponentType } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import * as Lucide from "lucide-react-native";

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
export function FilledHeart({ size = 22, color = "#E11D48" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledBookmark({ size = 22, color = "#F59E0B" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledBell({ size = 22, color = "#2563EB" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledHome({ size = 22, color = "#2563EB" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledUser({ size = 22, color = "#2563EB" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledStar({ size = 22, color = "#F59E0B" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledShieldCheck({ size = 22, color = "#10B981" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"
        fill={color}
      />
    </Svg>
  );
}

export function Youtube({ size = 22, color = "#FF0000" }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"
        fill={color}
      />
      <Path d="M9.75 15.02l5.75-3.27-5.75-3.27v6.54z" fill="#fff" />
    </Svg>
  );
}

export function Instagram({ size = 22, color = "#E1306C", strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M16 2H8C4.68629 2 2 4.68629 2 8V16C2 19.3137 4.68629 22 8 22H16C19.3137 22 22 19.3137 22 16V8C22 4.68629 19.3137 2 16 2Z" />
      <Path d="M16 11.37C16.1234 12.2022 15.9813 13.0522 15.5938 13.799C15.2063 14.5458 14.5931 15.1514 13.8416 15.5297C13.0901 15.9079 12.2384 16.0396 11.4078 15.9059C10.5771 15.7723 9.80976 15.3801 9.21484 14.7852C8.61991 14.1902 8.22773 13.4229 8.09406 12.5922C7.9604 11.7616 8.09206 10.9099 8.47032 10.1584C8.84858 9.40685 9.45418 8.79374 10.201 8.40624C10.9478 8.01874 11.7978 7.87658 12.63 8C13.4789 8.12588 14.2648 8.52146 14.8717 9.1283C15.4785 9.73515 15.8741 10.5211 16 11.37Z" />
      <Path d="M17.5 6.5H17.51" />
    </Svg>
  );
}

export function FilledMessage({ size = 22, color = "#2563EB" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledCrown({ size = 22, color = "#F59E0B" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .55-.45 1-1 1H6c-.55 0-1-.45-1-1v-1h14v1z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledLock({ size = 22, color = "#2563EB" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"
        fill={color}
      />
    </Svg>
  );
}

export function FilledCheckCircle({ size = 22, color = "#10B981" }: { size?: number; color?: string }) {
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

// Direct export of all modern 2026 Lucide icons for clean modular imports
export * from "lucide-react-native";
