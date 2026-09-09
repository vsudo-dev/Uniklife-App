/**
 * Settings icon system — 2026 Modern Vector Glyphs.
 * Maps legacy Ionicons names so call sites stay simple, and exports
 * the primary Settings2 gear used in headers/chrome.
 */
import type { ComponentType } from "react";
import type { ReiconProps } from "@/components/ui/tint-icon";
import {
  AppIcon,
  Settings2,
  Tuning2,
  Crown,
  ShieldCheck,
  Globe,
  Cloud,
  CloudDownload,
  User,
  Buildings,
  Mailbox,
  Gift,
  Bell,
  Volume,
  Lock,
  Trophy,
  HelpCircle,
  DocumentText,
  Wallet,
  Scale,
  Receipt,
  Phone,
  Call,
  Clock,
  Fingerprint,
  Key,
  Eye,
  MapPoint,
  Search,
  Pulse,
  ChatRoundDots,
  Bullhorn,
  ChartBar,
  Sparkles,
  Cpu,
  Text,
  ArrowsRotate,
  Wifi,
  BatteryHalf,
  Download,
  Diamonds,
  Filters,
  Logout,
  Trash,
  CheckCircle,
  ChevronRight,
  ChevronLeft,
  LockKeyhole,
  ArrowUp,
} from "@/components/ui/app-icon";


/** Primary trendy settings gear — use in headers & profile chrome. */
export { Settings2, ChevronRight, ChevronLeft, CheckCircle, Logout, Crown, Diamonds, Trash, ArrowUp };

export type SettingsIconSource =
  | string
  | ComponentType<ReiconProps>;

/** Legacy name → modern 2026 vector component. */
const MAP: Record<string, ComponentType<ReiconProps>> = {
  // Segments / chrome
  "options-outline": Tuning2,
  "options": Tuning2,
  "diamond-outline": Crown,
  "diamond": Crown,
  "shield-checkmark-outline": ShieldCheck,
  "shield-checkmark": ShieldCheck,
  "globe-outline": Globe,
  "globe": Globe,
  "cloud-outline": Cloud,
  "cloud": Cloud,
  "settings-outline": Settings2,
  "settings": Settings2,

  // Account / prefs
  "person-outline": User,
  "person": User,
  "business-outline": Buildings,
  "business": Buildings,
  "mail-outline": Mailbox,
  "mail": Mailbox,
  "gift-outline": Gift,
  "gift": Gift,
  "notifications-outline": Bell,
  "notifications": Bell,
  "volume-medium-outline": Volume,
  "volume-high": Volume,
  "lock-closed-outline": Lock,
  "lock-closed": Lock,
  "lock-open-outline": LockKeyhole,

  // Discover / legal
  "trophy-outline": Trophy,
  "trophy": Trophy,
  "help-circle-outline": HelpCircle,
  "help-circle": HelpCircle,
  "document-text-outline": DocumentText,
  "document-text": DocumentText,
  "cash-outline": Wallet,
  "cash": Wallet,
  "scale-outline": Scale,
  "scale": Scale,
  "receipt-outline": Receipt,
  "receipt": Receipt,

  // Device / security / danger
  "phone-portrait-outline": Phone,
  "phone-portrait": Phone,
  "cloud-download-outline": CloudDownload,
  "cloud-download": CloudDownload,
  "call-outline": Call,
  "call": Call,
  "time-outline": Clock,
  "time": Clock,
  "finger-print-outline": Fingerprint,
  "finger-print": Fingerprint,
  "key-outline": Key,
  "key": Key,
  "eye-outline": Eye,
  "eye": Eye,
  "location-outline": MapPoint,
  "location": MapPoint,
  "search-outline": Search,
  "search": Search,
  "pulse-outline": Pulse,
  "pulse": Pulse,
  "chatbubble-ellipses-outline": ChatRoundDots,
  "chatbubble-ellipses": ChatRoundDots,
  "megaphone-outline": Bullhorn,
  "megaphone": Bullhorn,
  "analytics-outline": ChartBar,
  "analytics": ChartBar,
  "sparkles": Sparkles,
  "sparkles-outline": Sparkles,
  "hardware-chip-outline": Cpu,
  "hardware-chip": Cpu,
  "text-outline": Text,
  "text": Text,
  "sync-outline": ArrowsRotate,
  "sync": ArrowsRotate,
  "wifi-outline": Wifi,
  "wifi": Wifi,
  "battery-half-outline": BatteryHalf,
  "battery-half": BatteryHalf,
  "download-outline": Download,
  "download": Download,
  "filter-outline": Filters,
  "filter": Filters,
  "log-out-outline": Logout,
  "log-out": Logout,
  "trash-outline": Trash,
  "trash": Trash,
  "checkmark-circle": CheckCircle,
  "checkmark-circle-outline": CheckCircle,
  "chevron-forward": ChevronRight,
  "chevron-back": ChevronLeft,
  "arrow-up-outline": ArrowUp,
  "arrow-up": ArrowUp,
};

export function resolveSettingsIcon(
  icon: SettingsIconSource,
): ComponentType<ReiconProps> | null {
  if (typeof icon !== "string") return icon;
  return MAP[icon] ?? null;
}

export function SettingsGlyph({
  icon,
  size = 18,
  color,
  weight = "Outline",
}: {
  icon: SettingsIconSource;
  size?: number;
  color: string;
  weight?: "Outline" | "Filled";
}) {
  const Resolved = resolveSettingsIcon(icon);
  if (Resolved) {
    return <Resolved size={size} color={color} weight={weight} />;
  }
  // Modern vector AppIcon fallback — zero blurry legacy font glyphs!
  return (
    <AppIcon
      name={typeof icon === "string" ? icon : undefined}
      size={size}
      color={color}
      weight={weight}
    />
  );
}
