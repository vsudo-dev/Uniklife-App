import type { ComponentType } from "react";
/**
 * Invite members — web Growth /refer screen for React Native.
 */
import { useMemo, useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ReiconProps } from "@/components/ui/tint-icon";
import { shareIconFor } from "@/components/ui/share-icon";
import { Counter, Meter, Segments } from "@/components/ui/motion";
import { Touchable } from "@/components/ui/press";
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Gift from "reicon-react-native/icons/Gift";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  formatInr,
  loadMyReferralDashboard,
  type MyReferralDashboard,
  type ReferralEarning,
  type ReferralInvite,
} from "@/lib/referrals";
import { useSession } from "@/providers/session-provider";
import { key as qkey } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastInfo } from "@/lib/feedback";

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

export default function ReferScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const displayName =
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "Member";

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
  const [tab, setTab] = useState<"board" | "invites" | "earnings" | "overview">(
    "board",
  );

  /**
   * The first milestone still out of reach.
   *
   * Milestones are ordered by requiredActivated, so the first one the user has not
   * cleared is the next target. Null when every milestone is done, in which case the
   * block is hidden rather than showing a full bar with nothing to earn.
   */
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
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);


  async function copyLink() {
    if (!data?.shareUrl) return;
    try {
      // Share sheet is the portable "copy / send" path without extra native modules
      await Share.share({
        message: data.shareUrl,
        url: data.shareUrl,
        title: "Unikbiz invite link",
      });
      setCopied(true);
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
        title: "Unikbiz invite",
        url: data.shareUrl,
      });
    } catch {
      /* cancelled */
    }
  }

  function shareWhatsApp() {
    if (!data) return;
    const text = `${data.settings.heroTitle}\n${data.shareUrl}`;
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
  }

  function shareEmail() {
    if (!data) return;
    const subject = encodeURIComponent("You're invited to Unikbiz");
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
        <View style={[s.centered, { flex: 1, paddingTop: H }]}>
          <ActivityIndicator color={colors.events} size="large" />
          <Text style={s.loadingCopy}>Loading invite program…</Text>
        </View>
        <GlassHeader title="Invite & Earn" icon={Gift} tint="pink" />
      </View>
    );
  }

  if (!myId) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { flex: 1, paddingTop: H }]}>
          <Ionicons name="gift-outline" size={40} color={colors.events} />
          <Text style={s.emptyTitle}>Invite & earn</Text>
          <Text style={s.emptyCopy}>
            Sign in to get your personal invite link and track referrals.
          </Text>
          <Touchable
            style={s.primaryBtn}
            onPress={() => router.push("/(auth)/login" as never)}
          >
            <Text style={s.primaryBtnText}>Sign in</Text>
          </Touchable>
        </View>
        <GlassHeader title="Invite & Earn" icon={Gift} tint="pink" />
      </View>
    );
  }

  const d = data!;
  const settings = d.settings;
  const stats = d.stats;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.events}
            progressViewOffset={H}
          />
        }
      >
        {/* Hero */}
        <LinearGradient
          colors={
            isDark
              ? ["#042F2E", "#0C0C0E", "#0F1C33"]
              : ["#ECFDF5", "#FFFFFF", "#EAF2FF"]
          }
          style={s.hero}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          {/* Earned, up front.

              The screen used to open on a badge, a headline and a paragraph before
              showing anything the user owns. What you have made is the reason to be
              here, so it leads — counted, so it reads as accumulated rather than
              printed. The programme name moves to the eyebrow above it. */}
          <View style={s.heroBadge}>
            <Ionicons name="gift" size={13} color={colors.events} />
            <Text style={s.heroBadgeText}>{settings.heroTitle}</Text>
          </View>
          <View style={s.heroEarnRow}>
            <Counter
              value={stats.earnedInr}
              format={formatInr}
              style={s.earnBig}
            />
            <Text style={s.earnLab}>earned</Text>
          </View>
          {stats.pendingInr > 0 ? (
            <Text style={s.earnPending}>
              + {formatInr(stats.pendingInr)} pending approval
            </Text>
          ) : null}

          {/* Next reward, with the bar the whole screen is about. Computed from the
              same milestones and activation count the Overview tab uses — it was
              only ever visible there, behind a tab nobody lands on. */}
          {nextMile ? (
            <View style={s.nextMile}>
              <View style={s.nextMileHead}>
                <Text style={s.nextMileTitle} numberOfLines={1}>
                  Next · {nextMile.title}
                </Text>
                <Text style={s.nextMileCount}>
                  {Math.min(stats.activated, nextMile.requiredActivated)}/
                  {nextMile.requiredActivated}
                </Text>
              </View>
              {nextMile.requiredActivated <= 8 ? (
                <Segments
                  total={nextMile.requiredActivated}
                  done={Math.min(stats.activated, nextMile.requiredActivated)}
                  color={colors.events as string}
                  trackColor={colors.card2 as string}
                  height={8}
                />
              ) : (
                <Meter
                  pct={Math.round((stats.activated / nextMile.requiredActivated) * 100)}
                  height={8}
                  color={colors.events as string}
                  trackColor={colors.card2 as string}
                />
              )}
              <Text style={s.nextMileReward} numberOfLines={1}>
                {nextMile.rewardLabel}
                {nextMile.giftLabel ? ` · ${nextMile.giftLabel}` : ""}
              </Text>
            </View>
          ) : null}

          <Text style={s.linkLabel}>Your invite link</Text>
          <View style={s.linkBox}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.linkUrl} numberOfLines={1}>
                {d.shareUrl}
              </Text>
              <Text style={s.linkCode}>
                Code · <Text style={{ color: colors.blue }}>{d.code}</Text>
              </Text>
            </View>
            <Touchable style={s.copyBtn} onPress={() => void copyLink()}>
              <Ionicons
                name={copied ? "checkmark" : "copy-outline"}
                size={18}
                color="#fff"
              />
            </Touchable>
          </View>

          <View style={s.shareRow}>
            <ShareBtn icon="logo-whatsapp" label="WhatsApp" onPress={shareWhatsApp} />
            <ShareBtn icon="mail-outline" label="Email" onPress={shareEmail} />
            <ShareBtn icon="logo-linkedin" label="LinkedIn" onPress={shareLinkedIn} />
            <ShareBtn
              glyph={shareIconFor("people")}
              label="More"
              onPress={() => void shareNative()}
            />
          </View>

          {/* What it pays. Same three values as before, on one line instead of a
              three-cell block — the numbers are the point, the explanatory hints
              repeated what the labels already said. Full detail is still on the
              Overview tab. */}
          <View style={s.payRow}>
            <Text style={s.payItem}>
              <Text style={s.payVal}>{formatInr(settings.perSignupInr)}</Text> signup
            </Text>
            <Text style={s.payDot}>·</Text>
            <Text style={s.payItem}>
              <Text style={s.payVal}>{formatInr(settings.perActivatedInr)}</Text> activate
            </Text>
            <Text style={s.payDot}>·</Text>
            <Text style={s.payItem} numberOfLines={1}>
              they get <Text style={s.payVal}>{settings.inviteeBonusLabel}</Text>
            </Text>
          </View>
        </LinearGradient>

        {/* Stats — match web KPIs */}
        <View style={s.statsGrid}>
          {/* Counted, not painted. Four numbers already at their final value say
              nothing happened; counting says these were earned. */}
          <StatTile label="Invited" count={stats.invited} />
          <StatTile label="Signed up" count={stats.signedUp} />
          <StatTile
            label="Cash earned"
            count={stats.earnedInr}
            format={formatInr}
            accent
          />
          {/* Rank is not a quantity that accumulates — counting 0 to #7 would imply
              climbing seven places. Static on purpose. */}
          <StatTile
            label="Leaderboard"
            value={stats.rank != null ? `#${stats.rank}` : "—"}
          />
        </View>
        {stats.pendingInr > 0 ? (
          <Text style={s.pendingBanner}>
            {formatInr(stats.pendingInr)} pending approval · shows after
            activations are verified.
          </Text>
        ) : stats.rank != null ? (
          <Text style={s.rankHint}>
            You&apos;re #{stats.rank} on the invite leaderboard ·{" "}
            {stats.activated} activated
          </Text>
        ) : null}

        {/* Tabs — web: Leaderboard · Referrals · Earnings · Challenges */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabsScroll}
        >
          {(
            [
              { id: "board" as const, label: "Leaderboard" },
              { id: "invites" as const, label: "Your referrals" },
              { id: "earnings" as const, label: "Earnings" },
              { id: "overview" as const, label: "Challenges" },
            ] as const
          ).map((t) => {
            const on = tab === t.id;
            return (
              <Touchable
                key={t.id}
                onPress={() => setTab(t.id)}
                style={[s.tab, on && s.tabOn]}
              >
                <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
              </Touchable>
            );
          })}
        </ScrollView>

        {tab === "overview" && (
          <View style={s.section}>
            {d.milestones.map((m, i) => {
              const done = stats.activated >= m.requiredActivated;
              const progress = Math.min(
                100,
                Math.round((stats.activated / m.requiredActivated) * 100),
              );
              return (
                <Animated.View
                  key={m.id}
                  entering={FadeInDown.delay(60 + i * 70).duration(260)}
                  style={s.mileCard}
                >
                  <View style={s.mileHead}>
                    <Ionicons
                      name={done ? "checkmark-circle" : "flag-outline"}
                      size={20}
                      color={done ? colors.green : colors.events}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={s.mileTitle}>{m.title}</Text>
                      <Text style={s.mileReward}>{m.rewardLabel}</Text>
                    </View>
                    <Text style={s.mileCount}>
                      {Math.min(stats.activated, m.requiredActivated)}/
                      {m.requiredActivated}
                    </Text>
                  </View>
                  {/* Segments rather than a smooth bar: a milestone counts
                      activations, and "3 of 5" is a different fact from "60%".
                      Above 8 the segments would shred into slivers, so it falls back
                      to a filling bar. Either way it animates — the old one was a
                      static width, a picture of progress rather than progress. */}
                  {m.requiredActivated <= 8 ? (
                    <Segments
                      total={m.requiredActivated}
                      done={Math.min(stats.activated, m.requiredActivated)}
                      color={(done ? colors.green : colors.events) as string}
                      trackColor={colors.card2 as string}
                      height={7}
                    />
                  ) : (
                    <Meter
                      pct={progress}
                      height={7}
                      color={(done ? colors.green : colors.events) as string}
                      trackColor={colors.card2 as string}
                    />
                  )}
                  {m.giftLabel ? (
                    <Text style={s.mileGift}>Gift · {m.giftLabel}</Text>
                  ) : null}
                </Animated.View>
              );
            })}
          </View>
        )}

        {tab === "invites" && (
          <View style={s.section}>
            {d.invites.length === 0 ? (
              <View style={s.emptyBox}>
                <Text style={s.emptyBoxTitle}>No invites yet</Text>
                <Text style={s.emptyBoxCopy}>
                  Share your link — new signups appear here.
                </Text>
              </View>
            ) : (
              d.invites.map((inv) => (
                <View key={inv.id} style={s.inviteRow}>
                  <View style={s.inviteAvatar}>
                    <Ionicons name="person" size={16} color={colors.muted} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.inviteName} numberOfLines={1}>
                      {inv.inviteeName ||
                        inv.inviteeEmail ||
                        "Invite pending"}
                    </Text>
                    <Text style={s.inviteMeta}>
                      {STATUS_LABEL[inv.status]}
                      {inv.rewardInr > 0
                        ? ` · ${formatInr(inv.rewardInr)}`
                        : ""}
                    </Text>
                  </View>
                  <View
                    style={[
                      s.statusPill,
                      inv.status === "activated" || inv.status === "rewarded"
                        ? s.statusGood
                        : inv.status === "rejected"
                          ? s.statusBad
                          : s.statusWait,
                    ]}
                  >
                    <Text style={s.statusPillText}>
                      {STATUS_LABEL[inv.status]}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {tab === "board" && (
          <View style={s.section}>
            {d.leaderboard.length === 0 ? (
              <View style={s.emptyBox}>
                <Text style={s.emptyBoxTitle}>Leaderboard is warming up</Text>
                <Text style={s.emptyBoxCopy}>
                  Be the first to invite activated businesses — your name will
                  rise here.
                </Text>
              </View>
            ) : (
              <>
                {d.leaderboard.length >= 3 ? (
                  <View style={s.invitePodium}>
                    {[d.leaderboard[1], d.leaderboard[0], d.leaderboard[2]].map(
                      (row, idx) => {
                        if (!row) return <View key={idx} style={{ flex: 1 }} />;
                        const tall = row.rank === 1;
                        return (
                          <View
                            key={row.userId}
                            style={[
                              s.invitePodiumCol,
                              tall && s.invitePodiumTall,
                              row.isYou && s.boardYou,
                            ]}
                          >
                            <View
                              style={[
                                s.inviteMedal,
                                row.rank === 1 && { backgroundColor: colors.gold },
                                row.rank === 2 && { backgroundColor: colors.muted },
                                row.rank === 3 && {
                                  backgroundColor: colors.market || "#D97706",
                                },
                              ]}
                            >
                              <Text style={s.inviteMedalText}>{row.rank}</Text>
                            </View>
                            <Text style={s.boardName} numberOfLines={1}>
                              {row.isYou ? "You" : row.name}
                            </Text>
                            <Text style={s.boardMeta}>
                              {row.activated} act · {formatInr(row.earnedInr)}
                            </Text>
                          </View>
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
                    <Text style={s.boardRank}>#{row.rank}</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.boardName} numberOfLines={1}>
                        {row.isYou ? "You" : row.name}
                      </Text>
                      <Text style={s.boardMeta}>
                        {row.signedUp} signed · {row.activated} activated
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" as const }}>
                      <Text style={s.boardEarn}>{formatInr(row.earnedInr)}</Text>
                      <Text style={s.boardMeta}>earned</Text>
                    </View>
                  </View>
                ))}
              </>
            )}
          </View>
        )}

        {tab === "earnings" && (
          <View style={s.section}>
            <View style={s.earnKpis}>
              <View style={s.earnKpi}>
                <Text style={s.earnKpiLab}>Total earned</Text>
                <Text style={[s.earnKpiVal, { color: colors.gold }]}>
                  {formatInr(stats.earnedInr)}
                </Text>
              </View>
              <View style={s.earnKpi}>
                <Text style={s.earnKpiLab}>Pending</Text>
                <Text style={s.earnKpiVal}>{formatInr(stats.pendingInr)}</Text>
              </View>
              <View style={s.earnKpi}>
                <Text style={s.earnKpiLab}>Gifts</Text>
                <Text style={s.earnKpiVal}>{String(stats.gifts.length)}</Text>
              </View>
            </View>
            {stats.gifts.length > 0 ? (
              <View style={s.giftWrap}>
                {stats.gifts.map((g) => (
                  <View key={g} style={s.giftChip}>
                    <Ionicons name="gift" size={12} color={colors.events} />
                    <Text style={s.giftChipText}>{g}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {d.earnings.length === 0 ? (
              <View style={s.emptyBox}>
                <Text style={s.emptyBoxTitle}>No earnings ledger yet</Text>
                <Text style={s.emptyBoxCopy}>
                  When your invites sign up and activate, cash and gift line
                  items appear here.
                </Text>
              </View>
            ) : (
              d.earnings.map((e) => (
                <View key={e.id} style={s.earnRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.inviteName} numberOfLines={1}>
                      {e.description || e.kind}
                    </Text>
                    <Text style={s.inviteMeta}>
                      {EARN_STATUS[e.status]}
                      {e.giftLabel ? ` · ${e.giftLabel}` : ""}
                    </Text>
                  </View>
                  <Text
                    style={[
                      s.boardEarn,
                      e.status === "cancelled" && { color: colors.muted },
                    ]}
                  >
                    {formatInr(e.amountInr)}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        <Touchable
          style={s.reputationLink}
          onPress={() => router.push("/leaderboard" as never)}
        >
          <Ionicons name="trophy-outline" size={16} color={colors.gold} />
          <Text style={s.reputationLinkText}>
            View business reputation leaderboard
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Touchable>
      </Animated.ScrollView>

      <GlassHeader
        title="Invite & Earn"
        subtitle={`${stats.invited} invited · ${formatInr(stats.earnedInr)} earned`}
        icon={Gift}
        tint="pink"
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

function OfferCell({
  title,
  value,
  hint,
}: {
  title: string;
  value: string;
  hint: string;
}) {
  const s = useStyles();
  return (
    <View style={s.offerCell}>
      <Text style={s.offerTitle}>{title}</Text>
      <Text style={s.offerValue} numberOfLines={2}>
        {value}
      </Text>
      <Text style={s.offerHint} numberOfLines={1}>
        {hint}
      </Text>
    </View>
  );
}

function RewardChip({
  icon,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.rewardChip}>
      <Ionicons name={icon} size={12} color={colors.events} />
      <Text style={s.rewardChipText}>{label}</Text>
    </View>
  );
}

/**
 * Brand rows (WhatsApp / Email / LinkedIn) keep their Ionicons brand marks —
 * reicon carries no brand logos and substituting a generic glyph would make the
 * channel unrecognisable. Only the generic "More" action becomes a reicon share.
 */
function ShareBtn({
  icon,
  glyph: Glyph,
  label,
  onPress,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  glyph?: ComponentType<ReiconProps>;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable
      style={s.shareBtn}
      onPress={onPress}
      haptics="selection"
      accessibilityLabel={label}
    >
      {Glyph ? (
        <Glyph size={18} color={colors.events as string} weight="Outline" />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={colors.events} />
      ) : null}
      <Text style={s.shareBtnText}>{label}</Text>
    </Touchable>
  );
}

function StatTile({
  label,
  value,
  count,
  format,
  accent,
}: {
  label: string;
  /** Static text, for values that are not quantities — a rank, a dash. */
  value?: string;
  /** Counted up from zero on mount, and re-counted when it changes. */
  count?: number;
  format?: (n: number) => string;
  accent?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.statTile, accent && { borderColor: colors.events + "55" }]}>
      {count != null ? (
        <Counter
          value={count}
          format={format}
          style={[s.statVal, accent && { color: colors.events }]}
        />
      ) : (
        <Text style={[s.statVal, accent && { color: colors.events }]} numberOfLines={1}>
          {value}
        </Text>
      )}
      <Text style={s.statLab}>{label}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    padding: 28,
  },
  loadingCopy: { fontSize: 13, fontWeight: "600" as const, color: c.muted },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: c.text,
  },
  emptyCopy: {
    fontSize: 13.5,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
    maxWidth: 280,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: c.blue,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryBtnText: {
    color: "#fff",
    fontWeight: "800" as const,
  },
  hero: {
    margin: 14,
    padding: 18,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 10,
  },
  heroBadge: {
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.softMint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  heroBadgeText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.events,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.4,
  },
  heroSub: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "500" as const,
    color: c.muted,
  },
  rewardRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  rewardChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: c.card,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rewardChipText: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.text,
  },
  linkLabel: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.muted3,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
  },
  linkBox: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  linkUrl: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.text,
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
  },
  linkCode: {
    marginTop: 3,
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
  },
  copyBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.events,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  shareRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  shareBtn: {
    flexGrow: 1,
    minWidth: "22%",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  shareBtnText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.text,
  },
  heroEarnRow: { flexDirection: "row" as const, alignItems: "flex-end" as const, gap: 6, marginTop: 2 },
  earnBig: { fontSize: 34, fontWeight: "900" as const, letterSpacing: -1, color: c.text },
  earnLab: { fontSize: 13, fontWeight: "700" as const, color: c.muted, marginBottom: 5 },
  earnPending: { fontSize: 12, color: c.events, marginTop: 2, fontWeight: "600" as const },
  nextMile: {
    marginTop: 14,
    padding: 12,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 8,
  },
  nextMileHead: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, gap: 8 },
  nextMileTitle: { flex: 1, fontSize: 13.5, fontWeight: "800" as const, color: c.text },
  nextMileCount: { fontSize: 12, fontWeight: "800" as const, color: c.events, fontVariant: ["tabular-nums"] as const },
  nextMileReward: { fontSize: 11.5, color: c.muted },
  payRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, marginTop: 12, flexWrap: "wrap" as const },
  payItem: { fontSize: 12, color: c.muted },
  payVal: { fontWeight: "800" as const, color: c.text },
  payDot: { fontSize: 12, color: c.muted3 },
  offerStrip: {
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    paddingTop: 12,
    gap: 8,
  },
  offerCell: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  offerTitle: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.muted3,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
  },
  offerValue: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "900" as const,
    color: c.text,
  },
  offerHint: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted,
  },
  statsGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    paddingHorizontal: 14,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  statVal: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: c.text,
  },
  statLab: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },
  rankHint: {
    marginHorizontal: 14,
    marginTop: 10,
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: c.muted,
  },
  pendingBanner: {
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.softOrange,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.gold + "44",
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: c.gold,
  },
  tabsScroll: {
    paddingHorizontal: 14,
    marginTop: 16,
    marginBottom: 8,
    gap: 8,
  },
  tab: {
    alignItems: "center" as const,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  tabOn: { backgroundColor: c.events, borderColor: c.events },
  tabText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tabTextOn: { color: "#fff", fontWeight: "800" as const },
  section: { paddingHorizontal: 14, gap: 10, paddingTop: 6 },
  invitePodium: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: 8,
    marginBottom: 4,
  },
  invitePodiumCol: {
    flex: 1,
    alignItems: "center" as const,
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    minHeight: 100,
    justifyContent: "flex-end" as const,
  },
  invitePodiumTall: {
    minHeight: 120,
    borderColor: c.gold + "55",
  },
  inviteMedal: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  inviteMedalText: {
    fontSize: 12,
    fontWeight: "900" as const,
    color: "#fff",
  },
  earnKpis: {
    flexDirection: "row" as const,
    gap: 8,
  },
  earnKpi: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  earnKpiLab: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.muted3,
    textTransform: "uppercase" as const,
  },
  earnKpiVal: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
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
    backgroundColor: c.softMint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  giftChipText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.events,
  },
  earnRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  reputationLink: {
    marginHorizontal: 14,
    marginTop: 20,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  reputationLinkText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.text,
  },
  mileCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 10,
  },
  mileHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  mileTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  mileReward: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  mileCount: {
    fontSize: 13,
    fontWeight: "900" as const,
    color: c.events,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: c.card2,
    overflow: "hidden" as const,
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
  },
  mileGift: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted3,
  },
  emptyBox: {
    alignItems: "center" as const,
    paddingVertical: 32,
    gap: 6,
  },
  emptyBoxTitle: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptyBoxCopy: {
    fontSize: 13,
    color: c.muted,
    textAlign: "center" as const,
  },
  inviteRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  inviteAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  inviteName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  inviteMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusGood: { backgroundColor: c.softMint },
  statusBad: { backgroundColor: c.softRed },
  statusWait: { backgroundColor: c.softOrange },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.muted,
  },
  boardRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  boardYou: {
    borderColor: c.events + "55",
    backgroundColor: c.softMint,
  },
  boardRank: {
    width: 32,
    fontSize: 13,
    fontWeight: "900" as const,
    color: c.muted,
  },
  boardName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  boardMeta: {
    marginTop: 2,
    fontSize: 11.5,
    fontWeight: "600" as const,
    color: c.muted,
  },
  boardEarn: {
    fontSize: 13,
    fontWeight: "900" as const,
    color: c.events,
  },
}));
