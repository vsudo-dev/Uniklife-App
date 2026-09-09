import type { ComponentType } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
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
import { haptic } from "@/lib/haptics";
import { useMe } from "@/lib/me";
import { key as qkey } from "@/lib/query-cache";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { toastInfo } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

type TabId = "overview" | "invites" | "earnings" | "board";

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

const DETAIL_TABS = [
  { id: "overview", label: "Milestones", icon: "sparkles-outline" },
  { id: "invites", label: "Invites", icon: "people-outline" },
  { id: "earnings", label: "Rewards", icon: "gift-outline" },
  {
    id: "board",
    label: "Rankings",
    icon: "podium-outline",
  },
] as const satisfies readonly {
  id: TabId;
  label: string;
  icon: string;
}[];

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

  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<TabId>("overview");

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

  if (loading && !data) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { flex: 1, paddingTop: headerHeight }]}>
          <View style={s.loadingMark}>
            <ActivityIndicator color="#5EEAD4" size="large" />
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
            colors={["#0F766E", "#4338CA"]}
            style={s.signInMark}
          >
            <Gift size={32} color="#FFFFFF" strokeWidth={1.8} />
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
            <ArrowRight size={17} color="#FFFFFF" strokeWidth={2.2} />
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
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.events}
            progressViewOffset={headerHeight}
          />
        }
      >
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
                <Check size={18} color="#FFFFFF" strokeWidth={2.4} />
              ) : (
                <Copy size={18} color="#FFFFFF" strokeWidth={2} />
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
              tone="#25D366"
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
              tone="#0A66C2"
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
            <ShieldCheck
              size={16}
              color={colors.gold}
              strokeWidth={2}
            />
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
          {DETAIL_TABS.map((item) => {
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

        {tab === "overview" ? (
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
                      <Text style={s.mileReward}>
                        {milestone.rewardLabel}
                      </Text>
                    </View>
                    <View style={s.mileCountPill}>
                      <Text
                        style={[
                          s.mileCount,
                          done && { color: colors.green },
                        ]}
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
                      <Gift
                        size={13}
                        color={colors.muted3}
                        strokeWidth={1.8}
                      />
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

        {tab === "earnings" ? (
          <View style={s.section}>
            <View style={s.earnSummary}>
              <View style={s.earnSummaryMain}>
                <Text style={s.earnSummaryLabel}>AVAILABLE EARNINGS</Text>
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
                <Text style={s.earnSummarySideLabel}>pending</Text>
              </View>
            </View>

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
                    {[
                      d.leaderboard[1],
                      d.leaderboard[0],
                      d.leaderboard[2],
                    ].map((row, index) => {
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
                    })}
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
      </Animated.ScrollView>

      <GlassHeader
        title="Invite & Earn"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            icon={shareIconFor("people")}
            onPress={() => void shareNative()}
            label="Share invite link"
          />
        }
      />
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
        <Send size={18} color="#FFFFFF" strokeWidth={2} />
      </View>
      <Text style={s.sharePrimaryText}>Invite a business</Text>
      <ArrowRight size={19} color="#FFFFFF" strokeWidth={2.2} />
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
      <View style={[s.shareGlyph, { backgroundColor: `${tone}18` }]}>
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
        isGood
          ? s.statusGood
          : isBad
            ? s.statusBad
            : s.statusWait,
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
    backgroundColor: "#092D30",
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
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900" as const,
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
    borderColor: `${c.green}44`,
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
    backgroundColor: `${c.green}18`,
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
  statusPillIcon: {
    color: c.muted,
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
    borderColor: `${c.events}33`,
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
    borderLeftColor: `${c.events}40`,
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
    borderColor: `${c.gold}55`,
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
    color: "#FFFFFF",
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
    borderColor: `${c.events}55`,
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
}));
