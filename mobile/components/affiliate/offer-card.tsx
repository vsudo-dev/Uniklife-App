/**
 * One offer, as a partner sees it.
 *
 * The card carries three things and nothing else: what the offer is, what it
 * pays (with a calculator so the partner can try numbers), and the single next
 * action available to them right now. Which action that is depends on where
 * they stand — not joined, waiting on the programme, waiting on this offer,
 * or cleared to promote — and only one is ever on screen.
 */
import { useState, type ComponentProps, type ReactNode } from "react";
import { Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { AppIcon, ArrowRight, Clock, Copy, Send, XCircle } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { AccentChip, GradientIcon, type Vivid } from "@/components/ui/premium";
import { EarningsDial, Pill } from "@/components/affiliate/kit";
import {
  commissionLabel,
  estimatedEarning,
  formatInr,
  offerLink,
  type OfferWithStanding,
  type PartnerStatus,
} from "@/lib/affiliates";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import type { AppColors } from "@/lib/theme";

const KIND_LABEL: Record<OfferWithStanding["kind"], string> = {
  course: "Course",
  event: "Event",
  membership: "Membership",
  programme: "Programme",
  platform: "Platform",
};

const KIND_ICON: Record<OfferWithStanding["kind"], string> = {
  course: "school-outline",
  event: "calendar-outline",
  membership: "ribbon-outline",
  programme: "rocket-outline",
  platform: "sparkles-outline",
};

const KIND_TONE: Record<OfferWithStanding["kind"], Vivid> = {
  course: "blue",
  event: "coral",
  membership: "amber",
  programme: "violet",
  platform: "mint",
};

/** Accent per offer kind, taken from the feature palette — never a literal. */
function accentFor(kind: OfferWithStanding["kind"], c: AppColors): string {
  switch (kind) {
    case "course":
      return c.learn;
    case "event":
      return c.events;
    case "membership":
      return c.market;
    case "programme":
      return c.ai;
    default:
      return c.blue;
  }
}

export function OfferCard({
  offer,
  index,
  code,
  partnerStatus,
  clicks,
  onApply,
  onShare,
  onCopyLink,
  onCopyPayLink,
}: {
  offer: OfferWithStanding;
  index: number;
  /** The partner's own code. Empty before they have one. */
  code: string;
  partnerStatus: PartnerStatus | null;
  clicks?: number;
  onApply: () => void;
  onShare: () => void;
  onCopyLink: () => void;
  onCopyPayLink: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [sales, setSales] = useState(5);

  const accent = accentFor(offer.kind, colors);
  const perSale = estimatedEarning(offer);
  // A percentage of a price we do not hold cannot be turned into rupees here.
  const known = perSale > 0;
  const enrollment = offer.enrollment;

  // Membership offers sell a member LEVEL; every offer pays once per purchase.
  const levelCode = offer.kind === "membership" && offer.level ? offer.level.toUpperCase() : null;
  const earnLine = !known
    ? null
    : levelCode
      ? `Earn ${formatInr(perSale)} when someone you refer buys ${levelCode}.`
      : offer.kind === "course"
        ? `Earn ${formatInr(perSale)} when someone you refer buys this course${offer.priceInr > 0 ? ` (${formatInr(offer.priceInr)})` : ""}.`
        : null;

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 6) * 55).duration(320)}
      style={s.card}
    >
      <View style={s.head}>
        <GradientIcon
          name={KIND_ICON[offer.kind] as ComponentProps<typeof GradientIcon>["name"]}
          tone={KIND_TONE[offer.kind]}
          size={44}
        />
        <View style={{ flex: 1, gap: 5 }}>
          <View style={s.headChips}>
            <Text style={[s.kindText, { color: accent }]}>{KIND_LABEL[offer.kind].toUpperCase()}</Text>
            {offer.badgeLabel ? <Pill label={offer.badgeLabel} tone={colors.gold} /> : null}
          </View>
          <AccentChip label={`Earn ${commissionLabel(offer)}`} tone="mint" icon="cash-outline" />
        </View>
        {offer.priceInr > 0 ? (
          <Text style={s.price}>{formatInr(offer.priceInr)}</Text>
        ) : null}
      </View>

      <Text style={s.title}>{levelCode ? `${levelCode} membership` : offer.title}</Text>
      {earnLine ? <Text style={[s.summary, { fontWeight: "700" }]}>{earnLine}</Text> : null}
      {offer.summary ? (
        <Text style={s.summary} numberOfLines={3}>
          {offer.summary}
        </Text>
      ) : null}

      <View style={s.rateRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.rateLabel}>You keep</Text>
          <Text style={[s.rateValue, { color: accent }]}>{commissionLabel(offer)}</Text>
        </View>
        {known ? (
          <View style={[s.perSale, { backgroundColor: alpha(accent, 0.12) }]}>
            <Text style={[s.perSaleText, { color: accent }]}>
              {formatInr(perSale)} a sale
            </Text>
          </View>
        ) : null}
      </View>

      <EarningsDial
        count={sales}
        onCount={setSales}
        perSale={known ? perSale : null}
        accent={accent}
        caption={
          known
            ? `${sales} ${sales === 1 ? "sale" : "sales"} × ${formatInr(perSale)} = ${formatInr(perSale * sales)}, paid once per purchase.`
            : undefined
        }
      />

      <Text style={s.meta}>
        {offer.cookieDays}-day attribution ·{" "}
        {offer.holdDays === 0
          ? "credited immediately"
          : `credit clears ${offer.holdDays} days after the sale`}
        {typeof clicks === "number" && clicks > 0
          ? ` · ${clicks} ${clicks === 1 ? "click" : "clicks"}`
          : ""}
      </Text>

      {offer.eligibilityNote ? (
        <Text style={s.eligibility}>{offer.eligibilityNote}</Text>
      ) : null}

      {offer.canPromote ? (
        <>
          <View style={s.actions}>
            <Touchable
              style={[s.primaryAction, { backgroundColor: accent }]}
              onPress={onShare}
              haptics="medium"
              accessibilityLabel={`Share ${offer.title}`}
            >
              <Send size={16} color={colors.white} strokeWidth={2.2} />
              <Text style={s.primaryActionText}>Share</Text>
            </Touchable>
            <Touchable
              style={s.secondaryAction}
              onPress={onCopyLink}
              haptics="selection"
              accessibilityLabel="Copy the tracked link"
            >
              <Copy size={16} color={colors.text} strokeWidth={2} />
              <Text style={s.secondaryActionText}>Link</Text>
            </Touchable>
            {offer.paymentLinkUrl ? (
              <Touchable
                style={s.secondaryAction}
                onPress={onCopyPayLink}
                haptics="selection"
                accessibilityLabel="Copy the payment link"
              >
                <AppIcon name="card-outline" size={16} color={colors.text} />
                <Text style={s.secondaryActionText}>Pay</Text>
              </Touchable>
            ) : null}
          </View>
          {code ? (
            <Text style={s.linkPreview} numberOfLines={1}>
              {offerLink(offer, code)}
            </Text>
          ) : null}
        </>
      ) : enrollment?.status === "pending" ? (
        <Standing
          icon={<Clock size={15} color={colors.orange} strokeWidth={2} />}
          text="Your request for this offer is with the team. Your link appears here once it is approved."
        />
      ) : enrollment?.status === "paused" ? (
        <Standing
          icon={<AppIcon name="pause-circle-outline" size={16} color={colors.muted} />}
          text={enrollment.decisionNote || "Paused by the team for now."}
        />
      ) : enrollment?.status === "rejected" ? (
        <>
          <Standing
            icon={<XCircle size={15} color={colors.danger} strokeWidth={2} />}
            text={enrollment.decisionNote || "Not approved for this offer."}
          />
          {partnerStatus === "active" ? (
            <Touchable
              style={[s.primaryAction, s.fullAction, { backgroundColor: accent }]}
              onPress={onApply}
              haptics="medium"
            >
              <Text style={s.primaryActionText}>Ask again</Text>
            </Touchable>
          ) : null}
        </>
      ) : partnerStatus === "active" ? (
        <Touchable
          style={[s.primaryAction, s.fullAction, { backgroundColor: accent }]}
          onPress={onApply}
          haptics="medium"
          accessibilityLabel={`${offer.requiresApplication ? "Apply to promote" : "Activate"} ${offer.title}`}
        >
          <Text style={s.primaryActionText}>
            {offer.requiresApplication ? "Ask to promote this" : "Activate"}
          </Text>
          <ArrowRight size={16} color={colors.white} strokeWidth={2.4} />
        </Touchable>
      ) : (
        <Standing
          icon={<AppIcon name="lock-closed-outline" size={15} color={colors.muted3} />}
          text={
            partnerStatus === "pending"
              ? "Opens as soon as your application is approved."
              : partnerStatus === "suspended"
                ? "Locked while your partner account is on hold."
                : "Join the programme and this is one of the things you can earn on."
          }
        />
      )}
    </Animated.View>
  );
}

