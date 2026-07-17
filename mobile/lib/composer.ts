import type { ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";

export type CreateKind =
  | "update"
  | "question"
  | "requirement"
  | "achievement"
  | "poll"
  | "event"
  | "product"
  | "community";

export type Visibility = "public" | "connections" | "communities" | "followers";

export type ComposerCanvasStyle =
  | "clean"
  | "quote"
  | "gradient"
  | "glass"
  | "spotlight"
  | "neon";

export type MediaFilterId =
  | "normal"
  | "vivid"
  | "warm"
  | "cool"
  | "mono"
  | "fade"
  | "drama"
  | "mist";

export type CropAspect = "free" | "1:1" | "4:5" | "16:9" | "9:16";

export type MediaKind = "image" | "video" | "gif";

export type ComposerMedia = {
  id: string;
  uri: string;
  kind: MediaKind;
  mimeType?: string;
  fileName?: string;
  width?: number;
  height?: number;
  /** Applied after editor */
  filter?: MediaFilterId;
  style?: FrameStyleId;
  edited?: boolean;
};

export type FrameStyleId =
  | "soft"
  | "sharp"
  | "story"
  | "card"
  | "cinematic"
  | "minimal";

type Ion = ComponentProps<typeof Ionicons>["name"];

export const CREATE_TYPES: {
  id: CreateKind;
  label: string;
  icon: Ion;
  accent: string;
  soft: string;
  sub: string;
}[] = [
  {
    id: "update",
    label: "Update",
    icon: "images-outline",
    accent: "#2166E5",
    soft: "#EAF2FF",
    sub: "News, photos or a win",
  },
  {
    id: "question",
    label: "Question",
    icon: "help-circle-outline",
    accent: "#6366F1",
    soft: "#EEF2FF",
    sub: "Ask verified operators",
  },
  {
    id: "requirement",
    label: "Requirement",
    icon: "clipboard-outline",
    accent: "#E87931",
    soft: "#FFF4EB",
    sub: "RFQ — get quotes",
  },
  {
    id: "achievement",
    label: "Win",
    icon: "trophy-outline",
    accent: "#D97706",
    soft: "#FEF3C7",
    sub: "Celebrate a milestone",
  },
  {
    id: "poll",
    label: "Poll",
    icon: "stats-chart-outline",
    accent: "#0891B2",
    soft: "#E0F7FA",
    sub: "2–6 options",
  },
  {
    id: "event",
    label: "Event",
    icon: "calendar-outline",
    accent: "#7C3AED",
    soft: "#F3E8FF",
    sub: "Meetup or webinar",
  },
  {
    id: "product",
    label: "Product",
    icon: "cube-outline",
    accent: "#0E9F6E",
    soft: "#E8F8F2",
    sub: "List in marketplace",
  },
  {
    id: "community",
    label: "Community",
    icon: "people-outline",
    accent: "#DB2777",
    soft: "#FCE7F3",
    sub: "Post to your groups",
  },
];

export const VIS_OPTIONS: {
  id: Visibility;
  label: string;
  icon: Ion;
}[] = [
  { id: "public", label: "Anyone", icon: "earth-outline" },
  { id: "connections", label: "Connections", icon: "people-outline" },
  { id: "communities", label: "Communities", icon: "people-circle-outline" },
  { id: "followers", label: "Followers", icon: "person-add-outline" },
];

export const RFQ_CATEGORIES = [
  "General",
  "Textiles",
  "Engineering",
  "Packaging",
  "Logistics",
  "Food",
  "Electronics",
];

export const EVENT_CATEGORIES = [
  "Meetup",
  "Webinar",
  "Conference",
  "Expo",
  "Networking",
  "Workshop",
];

export const GIF_PACK = [
  { id: "g1", label: "Celebration", url: "https://media.giphy.com/media/g9582DNuQppxC/giphy.gif" },
  { id: "g2", label: "Thumbs up", url: "https://media.giphy.com/media/111ebonMs90YLu/giphy.gif" },
  { id: "g3", label: "High five", url: "https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif" },
  { id: "g4", label: "Fire", url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif" },
  { id: "g5", label: "Clap", url: "https://media.giphy.com/media/7rj2ZgttXaw3e/giphy.gif" },
  { id: "g6", label: "Mind blown", url: "https://media.giphy.com/media/26u4cqiYI30juCOGY/giphy.gif" },
];

export const MEDIA_FILTERS: {
  id: MediaFilterId;
  label: string;
  /** Overlay color for preview */
  tint?: string;
  /** Overlay opacity 0–1 */
  opacity?: number;
  saturate?: number;
  brightness?: number;
  mono?: boolean;
}[] = [
  { id: "normal", label: "Original" },
  { id: "vivid", label: "Vivid", tint: "#FF6B35", opacity: 0.12, saturate: 1.3 },
  { id: "warm", label: "Warm", tint: "#F59E0B", opacity: 0.18 },
  { id: "cool", label: "Cool", tint: "#3B82F6", opacity: 0.16 },
  { id: "mono", label: "Mono", mono: true },
  { id: "fade", label: "Fade", tint: "#F8FAFC", opacity: 0.28, brightness: 0.1 },
  { id: "drama", label: "Drama", tint: "#0F172A", opacity: 0.22 },
  { id: "mist", label: "Mist", tint: "#A5B4FC", opacity: 0.2 },
];

export const FRAME_STYLES: {
  id: FrameStyleId;
  label: string;
  radius: number;
  padding: number;
  border: boolean;
  shadow: boolean;
  bg?: string;
}[] = [
  { id: "soft", label: "Soft", radius: 20, padding: 0, border: false, shadow: true },
  { id: "sharp", label: "Sharp", radius: 4, padding: 0, border: false, shadow: false },
  { id: "story", label: "Story", radius: 28, padding: 0, border: true, shadow: true },
  { id: "card", label: "Card", radius: 16, padding: 10, border: true, shadow: true, bg: "#0B1220" },
  { id: "cinematic", label: "Cinema", radius: 8, padding: 0, border: false, shadow: true },
  { id: "minimal", label: "Minimal", radius: 0, padding: 0, border: false, shadow: false },
];

export const CANVAS_STYLES: {
  id: ComposerCanvasStyle;
  label: string;
  colors: [string, string];
  text: string;
}[] = [
  { id: "clean", label: "Clean", colors: ["#FFFFFF", "#F7F9FC"], text: "#132238" },
  { id: "quote", label: "Quote", colors: ["#0F172A", "#1E293B"], text: "#F8FAFC" },
  { id: "gradient", label: "Aurora", colors: ["#2166E5", "#7C3AED"], text: "#FFFFFF" },
  { id: "glass", label: "Glass", colors: ["#E0F2FE", "#F0F9FF"], text: "#0C4A6E" },
  { id: "spotlight", label: "Spotlight", colors: ["#111827", "#312E81"], text: "#FDE68A" },
  { id: "neon", label: "Neon", colors: ["#022C22", "#042F2E"], text: "#5EEAD4" },
];

export const CROP_ASPECTS: { id: CropAspect; label: string; ratio?: number }[] = [
  { id: "free", label: "Free" },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

export function typeMeta(kind: CreateKind) {
  return CREATE_TYPES.find((t) => t.id === kind) ?? CREATE_TYPES[0];
}

export function placeholderFor(kind: CreateKind): string {
  switch (kind) {
    case "question":
      return "What do you want to ask the network?";
    case "requirement":
      return "Describe what you need to source…";
    case "achievement":
      return "Share the journey, partners, or what you learned…";
    case "poll":
      return "Ask a question…";
    case "event":
      return "What should people know about this event?";
    case "product":
      return "Describe your product, MOQ, and use cases…";
    case "community":
      return "Share something with these communities…";
    default:
      return "What’s happening with your business?";
  }
}

export function ctaLabel(kind: CreateKind): string {
  switch (kind) {
    case "event":
      return "Create event";
    case "product":
      return "Add product";
    case "requirement":
      return "Post requirement";
    case "poll":
      return "Post poll";
    case "community":
      return "Post";
    default:
      return "Post";
  }
}

export function newMediaId() {
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
