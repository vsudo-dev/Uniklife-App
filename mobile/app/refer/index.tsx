/**
 * The affiliate partner programme.
 *
 * WHAT THIS SCREEN USED TO BE, AND WHY IT IS NOT ANY MORE
 *
 * It carried two unrelated things behind one switch: "Invite friends" — the old
 * signup-bonus referral system, with milestones, gifts and a leaderboard — and
 * the affiliate programme, which pays commission on real sales. Two ledgers, two
 * balances, two approval rules and two kinds of money, on one screen, four
 * thousand lines long. Members read the top number and assumed it was theirs.
 *
 * The invite half is gone from here. `lib/referrals.ts` still exists and the old
 * codes still resolve — anyone holding an invite link keeps their credit, and
 * `app/i/[code].tsx` and the signup flow are untouched. What changed is that
 * this screen is now about one programme and says one true number.
 *
 * WHAT THE SCREEN IS
 *
 *   not joined   the offer catalogue as the pitch, with a working calculator,
 *                and one clear way in
 *   pending      we say so plainly, with whatever the team noted
 *   rejected     the reason, and the door left open
 *   suspended    the reason, and no pretending the links still work
 *   active       the working portal: offers, links, ledger, payouts
 *
 * It is live. `subscribeToAffiliate` follows this partner's own rows, so a
 * credit clearing or a payout settling lands on screen without a pull — those
 * are exactly the numbers nobody believes when they only move after a refresh.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { gradientFor } from "@/lib/color";
import {
  ActivityIndicator,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";

import {
  AppIcon,
  ArrowRight,
  Clock,
  Copy,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from "@/components/ui/app-icon";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import {
  BigButton,
  Card,
  EmptyBox,
  Note,
  Pill,
  SectionHead,
  StatTile,
} from "@/components/affiliate/kit";
import {
  AccentChip,
  GradientHero,
  GradientIcon,
  StatTile as PremiumStat,
} from "@/components/ui/premium";
import { ApplySheet } from "@/components/affiliate/apply-sheet";
import { LedgerList, PayoutsPanel, dayLabel } from "@/components/affiliate/ledger";
import { OfferCard } from "@/components/affiliate/offer-card";
import { ProgressTracker } from "@/components/affiliate/progress-tracker";
import { LevelCommissionTable } from "@/components/affiliate/level-commissions";
import { OfferPitchSheet } from "@/components/affiliate/offer-pitch-sheet";
import {
  formatInr,
  loadAffiliateHome,
  loadAffiliateStats,
  offerLink,
  offerPaymentLink,
  shareCopy,
  subscribeToAffiliate,
  type AffiliateHome,
  type OfferWithStanding,
  type PartnerStatus,
} from "@/lib/affiliates";
import { alpha } from "@/lib/color";
import { toastInfo } from "@/lib/feedback";
import { fetchMyProfile } from "@/lib/profiles";
import { key as qkey } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useMiniPlayerInset } from "@/components/lms-mini-player";
import { useTheme } from "@/providers/theme-provider";

type Tab = "offers" | "earnings" | "payouts";

const TABS = [
  { id: "offers", label: "Offers" },
  { id: "earnings", label: "Earnings" },
  { id: "payouts", label: "Payouts" },
] as const satisfies readonly { id: Tab; label: string }[];

const EMPTY_HOME: AffiliateHome = {
  partner: null,
  balances: {
    approvedInr: 0,
    pendingInr: 0,
    reversedInr: 0,
    paidInr: 0,
    lockedInr: 0,
    availableInr: 0,
  },
  offers: [],
  conversions: [],
  payouts: [],
  error: null,
};

export default function AffiliateScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  /* The catalogue is readable signed out — it is the pitch — so the key falls
     back to "anon" rather than disabling the query. */
  const {
    data,
    loading,
    refresh,
  } = useCached(
    qkey("affiliate-home", myId ?? "anon"),
    () => loadAffiliateHome(),
    { ttl: 45_000, persist: true, revalidateOnFocus: true },
  );

  const home = data ?? EMPTY_HOME;
  const partner = home.partner;
  const partnerId = partner?.id ?? null;
  const code = partner?.code ?? "";

  // Click counts are a separate read on purpose: a partner who cannot see how
  // their links are performing must still be able to see what they are owed.
  const { data: stats } = useCached(
    partnerId ? qkey("affiliate-stats", partnerId) : null,
    () => loadAffiliateStats(),
    { ttl: 60_000 },
  );

  // Same cache entry the identity hook uses, so this costs nothing extra.
  const { data: profile } = useCached(
    myId ? qkey("me-card", myId) : null,
    () => fetchMyProfile(myId as string),
    { ttl: 300_000, persist: true },
  );

  const [tab, setTab] = useState<Tab>("offers");
  const [applyOpen, setApplyOpen] = useState(false);
  const [pitchOffer, setPitchOffer] = useState<OfferWithStanding | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  /* ------------------------------------------------------------ realtime -- */

  /* Held in a ref so a new `refresh` identity does not tear down and rebuild the
     websocket channel on every render. */
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!partnerId) return;
    return subscribeToAffiliate(partnerId, () => {
      void refreshRef.current();
    });
  }, [partnerId]);

  const reload = useCallback(() => {
    void refresh();
  }, [refresh]);

  const onPull = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  /* ------------------------------------------------------------- actions -- */

  const copy = useCallback(async (value: string, said: string) => {
    try {
      await Clipboard.setStringAsync(value);
      toastInfo("Copied", said);
    } catch {
      toastInfo("Copy this", value);
    }
  }, []);

  const shareOffer = useCallback(
    async (offer: OfferWithStanding) => {
      if (!code) return;
      try {
        await Share.share({ message: shareCopy(offer, code).plain });
      } catch {
        // Some devices report a cancelled share sheet as a throw.
      }
    },
    [code],
  );

  const onOfferAction = useCallback((offer: OfferWithStanding) => {
    setPitchOffer(offer);
  }, []);

  /* -------------------------------------------------------------- layout -- */

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const isActive = partner?.status === "active";
  const headerHeight = glassHeaderHeight(insets.top, { tabs: isActive });
  // Room for the sticky join bar, which only exists before someone has joined.
  const joinBarVisible = !!myId && !partner;
  const miniInset = useMiniPlayerInset();
  const bottomPad = Math.max(insets.bottom, 12) + (joinBarVisible ? 92 : 28) + miniInset;

  const offers = home.offers;
  const promotable = useMemo(() => offers.filter((o) => o.canPromote).length, [offers]);

  const prefill = useMemo(
    () => ({
      fullName: profile?.name ?? "",
      phone: profile?.phone ?? "",
      city: profile?.city ?? "",
    }),
    [profile?.name, profile?.phone, profile?.city],
  );

  if (loading && !data) {
    return (
      <View style={s.page}>
        <View style={[s.centre, { paddingTop: headerHeight }]}>
          <ActivityIndicator color={colors.blue} />
        </View>
        <GlassHeader title="Affiliate" />
      </View>
    );
  }

  if (!myId) {
    return (
      <View style={s.page}>
        <View style={[s.centre, { paddingTop: headerHeight, paddingHorizontal: 28 }]}>
          <LinearGradient
            colors={gradientFor(colors.blue)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.mark}
          >
            <TrendingUp size={30} color={colors.white} strokeWidth={2} />
          </LinearGradient>
          <Text style={s.signInTitle}>Earn on what you recommend</Text>
          <Text style={s.signInBody}>
            Sign in to see what the programme pays and apply to become a partner.
          </Text>
          <View style={{ height: 20, width: "100%" }} />
          <View style={{ width: "100%" }}>
            <BigButton label="Sign in" onPress={() => router.push("/(auth)/login" as never)} />
          </View>
        </View>
        <GlassHeader title="Affiliate" />
      </View>
    );
  }

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerHeight + 12,
          paddingHorizontal: 16,
          paddingBottom: bottomPad,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onPull}
            tintColor={colors.blue}
            colors={[colors.blue]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={headerHeight}
          />
        }
      >
        {home.error ? (
          <>
            <Card tone={colors.danger}>
              <Text style={s.bannerTitle}>We could not read your account</Text>
              <Text style={s.bannerBody}>{home.error}</Text>
            </Card>
            <View style={{ height: 16 }} />
          </>
        ) : null}

        {/* Membership levels are bought (offline, confirmed by our team) — the
            same levels a partner earns on, so link straight to them. */}
        <Touchable
          onPress={() => router.push("/membership" as never)}
          accessibilityLabel="Membership levels and prices"
          style={[s.memberLink, { borderColor: colors.hairline, backgroundColor: colors.card }]}
        >
          <AppIcon name="ribbon-outline" size={16} color={colors.blue} />
          <Text style={[s.memberLinkText, { color: colors.text }]}>Membership levels & prices</Text>
          <ArrowRight size={16} color={colors.muted} strokeWidth={2} />
        </Touchable>
        <View style={{ height: 14 }} />

        {/* ------------------------------------------------ not joined yet -- */}
        {!partner ? (
          <>
            <Animated.View entering={FadeIn.duration(280)}>
              <GradientHero tone="mint" radius={26}>
                <View style={s.heroBadge}>
                  <Sparkles size={13} color={colors.white} strokeWidth={2.2} />
                  <Text style={s.heroBadgeText}>PARTNER PROGRAMME</Text>
                </View>
                <Text style={s.heroTitle}>
                  Get paid for the recommendations you already make.
                </Text>
                <Text style={s.heroBody}>
                  Share a membership level, a course or an event with your own people. When
                  someone buys through your link, a share of that sale is credited
                  to you and paid out to your bank.
                </Text>
                <View style={s.heroPerks}>
                  {["No cost to join", "Paid to your bank", "Live tracking"].map((p) => (
                    <View key={p} style={s.heroPerk}>
                      <AppIcon name="checkmark-circle" size={13} color={colors.white} />
                      <Text style={s.heroPerkText}>{p}</Text>
                    </View>
                  ))}
                </View>
              </GradientHero>
            </Animated.View>

            <View style={{ height: 18 }} />
            <HowItWorks />

            <View style={{ height: 22 }} />
            <SectionHead
              title="What you can earn on"
              hint="Move the dial on any of these to see what it would pay you."
            />
            <OfferList
              offers={offers}
              code=""
              partnerStatus={null}
              stats={stats?.byOffer}
              onAction={onOfferAction}
              onShare={shareOffer}
              onCopyLink={copy}
            />
          </>
        ) : null}

        {/* -------------------------------------------------- under review -- */}
        {partner?.status === "pending" ? (
          <>
            <Card tone={colors.orange}>
              <View style={s.bannerHead}>
                <Clock size={18} color={colors.orange} strokeWidth={2.2} />
                <Text style={s.bannerTitle}>Your application is with the team</Text>
              </View>
              <Text style={s.bannerBody}>
                {partner.statusNote ||
                  "Applications are read by a person, not a script, so it takes a little while. You do not need to do anything else — the decision appears on this screen."}
              </Text>
              <Text style={s.bannerMeta}>Applied {dayLabel(partner.appliedAt)}</Text>
            </Card>
            <View style={{ height: 20 }} />
            <SectionHead
              title="What you will be promoting"
              hint="Your links open here the moment you are approved."
            />
            <OfferList
              offers={offers}
              code=""
              partnerStatus="pending"
              stats={stats?.byOffer}
              onAction={onOfferAction}
              onShare={shareOffer}
              onCopyLink={copy}
            />
          </>
        ) : null}

        {/* ------------------------------------------- rejected / suspended -- */}
        {partner?.status === "rejected" || partner?.status === "suspended" ? (
          <>
            <Card tone={colors.danger}>
              <View style={s.bannerHead}>
                <AppIcon name="alert-circle-outline" size={19} color={colors.danger} />
                <Text style={s.bannerTitle}>
                  {partner.status === "rejected"
                    ? "This application was not approved"
                    : "Your partner account is on hold"}
                </Text>
              </View>
              <Text style={s.bannerBody}>
                {partner.statusNote ||
                  (partner.status === "rejected"
                    ? "The team did not approve this one. That is not permanent — a clearer picture of your audience is usually what makes the difference."
                    : "Promotion is paused while the team looks into something. Any credit already cleared stays yours.")}
              </Text>
              {partner.status === "rejected" ? (
                <>
                  <View style={{ height: 14 }} />
                  <BigButton
                    label="Apply again"
                    onPress={() => setApplyOpen(true)}
                    icon={<ArrowRight size={17} color={colors.white} strokeWidth={2.4} />}
                  />
                </>
              ) : null}
            </Card>
            <View style={{ height: 20 }} />
            <SectionHead title="The catalogue" />
            <OfferList
              offers={offers}
              code=""
              partnerStatus={partner.status}
              stats={stats?.byOffer}
              onAction={onOfferAction}
              onShare={shareOffer}
              onCopyLink={copy}
            />
          </>
        ) : null}

        {/* -------------------------------------------------------- active -- */}
        {isActive && partner ? (
          <>
            {tab === "offers" ? (
              <>
                <Animated.View entering={FadeIn.duration(280)}>
                  <GradientHero tone="mint" radius={26}>
                    <Text style={s.balLabel}>Cleared balance</Text>
                    <Text style={s.balValue} numberOfLines={1} adjustsFontSizeToFit>
                      {formatInr(home.balances.approvedInr)}
                    </Text>
                    <Text style={s.balSub}>
                      {formatInr(home.balances.pendingInr)} holding ·{" "}
                      {formatInr(home.balances.paidInr)} paid out
                    </Text>
                    <Touchable
                      style={s.codePill}
                      onPress={() => copy(partner.code, "Your partner code is on the clipboard.")}
                      haptics="selection"
                      accessibilityLabel="Copy your partner code"
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={s.codePillLabel}>Your partner code</Text>
                        <Text style={s.codePillValue} numberOfLines={1} adjustsFontSizeToFit>
                          {partner.code}
                        </Text>
                      </View>
                      <View style={s.codePillBtn}>
                        <Copy size={15} color={colors.white} strokeWidth={2.4} />
                        <Text style={s.codePillBtnText}>Copy</Text>
                      </View>
                    </Touchable>
                    <Text style={s.balHint}>Every link on this screen already carries it.</Text>
                  </GradientHero>
                </Animated.View>
                <View style={s.tiles}>
                  <PremiumStat
                    label="Clicks"
                    value={String(stats?.clicksTotal ?? 0)}
                    tone="blue"
                    onPress={() => setTab("earnings")}
                  />
                  <PremiumStat label="Last 30 days" value={String(stats?.clicks30d ?? 0)} tone="violet" />
                  <PremiumStat
                    label={`Live of ${offers.length}`}
                    value={String(promotable)}
                    tone="mint"
                  />
                </View>

                <View style={{ height: 20 }} />
                <SectionHead
                  title="Offers"
                  hint="Ask for the ones you can actually sell — a focused partner is approved faster than a broad one."
                />
                <OfferList
                  offers={offers}
                  code={partner.code}
                  partnerStatus="active"
                  stats={stats?.byOffer}
                  onAction={onOfferAction}
                  onShare={shareOffer}
                  onCopyLink={copy}
                />
              </>
            ) : null}

            {tab === "earnings" ? (
              <>
                <ProgressTracker
                  balances={home.balances}
                  conversions={home.conversions}
                  offers={offers}
                  stats={stats}
                />
                <View style={{ height: 16 }} />
                <Note icon="time-outline" tone={colors.muted}>
                  A credit is held until the offer&apos;s refund window closes. Only
                  cleared credit can be drawn.
                </Note>
                <View style={{ height: 20 }} />
                <SectionHead title="Every credit" />
                <LedgerList conversions={home.conversions} />
              </>
            ) : null}

            {tab === "payouts" ? (
              <PayoutsPanel
                partner={partner}
                balances={home.balances}
                payouts={home.payouts}
                onChanged={reload}
              />
            ) : null}
          </>
        ) : null}
      </Animated.ScrollView>

      <GlassHeader
        title="Affiliate"
        subtitle={
          partner
            ? partner.status === "active"
              ? "Your partner portal"
              : "Your application"
            : "Earn on real sales"
        }
        scrollY={scrollY}
        tabs={isActive ? TABS : undefined}
        activeTab={isActive ? tab : undefined}
        onTabChange={setTab}
      />

      {/* The one action, parked where a thumb already is. */}
      {joinBarVisible ? (
        <View
          style={[
            s.joinBar,
            { paddingBottom: Math.max(insets.bottom, 12) + 6, borderTopColor: colors.border },
          ]}
        >
          <BigButton
            label="Join the programme"
            onPress={() => setApplyOpen(true)}
            icon={<ShieldCheck size={18} color={colors.white} strokeWidth={2.2} />}
          />
          <Text style={s.joinBarNote}>
            Takes about two minutes. Reviewed by a person.
          </Text>
        </View>
      ) : null}

      <ApplySheet
        visible={applyOpen}
        onClose={() => setApplyOpen(false)}
        onApplied={() => {
          setApplyOpen(false);
          reload();
        }}
        prefill={prefill}
        reapply={partner?.status === "rejected"}
      />

      <OfferPitchSheet
        offer={pitchOffer}
        onClose={() => setPitchOffer(null)}
        onApplied={() => {
          setPitchOffer(null);
          reload();
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------------ sub-pieces -- */

/**
 * The catalogue.
 *
 * The empty state does the heavy lifting here. The platform is free now, so the
 * two membership offers were retired and there may be exactly one thing to
 * promote — or none. A bare empty list reads as a broken screen, so it says who
 * puts offers here and that this is where they will appear.
 */
function OfferList({
  offers,
  code,
  partnerStatus,
  stats,
  onAction,
  onShare,
  onCopyLink,
}: {
  offers: OfferWithStanding[];
  code: string;
  partnerStatus: PartnerStatus | null;
  stats?: Record<string, number>;
  onAction: (offer: OfferWithStanding) => void;
  onShare: (offer: OfferWithStanding) => void;
  onCopyLink: (value: string, said: string) => void;
}) {
  if (!offers.length) {
    return (
      <EmptyBox
        icon="pricetag-outline"
        title="No offers are open right now"
        body="Offers are added by the team as courses, events and cohorts go on sale — each one with what it pays and how long the credit is held. Nothing has been taken away from you; there is simply nothing live to promote this minute, and the next one will appear right here."
      />
    );
  }
  return (
    <>
      <LevelCommissionTable offers={offers} />
      {offers.map((offer, i) => (
        <OfferCard
          key={offer.id}
          offer={offer}
          index={i}
          code={code}
          partnerStatus={partnerStatus}
          clicks={stats?.[offer.id]}
          onApply={() => onAction(offer)}
          onShare={() => onShare(offer)}
          onCopyLink={() =>
            onCopyLink(offerLink(offer, code), "Your tracked link is on the clipboard.")
          }
          onCopyPayLink={() =>
            onCopyLink(offerPaymentLink(offer, code), "The payment link is on the clipboard.")
          }
        />
      ))}
    </>
  );
}

function HowItWorks() {
  const { colors } = useTheme();
  const s = useStyles();
  const steps: {
    icon: ComponentProps<typeof GradientIcon>["name"];
    tone: ComponentProps<typeof GradientIcon>["tone"];
    title: string;
    body: string;
  }[] = [
    {
      icon: "shield-checkmark-outline",
      tone: "blue",
      title: "Apply once",
      body: "Who you are, where money should go, and how you plan to promote. A person reads it.",
    },
    {
      icon: "sparkles-outline",
      tone: "violet",
      title: "Pick your offers",
      body: "Each offer is approved separately, then you get a tracked link for it.",
    },
    {
      icon: "time-outline",
      tone: "amber",
      title: "Credit holds, then clears",
      body: "A sale is credited immediately and held until the refund window closes.",
    },
    {
      icon: "wallet-outline",
      tone: "mint",
      title: "Draw it down",
      body: "Request a payout once cleared credit passes ₹1,000. Tax is deducted before transfer.",
    },
  ];
  return (
    <Card>
      <Text style={s.howTitle}>How it works</Text>
      {steps.map((st, i) => (
        <View key={st.title} style={[s.step, i === steps.length - 1 ? { marginBottom: 0 } : null]}>
          <View style={s.stepRail}>
            <GradientIcon name={st.icon} tone={st.tone} size={36} />
            {i < steps.length - 1 ? <View style={s.stepLine} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: 10 }}>
            <Text style={s.stepNum}>STEP {i + 1}</Text>
            <Text style={s.stepTitle}>{st.title}</Text>
            <Text style={s.stepBody}>{st.body}</Text>
          </View>
        </View>
      ))}
      <View style={{ height: 6 }} />
      <AccentChip label="No cost to join" tone="mint" icon="checkmark-circle" />
    </Card>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centre: { flex: 1, alignItems: "center", justifyContent: "center" },
  memberLink: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  memberLinkText: { flex: 1, fontSize: 14, fontWeight: "700" as const },

  mark: {
    width: 76,
    height: 76,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  signInTitle: {
    color: c.text,
    fontSize: 21,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.4,
  },
  signInBody: {
    color: c.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 8,
  },

  hero: { borderRadius: 24, padding: 20 },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: alpha(c.white, 0.2),
  },
  heroBadgeText: { color: c.white, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
  heroTitle: {
    color: c.white,
    fontSize: 25,
    fontWeight: "800",
    letterSpacing: -0.7,
    lineHeight: 32,
    marginTop: 14,
  },
  heroBody: {
    color: alpha(c.white, 0.88),
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
  },

  howTitle: { color: c.text, fontSize: 16, fontWeight: "800", marginBottom: 14 },
  step: { flexDirection: "row", gap: 12, alignItems: "stretch" },
  stepRail: { alignItems: "center", width: 36 },
  stepLine: { flex: 1, width: 2, minHeight: 12, marginVertical: 4, borderRadius: 1, backgroundColor: c.border },
  stepNum: { color: c.muted3, fontSize: 10, fontWeight: "800", letterSpacing: 0.8, marginBottom: 1 },
  stepTitle: { color: c.text, fontSize: 14, fontWeight: "800" },
  stepBody: { color: c.muted, fontSize: 12.5, lineHeight: 18, marginTop: 3 },

  bannerHead: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 8 },
  bannerTitle: { flex: 1, color: c.text, fontSize: 15.5, fontWeight: "800", letterSpacing: -0.2 },
  bannerBody: { color: c.muted, fontSize: 13.5, lineHeight: 20 },
  bannerMeta: { color: c.muted3, fontSize: 12, marginTop: 10 },

  codeRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  codeLabel: {
    color: c.muted,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  codeValue: { color: c.text, fontSize: 26, fontWeight: "800", letterSpacing: 1, marginTop: 4 },
  codeHint: { color: c.muted3, fontSize: 12, marginTop: 4 },
  codeCopy: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: c.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  tiles: { flexDirection: "row", gap: 10, marginTop: 12 },
  heroPerks: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  heroPerk: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: alpha(c.white, 0.18),
  },
  heroPerkText: { color: c.white, fontSize: 11.5, fontWeight: "700" },
  balLabel: {
    color: alpha(c.white, 0.85),
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  balValue: { color: c.white, fontSize: 38, fontWeight: "800", letterSpacing: -1, marginTop: 4 },
  balSub: { color: alpha(c.white, 0.88), fontSize: 13, marginTop: 2 },
  balHint: { color: alpha(c.white, 0.8), fontSize: 11.5, marginTop: 8 },
  codePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 16,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: alpha(c.white, 0.18),
    borderWidth: 1,
    borderColor: alpha(c.white, 0.3),
  },
  codePillLabel: { color: alpha(c.white, 0.8), fontSize: 10, fontWeight: "700" },
  codePillValue: { color: c.white, fontSize: 17, fontWeight: "800", letterSpacing: 1 },
  codePillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: alpha("#000000", 0.22),
  },
  codePillBtnText: { color: c.white, fontSize: 13, fontWeight: "800" },

  joinBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  joinBarNote: { color: c.muted, fontSize: 11.5, textAlign: "center", marginTop: 8 },
}));
