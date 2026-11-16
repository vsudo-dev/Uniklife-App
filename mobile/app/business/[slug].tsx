export { ErrorBoundary } from "expo-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import * as Contacts from "expo-contacts";
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { shareIconFor } from "@/components/ui/share-icon";
import { Touchable } from "@/components/ui/press";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import {
  AppIcon,
  Edit3,
  Phone,
  MessageSquare,
  UserPlus,
  Award,
  Sparkles,
  ChevronRight,
  Navigation,
  MapPin,
} from "@/components/ui/app-icon";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Avatar } from "@/components/avatar";
import { BusinessAvatar, categoryLook } from "@/components/business/business-avatar";
import { StatTile, useVivid, type Vivid } from "@/components/ui/premium";
import { AvatarGlow, ProfileSkeleton, StatStrip } from "@/components/profile/profile-premium";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  businessPathSlug,
  directionsUrl,
  fetchBusinessByKey,
  formatPhone,
  hasCoords,
  isOpenNow,
  todayHoursLabel,
  type DayKey,
  type DirectoryBusiness,
} from "@/lib/businesses";
import { key, update } from "@/lib/query-cache";
import { BusinessInsightsSheet } from "@/components/business-insights-sheet";
import {
  fetchFollowState,
  openBusinessConversation,
  toggleFollowBusiness,
} from "@/lib/business-social";
import { haptic } from "@/lib/haptics";
import { invalidate } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { fetchPublicProfile, profilePath, type PublicProfile } from "@/lib/profiles";
import { BusinessCatalogue } from "@/components/business-catalogue";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSurfaces } from "@/lib/surfaces";
import { toastError, toastInfo } from "@/lib/feedback";
import { alpha, onColor } from "@/lib/color";
import { sharePayload, shareUrls } from "@/lib/share-links";
import { whatsappHref, whatsappIntro } from "@/lib/contact-links";

