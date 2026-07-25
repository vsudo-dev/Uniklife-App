/**
 * Share iconography — one semantic mapping for the whole app.
 *
 * Every share affordance in the app used the Expo/Ionicons default
 * ("share-outline", or "share-social-outline" in two places), so a share button
 * looked identical whether you were sharing a product listing, inviting a person,
 * or passing a reel to a friend — and two of them silently disagreed with each
 * other.
 *
 * Reicon has three distinct share glyphs, and they carry genuinely different
 * meanings rather than being cosmetic variants:
 *
 *   Share        a node branching to two others — sending an OBJECT outward.
 *                Businesses, products, events, communities, posts, courses.
 *
 *   ShareCircle  a person above two people, joined by an arc. People semantics
 *                (reicon tags it connect/collaborate) — inviting HUMANS. Used for
 *                referral and invite, where the thing being shared is access, not
 *                a record.
 *
 *   Share3       the same triangle drawn as strokes rather than solid nodes.
 *                Lighter and more legible small and white-on-video, so it is the
 *                one used in media overlays (reel, lesson player) where a solid
 *                glyph muddies against moving footage.
 *
 * Import them through here, not directly, so the mapping stays a decision made
 * once instead of a guess made per screen.
 */
import type { ComponentType } from "react";
import Share from "reicon-react-native/icons/Share";
import Share3 from "reicon-react-native/icons/Share3";
import ShareCircle from "reicon-react-native/icons/ShareCircle";
import type { ReiconProps } from "@/components/ui/tint-icon";

/**
 * What is being shared, not where the button sits.
 *
 *  entity — a record someone can open: business, product, event, community,
 *           profile, post, course
 *  people — an invitation to join: referral links, invite flows
 *  media  — over photo or video, where stroke weight reads better
 */
export type ShareKind = "entity" | "people" | "media";

const BY_KIND: Record<ShareKind, ComponentType<ReiconProps>> = {
  entity: Share,
  people: ShareCircle,
  media: Share3,
};

/**
 * The icon component for a share context — for wrappers that take a component
 * (GlassHeaderAction, IconBtn, MenuItem).
 */
export function shareIconFor(kind: ShareKind): ComponentType<ReiconProps> {
  return BY_KIND[kind];
}

/** Rendered form, for call sites that draw the glyph inline. */
export function ShareIcon({
  kind = "entity",
  size = 20,
  color,
  weight = "Outline",
}: {
  kind?: ShareKind;
  size?: number;
  color?: string;
  weight?: "Filled" | "Outline";
}) {
  const Glyph = BY_KIND[kind];
  return <Glyph size={size} color={color} weight={weight} />;
}