function Standing({ icon, text }: { icon: ReactNode; text: string }) {
  const s = useStyles();
  return (
    <View style={s.standing}>
      {icon}
      <Text style={s.standingText}>{text}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  card: {
    backgroundColor: c.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.border,
    padding: 16,
    marginBottom: 14,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  headChips: { flexDirection: "row", alignItems: "center", gap: 6 },
  kindChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  kindText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  price: { color: c.text, fontSize: 15, fontWeight: "800" },

  title: { color: c.text, fontSize: 18, fontWeight: "800", letterSpacing: -0.3, lineHeight: 24 },
  summary: { color: c.muted, fontSize: 13.5, lineHeight: 20, marginTop: 6 },

  rateRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
  rateLabel: {
    color: c.muted,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  rateValue: { fontSize: 17, fontWeight: "800", marginTop: 3, letterSpacing: -0.3 },
  perSale: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  perSaleText: { fontSize: 12.5, fontWeight: "800" },

  meta: { color: c.muted3, fontSize: 11.5, lineHeight: 17, marginTop: 12 },
  eligibility: { color: c.muted, fontSize: 12, lineHeight: 17, marginTop: 6, fontStyle: "italic" },

  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  primaryAction: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  fullAction: { marginTop: 14 },
  primaryActionText: { color: c.white, fontSize: 14.5, fontWeight: "800" },
  secondaryAction: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: c.card2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secondaryActionText: { color: c.text, fontSize: 13.5, fontWeight: "700" },
  linkPreview: { color: c.muted3, fontSize: 11.5, marginTop: 9 },

  standing: {
    flexDirection: "row",
    gap: 9,
    alignItems: "flex-start",
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: c.card2,
  },
  standingText: { flex: 1, color: c.muted, fontSize: 12.5, lineHeight: 18 },
}));