const WEEK: { key: DayKey; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

/** Highlight today's row. Sunday is index 0 in JS. */
const TODAY_KEY: DayKey = (
  ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as DayKey[]
)[new Date().getDay()];

/**
 * Four tabs, down from eight.
 *
 * The header tab row is a horizontal ScrollView, so at eight tabs Team,
 * Certificates and Contact sat off-screen — a visitor could not see they existed.
 * Three of the eight also had no business being tabs at all:
 *
 *   Services      never had a data source. It rendered "No services listed"
 *                 unconditionally, so it was a guaranteed dead end.
 *   Certificates  rendered the same derived badge list already shown in the hero
 *                 above the fold, and those are trust flags ("GST Verified",
 *                 "Mapped"), not certificates.
 *   Gallery       is product images plus the cover, i.e. a re-cut of Products
 *                 with no source of its own.
 *
 * Regrouped by what a visitor is actually trying to answer:
 *   About      who are they, can I trust them, who works there
 *   Catalogue  what do they sell — a photo and a name per item
 *   Contact    how do I reach them, when are they open, where are they
 *
 * Four labels fit a 360dp screen without the row scrolling.
 */
type TabId = "about" | "catalogue" | "contact";

const TABS: { id: TabId; label: string }[] = [
  { id: "about", label: "About" },
  { id: "catalogue", label: "Catalogue" },
  { id: "contact", label: "Contact" },
];

/** Cover height below the glass header. */
const COVER = 150;

export default function BusinessProfileScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id;

  /**
   * ttl 0 — this screen deliberately never trusts a cached business record (the
   * original loader carried that note), so it revalidates on every mount and
   * every focus. The cache is here purely so the paint is instant instead of a
   * spinner while that read happens.
   */
  const {
    data: detail,
    loading,
    refresh: load,
  } = useCached(
    slug ? key("business", String(slug)) : null,
    async () => {
      const b = await fetchBusinessByKey(String(slug));
      return { business: b };
    },
    { ttl: 0 },
  );
  const business = detail?.business ?? null;
  const waHref = whatsappHref(
    business?.phone,
    business ? whatsappIntro(business.name, business.category || undefined) : undefined,
  );
  const [tab, setTab] = useState<TabId>("about");
  const [insightsOpen, setInsightsOpen] = useState(false);
  /**
   * Real follow state.
   *
   * This was useState(false) plus a toast — it wrote nothing, so a refresh forgot
   * you had followed and the Following feed could never know. business_followers
   * has existed since migration 0032 and no code had ever touched it.
   */
  const { data: followState, refresh: refreshFollow } = useCached(
    /* fetchFollowState resolves currentUserId() and returns following for THAT
       user — a business-only key serves one account's follow state to the next. */
    business?.id && myId ? key("business-follow", business.id, myId) : null,
    () => fetchFollowState(business!.id),
    { ttl: 30_000 },
  );
  const [followBusy, setFollowBusy] = useState(false);
  const following = followState?.following ?? false;
  const followerCount = followState?.followerCount ?? 0;

  const onToggleFollow = useCallback(async () => {
    if (!business?.id || followBusy) return;
    setFollowBusy(true);
    const res = await toggleFollowBusiness(business.id);
    setFollowBusy(false);
    if (res.error) {
      toastError("Couldn't update follow", res.error);
      return;
    }
    haptic("success");
    // Trust the server's state over an optimistic guess, then re-read so the
    // count and the button can never disagree.
    if (res.state) {
      toastInfo(
        res.state.following ? `Following ${business.name}` : "Unfollowed",
        res.state.following
          ? "Their posts will appear in your Following feed."
          : undefined,
      );
    }
    await refreshFollow();
    // The Following feed's cached bundle now holds a stale follow list.
    invalidate("home-feed");
  }, [business?.id, business?.name, followBusy, refreshFollow]);

  const onChatBusiness = useCallback(async () => {
    if (!business?.id) return;
    const res = await openBusinessConversation(business.id);
    if (res.error || !res.conversationId) {
      toastError("Couldn't open chat", res.error);
      return;
    }
    router.push(`/chat/${res.conversationId}` as never);
  }, [business?.id]);
  const [saved, setSaved] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  /* Tabs live on the page now (below the identity), not in the header. */
  const H = glassHeaderHeight(insets.top);
  const brandStops = useVivid("blue");
  const [refreshing, setRefreshing] = useState(false);
  const look = useMemo(
    () => categoryLook(detail?.business?.category || detail?.business?.industry),
    [detail?.business?.category, detail?.business?.industry],
  );

  /* Catalogue goes with the platform switch rather than sitting there empty. */
  const surfaces = useSurfaces();
  const headerTabs = useMemo(
    () => TABS.filter((t) => t.id !== "catalogue" || surfaces.products),
    [surfaces.products],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const isOwn = !!(business?.isOwn || (myId && business?.ownerId === myId));

  /* The real score or nothing. This used to invent 50 (or 70 with GST) for
     every business without one — which is every imported listing — so a
     made-up number sat in the ring. 0 hides the ring. */
  const trust = business?.trustScore && business.trustScore > 0 ? Math.round(business.trustScore) : 0;

  const badges = useMemo(() => {
    if (!business) return [] as string[];
    return [
      business.gst || business.verified ? "GST Verified" : "",
      business.exporter ? "Exporter" : "",
      business.years >= 10 ? "Established" : "",
      hasCoords(business) && !business.approxLocation ? "Mapped" : "",
    ].filter(Boolean);
  }, [business]);

  /* Skeleton only on a cold load — with a cached record on screen the
     revalidation (every focus, ttl 0) runs silently behind it instead of
     blanking the page to a spinner each time. */
  if (loading && !business) {
    return (
      <View style={s.page}>
        <ProfileSkeleton coverHeight={COVER + H} />
        <GlassHeader title="Business" back />
      </View>
    );
  }

  if (!business) {
    return (
      <View style={s.page}>
        <View style={[s.center, { flex: 1, padding: 24, paddingTop: H }]}>
          <BusinessAvatar size={72} />
          <Text style={[s.missing, { marginTop: 14 }]}>Business not found</Text>
          <Text style={s.missingBody}>It may have been removed or hidden from the directory.</Text>
          <Touchable onPress={() => router.replace("/directory")} style={s.gradBtn} accessibilityLabel="Back to directory">
            <LinearGradient colors={brandStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <Text style={s.gradBtnText}>Back to directory</Text>
          </Touchable>
        </View>
        <GlassHeader title="Business" back />
      </View>
    );
  }

  /* Only the facts we actually have — a dash is not a value. */
  const stats = [
    followState
      ? { label: followerCount === 1 ? "Follower" : "Followers", value: String(followerCount), tone: "blue" as Vivid }
      : null,
    business.years > 0 ? { label: "In business", value: `${business.years} yrs`, tone: "violet" as Vivid } : null,
    business.response && business.response !== "—"
      ? { label: "Responds", value: business.response, tone: "mint" as Vivid }
      : null,
    trust > 0 ? { label: "Trust", value: String(trust), tone: "amber" as Vivid } : null,
  ]
    .filter(Boolean)
    .slice(0, 3) as { label: string; value: string; tone: Vivid }[];

  const place =
    business.city && business.city !== "—" ? business.city : business.district || "";
  const bucket = look.bucket;

  async function openUrl(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      toastError("Could not open link");
    }
  }
  const tel = business.phone ? `tel:${business.phone.replace(/[^\d+]/g, "")}` : null;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        /* The cover runs full-bleed UNDER the glass header (it is COVER + H
           tall), so the identity card is the first real content and nothing —
           not even the tab row, which used to sit in the header above the
           business's own name — comes before it. */
        contentContainerStyle={{ paddingBottom: 48 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await load();
              } finally {
                setRefreshing(false);
              }
            }}
            tintColor={colors.blue}
            colors={[colors.blue]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={H}
          />
        }
      >
        {/* ── Cover ── */}
        <View style={[s.coverWrap, { height: COVER + H }]}>
          {business.coverUrl ? (
            <Image source={{ uri: business.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={[look.stops[0], look.stops[1], brandStops[1]]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          )}
          <LinearGradient
            colors={["rgba(0,0,0,0.32)", "transparent", "transparent"]}
            style={StyleSheet.absoluteFill}
          />
        </View>

        {/* ── Identity ── */}
        <View style={s.identityCard}>
          <View style={s.avatarRow}>
            <View style={s.avatarLift}>
              <AvatarGlow radius={30}>
                <BusinessAvatar
                  name={business.name}
                  logoUrl={business.logoUrl}
                  category={business.category || business.industry}
                  size={88}
                />
              </AvatarGlow>
            </View>
            {isOwn ? (
              <View style={s.ownChip}>
                <Text style={s.ownChipText}>Your business</Text>
              </View>
            ) : null}
          </View>

          <View style={s.nameRow}>
            <Text style={s.name}>{business.name}</Text>
            {business.gst || business.verified ? <VerifiedBadge size={19} /> : null}
          </View>

          <View style={s.metaRow}>
            <View style={[s.catPill, { backgroundColor: alpha(bucket.color, 0.13) }]}>
              <AppIcon name={bucket.icon} size={12} color={bucket.color} strokeWidth={2.2} />
              <Text style={[s.catPillText, { color: bucket.color }]} numberOfLines={1}>
                {business.category || business.industry || bucket.label}
              </Text>
            </View>
            {place ? (
              <View style={s.placeRow}>
                <MapPin size={12} color={colors.muted} strokeWidth={2.2} />
                <Text style={s.placeText} numberOfLines={1}>
                  {place}
                </Text>
              </View>
            ) : null}
          </View>

          {badges.length > 0 ? (
            <View style={s.badgeRow}>
              {badges.map((b) => (
                <View key={b} style={s.badge}>
                  <Award size={12} color={colors.green} strokeWidth={2} />
                  <Text style={s.badgeText}>{b}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Primary actions — gradient pill first, soft pills after. */}
          <View style={s.ctaRow}>
            {isOwn ? (
              <Touchable
                onPress={() =>
                  router.push(
                    `/businesses/${encodeURIComponent(business.slug || business.id)}/settings` as never,
                  )
                }
                style={[s.gradBtn, { flex: 1 }]}
                haptics="medium"
                accessibilityLabel="Edit business page"
              >
                <LinearGradient colors={brandStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <Edit3 size={15} color="#fff" strokeWidth={2} />
                <Text style={s.gradBtnText}>Edit page</Text>
              </Touchable>
            ) : (
              <>
                {/* Opens (or reopens) a conversation owned by the business, so
                    any of its managers can answer — not a DM to the owner. */}
                <Touchable
                  onPress={onChatBusiness}
                  style={[s.gradBtn, { flex: 1 }]}
                  haptics="medium"
                  accessibilityLabel={`Message ${business.name}`}
                >
                  <LinearGradient colors={brandStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <MessageSquare size={15} color="#fff" strokeWidth={2} />
                  <Text style={s.gradBtnText}>Message</Text>
                </Touchable>
                <Touchable
                  onPress={() => void onToggleFollow()}
                  disabled={followBusy}
                  style={[s.softBtn, { flex: 1 }, following && s.softBtnOn, followBusy && { opacity: 0.6 }]}
                  scaleTo={0.97}
                  haptics="selection"
                  selected={following}
                  accessibilityLabel={
                    following ? `Following ${business.name}. Tap to unfollow.` : `Follow ${business.name}`
                  }
                >
                  {followBusy ? (
                    <ActivityIndicator size="small" color={colors.blue} />
                  ) : (
                    <>
                      <UserPlus size={15} color={colors.blue} strokeWidth={2} />
                      <Text style={s.softBtnText}>{following ? "Following" : "Follow"}</Text>
                    </>
                  )}
                </Touchable>
                {tel ? (
                  <Touchable
                    onPress={() => void openUrl(tel)}
                    style={s.iconBtn}
                    accessibilityLabel={`Call ${formatPhone(business.phone)}`}
                  >
                    <Phone size={17} color={colors.blue} strokeWidth={2} />
                  </Touchable>
                ) : null}
              </>
            )}
          </View>

          {/* Quick contact actions */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.quickRow}>
            {tel && isOwn ? <Quick icon="call-outline" label="Call" onPress={() => void openUrl(tel)} /> : null}
            {/* The shared helper resolves +91 prefixes and returns null when
                the number cannot be trusted, so no dead WhatsApp button. */}
            {waHref ? <Quick icon="logo-whatsapp" label="WhatsApp" onPress={() => void openUrl(waHref)} /> : null}
            {business.email ? (
              <Quick icon="mail-outline" label="Email" onPress={() => void openUrl(`mailto:${business.email}`)} />
            ) : null}
            {business.website ? (
              <Quick
                icon="globe-outline"
                label="Website"
                onPress={() =>
                  void openUrl(
                    business.website!.startsWith("http") ? business.website! : `https://${business.website}`,
                  )
                }
              />
            ) : null}
            {hasCoords(business) || place ? (
              <Quick icon="navigate-outline" label="Directions" onPress={() => void openUrl(directionsUrl(business))} />
            ) : null}
            <Quick
              icon={saved ? "bookmark" : "bookmark-outline"}
              label={saved ? "Saved" : "Save"}
              onPress={() => setSaved((v) => !v)}
            />
          </ScrollView>
        </View>

        {/* ── Stats ── */}
        {stats.length > 0 ? (
          <View style={s.statsWrap}>
            <StatStrip>
              {stats.map((st) => (
                <StatTile key={st.label} value={st.value} label={st.label} tone={st.tone} />
              ))}
            </StatStrip>
          </View>
        ) : null}

        {/* ── Tabs ── below the identity, on the page. */}
        <View style={s.tabsWrap}>
          {headerTabs.map((t) => {
            const on = tab === t.id;
            return (
              <Touchable
                key={t.id}
                onPress={() => setTab(t.id)}
                haptics={on ? null : "selection"}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                selected={on}
                style={s.tabBtn}
              >
                {on ? (
                  <LinearGradient colors={brandStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                ) : null}
                <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
              </Touchable>
            );
          })}
        </View>

        <View style={s.tabBody}>
          {tab === "about" && (
            <AboutTab business={business} trust={trust} onOpenInsights={() => setInsightsOpen(true)} />
          )}
          {tab === "catalogue" && surfaces.products && <BusinessCatalogue businessId={business.id} />}
          {tab === "contact" && (
            <ContactTab
              business={business}
              myId={myId ?? null}
              onOpen={(u) => void openUrl(u)}
              onChat={onChatBusiness}
            />
          )}
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title={business.name}
        subtitle={business.category || undefined}
        back
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            icon={shareIconFor("entity")}
            label="Share business"
            onPress={() =>
              void Share.share(
                sharePayload({
                  title: business.name,
                  lines: [
                    `Check out ${business.name} on Uniklife`,
                    [business.category, business.city].filter(Boolean).join(" · ") || null,
                  ],
                  url: shareUrls.business(businessPathSlug(business)),
                }),
              )
            }
          />
        }
      />

      <BusinessInsightsSheet
        visible={insightsOpen}
        business={business}
        onClose={() => setInsightsOpen(false)}
      />
    </View>
  );
}

function Meta({
  icon,
  text,
  gold,
}: {
  icon: string;
  text: string;
  gold?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.metaItem}>
      <AppIcon name={icon} size={13} color={gold ? colors.gold : colors.muted} strokeWidth={2} />
      <Text style={[s.metaText, gold && { color: colors.gold, fontWeight: "800" }]}>{text}</Text>
    </View>
  );
}

function Quick({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Touchable onPress={onPress} style={s.quick}>
      <AppIcon name={icon} size={16} color={colors.blue} strokeWidth={2} />
      <Text style={s.quickText}>{label}</Text>
    </Touchable>
  );
}

/**
 * About — identity and credibility.
 *
 * Absorbs the old Overview, the Certificates tab (as "Credentials", which is what
 * those derived trust flags actually are) (the Team tab was removed with the legacy business_team table). Product and review
 * blocks stay as short previews with an explicit "See all" that switches tabs:
 * that is wayfinding, not the duplication the old Gallery/Certificates tabs were.
 */
function AboutTab({
  business,
  trust,
  onOpenInsights,
}: {
  business: DirectoryBusiness;
  trust: number;
  onOpenInsights: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.panel}>
      <View style={s.aiCard}>
        {/* The caption used to live in the Trust Center card below, which was
            the only thing on the screen saying what this number meant. That card
            is gone, so the number carries its own label. */}
        {trust > 0 ? (
          <View style={s.ringWrap}>
            <View style={s.ring}>
              <Text style={s.ringVal}>{trust}</Text>
            </View>
            <Text style={s.ringLab}>Trust</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={s.aiTitle}>
            <Sparkles size={14} color={colors.ai} strokeWidth={2} /> AI Business Center
          </Text>
          <Text style={s.aiSub}>Business health, SWOT and growth opportunities.</Text>
        </View>
        {/* Opens the real insights panel. This used to fire
            toastInfo("Unik AI", "Analysing this business…") and do nothing —
            a button that claimed to analyse and did not. */}
        <Touchable
          onPress={onOpenInsights}
          style={s.aiBtn}
          scaleTo={0.96}
          haptics="medium"
          accessibilityLabel={"Business insights for " + business.name}
        >
          <Text style={s.aiBtnText}>Insights</Text>
        </Touchable>
      </View>

      {/* A card whose whole content is "No description yet." is a heading with
          an apology under it. When there is no summary there is no card. */}
      {business.blurb ? (
        <Card title="AI business summary" icon="sparkles-outline">
          <Text style={s.body}>{business.blurb}</Text>
        </Card>
      ) : null}

      {/* Trust Center was here. All four of its cells restated something the
          reader could already see without scrolling: the trust score is the ring
          above, "Years active" is the hero's "In business", "GST" is the verified
          chip under the business name, and "Responds" is the hero stat of the
          same name. On a business missing those details it rendered "70 / — /
          Verified / —", spending a whole card to report two absences. */}

      {/* Credentials was here, rendering the same badge array the hero already
          shows as chips directly under the business name — which is where a
          credential belongs, next to who is claiming it. Demoting the copy to a
          card lower down did not stop it being a copy. */}

    </View>
  );
}

function ContactTab({
  business,
  myId,
  onOpen,
  onChat,
}: {
  business: DirectoryBusiness;
  myId: string | null;
  onOpen: (url: string) => void;
  /** Opens the business-owned conversation; owned by the screen, not this tab. */
  onChat: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [owner, setOwner] = useState<PublicProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const openNow = useMemo(() => isOpenNow(business.hours), [business.hours]);

  useEffect(() => {
    let live = true;
    if (!business.ownerId || !/^[0-9a-f-]{36}$/i.test(business.ownerId)) {
      setOwner(null);
      return;
    }
    void fetchPublicProfile(business.ownerId).then((res) => {
      if (live) setOwner(res.profile);
    });
    return () => {
      live = false;
    };
  }, [business.ownerId]);

  const websiteUrl = business.website
    ? (business.website.startsWith("http") ? business.website : `https://${business.website}`)
    : null;

  const rows = [
    { label: "Phone", value: formatPhone(business.phone), action: business.phone ? `tel:${business.phone.replace(/[^\d+]/g, "")}` : null },
    { label: "Email", value: business.email, action: business.email ? `mailto:${business.email}` : null },
    { label: "Website", value: business.website, action: websiteUrl },
    { label: "Address", value: business.address || business.city, action: null },
  ];

  /** Save the business (+ owner) to the phone's contact list via the native form. */
  async function saveContact() {
    if (saving) return;
    setSaving(true);
    try {
      const contact = {
        contactType: Contacts.ContactTypes.Company,
        name: business.name,
        firstName: owner?.name || business.name,
        company: business.name,
        jobTitle: owner?.role || business.category || undefined,
        phoneNumbers: business.phone
          ? [{ label: "work", number: business.phone, isPrimary: true }]
          : undefined,
        emails: business.email ? [{ label: "work", email: business.email }] : undefined,
        urlAddresses: websiteUrl ? [{ label: "homepage", url: websiteUrl }] : undefined,
        note: owner?.name ? `Owner: ${owner.name}${owner.role ? ` · ${owner.role}` : ""}` : undefined,
      };
      // presentFormAsync shows the native "New contact" screen prefilled — the
      // user taps Save. No WRITE_CONTACTS permission needed.
      await Contacts.presentFormAsync(
        null,
        contact as unknown as Parameters<typeof Contacts.presentFormAsync>[1],
      );
    } catch {
      toastError("Couldn’t open contacts");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={s.panel}>
      {/* Owner profile */}
      {owner ? (
        <Card title="Owner" icon="person-circle-outline">
          <Touchable
            style={s.ownerRow}
            onPress={() =>
              router.push(
                profilePath({ id: owner.id, handle: owner.handle, selfId: myId }) as never,
              )
            }
          >
            <Avatar name={owner.name} uri={owner.avatarUrl} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={s.ownerNameRow}>
                <Text style={s.ownerName} numberOfLines={1}>
                  {owner.name}
                </Text>
                {owner.verified ? (
                  <VerifiedBadge size={14} />
                ) : null}
              </View>
              <Text style={s.ownerMeta} numberOfLines={1}>
                {[owner.role, owner.company || business.name].filter(Boolean).join(" · ") ||
                  "Business owner"}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
          </Touchable>
          <Touchable
            style={[s.btn, s.btnSoft, { marginTop: 12, alignSelf: "flex-start" }]}
            onPress={() => void onChat()}
            scaleTo={0.97}
            haptics="medium"
            accessibilityLabel={`Message ${business.name}`}
          >
            <MessageSquare size={14} color={colors.text} strokeWidth={2} />
            <Text style={s.btnSoftText}>Message business</Text>
          </Touchable>
        </Card>
      ) : null}

      <Card title="Contact center" icon="call-outline">
        {rows.map((r) => (
          <Touchable
            key={r.label}
            style={s.contactRow}
            onPress={() => {
              if (r.action) onOpen(r.action);
            }}
            disabled={!r.action}
            scaleTo={1}
            dimTo={r.action ? 0.6 : 1}
            haptics={r.action ? "light" : null}
            accessibilityLabel={`${r.label}: ${r.value || "not set"}`}
          >
            <Text style={s.contactLab}>{r.label}</Text>
            <Text style={s.contactVal}>{r.value || "—"}</Text>
          </Touchable>
        ))}
        <Touchable
          onPress={() => void saveContact()}
          disabled={saving}
          style={[s.btn, s.btnPrimary, { marginTop: 12, alignSelf: "flex-start" }]}
        >
          <UserPlus size={15} color={onColor(colors.blue)} strokeWidth={2} />
          <Text style={s.btnPrimaryText}>{saving ? "Opening…" : "Save contact"}</Text>
        </Touchable>
      </Card>
      {/*
        Opening hours. The workspace can set these but nothing rendered them on
        the public profile, so hours an owner entered were invisible to buyers.
      */}
      {business.hours ? (
        <Card title="Opening hours" icon="time-outline">
          <View style={s.hoursHead}>
            <View
              style={[
                s.openPill,
                {
                  backgroundColor:
                    openNow === true
                      ? colors.softMint
                      : openNow === false
                        ? colors.card2
                        : colors.softOrange,
                },
              ]}
            >
              <Text
                style={[
                  s.openPillText,
                  {
                    color:
                      openNow === true
                        ? colors.green
                        : openNow === false
                          ? colors.muted
                          : colors.orange,
                  },
                ]}
              >
                {openNow === true ? "Open now" : openNow === false ? "Closed now" : "Hours vary"}
              </Text>
            </View>
            <Text style={s.hoursToday}>{todayHoursLabel(business.hours)}</Text>
          </View>
          {WEEK.map(({ key, label }) => {
            const d = business.hours?.[key];
            const isToday = key === TODAY_KEY;
            return (
              <View key={key} style={s.hoursRow}>
                <Text style={[s.hoursDay, isToday && { color: colors.text, fontWeight: "800" }]}>
                  {label}
                </Text>
                <Text style={[s.hoursVal, isToday && { color: colors.text, fontWeight: "800" }]}>
                  {!d || d.closed ? "Closed" : `${d.open} – ${d.close}`}
                </Text>
              </View>
            );
          })}
          {business.hours.note ? (
            <Text style={s.hoursNote}>{business.hours.note}</Text>
          ) : null}
        </Card>
      ) : null}

      <Card title={`Map · ${business.city}`} icon="map-outline">
        {business.approxLocation ? (
          <Text style={[s.body, { marginBottom: 10 }]}>
            Approximate location — {business.city && business.city !== "—" ? business.city : business.district || "city centre"}.
            Directions search for the business by name.
          </Text>
        ) : null}
        {hasCoords(business) || (business.city && business.city !== "—") ? (
          <Touchable
            onPress={() => onOpen(directionsUrl(business))}
            style={[s.btn, s.btnPrimary]}
          >
            <Navigation size={16} color={onColor(colors.blue)} strokeWidth={2} />
            <Text style={s.btnPrimaryText}>Directions</Text>
          </Touchable>
        ) : (
          <Text style={s.body}>No map coordinates yet.</Text>
        )}
      </Card>
    </View>
  );
}

function Card({
  title,
  icon,
  children,
}: {
  title: string;
  icon: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <AppIcon name={icon} size={16} color={colors.muted} strokeWidth={2} />
        <Text style={s.cardHeadTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Empty({ title, copy }: { title: string; copy: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  /* Catalogue segmented control — Products / Photos */
  segWrap: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: colors.bg,
    borderRadius: 14,
    borderCurve: "continuous",
    padding: 4,
    marginHorizontal: 14,
    marginBottom: 10,
  },
  segBtn: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  segBtnOn: { backgroundColor: colors.surface },
  segText: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  segTextOn: { color: colors.text },

  /* Credentials chips (was the Certificates tab) */

  /* "See all" signpost rows */
  seeAllRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    marginTop: 4,
  },
  seeAllText: { color: colors.blue, fontSize: 14, fontWeight: "700" },

  /* Real review rows */
  reviewTop: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  reviewStars: { color: colors.gold, fontSize: 14, letterSpacing: 1 },

  page: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center" },

  /* Empty states for tabs with no published content */
  emptyPanel: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 26,
    paddingHorizontal: 20,
  },
  emptyPanelTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  emptyPanelBody: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  galleryCaption: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(0,0,0,0.45)",
  },

  /* Opening hours */
  hoursHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  openPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  openPillText: { fontSize: 11, fontWeight: "800" },
  hoursToday: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right",
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  hoursRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  hoursDay: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  hoursVal: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  hoursNote: {
    marginTop: 8,
    color: colors.muted3,
    fontSize: 12,
    lineHeight: 17,
    fontStyle: "italic",
  },
  missing: { color: colors.text, fontWeight: "800", fontSize: 16, marginBottom: 6 },
  missingBody: { color: colors.muted, fontSize: 13, textAlign: "center", marginBottom: 16, maxWidth: 280 },
  identityCard: {
    backgroundColor: colors.card,
    marginTop: -28,
    marginHorizontal: 12,
    borderRadius: 22,
    borderCurve: "continuous",
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: "#0B1626",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
  },
  avatarLift: { marginTop: -52 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" },
  catPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: "70%",
  },
  catPillText: { fontSize: 12, fontWeight: "700", flexShrink: 1 },
  placeRow: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
  placeText: { color: colors.muted, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  ctaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  gradBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    overflow: "hidden",
  },
  gradBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  softBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: alpha(colors.blue, 0.08),
    borderWidth: 1,
    borderColor: alpha(colors.blue, 0.22),
  },
  softBtnOn: { backgroundColor: alpha(colors.blue, 0.16), borderColor: colors.blue },
  softBtnText: { color: colors.blue, fontWeight: "800", fontSize: 14 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: alpha(colors.blue, 0.08),
    borderWidth: 1,
    borderColor: alpha(colors.blue, 0.22),
  },
  statsWrap: { paddingHorizontal: 12 },
  tabsWrap: {
    flexDirection: "row",
    marginHorizontal: 12,
    marginTop: 16,
    padding: 4,
    gap: 4,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tabBtn: {
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    overflow: "hidden",
  },
  tabText: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  tabTextOn: { color: "#fff", fontWeight: "800" },
  hero: {
    marginHorizontal: 12,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cover: { height: 110, width: "100%" },
  coverWrap: { width: "100%", overflow: "hidden", backgroundColor: colors.softBlue },
  coverDim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.15)" },
  coverFallback: { backgroundColor: colors.softBlue },
  heroBody: { padding: 14 },
  heroCard: { padding: 14 },
  avatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: 0,
    marginBottom: 10,
  },
  avatarRing: {
    borderRadius: 20,
    borderWidth: 3,
    borderColor: colors.surface,
    backgroundColor: colors.surface,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, maxWidth: "62%", justifyContent: "flex-end" },
  heroCtas: { flexDirection: "row", flexWrap: "wrap", gap: 6, maxWidth: "62%", justifyContent: "flex-end" },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },
  btnPrimary: { backgroundColor: colors.blue },
  btnPrimaryText: { color: onColor(colors.blue), fontWeight: "800", fontSize: 12 },
  btnSoft: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  btnSoftText: { color: colors.text, fontWeight: "800", fontSize: 12 },
  btnMarket: {
    backgroundColor: colors.softOrange,
    borderWidth: 1,
    borderColor: alpha(colors.market, 0.45),
  },
  btnMarketText: { color: colors.market, fontWeight: "800", fontSize: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  name: { color: colors.text, fontSize: 22, fontWeight: "800" },
  ownChip: {
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  ownChipText: { color: colors.blue, fontWeight: "800", fontSize: 11 },
  subline: { color: colors.muted, marginTop: 4, fontSize: 14, fontWeight: "600" },
  updatedLine: { color: colors.blue, fontSize: 11, fontWeight: "700", marginTop: 4 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: { color: colors.green, fontSize: 11, fontWeight: "800" },
  // paddingRight is generous on purpose: this row scrolls, and a chip cut flush
  // by the screen edge reads as broken layout rather than as more to the right.
  quickRow: { gap: 8, marginTop: 12, paddingRight: 20 },
  quick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  quickText: { color: colors.blue, fontWeight: "800", fontSize: 12 },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 14,
    paddingTop: 12,
  },
  stat: { width: "33.33%", paddingVertical: 6 },
  statVal: { color: colors.text, fontWeight: "800", fontSize: 14 },
  statLab: { color: colors.muted, fontSize: 11, fontWeight: "700", marginTop: 2 },
  tabBody: { paddingTop: 16 },
  panel: { paddingHorizontal: 14, gap: 12 },
  panelHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  panelTitle: { color: colors.text, fontWeight: "800", fontSize: 16 },
  link: { color: colors.blue, fontWeight: "800", fontSize: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  cardHeadTitle: { color: colors.text, fontWeight: "800", fontSize: 14 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  aiCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.softPurple,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: alpha(colors.ai, 0.35),
    padding: 14,
  },
  ring: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: colors.ai,
    alignItems: "center",
    justifyContent: "center",
  },
  ringWrap: { alignItems: "center", gap: 3 },
  ringVal: { color: colors.ai, fontWeight: "900", fontSize: 14 },
  ringLab: { color: colors.muted, fontSize: 10, fontWeight: "700" },
  aiTitle: { color: colors.text, fontWeight: "800", fontSize: 14 },
  aiSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
  aiBtn: {
    backgroundColor: colors.ai,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  aiBtnText: { color: onColor(colors.ai), fontWeight: "800", fontSize: 12 },
  prodRow: {
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  prodTitle: { color: colors.text, fontWeight: "800", fontSize: 14 },
  prodPrice: { color: colors.blue, fontWeight: "800", fontSize: 14, marginTop: 2 },
  prodMeta: { color: colors.muted, fontSize: 12, marginTop: 3 },
  prodCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  catRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  catThumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  catBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 6,
  },
  catNew: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  catQuote: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  catQuoteText: { color: onColor(colors.blue), fontSize: 12, fontWeight: "800" },
  featRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  featThumb: {
    width: 40,
    height: 40,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  svcCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  galleryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  galleryItem: {
    width: "47%",
    aspectRatio: 1.2,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  galleryLabel: { color: colors.text, fontWeight: "700", fontSize: 12 },
  reviewHead: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 8 },
  bigRating: { color: colors.text, fontSize: 40, fontWeight: "900" },
  stars: { color: colors.gold, fontSize: 16, letterSpacing: 2 },
  cardMeta: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  barLab: { width: 24, color: colors.muted, fontSize: 11, fontWeight: "700" },
  barTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
    overflow: "hidden",
  },
  barFill: { height: "100%", backgroundColor: colors.market, borderRadius: 4 },
  barPct: { width: 32, color: colors.muted, fontSize: 11, fontWeight: "700" },
  reviewCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginTop: 8,
    gap: 6,
  },
  contactRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  contactLab: { color: colors.muted, fontWeight: "700", fontSize: 12 },
  contactVal: { color: colors.text, fontWeight: "700", fontSize: 14, maxWidth: "60%", textAlign: "right" },
  ownerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  ownerNameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  ownerName: { color: colors.text, fontWeight: "800", fontSize: 14, flexShrink: 1 },
  ownerMeta: { marginTop: 2, color: colors.muted, fontWeight: "600", fontSize: 12 },
  empty: {
    margin: 14,
    padding: 24,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  emptyTitle: { color: colors.text, fontWeight: "800" },
  emptyCopy: { color: colors.muted, textAlign: "center", marginTop: 6, lineHeight: 18 },
  rating: { color: colors.gold, fontWeight: "800", fontSize: 12, marginTop: 4 },
}));
