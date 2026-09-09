/**
 * Invite & Earn — and, separately, the affiliate partner programme.
 *
 * TWO PROGRAMMES, ONE SCREEN, NEVER MIXED
 *
 * This screen carries both of the ways a member can earn from other people, and
 * they are not the same thing:
 *
 *   INVITE   the original referral system (lib/referrals.ts) — a flat bonus for
 *            a signup and a second one when that member activates, plus
 *            milestones, gifts and a leaderboard. It is the only attribution
 *            that has ever actually fired, so it stays exactly as it was.
 *
 *   AFFILIATE the partner programme (lib/affiliates.ts) — commission on real
 *            sales of specific offers, held for a refund window, drawn as a
 *            payout with TDS deducted.
 *
 * They have different ledgers, different balances, different approval rules and
 * different money. Blending them would produce a single "earnings" number that
 * is true of neither, so the top of the screen is a hard switch between them and
 * nothing below it is shared: separate hero, separate tabs, separate totals.
 */
import type { ComponentType } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import {
  AppIcon,
  Gift,
  ArrowRight,
  Sparkles,
  Trophy,
  Clock,
  Ticket,
  Link2,
  Check,
  Copy,
  TrendingUp,
  ShieldCheck,
  CheckCircle2,
  User,
  ChevronRight,
  Send,
  XCircle,
  Flag,
} from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import type { ReiconProps } from "@/components/ui/tint-icon";
import { shareIconFor } from "@/components/ui/share-icon";
import { Counter, Meter, Segments } from "@/components/ui/motion";
import { Touchable } from "@/components/ui/press";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  formatInr,
  loadMyReferralDashboard,
  type ReferralEarning,
  type ReferralInvite,
} from "@/lib/referrals";
import { alpha } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import { useMe } from "@/lib/me";
import { key as qkey } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { toastError, toastInfo, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";
import {
  MIN_PAYOUT_INR,
  applyToOffer,
  commissionLabel,
  estimatedEarning,
  joinAffiliateProgramme,
  loadAffiliateHome,
  offerLink,
  offerPaymentLink,
  requestPayout,
  savePayoutDetails,
  shareCopy,
  type AffiliateConversion,
  type AffiliatePayout,
  type OfferKind,
  type OfferWithStanding,
} from "@/lib/affiliates";

/** Which of the two programmes is on screen. Never both. */
type Programme = "invite" | "affiliate";
type InviteTab = "milestones" | "invites" | "rewards" | "board";
type AffiliateTab = "offers" | "ledger" | "payouts";

const STATUS_LABEL: Record<ReferralInvite["status"], string> = {
  pending: "Pending",
  signed_up: "Signed up",
  activated: "Activated",
  rewarded: "Rewarded",
  rejected: "Rejected",
};

const EARN_STATUS: Record<ReferralEarning["status"], string> = {
  pending: "Pending",
  approved: "Approved",
  paid: "Paid",
  cancelled: "Cancelled",
};

const INVITE_TABS = [
  { id: "milestones", label: "Milestones", icon: "sparkles-outline" },
  { id: "invites", label: "Invites", icon: "people-outline" },
  { id: "rewards", label: "Rewards", icon: "gift-outline" },
  { id: "board", label: "Rankings", icon: "podium-outline" },
] as const satisfies readonly { id: InviteTab; label: string; icon: string }[];

const AFFILIATE_TABS = [
  { id: "offers", label: "Offers", icon: "megaphone-outline" },
  { id: "ledger", label: "Commissions", icon: "receipt-outline" },
  { id: "payouts", label: "Payouts", icon: "wallet-outline" },
] as const satisfies readonly { id: AffiliateTab; label: string; icon: string }[];

const OFFER_KINDS = [
  { id: "all", label: "All offers" },
  { id: "membership", label: "Membership" },
  { id: "course", label: "Courses" },
  { id: "event", label: "Events" },
  { id: "programme", label: "Programmes" },
  { id: "platform", label: "Platform" },
] as const satisfies readonly { id: OfferKind | "all"; label: string }[];

const CONVERSION_LABEL: Record<AffiliateConversion["status"], string> = {
  pending: "Clearing",
  approved: "Approved",
  paid: "Paid out",
  reversed: "Reversed",
};

const PAYOUT_LABEL: Record<AffiliatePayout["status"], string> = {
  requested: "Requested",
  processing: "Processing",
  paid: "Paid",
  rejected: "Rejected",
};

function dayLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export default function ReferScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  // The platform profile, not the identity provider — a Google sign-in would otherwise
  // put that Gmail display name into referral invitations.
  const displayName = useMe().name;

  const {
    data,
    loading,
    refresh: load,
  } = useCached(
    myId ? qkey("referral-dashboard", myId, displayName) : null,
    () => loadMyReferralDashboard(myId, displayName),
    { ttl: 60_000, persist: true },
  );

  /* The affiliate half is its own cache entry on purpose: it is a different
     ledger with a different refresh cost, and a stale invite count must never
     be able to hold a commission balance hostage (or vice versa). */
  const {
    data: aff,
    loading: affLoading,
    refresh: reloadAffiliate,
  } = useCached(
    myId ? qkey("affiliate-home", myId) : null,
    () => loadAffiliateHome(),
    { ttl: 60_000, persist: true },
  );

  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [programme, setProgramme] = useState<Programme>("invite");
  const [tab, setTab] = useState<InviteTab>("milestones");
  const [affTab, setAffTab] = useState<AffiliateTab>("offers");
  const [offerKind, setOfferKind] = useState<OfferKind | "all">("all");

  const [joining, setJoining] = useState(false);
  const [applyOffer, setApplyOffer] = useState<OfferWithStanding | null>(null);
  const [pitch, setPitch] = useState("");
  const [applying, setApplying] = useState(false);

  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<"upi" | "bank">("upi");
  const [upiInput, setUpiInput] = useState("");
  const [bankNameInput, setBankNameInput] = useState("");
  const [bankAccInput, setBankAccInput] = useState("");
  const [bankIfscInput, setBankIfscInput] = useState("");
  const [beneficiaryInput, setBeneficiaryInput] = useState("");
  const [panInput, setPanInput] = useState("");
  const [gstinInput, setGstinInput] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const partner = aff?.partner ?? null;
  const balances = aff?.balances;

  // Seed the payout form from the row the partner already has, so "Configure"
  // opens on their details rather than on empty boxes they must retype.
  useEffect(() => {
    if (!partner) return;
    setPayoutMethod(partner.payoutMethod);
    setUpiInput(partner.payoutUpi ?? "");
    setBankNameInput(partner.payoutBankName ?? "");
    setBankAccInput(partner.payoutBankAcc ?? "");
    setBankIfscInput(partner.payoutBankIfsc ?? "");
    setBeneficiaryInput(partner.payoutBeneficiary ?? "");
    setPanInput(partner.pan ?? "");
    setGstinInput(partner.gstin ?? "");
  }, [partner]);

  const nextMile = useMemo(
    () =>
      (data?.milestones ?? [])
        .slice()
        .sort((a, b) => a.requiredActivated - b.requiredActivated)
        .find((m) => (data?.stats.activated ?? 0) < m.requiredActivated) ?? null,
    [data],
  );

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const headerHeight = glassHeaderHeight(insets.top);

  /* ------------------------------------------------------ invite actions -- */

  async function copyLink() {
    if (!data?.shareUrl) return;
    try {
      await Clipboard.setStringAsync(data.shareUrl);
      setCopied(true);
      haptic("success");
      toastInfo("Link copied", "Your invite link is ready to paste.");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toastInfo("Invite link", data.shareUrl);
    }
  }

  async function shareNative() {
    if (!data) return;
    try {
      await Share.share({
        message: `${data.settings.heroTitle}\n${data.shareUrl}`,
        title: "Uniklife invite",
        url: data.shareUrl,
      });
    } catch {
      // The native share sheet reports cancellation as an exception on some devices.
    }
  }

  function shareWhatsApp() {
    if (!data) return;
    const text = `${data.settings.heroTitle}\n${data.shareUrl}`;
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
  }

  function shareEmail() {
    if (!data) return;
    const subject = encodeURIComponent("You're invited to Uniklife");
    const body = encodeURIComponent(
      `${data.settings.heroTitle}\n\n${data.shareUrl}`,
    );
    void Linking.openURL(`mailto:?subject=${subject}&body=${body}`);
  }

  function shareLinkedIn() {
    if (!data) return;
    void Linking.openURL(
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(data.shareUrl)}`,
    );
  }

  /* --------------------------------------------------- affiliate actions -- */

  async function copyText(value: string, title: string, message: string) {
    try {
      await Clipboard.setStringAsync(value);
      haptic("success");
      toastInfo(title, message);
    } catch {
      toastInfo(title, value);
    }
  }

  async function handleJoin() {
    setJoining(true);
    const res = await joinAffiliateProgramme();
    setJoining(false);
    if (!res.ok) {
      toastError("Could not join", res.error);
      return;
    }
    haptic("success");
    toastSuccess(
      "Application sent",
      "We review partner applications by hand. You will see your offers here once you are approved.",
    );
    void reloadAffiliate();
  }

  async function submitApplication(offer: OfferWithStanding, note?: string) {
    setApplying(true);
    const res = await applyToOffer(offer.slug, note);
    setApplying(false);
    if (!res.ok) {
      toastError("Not applied", res.error);
      return;
    }
    haptic("success");
    if (offer.requiresApplication) {
      toastSuccess("Application sent", `We will review you for ${offer.title}.`);
    } else {
      toastSuccess("Activated", `Your link for ${offer.title} is live.`);
    }
    setApplyOffer(null);
    setPitch("");
    void reloadAffiliate();
  }

  function onOfferAction(offer: OfferWithStanding) {
    // An offer that needs a human decision deserves a sentence from the
    // partner; one that does not should never make them type to get a link.
    if (offer.requiresApplication) {
      setPitch(offer.enrollment?.pitch ?? "");
      setApplyOffer(offer);
      return;
    }
    void submitApplication(offer);
  }

  async function handleSavePayout() {
    setSubmitting(true);
    const res = await savePayoutDetails({
      method: payoutMethod,
      upi: upiInput,
      bankName: bankNameInput,
      bankAcc: bankAccInput,
      bankIfsc: bankIfscInput,
      beneficiary: beneficiaryInput,
      pan: panInput,
      gstin: gstinInput,
    });
    setSubmitting(false);
    if (!res.ok) {
      toastError("Not saved", res.error);
      return;
    }
    haptic("success");
    toastSuccess("Payout details saved", "This is where approved commission is sent.");
    setPayoutModalOpen(false);
    void reloadAffiliate();
  }

  async function handleRequestPayout() {
    const amount = Number(withdrawAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toastError("Enter an amount", "Type how much you want to withdraw.");
      return;
    }
    setSubmitting(true);
    const res = await requestPayout(amount);
    setSubmitting(false);
    if (!res.ok) {
      // The database is the authority on the ceiling and the floor; whatever it
      // says is what the partner is told, word for word.
      toastError("Payout not requested", res.error);
      return;
    }
    haptic("success");
    toastSuccess(
      "Payout requested",
      `${formatInr(amount)} is now locked against your balance until it is settled.`,
    );
    setWithdrawModalOpen(false);
    setWithdrawAmount("");
    void reloadAffiliate();
  }

  const offers = aff?.offers ?? [];
  const visibleOffers = offers.filter(
    (o) => offerKind === "all" || o.kind === offerKind,
  );
  const partnerCode = partner?.code ?? "";
  const payoutAddress =
    partner?.payoutMethod === "bank"
      ? partner?.payoutBankAcc
        ? `${partner.payoutBankAcc.slice(-4).padStart(8, "•")} · ${partner.payoutBankIfsc ?? ""}`
        : ""
      : (partner?.payoutUpi ?? "");

  /* ---------------------------------------------------------- early exits -- */

  if (loading && !data) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { flex: 1, paddingTop: headerHeight }]}>
          <View style={s.loadingMark}>
            <ActivityIndicator color={colors.events} size="large" />
          </View>
          <Text style={s.loadingTitle}>Building your invite journey</Text>
          <Text style={s.loadingCopy}>Syncing rewards and recent activity…</Text>
        </View>
        <GlassHeader title="Invite & Earn" />
      </View>
    );
  }

  if (!myId) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { flex: 1, paddingTop: headerHeight }]}>
          <LinearGradient
            colors={[alpha(colors.events, 0.9), alpha(colors.learn, 0.9)]}
            style={s.signInMark}
          >
            <Gift size={32} color={colors.white} strokeWidth={1.8} />
          </LinearGradient>
          <Text style={s.emptyTitle}>Your invite journey starts here</Text>
          <Text style={s.emptyCopy}>
            Sign in to unlock your personal invite pass, rewards, and live
            referral progress.
          </Text>
          <Touchable
            style={s.primaryBtn}
            onPress={() => router.push("/(auth)/login" as never)}
            haptics="medium"
          >
            <Text style={s.primaryBtnText}>Sign in to continue</Text>
            <ArrowRight size={17} color={colors.white} strokeWidth={2.2} />
          </Touchable>
        </View>
        <GlassHeader title="Invite & Earn" />
      </View>
    );
  }

  const d = data!;
  const settings = d.settings;
  const stats = d.stats;
  const milestoneDone = nextMile
    ? Math.min(stats.activated, nextMile.requiredActivated)
    : stats.activated;
  const milestoneTotal =
    nextMile?.requiredActivated ?? Math.max(stats.activated, 1);
  const milestoneLeft = Math.max(0, milestoneTotal - milestoneDone);

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerHeight + 8,
          paddingBottom: 40 + insets.bottom,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([load(), reloadAffiliate()]);
              setRefreshing(false);
            }}
            tintColor={colors.events}
            progressViewOffset={headerHeight}
          />
        }
      >
        {/* The hard line between the two programmes. Everything below belongs
            to exactly one of them. */}
        <View style={s.programmeSwitch}>
          <ProgrammeTab
            active={programme === "invite"}
            icon="people-outline"
            title="Invite friends"
            sub="Signup & activation bonuses"
            tone={colors.events}
            onPress={() => setProgramme("invite")}
          />
          <ProgrammeTab
            active={programme === "affiliate"}
            icon="briefcase-outline"
            title="Affiliate partner"
            sub="Commission on real sales"
            tone={colors.blue}
            onPress={() => setProgramme("affiliate")}
          />
        </View>

        {programme === "invite" ? (
          <>
            <Animated.View entering={FadeIn.duration(500)} style={s.heroFrame}>
              <LinearGradient
                colors={
                  isDark
                    ? ["#031A1E", "#071321", "#170E2A"]
                    : ["#063B39", "#092536", "#211440"]
                }
                style={s.cinematicHero}
                start={{ x: 0.05, y: 0 }}
                end={{ x: 0.95, y: 1 }}
              >
                <CinematicBackdrop />

                <View style={s.heroTopline}>
                  <View style={s.liveBadge}>
                    <View style={s.liveDot} />
                    <Text style={s.liveBadgeText}>INVITE JOURNEY</Text>
                  </View>
                  <View style={s.earnedPill}>
                    <Counter
                      value={stats.earnedInr}
                      format={formatInr}
                      style={s.earnedPillValue}
                    />
                    <Text style={s.earnedPillLabel}>earned</Text>
                  </View>
                </View>

                <Text style={s.heroTitle}>Grow your circle.</Text>
                <Text style={s.heroTitleAccent}>Unlock rewards together.</Text>
                <Text style={s.heroSub}>{settings.heroSubtitle}</Text>

                {nextMile ? (
                  <View style={s.journeyCard}>
                    <View style={s.journeyHead}>
                      <View style={s.journeyIcon}>
                        <Sparkles size={17} color="#99F6E4" strokeWidth={2} />
                      </View>
                      <View style={s.journeyCopy}>
                        <Text style={s.journeyEyebrow}>NEXT UNLOCK</Text>
                        <Text style={s.journeyTitle} numberOfLines={1}>
                          {nextMile.title}
                        </Text>
                      </View>
                      <View style={s.journeyCount}>
                        <Text style={s.journeyCountStrong}>{milestoneDone}</Text>
                        <Text style={s.journeyCountSoft}>/{milestoneTotal}</Text>
                      </View>
                    </View>

                    {milestoneTotal <= 8 ? (
                      <Segments
                        total={milestoneTotal}
                        done={milestoneDone}
                        color="#5EEAD4"
                        trackColor="rgba(255,255,255,0.14)"
                        height={9}
                        gap={6}
                      />
                    ) : (
                      <Meter
                        pct={Math.round((milestoneDone / milestoneTotal) * 100)}
                        color="#5EEAD4"
                        trackColor="rgba(255,255,255,0.14)"
                        height={9}
                      />
                    )}

                    <View style={s.journeyFoot}>
                      <View style={s.rewardLine}>
                        <Gift size={14} color="#C4B5FD" strokeWidth={1.8} />
                        <Text style={s.journeyReward} numberOfLines={1}>
                          {nextMile.rewardLabel}
                        </Text>
                      </View>
                      <Text style={s.journeyRemaining}>
                        {milestoneLeft}{" "}
                        {milestoneLeft === 1 ? "activation" : "activations"} to go
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={s.journeyCard}>
                    <View style={s.allUnlockedIcon}>
                      <Trophy size={22} color="#FDE68A" strokeWidth={2} />
                    </View>
                    <Text style={s.allUnlockedTitle}>
                      Every milestone unlocked
                    </Text>
                    <Text style={s.allUnlockedCopy}>
                      Keep inviting to climb the leaderboard and grow your impact.
                    </Text>
                  </View>
                )}

                {stats.pendingInr > 0 ? (
                  <View style={s.pendingPill}>
                    <Clock size={14} color="#FDE68A" strokeWidth={2} />
                    <Text style={s.pendingPillText}>
                      {formatInr(stats.pendingInr)} awaiting approval
                    </Text>
                  </View>
                ) : null}
              </LinearGradient>
            </Animated.View>

            <Animated.View
              entering={FadeInDown.delay(120).duration(480)}
              style={s.shareStage}
            >
              <View style={s.shareStageHead}>
                <View style={s.shareStageTitleWrap}>
                  <Text style={s.shareStageEyebrow}>YOUR INVITE PASS</Text>
                  <Text style={s.shareStageTitle}>Send it. Track it. Earn.</Text>
                </View>
                <View style={s.passMark}>
                  <Ticket size={20} color={colors.events} strokeWidth={2} />
                </View>
              </View>

              <Touchable
                style={s.linkTicket}
                onPress={() => void copyLink()}
                haptics={null}
                accessibilityLabel={
                  copied ? "Invite link copied" : "Copy invite link"
                }
              >
                <View style={s.linkTicketIcon}>
                  <Link2 size={17} color={colors.events} strokeWidth={2} />
                </View>
                <View style={s.linkTicketCopy}>
                  <Text style={s.linkUrl} numberOfLines={1}>
                    {d.shareUrl}
                  </Text>
                  <Text style={s.linkCode}>
                    CODE <Text style={s.linkCodeStrong}>{d.code}</Text>
                  </Text>
                </View>
                <View style={[s.copyBtn, copied && s.copyBtnDone]}>
                  {copied ? (
                    <Check size={18} color={colors.white} strokeWidth={2.4} />
                  ) : (
                    <Copy size={18} color={colors.white} strokeWidth={2} />
                  )}
                </View>
              </Touchable>

              <SharePrimary onPress={() => void shareNative()} />

              <View style={s.quickShareHead}>
                <View style={s.quickShareRule} />
                <Text style={s.quickShareLabel}>QUICK SHARE</Text>
                <View style={s.quickShareRule} />
              </View>

              <View style={s.shareRow}>
                <ShareBtn
                  icon="logo-whatsapp"
                  label="WhatsApp"
                  tone={colors.green}
                  onPress={shareWhatsApp}
                />
                <ShareBtn
                  icon="mail-outline"
                  label="Email"
                  tone={colors.blue}
                  onPress={shareEmail}
                />
                <ShareBtn
                  icon="logo-linkedin"
                  label="LinkedIn"
                  tone={colors.learn}
                  onPress={shareLinkedIn}
                />
                <ShareBtn
                  glyph={shareIconFor("people")}
                  label="More"
                  tone={colors.events}
                  onPress={() => void shareNative()}
                />
              </View>

              <View style={s.rewardStory}>
                <RewardStep
                  icon="person-add-outline"
                  value={formatInr(settings.perSignupInr)}
                  label="on signup"
                />
                <View style={s.rewardStoryLine} />
                <RewardStep
                  icon="flash-outline"
                  value={formatInr(settings.perActivatedInr)}
                  label="on activation"
                />
                <View style={s.rewardStoryLine} />
                <RewardStep
                  icon="diamond-outline"
                  value={settings.inviteeBonusLabel}
                  label="for them"
                />
              </View>
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(220).duration(460)}>
              <View style={s.contentHead}>
                <View>
                  <Text style={s.contentEyebrow}>YOUR IMPACT</Text>
                  <Text style={s.contentTitle}>Momentum at a glance</Text>
                </View>
                <View style={s.liveStatus}>
                  <View style={s.liveStatusDot} />
                  <Text style={s.liveStatusText}>LIVE</Text>
                </View>
              </View>

              <View style={s.impactStrip}>
                <ImpactMetric
                  icon="paper-plane-outline"
                  label="Invited"
                  count={stats.invited}
                />
                <View style={s.impactDivider} />
                <ImpactMetric
                  icon="person-add-outline"
                  label="Joined"
                  count={stats.signedUp}
                />
                <View style={s.impactDivider} />
                <ImpactMetric
                  icon="flash-outline"
                  label="Active"
                  count={stats.activated}
                />
                <View style={s.impactDivider} />
                <ImpactMetric
                  icon="trophy-outline"
                  label="Rank"
                  value={stats.rank != null ? `#${stats.rank}` : "—"}
                  accent
                />
              </View>
            </Animated.View>

            {stats.pendingInr > 0 ? (
              <View style={s.activityNote}>
                <ShieldCheck size={16} color={colors.gold} strokeWidth={2} />
                <Text style={s.activityNoteText}>
                  {formatInr(stats.pendingInr)} is being verified and will move to
                  earnings once approved.
                </Text>
              </View>
            ) : stats.rank != null ? (
              <View style={s.activityNote}>
                <TrendingUp size={16} color={colors.events} strokeWidth={2} />
                <Text style={s.activityNoteText}>
                  You&apos;re #{stats.rank} with {stats.activated} activated
                  businesses. Keep the momentum going.
                </Text>
              </View>
            ) : null}

            <View style={s.detailHead}>
              <Text style={s.contentEyebrow}>EXPLORE</Text>
              <Text style={s.detailTitle}>Your invite activity</Text>
            </View>

            <View style={s.modeSwitcher}>
              {INVITE_TABS.map((item) => {
                const active = tab === item.id;
                return (
                  <Touchable
                    key={item.id}
                    onPress={() => setTab(item.id)}
                    haptics="selection"
                    selected={active}
                    accessibilityRole="tab"
                    style={[s.modeTab, active && s.modeTabOn]}
                  >
                    <AppIcon
                      name={item.icon}
                      size={17}
                      color={active ? colors.events : colors.muted3}
                      strokeWidth={2}
                    />
                    <Text
                      style={[s.modeTabText, active && s.modeTabTextOn]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </Touchable>
                );
              })}
            </View>

            {tab === "milestones" ? (
              <View style={s.section}>
                {d.milestones.map((milestone, index) => {
                  const done = stats.activated >= milestone.requiredActivated;
                  const completed = Math.min(
                    stats.activated,
                    milestone.requiredActivated,
                  );
                  const progress = Math.min(
                    100,
                    Math.round(
                      (stats.activated / milestone.requiredActivated) * 100,
                    ),
                  );
                  return (
                    <Animated.View
                      key={milestone.id}
                      entering={FadeInDown.delay(index * 70).duration(320)}
                      style={[s.mileCard, done && s.mileCardDone]}
                    >
                      <View style={s.mileHead}>
                        <View
                          style={[
                            s.mileIcon,
                            done ? s.mileIconDone : s.mileIconNext,
                          ]}
                        >
                          {done ? (
                            <Check size={17} color={colors.green} strokeWidth={2.4} />
                          ) : (
                            <Flag size={17} color={colors.events} strokeWidth={2} />
                          )}
                        </View>
                        <View style={s.mileCopy}>
                          <Text style={s.mileTitle}>{milestone.title}</Text>
                          <Text style={s.mileReward}>{milestone.rewardLabel}</Text>
                        </View>
                        <View style={s.mileCountPill}>
                          <Text
                            style={[s.mileCount, done && { color: colors.green }]}
                          >
                            {completed}/{milestone.requiredActivated}
                          </Text>
                        </View>
                      </View>
                      {milestone.requiredActivated <= 8 ? (
                        <Segments
                          total={milestone.requiredActivated}
                          done={completed}
                          color={done ? colors.green : colors.events}
                          trackColor={colors.card2}
                          height={7}
                        />
                      ) : (
                        <Meter
                          pct={progress}
                          color={done ? colors.green : colors.events}
                          trackColor={colors.card2}
                          height={7}
                        />
                      )}
                      {milestone.giftLabel ? (
                        <View style={s.mileGiftRow}>
                          <Gift size={13} color={colors.muted3} strokeWidth={1.8} />
                          <Text style={s.mileGift}>{milestone.giftLabel}</Text>
                        </View>
                      ) : null}
                    </Animated.View>
                  );
                })}
              </View>
            ) : null}

            {tab === "invites" ? (
              <View style={s.section}>
                {d.invites.length === 0 ? (
                  <EmptyState
                    icon="paper-plane-outline"
                    title="No invites yet"
                    copy="Share your pass and new signups will appear here in real time."
                  />
                ) : (
                  d.invites.map((invite, index) => (
                    <Animated.View
                      key={invite.id}
                      entering={FadeInDown.delay(index * 35).duration(260)}
                      style={s.inviteRow}
                    >
                      <View style={s.inviteAvatar}>
                        <User size={17} color={colors.muted} strokeWidth={2} />
                      </View>
                      <View style={s.rowCopy}>
                        <Text style={s.inviteName} numberOfLines={1}>
                          {invite.inviteeName ||
                            invite.inviteeEmail ||
                            "Invite pending"}
                        </Text>
                        <Text style={s.inviteMeta}>
                          {invite.rewardInr > 0
                            ? `${formatInr(invite.rewardInr)} reward`
                            : "Waiting for the next step"}
                        </Text>
                      </View>
                      <StatusPill status={invite.status} />
                    </Animated.View>
                  ))
                )}
              </View>
            ) : null}

            {tab === "rewards" ? (
              <View style={s.section}>
                <View style={s.earnSummary}>
                  <View style={s.earnSummaryMain}>
                    <Text style={s.earnSummaryLabel}>INVITE REWARDS EARNED</Text>
                    <Counter
                      value={stats.earnedInr}
                      format={formatInr}
                      style={s.earnSummaryValue}
                    />
                  </View>
                  <View style={s.earnSummarySide}>
                    <Text style={s.earnSummarySideValue}>
                      {formatInr(stats.pendingInr)}
                    </Text>
                    <Text style={s.earnSummarySideLabel}>awaiting approval</Text>
                  </View>
                </View>

                <Text style={s.ledgerNote}>
                  Invite rewards are a separate pot from affiliate commission —
                  they are settled with your rewards, not through a payout
                  request.
                </Text>

                {stats.gifts.length > 0 ? (
                  <View style={s.giftWrap}>
                    {stats.gifts.map((gift) => (
                      <View key={gift} style={s.giftChip}>
                        <Gift size={13} color={colors.events} strokeWidth={1.8} />
                        <Text style={s.giftChipText}>{gift}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {d.earnings.length === 0 ? (
                  <EmptyState
                    icon="wallet-outline"
                    title="Your reward wallet is ready"
                    copy="Cash and gift line items appear here as your invites join and activate."
                  />
                ) : (
                  d.earnings.map((earning, index) => (
                    <Animated.View
                      key={earning.id}
                      entering={FadeInDown.delay(index * 35).duration(260)}
                      style={s.earnRow}
                    >
                      <View style={s.earnIcon}>
                        <AppIcon
                          name={
                            earning.amountInr > 0 ? "cash-outline" : "gift-outline"
                          }
                          size={18}
                          color={colors.events}
                          strokeWidth={2}
                        />
                      </View>
                      <View style={s.rowCopy}>
                        <Text style={s.inviteName} numberOfLines={1}>
                          {earning.description || earning.kind}
                        </Text>
                        <Text style={s.inviteMeta}>
                          {EARN_STATUS[earning.status]}
                          {earning.giftLabel ? ` · ${earning.giftLabel}` : ""}
                        </Text>
                      </View>
                      <Text
                        style={[
                          s.earnAmount,
                          earning.status === "cancelled" && {
                            color: colors.muted,
                          },
                        ]}
                      >
                        {formatInr(earning.amountInr)}
                      </Text>
                    </Animated.View>
                  ))
                )}
              </View>
            ) : null}

            {tab === "board" ? (
              <View style={s.section}>
                {d.leaderboard.length === 0 ? (
                  <EmptyState
                    icon="podium-outline"
                    title="The leaderboard is warming up"
                    copy="Be among the first to activate a business and set the pace."
                  />
                ) : (
                  <>
                    {d.leaderboard.length >= 3 ? (
                      <View style={s.invitePodium}>
                        {[d.leaderboard[1], d.leaderboard[0], d.leaderboard[2]].map(
                          (row, index) => {
                            if (!row) {
                              return <View key={index} style={s.podiumSpacer} />;
                            }
                            const first = row.rank === 1;
                            return (
                              <Animated.View
                                key={row.userId}
                                entering={FadeInDown.delay(index * 80).duration(360)}
                                style={[
                                  s.invitePodiumCol,
                                  first && s.invitePodiumTall,
                                  row.isYou && s.boardYou,
                                ]}
                              >
                                <View
                                  style={[
                                    s.inviteMedal,
                                    row.rank === 1 && {
                                      backgroundColor: colors.gold,
                                    },
                                    row.rank === 2 && {
                                      backgroundColor: colors.muted3,
                                    },
                                    row.rank === 3 && {
                                      backgroundColor: colors.market,
                                    },
                                  ]}
                                >
                                  <Text style={s.inviteMedalText}>{row.rank}</Text>
                                </View>
                                <Text style={s.boardName} numberOfLines={1}>
                                  {row.isYou ? "You" : row.name}
                                </Text>
                                <Text style={s.boardMeta}>
                                  {row.activated} active
                                </Text>
                                <Text style={s.podiumEarn}>
                                  {formatInr(row.earnedInr)}
                                </Text>
                              </Animated.View>
                            );
                          },
                        )}
                      </View>
                    ) : null}

                    {d.leaderboard.map((row) => (
                      <View
                        key={row.userId}
                        style={[s.boardRow, row.isYou && s.boardYou]}
                      >
                        <View style={s.boardRank}>
                          <Text style={s.boardRankText}>#{row.rank}</Text>
                        </View>
                        <View style={s.rowCopy}>
                          <Text style={s.boardName} numberOfLines={1}>
                            {row.isYou ? "You" : row.name}
                          </Text>
                          <Text style={s.boardMeta}>
                            {row.signedUp} joined · {row.activated} active
                          </Text>
                        </View>
                        <View style={s.boardEarnWrap}>
                          <Text style={s.earnAmount}>
                            {formatInr(row.earnedInr)}
                          </Text>
                          <Text style={s.boardMeta}>earned</Text>
                        </View>
                      </View>
                    ))}
                  </>
                )}
              </View>
            ) : null}

            <Touchable
              style={s.reputationLink}
              onPress={() => router.push("/leaderboard" as never)}
              haptics="selection"
            >
              <View style={s.reputationIcon}>
                <Trophy size={18} color={colors.gold} strokeWidth={2} />
              </View>
              <View style={s.rowCopy}>
                <Text style={s.reputationLinkText}>Business reputation</Text>
                <Text style={s.reputationLinkSub}>
                  See your standing across Uniklife
                </Text>
              </View>
              <ChevronRight size={18} color={colors.muted3} strokeWidth={2.2} />
            </Touchable>
          </>
        ) : (
          <>
            {/* ------------------------------------------- affiliate half -- */}
            <Animated.View entering={FadeIn.duration(400)} style={s.affHeroFrame}>
              <LinearGradient
                colors={[alpha(colors.blue, 0.16), alpha(colors.ai, 0.1)]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.affHero}
              >
                <View style={s.affHeroTop}>
                  <View style={s.affHeroMark}>
                    <AppIcon
                      name="briefcase-outline"
                      size={20}
                      color={colors.blue}
                      strokeWidth={2}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.affEyebrow}>PARTNER PROGRAMME</Text>
                    <Text style={s.affHeroTitle}>
                      {partner
                        ? partner.status === "active"
                          ? "Your partner portal"
                          : partner.status === "pending"
                            ? "Application under review"
                            : partner.status === "suspended"
                              ? "Account suspended"
                              : "Application closed"
                        : "Earn on what you already recommend"}
                    </Text>
                  </View>
                </View>

                {partner ? (
                  <>
                    {partner.status === "active" ? (
                      <>
                        <Touchable
                          style={s.affCodeRow}
                          haptics={null}
                          accessibilityLabel="Copy your partner code"
                          onPress={() =>
                            void copyText(
                              partnerCode,
                              "Partner code copied",
                              "Paste it wherever a buyer is asked for a referral.",
                            )
                          }
                        >
                          <Text style={s.affCodeLabel}>PARTNER CODE</Text>
                          <Text style={s.affCodeValue}>{partnerCode}</Text>
                          <Copy size={16} color={colors.blue} strokeWidth={2} />
                        </Touchable>

                        <View style={s.affBalanceRow}>
                          <AffBalance
                            label="Available"
                            value={balances?.availableInr ?? 0}
                            accent
                          />
                          <View style={s.affBalanceDivider} />
                          <AffBalance
                            label="Clearing"
                            value={balances?.pendingInr ?? 0}
                          />
                          <View style={s.affBalanceDivider} />
                          <AffBalance
                            label="Paid out"
                            value={balances?.paidInr ?? 0}
                          />
                        </View>
                      </>
                    ) : (
                      <Text style={s.affHeroCopy}>
                        {partner.statusNote ||
                          (partner.status === "pending"
                            ? "Every partner is approved by hand. We will let you know as soon as yours is — your offers and links open up then."
                            : "Contact support if you think this is a mistake.")}
                      </Text>
                    )}
                  </>
                ) : (
                  <>
                    <Text style={s.affHeroCopy}>
                      Commission on real sales — memberships, courses, events and
                      cohort programmes. You join once, then activate the offers
                      you actually want to talk about. Nothing to pay, ever.
                    </Text>
                    <Touchable
                      style={s.affJoinBtn}
                      onPress={() => void handleJoin()}
                      disabled={joining}
                      haptics="medium"
                      accessibilityLabel="Join the affiliate programme"
                    >
                      <Text style={s.affJoinText}>
                        {joining ? "Sending…" : "Join the partner programme"}
                      </Text>
                      <ArrowRight size={17} color={colors.white} strokeWidth={2.2} />
                    </Touchable>
                  </>
                )}
              </LinearGradient>
            </Animated.View>

            {aff?.error ? (
              <View style={s.activityNote}>
                <AppIcon
                  name="alert-circle-outline"
                  size={16}
                  color={colors.danger}
                  strokeWidth={2}
                />
                <Text style={s.activityNoteText}>
                  Could not load the programme — {aff.error}. Pull down to try
                  again.
                </Text>
              </View>
            ) : null}

            {partner ? (
              <View style={s.modeSwitcher}>
                {AFFILIATE_TABS.map((item) => {
                  const active = affTab === item.id;
                  return (
                    <Touchable
                      key={item.id}
                      onPress={() => setAffTab(item.id)}
                      haptics="selection"
                      selected={active}
                      accessibilityRole="tab"
                      style={[s.modeTab, active && s.modeTabOn]}
                    >
                      <AppIcon
                        name={item.icon}
                        size={17}
                        color={active ? colors.blue : colors.muted3}
                        strokeWidth={2}
                      />
                      <Text
                        style={[s.modeTabText, active && s.modeTabTextOn]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </Touchable>
                  );
                })}
              </View>
            ) : (
              <View style={s.detailHead}>
                <Text style={s.affSectionEyebrow}>WHAT YOU COULD PROMOTE</Text>
                <Text style={s.detailTitle}>The current catalogue</Text>
              </View>
            )}

            {(!partner || affTab === "offers") ? (
              <View style={s.section}>
                <View style={s.pillarRow}>
                  {OFFER_KINDS.map((k) => {
                    const active = offerKind === k.id;
                    return (
                      <Touchable
                        key={k.id}
                        onPress={() => {
                          haptic("selection");
                          setOfferKind(k.id);
                        }}
                        style={[s.pillarChip, active && s.offerChipOn]}
                      >
                        <Text
                          style={[s.pillarChipText, active && s.offerChipTextOn]}
                        >
                          {k.label}
                        </Text>
                      </Touchable>
                    );
                  })}
                </View>

                {affLoading && offers.length === 0 ? (
                  <ActivityIndicator color={colors.blue} style={{ marginTop: 24 }} />
                ) : visibleOffers.length === 0 ? (
                  <EmptyState
                    icon="cube-outline"
                    title="Nothing to promote here yet"
                    copy="Offers appear as soon as the team publishes one in this category."
                  />
                ) : (
                  visibleOffers.map((offer, index) => (
                    <OfferCard
                      key={offer.id}
                      offer={offer}
                      index={index}
                      code={partnerCode}
                      joined={!!partner}
                      partnerActive={partner?.status === "active"}
                      onAction={() => onOfferAction(offer)}
                      onCopyLink={() =>
                        void copyText(
                          offerLink(offer, partnerCode),
                          "Link copied",
                          "Anyone who buys through it inside the cookie window is yours.",
                        )
                      }
                      onCopyPayLink={() =>
                        void copyText(
                          offerPaymentLink(offer, partnerCode),
                          "Payment link copied",
                          "This takes a buyer straight to paying, with your code attached.",
                        )
                      }
                      onWhatsApp={() =>
                        void Linking.openURL(
                          shareCopy(offer, partnerCode).whatsapp,
                        )
                      }
                    />
                  ))
                )}
              </View>
            ) : null}

            {partner && affTab === "ledger" ? (
              <View style={s.section}>
                <View style={s.affLedgerStrip}>
                  <AffTile
                    label="Approved"
                    value={balances?.approvedInr ?? 0}
                    tone="accent"
                  />
                  <View style={s.impactDivider} />
                  <AffTile label="Clearing" value={balances?.pendingInr ?? 0} />
                  <View style={s.impactDivider} />
                  <AffTile label="Reversed" value={balances?.reversedInr ?? 0} />
                </View>

                {(balances?.pendingInr ?? 0) > 0 ? (
                  <Text style={s.ledgerNote}>
                    A credit is not spendable the moment it appears — it is held
                    until the refund window on that sale closes. That is why you
                    can hold {formatInr(balances?.pendingInr ?? 0)} in clearing
                    and still see {formatInr(balances?.availableInr ?? 0)}{" "}
                    available.
                  </Text>
                ) : null}

                {(aff?.conversions.length ?? 0) === 0 ? (
                  <EmptyState
                    icon="receipt-outline"
                    title="No commission yet"
                    copy="A sale is credited here once the payment succeeds and it is matched to your code."
                  />
                ) : (
                  aff!.conversions.map((c, index) => (
                    <Animated.View
                      key={c.id}
                      entering={FadeInDown.delay(Math.min(index, 8) * 30).duration(240)}
                      style={s.inviteRow}
                    >
                      <View
                        style={[
                          s.inviteAvatar,
                          { backgroundColor: alpha(colors.blue, 0.12) },
                        ]}
                      >
                        <AppIcon
                          name="cart-outline"
                          size={17}
                          color={colors.blue}
                          strokeWidth={2}
                        />
                      </View>
                      <View style={s.rowCopy}>
                        <Text style={s.inviteName} numberOfLines={1}>
                          {c.offerTitle || "Sale"}
                        </Text>
                        <Text style={s.inviteMeta}>
                          {formatInr(c.saleInr)} sale ·{" "}
                          {c.rateKind === "percent"
                            ? `${c.rateValue}%`
                            : formatInr(c.rateValue)}
                          {c.status === "pending" && c.matureAt
                            ? ` · clears on ${dayLabel(c.matureAt)}`
                            : c.createdAt
                              ? ` · ${dayLabel(c.createdAt)}`
                              : ""}
                        </Text>
                      </View>
                      <View style={s.convAmountWrap}>
                        <Text
                          style={[
                            s.earnAmount,
                            { color: colors.blue },
                            c.status === "reversed" && {
                              color: colors.muted3,
                              textDecorationLine: "line-through",
                            },
                          ]}
                        >
                          {formatInr(c.commissionInr)}
                        </Text>
                        <ConversionPill status={c.status} />
                      </View>
                    </Animated.View>
                  ))
                )}
              </View>
            ) : null}

            {partner && affTab === "payouts" ? (
              <View style={s.section}>
                <View style={s.affPayoutCard}>
                  <Text style={s.affPayoutLabel}>AVAILABLE TO WITHDRAW</Text>
                  <Counter
                    value={balances?.availableInr ?? 0}
                    format={formatInr}
                    style={s.affPayoutValue}
                  />
                  <Text style={s.affPayoutSub}>
                    Minimum {formatInr(MIN_PAYOUT_INR)}
                    {(balances?.lockedInr ?? 0) > 0
                      ? ` · ${formatInr(balances?.lockedInr ?? 0)} already requested`
                      : ""}
                  </Text>
                </View>

                <View style={s.payoutDestCard}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.payoutDestLabel}>
                      {partner.payoutMethod === "upi" ? "UPI" : "BANK ACCOUNT"}
                    </Text>
                    <Text style={s.payoutDestVal} numberOfLines={1}>
                      {payoutAddress || "Not set"}
                    </Text>
                    <Text style={s.payoutDestMeta}>
                      PAN {partner.pan || "not given — TDS is deducted at 20%"}
                      {partner.gstin ? ` · GSTIN ${partner.gstin}` : ""}
                    </Text>
                  </View>
                  <Touchable
                    style={s.payoutDestBtn}
                    onPress={() => setPayoutModalOpen(true)}
                    haptics="selection"
                  >
                    <Text style={s.payoutDestBtnText}>
                      {payoutAddress ? "Edit" : "Add"}
                    </Text>
                  </Touchable>
                </View>

                <Touchable
                  style={s.withdrawTriggerBtn}
                  haptics="medium"
                  accessibilityLabel="Request a payout"
                  onPress={() => {
                    if (!payoutAddress) {
                      toastInfo(
                        "Add your payout details",
                        "We need somewhere to send the money before you can request it.",
                      );
                      setPayoutModalOpen(true);
                      return;
                    }
                    const available = balances?.availableInr ?? 0;
                    if (available < MIN_PAYOUT_INR) {
                      toastInfo(
                        `Minimum ${formatInr(MIN_PAYOUT_INR)}`,
                        `You have ${formatInr(available)} available right now.`,
                      );
                      return;
                    }
                    setWithdrawAmount(String(Math.floor(available)));
                    setWithdrawModalOpen(true);
                  }}
                >
                  <Text style={s.withdrawTriggerText}>Request a payout</Text>
                </Touchable>

                {(aff?.payouts.length ?? 0) === 0 ? (
                  <EmptyState
                    icon="wallet-outline"
                    title="No payouts yet"
                    copy="Once you request one it appears here with its reference, the TDS deducted and what was actually paid."
                  />
                ) : (
                  aff!.payouts.map((p) => (
                    <View key={p.id} style={s.payoutHistCard}>
                      <View style={s.payoutHistHead}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={s.inviteName}>{formatInr(p.amountInr)}</Text>
                          <Text style={s.inviteMeta}>
                            {p.channel.toUpperCase()} ·{" "}
                            {dayLabel(p.requestedAt) || "Requested"}
                            {p.reference ? ` · ${p.reference}` : ""}
                          </Text>
                        </View>
                        <PayoutPill status={p.status} />
                      </View>
                      {p.status === "paid" ? (
                        <View style={s.payoutBreakdown}>
                          <Text style={s.payoutBreakdownText}>
                            TDS {formatInr(p.tdsInr)}
                            {p.tdsRatePct > 0 ? ` (${p.tdsRatePct}%)` : ""}
                          </Text>
                          <Text style={s.payoutBreakdownStrong}>
                            Net paid {formatInr(p.netPaidInr ?? 0)}
                          </Text>
                        </View>
                      ) : p.status === "rejected" && p.rejectReason ? (
                        <Text style={s.payoutReject}>{p.rejectReason}</Text>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </>
        )}
      </Animated.ScrollView>

      {/* Apply to an offer — only shown for offers that need a human decision. */}
      <Modal
        visible={!!applyOffer}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setApplyOffer(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            <Text style={s.modalSheetTitle}>
              Apply for {applyOffer?.title ?? ""}
            </Text>
            <Text style={s.modalSheetSub}>
              {applyOffer?.eligibilityNote ||
                "Tell us who you would put this in front of. A sentence is enough — it is what the reviewer reads."}
            </Text>
            <TextInput
              style={[s.modalInput, s.modalInputTall]}
              placeholder="How will you promote this?"
              placeholderTextColor={colors.muted3}
              value={pitch}
              onChangeText={setPitch}
              multiline
            />
            <View style={s.modalBtnRow}>
              <Touchable
                style={s.modalCancelBtn}
                onPress={() => setApplyOffer(null)}
                disabled={applying}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </Touchable>
              <Touchable
                style={s.modalSubmitBtn}
                disabled={applying}
                onPress={() => {
                  if (applyOffer) void submitApplication(applyOffer, pitch);
                }}
              >
                <Text style={s.modalSubmitText}>
                  {applying ? "Sending…" : "Send application"}
                </Text>
              </Touchable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Payout details. These are the only columns a partner may write. */}
      <Modal
        visible={payoutModalOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setPayoutModalOpen(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            <Text style={s.modalSheetTitle}>Where should we send it?</Text>
            <Text style={s.modalSheetSub}>
              Commission is paid to this destination. PAN is not optional in
              practice: without it, tax is deducted at 20% instead of 2%.
            </Text>

            <View style={s.modalMethodSwitch}>
              <Touchable
                style={[
                  s.modalMethodBtn,
                  payoutMethod === "upi" && s.modalMethodBtnOn,
                ]}
                onPress={() => setPayoutMethod("upi")}
              >
                <Text
                  style={[
                    s.modalMethodText,
                    payoutMethod === "upi" && s.modalMethodTextOn,
                  ]}
                >
                  UPI
                </Text>
              </Touchable>
              <Touchable
                style={[
                  s.modalMethodBtn,
                  payoutMethod === "bank" && s.modalMethodBtnOn,
                ]}
                onPress={() => setPayoutMethod("bank")}
              >
                <Text
                  style={[
                    s.modalMethodText,
                    payoutMethod === "bank" && s.modalMethodTextOn,
                  ]}
                >
                  Bank transfer
                </Text>
              </Touchable>
            </View>

            <ScrollView
              style={s.modalScroll}
              contentContainerStyle={{ gap: 10 }}
              keyboardShouldPersistTaps="handled"
            >
              {payoutMethod === "upi" ? (
                <TextInput
                  style={s.modalInput}
                  placeholder="UPI ID — name@bank"
                  placeholderTextColor={colors.muted3}
                  value={upiInput}
                  onChangeText={setUpiInput}
                  autoCapitalize="none"
                />
              ) : (
                <>
                  <TextInput
                    style={s.modalInput}
                    placeholder="Account holder name"
                    placeholderTextColor={colors.muted3}
                    value={beneficiaryInput}
                    onChangeText={setBeneficiaryInput}
                  />
                  <TextInput
                    style={s.modalInput}
                    placeholder="Bank name"
                    placeholderTextColor={colors.muted3}
                    value={bankNameInput}
                    onChangeText={setBankNameInput}
                  />
                  <TextInput
                    style={s.modalInput}
                    placeholder="Account number"
                    placeholderTextColor={colors.muted3}
                    value={bankAccInput}
                    onChangeText={setBankAccInput}
                    keyboardType="number-pad"
                  />
                  <TextInput
                    style={s.modalInput}
                    placeholder="IFSC"
                    placeholderTextColor={colors.muted3}
                    value={bankIfscInput}
                    onChangeText={setBankIfscInput}
                    autoCapitalize="characters"
                  />
                </>
              )}
              <TextInput
                style={s.modalInput}
                placeholder="PAN"
                placeholderTextColor={colors.muted3}
                value={panInput}
                onChangeText={setPanInput}
                autoCapitalize="characters"
              />
              <TextInput
                style={s.modalInput}
                placeholder="GSTIN (only if you are registered)"
                placeholderTextColor={colors.muted3}
                value={gstinInput}
                onChangeText={setGstinInput}
                autoCapitalize="characters"
              />
            </ScrollView>

            <View style={s.modalBtnRow}>
              <Touchable
                style={s.modalCancelBtn}
                onPress={() => setPayoutModalOpen(false)}
                disabled={submitting}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </Touchable>
              <Touchable
                style={s.modalSubmitBtn}
                onPress={() => void handleSavePayout()}
                disabled={submitting}
              >
                <Text style={s.modalSubmitText}>
                  {submitting ? "Saving…" : "Save details"}
                </Text>
              </Touchable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Request a payout. The amount is a request; the ledger decides. */}
      <Modal
        visible={withdrawModalOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setWithdrawModalOpen(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            <Text style={s.modalSheetTitle}>Request a payout</Text>
            <Text style={s.modalSheetSub}>
              {formatInr(balances?.availableInr ?? 0)} available, minimum{" "}
              {formatInr(MIN_PAYOUT_INR)}. It goes to{" "}
              {partner?.payoutMethod === "upi" ? "your UPI ID" : "your bank account"}{" "}
              once staff settle it, with TDS deducted and shown on the receipt.
            </Text>

            <TextInput
              style={s.modalInput}
              placeholder="Amount in ₹"
              placeholderTextColor={colors.muted3}
              value={withdrawAmount}
              onChangeText={setWithdrawAmount}
              keyboardType="number-pad"
            />

            <View style={s.modalBtnRow}>
              <Touchable
                style={s.modalCancelBtn}
                onPress={() => setWithdrawModalOpen(false)}
                disabled={submitting}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </Touchable>
              <Touchable
                style={s.modalSubmitBtn}
                onPress={() => void handleRequestPayout()}
                disabled={submitting}
              >
                <Text style={s.modalSubmitText}>
                  {submitting ? "Sending…" : "Request payout"}
                </Text>
              </Touchable>
            </View>
          </View>
        </View>
      </Modal>

      <GlassHeader
        title={programme === "invite" ? "Invite & Earn" : "Affiliate partner"}
        scrollY={scrollY}
        actions={
          programme === "invite" ? (
            <GlassHeaderAction
              icon={shareIconFor("people")}
              onPress={() => void shareNative()}
              label="Share invite link"
            />
          ) : undefined
        }
      />
    </View>
  );
}

/* ---------------------------------------------------------------- pieces -- */

function ProgrammeTab({
  active,
  icon,
  title,
  sub,
  tone,
  onPress,
}: {
  active: boolean;
  icon: string;
  title: string;
  sub: string;
  tone: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable
      style={[
        s.programmeTab,
        active && { backgroundColor: colors.card, borderColor: alpha(tone, 0.45) },
      ]}
      onPress={onPress}
      haptics="selection"
      selected={active}
      accessibilityRole="tab"
      accessibilityLabel={`${title}. ${sub}`}
    >
      <View
        style={[s.programmeTabIcon, { backgroundColor: alpha(tone, active ? 0.16 : 0.08) }]}
      >
        <AppIcon
          name={icon}
          size={16}
          color={active ? tone : colors.muted3}
          strokeWidth={2}
        />
      </View>
      <Text
        style={[s.programmeTabTitle, active && { color: colors.text }]}
        numberOfLines={1}
      >
        {title}
      </Text>
      <Text style={s.programmeTabSub} numberOfLines={2}>
        {sub}
      </Text>
    </Touchable>
  );
}

function AffBalance({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.affBalance}>
      <Counter
        value={value}
        format={formatInr}
        style={[s.affBalanceValue, accent ? { color: colors.blue } : null]}
      />
      <Text style={s.affBalanceLabel}>{label}</Text>
    </View>
  );
}

function AffTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "accent";
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.impactMetric}>
      <Text
        style={[s.affTileValue, tone === "accent" ? { color: colors.blue } : null]}
      >
        {formatInr(value)}
      </Text>
      <Text style={s.impactLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/**
 * One offer, and where this partner stands on it.
 *
 * The action reads "Activate" when the offer approves on the spot and "Apply"
 * when a person has to decide — the difference between the two is the whole
 * point of `requires_application`, and hiding it behind one generic verb is how
 * a partner ends up waiting for an approval that was never going to come.
 */
function OfferCard({
  offer,
  index,
  code,
  joined,
  partnerActive,
  onAction,
  onCopyLink,
  onCopyPayLink,
  onWhatsApp,
}: {
  offer: OfferWithStanding;
  index: number;
  code: string;
  joined: boolean;
  partnerActive: boolean;
  onAction: () => void;
  onCopyLink: () => void;
  onCopyPayLink: () => void;
  onWhatsApp: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const enrollment = offer.enrollment;
  const earning = estimatedEarning(offer);

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * 50).duration(300)}
      style={s.offerCard}
    >
      <View style={s.campaignHead}>
        <View style={s.offerKindBadge}>
          <Text style={s.offerKindText}>{offer.kind.toUpperCase()}</Text>
        </View>
        {offer.badgeLabel ? (
          <View style={s.campaignHighlightBadge}>
            <Text style={s.campaignHighlightText}>{offer.badgeLabel}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        {offer.priceInr > 0 ? (
          <Text style={s.campaignPrice}>{formatInr(offer.priceInr)}</Text>
        ) : null}
      </View>

      <Text style={s.campaignTitle}>{offer.title}</Text>
      {offer.summary ? (
        <Text style={s.campaignDesc} numberOfLines={3}>
          {offer.summary}
        </Text>
      ) : null}

      <View style={s.commissionBox}>
        <View style={s.commissionBoxLeft}>
          <Text style={s.commissionBoxLabel}>YOUR COMMISSION</Text>
          <Text style={s.offerCommissionValue}>{commissionLabel(offer)}</Text>
        </View>
        {earning > 0 ? (
          <View style={s.offerEarnTag}>
            <Text style={s.offerEarnTagText}>≈ {formatInr(earning)}/sale</Text>
          </View>
        ) : null}
      </View>

      <Text style={s.offerMeta}>
        {offer.cookieDays}-day attribution window · credit clears{" "}
        {offer.holdDays === 0 ? "immediately" : `after ${offer.holdDays} days`}
      </Text>

      {offer.canPromote ? (
        <>
          <View style={s.campaignActions}>
            <Touchable style={s.waPitchBtn} onPress={onWhatsApp} haptics="medium">
              <AppIcon name="logo-whatsapp" size={16} color={colors.white} />
              <Text style={s.waPitchBtnText}>WhatsApp</Text>
            </Touchable>
            <Touchable
              style={s.copyPayBtn}
              onPress={onCopyPayLink}
              haptics="selection"
            >
              <AppIcon name="card-outline" size={16} color={colors.blue} />
              <Text style={s.copyPayBtnText}>Pay link</Text>
            </Touchable>
            <Touchable
              style={s.copyPageBtn}
              onPress={onCopyLink}
              haptics="selection"
              accessibilityLabel="Copy the tracked link"
            >
              <AppIcon name="link-outline" size={16} color={colors.muted} />
            </Touchable>
          </View>
          <Text style={s.offerLinkPreview} numberOfLines={1}>
            {offerLink(offer, code)}
          </Text>
        </>
      ) : enrollment?.status === "pending" ? (
        <View style={s.offerStanding}>
          <Clock size={14} color={colors.orange} strokeWidth={2} />
          <Text style={s.offerStandingText}>
            Application in review — we will open your link here once it is
            approved.
          </Text>
        </View>
      ) : enrollment?.status === "paused" ? (
        <View style={s.offerStanding}>
          <AppIcon name="pause-circle-outline" size={15} color={colors.muted} />
          <Text style={s.offerStandingText}>
            {enrollment.decisionNote || "Paused by the team for now."}
          </Text>
        </View>
      ) : enrollment?.status === "rejected" ? (
        <>
          <View style={s.offerStanding}>
            <XCircle size={14} color={colors.danger} strokeWidth={2} />
            <Text style={s.offerStandingText}>
              {enrollment.decisionNote || "Not approved for this offer."}
            </Text>
          </View>
          {partnerActive ? (
            <Touchable style={s.offerActionBtn} onPress={onAction} haptics="medium">
              <Text style={s.offerActionText}>Apply again</Text>
            </Touchable>
          ) : null}
        </>
      ) : partnerActive ? (
        <Touchable style={s.offerActionBtn} onPress={onAction} haptics="medium">
          <Text style={s.offerActionText}>
            {offer.requiresApplication ? "Apply" : "Activate"}
          </Text>
          <ArrowRight size={16} color={colors.white} strokeWidth={2.2} />
        </Touchable>
      ) : (
        <View style={s.offerStanding}>
          <AppIcon name="lock-closed-outline" size={14} color={colors.muted3} />
          <Text style={s.offerStandingText}>
            {joined
              ? "Opens up once your partner application is approved."
              : "Join the partner programme to promote this."}
          </Text>
        </View>
      )}
    </Animated.View>
  );
}

function ConversionPill({ status }: { status: AffiliateConversion["status"] }) {
  const { colors } = useTheme();
  const s = useStyles();
  const tone =
    status === "approved" || status === "paid"
      ? colors.green
      : status === "reversed"
        ? colors.danger
        : colors.orange;
  return (
    <View style={[s.miniPill, { backgroundColor: alpha(tone, 0.14) }]}>
      <Text style={[s.miniPillText, { color: tone }]}>
        {CONVERSION_LABEL[status]}
      </Text>
    </View>
  );
}

function PayoutPill({ status }: { status: AffiliatePayout["status"] }) {
  const { colors } = useTheme();
  const s = useStyles();
  const tone =
    status === "paid"
      ? colors.green
      : status === "rejected"
        ? colors.danger
        : colors.blue;
  return (
    <View style={[s.miniPill, { backgroundColor: alpha(tone, 0.14) }]}>
      <Text style={[s.miniPillText, { color: tone }]}>{PAYOUT_LABEL[status]}</Text>
    </View>
  );
}

function CinematicBackdrop() {
  const drift = useSharedValue(0);

  useEffect(() => {
    drift.value = withRepeat(
      withTiming(1, {
        duration: 4600,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true,
    );
    return () => cancelAnimation(drift);
  }, [drift]);

  const tealMotion = useAnimatedStyle(() => ({
    transform: [
      { translateX: drift.value * 22 },
      { translateY: drift.value * -12 },
      { scale: 1 + drift.value * 0.08 },
    ],
  }));

  const violetMotion = useAnimatedStyle(() => ({
    transform: [
      { translateX: drift.value * -18 },
      { translateY: drift.value * 16 },
      { scale: 1.08 - drift.value * 0.06 },
    ],
  }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.orb, styles.orbTeal, tealMotion]} />
      <Animated.View style={[styles.orb, styles.orbViolet, violetMotion]} />
      <LinearGradient
        colors={["rgba(255,255,255,0.09)", "rgba(255,255,255,0)"]}
        style={styles.heroLightSweep}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />
    </View>
  );
}

function SharePrimary({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  const shine = useSharedValue(0);

  useEffect(() => {
    shine.value = withRepeat(
      withTiming(1, {
        duration: 2400,
        easing: Easing.inOut(Easing.quad),
      }),
      -1,
      false,
    );
    return () => cancelAnimation(shine);
  }, [shine]);

  const shineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -120 + shine.value * 480 }],
  }));

  return (
    <Touchable
      style={s.sharePrimary}
      onPress={onPress}
      haptics="medium"
      accessibilityLabel="Share your Uniklife invite"
    >
      <LinearGradient
        colors={["#0F9F91", "#0F766E", "#4338CA"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        pointerEvents="none"
        style={[s.sharePrimaryShine, shineStyle]}
      >
        <LinearGradient
          colors={[
            "rgba(255,255,255,0)",
            "rgba(255,255,255,0.28)",
            "rgba(255,255,255,0)",
          ]}
          style={StyleSheet.absoluteFill}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
        />
      </Animated.View>
      <View style={s.sharePrimaryIcon}>
        <Send size={18} color={colors.white} strokeWidth={2} />
      </View>
      <Text style={s.sharePrimaryText}>Invite a business</Text>
      <ArrowRight size={19} color={colors.white} strokeWidth={2.2} />
    </Touchable>
  );
}

function ShareBtn({
  icon,
  glyph: Glyph,
  label,
  tone,
  onPress,
}: {
  icon?: string;
  glyph?: ComponentType<ReiconProps>;
  label: string;
  tone: string;
  onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Touchable
      style={s.shareBtn}
      onPress={onPress}
      haptics="selection"
      accessibilityLabel={`Share via ${label}`}
    >
      <View style={[s.shareGlyph, { backgroundColor: alpha(tone, 0.12) }]}>
        {Glyph ? (
          <Glyph size={20} color={tone} weight="Outline" />
        ) : icon ? (
          <AppIcon name={icon} size={20} color={tone} strokeWidth={2} />
        ) : null}
      </View>
      <Text style={s.shareBtnText} numberOfLines={1}>
        {label}
      </Text>
    </Touchable>
  );
}

function RewardStep({
  icon,
  value,
  label,
}: {
  icon: string;
  value: string;
  label: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.rewardStep}>
      <View style={s.rewardStepIcon}>
        <AppIcon name={icon} size={14} color={colors.events} strokeWidth={2} />
      </View>
      <Text style={s.rewardStepValue} numberOfLines={2}>
        {value}
      </Text>
      <Text style={s.rewardStepLabel}>{label}</Text>
    </View>
  );
}

function ImpactMetric({
  icon,
  label,
  count,
  value,
  accent,
}: {
  icon: string;
  label: string;
  count?: number;
  value?: string;
  accent?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const valueStyle = [s.impactValue, accent && { color: colors.events }];
  return (
    <View style={s.impactMetric}>
      <AppIcon
        name={icon}
        size={15}
        color={accent ? colors.events : colors.muted3}
        strokeWidth={2}
      />
      {count != null ? (
        <Counter value={count} style={valueStyle} />
      ) : (
        <Text style={valueStyle}>{value}</Text>
      )}
      <Text style={s.impactLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function StatusPill({ status }: { status: ReferralInvite["status"] }) {
  const { colors } = useTheme();
  const s = useStyles();
  const isGood = status === "activated" || status === "rewarded";
  const isBad = status === "rejected";

  return (
    <View
      style={[
        s.statusPill,
        isGood ? s.statusGood : isBad ? s.statusBad : s.statusWait,
      ]}
    >
      {isGood ? (
        <CheckCircle2 size={12} color={colors.green} strokeWidth={2.2} />
      ) : isBad ? (
        <XCircle size={12} color={colors.danger} strokeWidth={2.2} />
      ) : (
        <Clock size={12} color={colors.muted} strokeWidth={2.2} />
      )}
      <Text style={s.statusPillText}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}

function EmptyState({
  icon,
  title,
  copy,
}: {
  icon: string;
  title: string;
  copy: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.emptyBox}>
      <View style={s.emptyBoxIcon}>
        <AppIcon name={icon} size={22} color={colors.events} strokeWidth={2} />
      </View>
      <Text style={s.emptyBoxTitle}>{title}</Text>
      <Text style={s.emptyBoxCopy}>{copy}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  orb: {
    position: "absolute",
    borderRadius: 999,
  },
  orbTeal: {
    width: 210,
    height: 210,
    left: -92,
    top: -72,
    backgroundColor: "rgba(45,212,191,0.18)",
  },
  orbViolet: {
    width: 230,
    height: 230,
    right: -120,
    bottom: -74,
    backgroundColor: "rgba(139,92,246,0.2)",
  },
  heroLightSweep: {
    position: "absolute",
    width: "86%",
    height: 240,
    top: -145,
    right: -90,
    transform: [{ rotate: "-14deg" }],
  },
});

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.bg,
  },
  centered: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    padding: 28,
  },
  loadingMark: {
    width: 76,
    height: 76,
    borderRadius: 26,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  loadingTitle: {
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
    color: c.text,
  },
  loadingCopy: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.muted,
  },
  signInMark: {
    width: 76,
    height: 76,
    borderRadius: 26,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "900" as const,
    letterSpacing: -0.5,
    color: c.text,
    textAlign: "center" as const,
  },
  emptyCopy: {
    maxWidth: 300,
    fontSize: 14,
    lineHeight: 20,
    color: c.muted,
    textAlign: "center" as const,
  },
  primaryBtn: {
    marginTop: 10,
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 17,
    backgroundColor: c.blue,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  primaryBtnText: {
    color: c.white,
    fontSize: 14,
    fontWeight: "900" as const,
  },

  /* ---------------------------------------------- programme switch (top) -- */
  programmeSwitch: {
    marginHorizontal: 14,
    marginBottom: 14,
    flexDirection: "row" as const,
    gap: 8,
  },
  programmeTab: {
    flex: 1,
    minWidth: 0,
    padding: 12,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
    gap: 4,
  },
  programmeTabIcon: {
    width: 30,
    height: 30,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  programmeTabTitle: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "900" as const,
    letterSpacing: -0.3,
  },
  programmeTabSub: {
    color: c.muted3,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "600" as const,
  },

  heroFrame: {
    marginHorizontal: 12,
    borderRadius: 30,
    boxShadow: "0 16px 34px rgba(3,26,30,0.24)",
  },
  cinematicHero: {
    minHeight: 405,
    borderRadius: 30,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    paddingHorizontal: 20,
    paddingTop: 19,
    paddingBottom: 50,
  },
  heroTopline: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 12,
    marginBottom: 28,
  },
  liveBadge: {
    minHeight: 28,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.09)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#5EEAD4",
    boxShadow: "0 0 10px rgba(94,234,212,0.9)",
  },
  liveBadgeText: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  earnedPill: {
    alignItems: "flex-end" as const,
  },
  earnedPillValue: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
    fontVariant: ["tabular-nums"] as const,
  },
  earnedPillLabel: {
    marginTop: 1,
    color: "rgba(255,255,255,0.5)",
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "900" as const,
    letterSpacing: -1.15,
  },
  heroTitleAccent: {
    color: "#99F6E4",
    fontSize: 30,
    lineHeight: 41,
    fontWeight: "900" as const,
    letterSpacing: -1.15,
  },
  heroSub: {
    maxWidth: 330,
    marginTop: 11,
    color: "rgba(255,255,255,0.64)",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500" as const,
  },
  journeyCard: {
    marginTop: 24,
    padding: 14,
    gap: 12,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: "rgba(255,255,255,0.095)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  journeyHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  journeyIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(94,234,212,0.12)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  journeyCopy: {
    flex: 1,
    minWidth: 0,
  },
  journeyEyebrow: {
    color: "rgba(255,255,255,0.45)",
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.9,
  },
  journeyTitle: {
    marginTop: 2,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900" as const,
    letterSpacing: -0.2,
  },
  journeyCount: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
  },
  journeyCountStrong: {
    color: "#5EEAD4",
    fontSize: 18,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as const,
  },
  journeyCountSoft: {
    color: "rgba(255,255,255,0.44)",
    fontSize: 12,
    fontWeight: "800" as const,
  },
  journeyFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  rewardLine: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  journeyReward: {
    flex: 1,
    color: "rgba(255,255,255,0.78)",
    fontSize: 11,
    fontWeight: "700" as const,
  },
  journeyRemaining: {
    color: "#99F6E4",
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  allUnlockedIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: "rgba(253,230,138,0.12)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 2,
  },
  allUnlockedTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900" as const,
  },
  allUnlockedCopy: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 12,
    lineHeight: 17,
  },
  pendingPill: {
    alignSelf: "flex-start" as const,
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(253,230,138,0.1)",
  },
  pendingPillText: {
    color: "#FDE68A",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  shareStage: {
    marginHorizontal: 14,
    marginTop: -30,
    padding: 16,
    borderRadius: 26,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: "0 12px 28px rgba(15,23,42,0.14)",
  },
  shareStageHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 12,
    marginBottom: 14,
  },
  shareStageTitleWrap: {
    flex: 1,
  },
  shareStageEyebrow: {
    color: c.events,
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 1.05,
  },
  shareStageTitle: {
    marginTop: 4,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.55,
  },
  passMark: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: c.softMint,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  linkTicket: {
    minHeight: 64,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 9,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  linkTicketIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  linkTicketCopy: {
    flex: 1,
    minWidth: 0,
  },
  linkUrl: {
    color: c.text,
    fontSize: 12,
    fontWeight: "800" as const,
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
  },
  linkCode: {
    marginTop: 4,
    color: c.muted3,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.8,
  },
  linkCodeStrong: {
    color: c.events,
    letterSpacing: 0.25,
  },
  copyBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: c.events,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  copyBtnDone: {
    backgroundColor: c.green,
  },
  sharePrimary: {
    minHeight: 54,
    marginTop: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    boxShadow: "0 8px 20px rgba(15,118,110,0.28)",
  },
  sharePrimaryShine: {
    position: "absolute" as const,
    top: -20,
    bottom: -20,
    width: 100,
    transform: [{ rotate: "16deg" }],
  },
  sharePrimaryIcon: {
    width: 31,
    height: 31,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sharePrimaryText: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900" as const,
    letterSpacing: -0.2,
  },
  quickShareHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 9,
    marginTop: 17,
    marginBottom: 10,
  },
  quickShareRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.border,
  },
  quickShareLabel: {
    color: c.muted3,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 1,
  },
  shareRow: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    gap: 6,
  },
  shareBtn: {
    flex: 1,
    minWidth: 0,
    alignItems: "center" as const,
    gap: 6,
    paddingVertical: 4,
  },
  shareGlyph: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  shareBtnText: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  rewardStory: {
    marginTop: 17,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
  },
  rewardStep: {
    flex: 1,
    minWidth: 0,
    alignItems: "center" as const,
  },
  rewardStepIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: c.softMint,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 5,
  },
  rewardStepValue: {
    minHeight: 28,
    color: c.text,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900" as const,
    textAlign: "center" as const,
  },
  rewardStepLabel: {
    marginTop: 2,
    color: c.muted3,
    fontSize: 8.5,
    fontWeight: "700" as const,
    textAlign: "center" as const,
  },
  rewardStoryLine: {
    width: 18,
    height: StyleSheet.hairlineWidth,
    marginTop: 14,
    backgroundColor: c.borderStrong,
  },
  contentHead: {
    marginTop: 28,
    marginHorizontal: 16,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
  },
  contentEyebrow: {
    color: c.events,
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 1.05,
  },
  contentTitle: {
    marginTop: 4,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.45,
  },
  liveStatus: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: c.softMint,
  },
  liveStatusDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.green,
  },
  liveStatusText: {
    color: c.events,
    fontSize: 8,
    fontWeight: "900" as const,
    letterSpacing: 0.8,
  },
  impactStrip: {
    marginHorizontal: 14,
    marginTop: 12,
    minHeight: 104,
    paddingVertical: 15,
    paddingHorizontal: 8,
    borderRadius: 23,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  impactMetric: {
    flex: 1,
    minWidth: 0,
    alignItems: "center" as const,
    gap: 4,
  },
  impactValue: {
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
    fontVariant: ["tabular-nums"] as const,
  },
  impactLabel: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  impactDivider: {
    width: StyleSheet.hairlineWidth,
    height: 42,
    backgroundColor: c.border,
  },
  activityNote: {
    marginHorizontal: 16,
    marginTop: 11,
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 8,
  },
  activityNoteText: {
    flex: 1,
    color: c.muted,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  detailHead: {
    marginTop: 28,
    marginHorizontal: 16,
  },
  detailTitle: {
    marginTop: 4,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.45,
  },
  modeSwitcher: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 4,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    flexDirection: "row" as const,
    gap: 2,
  },
  modeTab: {
    flex: 1,
    minWidth: 0,
    minHeight: 55,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
  },
  modeTabOn: {
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: "0 3px 9px rgba(15,23,42,0.09)",
  },
  modeTabText: {
    color: c.muted3,
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  modeTabTextOn: {
    color: c.text,
  },
  section: {
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 9,
  },
  mileCard: {
    padding: 14,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 12,
  },
  mileCardDone: {
    borderColor: alpha(c.green, 0.3),
  },
  mileHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  mileIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  mileIconNext: {
    backgroundColor: c.softMint,
  },
  mileIconDone: {
    backgroundColor: alpha(c.green, 0.12),
  },
  mileCopy: {
    flex: 1,
    minWidth: 0,
  },
  mileTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  mileReward: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  mileCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: c.card2,
  },
  mileCount: {
    color: c.events,
    fontSize: 11,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as const,
  },
  mileGiftRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  mileGift: {
    color: c.muted3,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  emptyBox: {
    minHeight: 190,
    paddingHorizontal: 26,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 22,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyBoxIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: c.softMint,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 10,
  },
  emptyBoxTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
    textAlign: "center" as const,
  },
  emptyBoxCopy: {
    maxWidth: 270,
    marginTop: 6,
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center" as const,
  },
  inviteRow: {
    minHeight: 68,
    padding: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  inviteAvatar: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
  },
  inviteName: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  inviteMeta: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },
  statusPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusGood: {
    backgroundColor: c.softMint,
  },
  statusBad: {
    backgroundColor: c.softRed,
  },
  statusWait: {
    backgroundColor: c.softOrange,
  },
  statusPillText: {
    color: c.muted,
    fontSize: 8.5,
    fontWeight: "900" as const,
  },
  earnSummary: {
    minHeight: 102,
    padding: 16,
    borderRadius: 22,
    backgroundColor: c.softMint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.events, 0.22),
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  earnSummaryMain: {
    flex: 1,
  },
  earnSummaryLabel: {
    color: c.events,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.9,
  },
  earnSummaryValue: {
    marginTop: 7,
    color: c.text,
    fontSize: 25,
    fontWeight: "900" as const,
    letterSpacing: -0.8,
  },
  earnSummarySide: {
    paddingLeft: 14,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: alpha(c.events, 0.28),
    alignItems: "flex-end" as const,
  },
  earnSummarySideValue: {
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  earnSummarySideLabel: {
    marginTop: 3,
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  ledgerNote: {
    color: c.muted,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600" as const,
    paddingHorizontal: 2,
  },
  giftWrap: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  giftChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: c.softMint,
  },
  giftChipText: {
    color: c.events,
    fontSize: 11,
    fontWeight: "800" as const,
  },
  earnRow: {
    minHeight: 68,
    padding: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  earnIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: c.softMint,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  earnAmount: {
    color: c.events,
    fontSize: 12,
    fontWeight: "900" as const,
  },
  invitePodium: {
    minHeight: 150,
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 7,
    marginBottom: 3,
  },
  podiumSpacer: {
    flex: 1,
  },
  invitePodiumCol: {
    flex: 1,
    minWidth: 0,
    minHeight: 118,
    paddingHorizontal: 6,
    paddingVertical: 12,
    borderRadius: 19,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "flex-end" as const,
    gap: 4,
  },
  invitePodiumTall: {
    minHeight: 145,
    borderColor: alpha(c.gold, 0.35),
  },
  inviteMedal: {
    width: 30,
    height: 30,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 5,
  },
  inviteMedalText: {
    color: c.white,
    fontSize: 11,
    fontWeight: "900" as const,
  },
  podiumEarn: {
    color: c.events,
    fontSize: 11,
    fontWeight: "900" as const,
  },
  boardRow: {
    minHeight: 66,
    padding: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  boardYou: {
    borderColor: alpha(c.events, 0.35),
    backgroundColor: c.softMint,
  },
  boardRank: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  boardRankText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "900" as const,
  },
  boardName: {
    color: c.text,
    fontSize: 12,
    fontWeight: "900" as const,
  },
  boardMeta: {
    marginTop: 2,
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "600" as const,
  },
  boardEarnWrap: {
    alignItems: "flex-end" as const,
  },
  reputationLink: {
    marginHorizontal: 14,
    marginTop: 18,
    minHeight: 68,
    padding: 11,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  reputationIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: c.softGold,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  reputationLinkText: {
    color: c.text,
    fontSize: 12,
    fontWeight: "900" as const,
  },
  reputationLinkSub: {
    marginTop: 3,
    color: c.muted,
    fontSize: 11,
    fontWeight: "600" as const,
  },

  /* ------------------------------------------------------- affiliate half -- */
  affHeroFrame: {
    marginHorizontal: 14,
  },
  affHero: {
    padding: 16,
    borderRadius: 26,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.blue, 0.22),
    gap: 12,
  },
  affHeroTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 11,
  },
  affHeroMark: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: alpha(c.blue, 0.14),
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  affEyebrow: {
    color: c.blue,
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 1.05,
  },
  affHeroTitle: {
    marginTop: 3,
    color: c.text,
    fontSize: 18,
    fontWeight: "900" as const,
    letterSpacing: -0.5,
  },
  affHeroCopy: {
    color: c.muted,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600" as const,
  },
  affJoinBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.blue,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  affJoinText: {
    color: c.white,
    fontSize: 14,
    fontWeight: "900" as const,
  },
  affCodeRow: {
    minHeight: 52,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  affCodeLabel: {
    color: c.muted3,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.9,
  },
  affCodeValue: {
    flex: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: "900" as const,
    letterSpacing: 0.6,
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
  },
  affBalanceRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  affBalance: {
    flex: 1,
    minWidth: 0,
    alignItems: "center" as const,
    gap: 3,
  },
  affBalanceValue: {
    color: c.text,
    fontSize: 16,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
    fontVariant: ["tabular-nums"] as const,
  },
  affBalanceLabel: {
    color: c.muted,
    fontSize: 9.5,
    fontWeight: "700" as const,
  },
  affBalanceDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
    backgroundColor: c.border,
  },
  affSectionEyebrow: {
    color: c.blue,
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 1.05,
  },
  affLedgerStrip: {
    minHeight: 82,
    paddingVertical: 15,
    paddingHorizontal: 8,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  affTileValue: {
    color: c.text,
    fontSize: 15,
    fontWeight: "900" as const,
    letterSpacing: -0.3,
    fontVariant: ["tabular-nums"] as const,
  },
  convAmountWrap: {
    alignItems: "flex-end" as const,
    gap: 4,
  },
  miniPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  miniPillText: {
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.2,
  },
  affPayoutCard: {
    padding: 16,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: alpha(c.blue, 0.1),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.blue, 0.22),
  },
  affPayoutLabel: {
    color: c.blue,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.9,
  },
  affPayoutValue: {
    marginTop: 7,
    color: c.text,
    fontSize: 25,
    fontWeight: "900" as const,
    letterSpacing: -0.8,
  },
  affPayoutSub: {
    marginTop: 5,
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  pillarRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 7,
    marginBottom: 4,
  },
  pillarChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  pillarChipText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  offerChipOn: {
    backgroundColor: c.blue,
    borderColor: c.blue,
  },
  offerChipTextOn: {
    color: c.white,
    fontWeight: "800" as const,
  },
  offerCard: {
    padding: 16,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 10,
    marginBottom: 3,
  },
  campaignHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  offerKindBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: alpha(c.blue, 0.12),
  },
  offerKindText: {
    color: c.blue,
    fontSize: 9.5,
    fontWeight: "900" as const,
    letterSpacing: 0.5,
  },
  campaignHighlightBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: alpha(c.gold, 0.14),
  },
  campaignHighlightText: {
    color: c.gold,
    fontSize: 9.5,
    fontWeight: "800" as const,
  },
  campaignPrice: {
    color: c.text,
    fontSize: 13,
    fontWeight: "900" as const,
    fontVariant: ["tabular-nums"] as const,
  },
  campaignTitle: {
    color: c.text,
    fontSize: 15,
    fontWeight: "900" as const,
    letterSpacing: -0.3,
  },
  campaignDesc: {
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  commissionBox: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
    padding: 11,
    borderRadius: 14,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  commissionBoxLeft: {
    flex: 1,
    minWidth: 0,
  },
  commissionBoxLabel: {
    color: c.muted3,
    fontSize: 8.5,
    fontWeight: "900" as const,
    letterSpacing: 0.8,
  },
  offerCommissionValue: {
    marginTop: 2,
    color: c.blue,
    fontSize: 13,
    fontWeight: "900" as const,
  },
  offerEarnTag: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: alpha(c.blue, 0.12),
  },
  offerEarnTagText: {
    color: c.blue,
    fontSize: 10.5,
    fontWeight: "900" as const,
  },
  offerMeta: {
    color: c.muted3,
    fontSize: 10.5,
    lineHeight: 15,
    fontWeight: "700" as const,
  },
  offerStanding: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 7,
    padding: 10,
    borderRadius: 13,
    backgroundColor: c.card2,
  },
  offerStandingText: {
    flex: 1,
    color: c.muted,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  offerActionBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.blue,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
  },
  offerActionText: {
    color: c.white,
    fontSize: 13,
    fontWeight: "900" as const,
  },
  offerLinkPreview: {
    color: c.muted3,
    fontSize: 10,
    fontWeight: "700" as const,
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
  },
  campaignActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginTop: 2,
  },
  waPitchBtn: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: c.green,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
  },
  waPitchBtnText: {
    color: c.white,
    fontSize: 12,
    fontWeight: "800" as const,
  },
  copyPayBtn: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: alpha(c.blue, 0.1),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(c.blue, 0.25),
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
  },
  copyPayBtnText: {
    color: c.blue,
    fontSize: 12,
    fontWeight: "800" as const,
  },
  copyPageBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  payoutDestCard: {
    padding: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  payoutDestLabel: {
    color: c.muted3,
    fontSize: 9,
    fontWeight: "900" as const,
    letterSpacing: 0.8,
  },
  payoutDestVal: {
    marginTop: 2,
    color: c.text,
    fontSize: 13,
    fontWeight: "800" as const,
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
  },
  payoutDestMeta: {
    marginTop: 4,
    color: c.muted,
    fontSize: 10.5,
    lineHeight: 15,
    fontWeight: "600" as const,
  },
  payoutDestBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: alpha(c.blue, 0.12),
  },
  payoutDestBtnText: {
    color: c.blue,
    fontSize: 11,
    fontWeight: "800" as const,
  },
  withdrawTriggerBtn: {
    minHeight: 46,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  withdrawTriggerText: {
    color: c.white,
    fontSize: 13,
    fontWeight: "900" as const,
  },
  payoutHistCard: {
    padding: 13,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 9,
  },
  payoutHistHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  payoutBreakdown: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  payoutBreakdownText: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "700" as const,
  },
  payoutBreakdownStrong: {
    color: c.text,
    fontSize: 11.5,
    fontWeight: "900" as const,
  },
  payoutReject: {
    color: c.danger,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600" as const,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: c.overlay,
    justifyContent: "flex-end" as const,
  },
  modalSheet: {
    backgroundColor: c.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 22,
    paddingBottom: 36,
    gap: 14,
  },
  modalSheetTitle: {
    color: c.text,
    fontSize: 17,
    fontWeight: "900" as const,
    letterSpacing: -0.4,
  },
  modalSheetSub: {
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  modalScroll: {
    maxHeight: 300,
  },
  modalMethodSwitch: {
    flexDirection: "row" as const,
    borderRadius: 12,
    backgroundColor: c.card2,
    padding: 3,
  },
  modalMethodBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: "center" as const,
  },
  modalMethodBtnOn: {
    backgroundColor: c.card,
    boxShadow: "0 2px 6px rgba(0,0,0,0.12)",
  },
  modalMethodText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "700" as const,
  },
  modalMethodTextOn: {
    color: c.text,
    fontWeight: "800" as const,
  },
  modalInput: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    color: c.text,
    fontSize: 14,
    fontWeight: "600" as const,
  },
  modalInputTall: {
    minHeight: 92,
    paddingTop: 12,
    textAlignVertical: "top" as const,
  },
  modalBtnRow: {
    flexDirection: "row" as const,
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  modalCancelText: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "700" as const,
  },
  modalSubmitBtn: {
    flex: 1.5,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  modalSubmitText: {
    color: c.white,
    fontSize: 13,
    fontWeight: "900" as const,
  },
}));
