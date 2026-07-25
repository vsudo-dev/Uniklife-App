/**
 * Settings icon system — modern Reicon glyphs (Outline/Filled).
 * Maps legacy Ionicons names so call sites stay simple, and exports
 * the primary Settings2 gear used in headers/chrome.
 */
import type { ComponentType } from "react";
import { Ionicons } from "@expo/vector-icons";
import type { ReiconProps } from "@/components/ui/tint-icon";

import Settings2 from "reicon-react-native/icons/Settings2";
import Tuning2 from "reicon-react-native/icons/Tuning2";
import Crown from "reicon-react-native/icons/Crown";
import ShieldCheck from "reicon-react-native/icons/ShieldCheck";
import Globe from "reicon-react-native/icons/Globe";
import Cloud from "reicon-react-native/icons/Cloud";
import CloudDownload from "reicon-react-native/icons/CloudDownload";
import User from "reicon-react-native/icons/User";
import Buildings from "reicon-react-native/icons/Buildings";
import Mailbox from "reicon-react-native/icons/Mailbox";
import Gift from "reicon-react-native/icons/Gift";
import Bell from "reicon-react-native/icons/Bell";
import Volume from "reicon-react-native/icons/Volume";
import Lock from "reicon-react-native/icons/Lock";
import Trophy from "reicon-react-native/icons/Trophy";
import HelpCircle from "reicon-react-native/icons/HelpCircle";
import DocumentText from "reicon-react-native/icons/DocumentText";
import Wallet from "reicon-react-native/icons/Wallet";
import Scale from "reicon-react-native/icons/Scale";
import Receipt from "reicon-react-native/icons/Receipt";
import Phone from "reicon-react-native/icons/Phone";
import Call from "reicon-react-native/icons/Call";
import Clock from "reicon-react-native/icons/Clock";
import Fingerprint from "reicon-react-native/icons/Fingerprint";
import Key from "reicon-react-native/icons/Key";
import Eye from "reicon-react-native/icons/Eye";
import MapPoint from "reicon-react-native/icons/MapPoint";
import Search from "reicon-react-native/icons/Search";
import Pulse from "reicon-react-native/icons/Pulse";
import ChatRoundDots from "reicon-react-native/icons/ChatRoundDots";
import Bullhorn from "reicon-react-native/icons/Bullhorn";
import ChartBar from "reicon-react-native/icons/ChartBar";
import Sparkles from "reicon-react-native/icons/Sparkles";
import Cpu from "reicon-react-native/icons/Cpu";
import Text from "reicon-react-native/icons/Text";
import ArrowsRotate from "reicon-react-native/icons/ArrowsRotate";
import Wifi from "reicon-react-native/icons/Wifi";
import BatteryHalf from "reicon-react-native/icons/BatteryHalf";
import Download from "reicon-react-native/icons/Download";
import Diamonds from "reicon-react-native/icons/Diamonds";
import Filters from "reicon-react-native/icons/Filters";
import Logout from "reicon-react-native/icons/Logout";
import CheckCircle from "reicon-react-native/icons/CheckCircle";
import ChevronRight from "reicon-react-native/icons/ChevronRight";
import ChevronLeft from "reicon-react-native/icons/ChevronLeft";
import LockKeyhole from "reicon-react-native/icons/LockKeyhole";

/** Primary trendy settings gear — use in headers & profile chrome. */
export { Settings2, ChevronRight, ChevronLeft, CheckCircle, Logout, Crown, Diamonds };

export type SettingsIconName = keyof typeof Ionicons.glyphMap;
export type SettingsIconSource =
  | SettingsIconName
  | ComponentType<ReiconProps>;

/** Legacy Ionicons name → modern Reicon component. */
const MAP: Partial<Record<SettingsIconName, ComponentType<ReiconProps>>> = {
  // Segments / chrome
  "options-outline": Tuning2,
  "options": Tuning2,
  "diamond-outline": Crown,
  diamond: Crown,
  "shield-checkmark-outline": ShieldCheck,
  "shield-checkmark": ShieldCheck,
  "globe-outline": Globe,
  globe: Globe,
  "cloud-outline": Cloud,
  cloud: Cloud,
  "settings-outline": Settings2,
  settings: Settings2,

  // Account / prefs
  "person-outline": User,
  person: User,
  "business-outline": Buildings,
  business: Buildings,
  "mail-outline": Mailbox,
  mail: Mailbox,
  "gift-outline": Gift,
  gift: Gift,
  "notifications-outline": Bell,
  notifications: Bell,
  "volume-medium-outline": Volume,
  "volume-high": Volume,
  "lock-closed-outline": Lock,
  "lock-closed": Lock,
  "lock-open-outline": LockKeyhole,

  // Discover / legal
  "trophy-outline": Trophy,
  trophy: Trophy,
  "help-circle-outline": HelpCircle,
  "help-circle": HelpCircle,
  "document-text-outline": DocumentText,
  "document-text": DocumentText,
  "cash-outline": Wallet,
  cash: Wallet,
  "scale-outline": Scale,
  scale: Scale,
  "receipt-outline": Receipt,
  receipt: Receipt,

  // Device / security
  "phone-portrait-outline": Phone,
  "cloud-download-outline": CloudDownload,
  "call-outline": Call,
  call: Call,
  "time-outline": Clock,
  time: Clock,
  "finger-print-outline": Fingerprint,
  "key-outline": Key,
  key: Key,
  "eye-outline": Eye,
  eye: Eye,
  "location-outline": MapPoint,
  "search-outline": Search,
  search: Search,
  "pulse-outline": Pulse,
  "chatbubble-ellipses-outline": ChatRoundDots,
  "megaphone-outline": Bullhorn,
  "analytics-outline": ChartBar,
  sparkles: Sparkles,
  "hardware-chip-outline": Cpu,
  "text-outline": Text,
  "sync-outline": ArrowsRotate,
  "wifi-outline": Wifi,
  wifi: Wifi,
  "battery-half-outline": BatteryHalf,
  "download-outline": Download,
  download: Download,
  "filter-outline": Filters,
  "log-out-outline": Logout,
  "checkmark-circle": CheckCircle,
  "chevron-forward": ChevronRight,
  "chevron-back": ChevronLeft,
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
  // Rare unmapped fallback — still renders something sensible.
  return (
    <Ionicons
      name={typeof icon === "string" ? icon : "ellipse-outline"}
      size={size}
      color={color}
    />
  );
}
