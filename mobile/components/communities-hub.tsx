/**
 * The communities hub — your district community, then every member-made group.
 *
 * Lives here rather than in the route file because two places render it: the
 * `Clubs` bottom tab, which is the primary home for communities now that Explore
 * has moved onto the Home capsule, and the `/communities` route that older links,
 * notifications and "up" navigation still point at. Same screen, two entrances —
 * the tab has no back chevron and clears the floating tab bar, the pushed route
 * does have one.
 */
import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { ScreenEmpty } from "@/components/ui/layout";
import { Image } from "expo-image";
import {
  Plus,
  Search,
  XCircle,
  MessageSquare,
  CheckCircle2,
  Users,
  Check,
  MapPin,
  ArrowRight,
  UserPlus,
} from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import MessageCircle from "reicon-react-native/icons/MessageCircle";
import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  communityPathSlug,
  createCommunity,
  fetchCommunities,
  toggleJoinCommunity,
  type Community,
} from "@/lib/communities";
import { fetchClubPulse } from "@/lib/community-ops";
import { eventPath } from "@/lib/events";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { resolveDistrict } from "@/lib/districts";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { useT } from "@/providers/locale-provider";
import { toastError } from "@/lib/feedback";

type CommunitySegment = "all" | "joined" | "discover";

export function CommunitiesHub({
  /** Header wording — "Clubs" on the tab, "Communities" when pushed from a link. */
  title = "Communities",
  /** Rendered as a bottom tab: no back chevron, and room for the floating bar. */
  inTab = false,
}: {
  title?: string;
  inTab?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const t = useT();
  const reduceMotion = useReducedMotion();
  const { me } = useSession();
  const firstName = (me?.name || "").trim().split(/\s+/)[0] || "";

  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  // Cached so re-entering the hub paints the list instantly instead of spinning
  // through a fresh fetch every mount.
  const COMMUNITIES_KEY = key("communities");
  const {
    data: rows = [],
    loading,
    refresh: load,
  } = useCached(COMMUNITIES_KEY, fetchCommunities, { ttl: 60_000, persist: true });
  const [refreshing, setRefreshing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [category, setCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<CommunitySegment>("all");
  const scrollRef = useRef<ScrollView>(null);
  const toolsY = useRef(0);

  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function onJoin(c: Community) {
    const res = await toggleJoinCommunity(c.id, !!c.joined);
    if (res.error) return toastError(t("Could not update"), res.error);
    update<Community[]>(COMMUNITIES_KEY, (prev) =>
      prev.map((x) =>
        x.id === c.id
          ? {
              ...x,
              joined: res.joined,
              memberCount: Math.max(0, x.memberCount + (res.joined ? 1 : -1)),
              members: String(Math.max(0, x.memberCount + (res.joined ? 1 : -1))),
            }
          : x,
      ),
    );
  }

  async function onCreate() {
    setSaving(true);
    const res = await createCommunity({ name, blurb, category });
    setSaving(false);
    if (res.error || !res.community) {
      return toastError(t("Could not create"), res.error || t("Try again"));
    }
    setCreateOpen(false);
    setName("");
    setBlurb("");
    setCategory("");
    await load();
    router.push(`/community/${communityPathSlug(res.community)}` as never);
  }

  const isDistrict = (c: Community) =>
    (c.type || "").toLowerCase() === "district" || !!c.district;

  /**
   * An *official* district community — one of the ~700 place communities the
   * platform runs, and the only set collapsed into the single card at the top.
   * Everyone used to see every district in the Discover list; now a member sees
   * exactly one, their own, and browses every other community below it.
   *
   * `verified` has to be part of the test. A member creating a community picks a
   * state and district too, so testing `isDistrict` alone would hide their new
   * community from the list while the card — which only ever shows a verified
   * community — would never show it either, and it would vanish from the screen.
   */
  const isOfficialDistrict = (c: Community) => c.verified === true && isDistrict(c);

  /**
   * The member's own district community, resolved from their location — the
   * same rule web uses. The profile stores a city, not a district, so the city
   * goes through the district aliases first ("Secunderabad" → Hyderabad), then
   * exact-district-name matches beat loose ones. This is deliberately NOT "the
   * first official community they happen to have joined": a member who once
   * joined another district's community would otherwise be shown the wrong
   * district as their own. Join state is irrelevant here — the card shows a
   * Join button when they aren't a member yet.
   */
  const myCity = me?.city;
  const myOfficial = useMemo(() => {
    const ref = resolveDistrict(myCity);
    if (!ref) return null;
    const want = ref.name.toLowerCase();
    // Only a genuine platform-run district community can take the Official slot.
    // A member-made community could carry a district too, so require `verified`
    // (staff-only, and what the trust badge + auto-join hang off) — otherwise an
    // unofficial group sharing the district name could win the slot by list order.
    const pool = rows.filter(isOfficialDistrict);
    const dkey = (c: Community) => (c.district || c.name).trim().toLowerCase();
    return (
      pool.find((c) => (c.district || "").trim().toLowerCase() === want) ??
      pool.find((c) => c.name.trim().toLowerCase() === want) ??
      pool.find((c) => ref.aliases.includes(dkey(c))) ??
      pool.find((c) => ref.aliases.some((a) => a.length > 3 && dkey(c).includes(a))) ??
      null
    );
  }, [rows, myCity]);

  // Literally everything the card above does not show — member-made groups (even
  // one that named a district when it was created) and platform-run topic
  // communities alike. Being the exact complement of `isOfficialDistrict` is what
  // guarantees no community falls between the two sections.
  const groups = rows.filter((c) => !isOfficialDistrict(c));
  const joinedAll = rows.filter((c) => c.joined);
  const joinedGroups = groups.filter((c) => c.joined);
  const discoverGroups = groups.filter((c) => !c.joined);
  const joinedIds = useMemo(
    () => rows.filter((c) => c.joined).map((c) => c.id),
    [rows],
  );
  const PULSE_KEY = joinedIds.length ? key("club-pulse", [...joinedIds].sort().join(",")) : null;
  const { data: pulse } = useCached(PULSE_KEY, () => fetchClubPulse(joinedIds), {
    ttl: 60_000,
  });
  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((c) => {
        if (segment === "joined" && !c.joined) return false;
        if (segment === "discover" && c.joined) return false;
        if (!q) return true;
        return [c.name, c.category, c.blurb, c.location, c.activity]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (!!a.joined !== !!b.joined) return a.joined ? -1 : 1;
        if (!!a.activity !== !!b.activity) return a.activity ? -1 : 1;
        return b.memberCount - a.memberCount || a.name.localeCompare(b.name);
      });
  }, [groups, query, segment]);
  const filtering = !!query.trim() || segment !== "all";

  return (
    <View style={s.page}>
      {loading ? (
        <ActivityIndicator color={colors.blue} style={{ marginTop: H + 40 }} />
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.blue}
              progressViewOffset={H}
            />
          }
          contentContainerStyle={{
            paddingTop: H,
            // On the tab, the floating glass bar sits over the bottom of the page.
            paddingBottom: (inTab ? 96 : 40) + insets.bottom,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={reduceMotion ? undefined : FadeInDown.duration(260)}
            style={s.welcome}
          >
            <View style={s.welcomeOrb} />
            {/* One word for one thing. This screen used to say "circles" here,
                "clubs" in the tab, "community" in the buttons and "room" inside
                a club — four names for the same object, on screens meant for
                owners who do not use social apps. It is a club, everywhere. */}
            <Text style={s.welcomeEye}>{t("Clubs")}</Text>
            <Text style={s.welcomeTitle}>
              {joinedAll.length && firstName
                ? t("Welcome back, {name}").replace("{name}", firstName)
                : t("Meet other business owners")}
            </Text>
            <Text style={s.welcomeCopy}>
              {joinedAll.length
                ? t("Chat with other owners, ask a question, or see your next meeting.")
                : t("A club is a group of business owners. Join one to ask questions and meet people near you.")}
            </Text>
            <View style={s.pulseRow}>
              <PulseChip
                label={
                  joinedAll.length === 1
                    ? t("1 club")
                    : t("{n} clubs").replace("{n}", String(joinedAll.length))
                }
              />
              {pulse?.openQuestions ? (
                <PulseChip
                  label={
                    pulse.openQuestions === 1
                      ? t("1 open question")
                      : t("{n} open questions").replace("{n}", String(pulse.openQuestions))
                  }
                  tone="ask"
                />
              ) : null}
              {pulse?.nextEvent ? (
                <PulseChip
                  label={t("Next: {title}").replace("{title}", pulse.nextEvent.title)}
                  tone="event"
                  onPress={() =>
                    router.push(
                      eventPath({
                        id: pulse.nextEvent!.id,
                        slug: pulse.nextEvent!.slug || pulse.nextEvent!.id,
                        title: pulse.nextEvent!.title,
                      }) as never,
                    )
                  }
                />
              ) : null}
            </View>
            <View style={s.welcomeActions}>
              <Touchable
                onPress={() => {
                  if (joinedAll.length) {
                    const first =
                      myOfficial && myOfficial.joined ? myOfficial : joinedAll[0];
                    openTab(first, "chat");
                    return;
                  }
                  setSegment("discover");
                }}
                style={s.welcomePrimary}
                accessibilityLabel={joinedAll.length ? t("Open group chat") : t("Find a club")}
              >
                <MessageCircle size={16} color="#FFFFFF" weight="Filled" />
                <Text style={s.welcomePrimaryText}>
                  {joinedAll.length ? t("Open chat") : t("Find a club")}
                </Text>
              </Touchable>
              <Touchable
                onPress={() => setCreateOpen(true)}
                style={s.welcomeSecondary}
                accessibilityLabel={t("Start a club")}
              >
                <Plus size={17} color={colors.text} strokeWidth={2.4} />
                <Text style={s.welcomeSecondaryText}>{t("Start a club")}</Text>
              </Touchable>
            </View>
          </Animated.View>

          {/* Search & Segment Filters (Top Positioned) */}
          <View
            style={s.communityTools}
            onLayout={(event) => {
              toolsY.current = event.nativeEvent.layout.y;
            }}
          >
            <View style={s.searchBox}>
              <Search size={18} color={colors.muted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t("Search clubs, skills or industries")}
                placeholderTextColor={colors.muted}
                style={s.searchInput}
                returnKeyType="search"
                autoCapitalize="none"
              />
              {query ? (
                <Touchable
                  onPress={() => setQuery("")}
                  hitSlop={8}
                  haptics={null}
                  accessibilityLabel={t("Clear club search")}
                >
                  <XCircle size={18} color={colors.muted} strokeWidth={2} />
                </Touchable>
              ) : null}
            </View>
            <View style={s.segments}>
              <SegmentButton
                label={t("All")}
                count={groups.length}
                active={segment === "all"}
                onPress={() => setSegment("all")}
              />
              <SegmentButton
                label={t("My clubs")}
                count={joinedGroups.length}
                active={segment === "joined"}
                onPress={() => setSegment("joined")}
              />
              <SegmentButton
                label={t("Discover")}
                count={discoverGroups.length}
                active={segment === "discover"}
                onPress={() => setSegment("discover")}
              />
            </View>
          </View>

          {/* Render Sections Based on Active Filter */}
          {query.trim() ? (
            <>
              <Section
                title={t("Search results")}
                sub={`${filteredGroups.length} ${filteredGroups.length === 1 ? t("club") : t("clubs")} found`}
              />
              {filteredGroups.length === 0 ? (
                <Empty
                  title={t("No clubs match that search")}
                  copy={t("Try a different keyword, category, or clear search.")}
                  actionLabel={t("Clear search")}
                  onAction={() => setQuery("")}
                />
              ) : (
                <View style={s.communityList}>
                  {filteredGroups.map((c, i) => (
                    <Animated.View
                      key={c.id}
                      entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 5) * 35).duration(220)}
                    >
                      <CommunityCard
                        community={c}
                        onPress={() => open(c)}
                        onJoin={() => void onJoin(c)}
                        onChat={c.joined ? () => openTab(c, "chat") : undefined}
                        onAsk={c.joined ? () => openTab(c, "discussions") : undefined}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}
            </>
          ) : segment === "joined" ? (
            <>
              <Section
                title={t("My clubs")}
                sub={`${joinedGroups.length} ${joinedGroups.length === 1 ? t("club") : t("clubs")} joined`}
              />
              {joinedGroups.length === 0 ? (
                <Empty
                  title={t("No clubs joined yet")}
                  copy={t("Explore industry and topic groups below to connect with peers.")}
                  actionLabel={t("Discover clubs")}
                  onAction={() => setSegment("discover")}
                />
              ) : (
                <View style={s.communityList}>
                  {joinedGroups.map((c, i) => (
                    <Animated.View
                      key={c.id}
                      entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 5) * 30).duration(200)}
                    >
                      <CommunityCard
                        community={c}
                        onPress={() => open(c)}
                        onJoin={() => void onJoin(c)}
                        onChat={() => openTab(c, "chat")}
                        onAsk={() => openTab(c, "discussions")}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}
            </>
          ) : segment === "discover" ? (
            <>
              <Section
                title={t("Discover clubs")}
                sub={`${discoverGroups.length} ${discoverGroups.length === 1 ? t("club") : t("clubs")} to explore`}
              />
              {discoverGroups.length === 0 ? (
                <Empty
                  title={t("You're in every club!")}
                  copy={t("Start a new club for your trade or city.")}
                  actionLabel={t("Start a club")}
                  onAction={() => setCreateOpen(true)}
                />
              ) : (
                <View style={s.communityList}>
                  {discoverGroups.map((c, i) => (
                    <Animated.View
                      key={c.id}
                      entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 5) * 35).duration(220)}
                    >
                      <CommunityCard
                        community={c}
                        onPress={() => open(c)}
                        onJoin={() => void onJoin(c)}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}
            </>
          ) : (
            /* Default "All" view with clear single-pass hierarchy */
            <>
              {/* 1. Official District Hub */}
              {myOfficial ? (
                <>
                  <Section
                    title={t("Your district club")}
                    sub={t("The official club for your area, run by Unikbiz")}
                  />
                  <DistrictCard
                    community={myOfficial}
                    onPress={() => open(myOfficial)}
                    onJoin={() => void onJoin(myOfficial)}
                    onChat={() => openTab(myOfficial, "chat")}
                  />
                </>
              ) : null}

              {/* 2. Joined Clubs */}
              {joinedGroups.length > 0 ? (
                <>
                  <Section
                    title={t("Your clubs")}
                    sub={t("Tap a club to open chat or discussions")}
                  />
                  <View style={s.continueList}>
                    {joinedGroups.map((c, i) => (
                      <Animated.View
                        key={c.id}
                        entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 5) * 30).duration(200)}
                      >
                        <ContinueRow
                          community={c}
                          onOpen={() => open(c)}
                          onChat={() => openTab(c, "chat")}
                          onAsk={() => openTab(c, "discussions")}
                        />
                      </Animated.View>
                    ))}
                  </View>
                </>
              ) : null}

              {/* 3. Discover Other Clubs */}
              {discoverGroups.length > 0 ? (
                <>
                  <Section
                    title={t("Discover clubs")}
                    sub={t("Industry and topic groups worth joining")}
                  />
                  <View style={s.communityList}>
                    {discoverGroups.map((c, i) => (
                      <Animated.View
                        key={c.id}
                        entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 5) * 35).duration(220)}
                      >
                        <CommunityCard
                          community={c}
                          onPress={() => open(c)}
                          onJoin={() => void onJoin(c)}
                        />
                      </Animated.View>
                    ))}
                  </View>
                </>
              ) : groups.length === 0 ? (
                <Empty
                  title={t("No clubs yet")}
                  copy={t("Clubs started by members appear here. Start the first one for your trade or your city.")}
                  actionLabel={t("Start a club")}
                  onAction={() => setCreateOpen(true)}
                />
              ) : null}
            </>
          )}
        </Animated.ScrollView>
      )}

      <GlassHeader
        title={title}
        back={!inTab}
        scrollY={scrollY}
        actions={
          <GlassHeaderAction name="add" onPress={() => setCreateOpen(true)} label={t("Start a club")} />
        }
      />

      <Modal visible={createOpen} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setCreateOpen(false)}>
        {/* Plain View, not KeyboardAvoidingView: the sheet is already lifted by
          useKeyboardInset(). Keeping both stacked the two corrections on iOS
          and pushed the sheet a whole keyboard too high. */}
        <View style={s.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCreateOpen(false)} />
          <View style={[s.modalSheet, { marginBottom: kb, paddingBottom: kb > 0 ? 16 : Math.max(insets.bottom, 16) }]}>
            {/* Every string here was raw English while its neighbours went
                through t() — so a Hindi or Telugu member met an English form. */}
            <Text style={s.modalTitle}>{t("Start a club")}</Text>
            <Text style={s.modalSub}>
              {t("Other owners will see this and decide whether to join.")}
            </Text>
            <Field
              label={t("Club name")}
              value={name}
              onChangeText={setName}
              placeholder={t("e.g. Surat Textile Exporters")}
            />
            <Field
              label={t("Trade or place")}
              value={category}
              onChangeText={setCategory}
              placeholder={t("Textiles, Local, Manufacturing…")}
            />
            <Field
              label={t("What is this club for?")}
              value={blurb}
              onChangeText={setBlurb}
              placeholder={t("e.g. Textile exporters in Surat helping each other with buyers and shipping")}
              multiline
            />
            <View style={s.modalActions}>
              <Touchable onPress={() => setCreateOpen(false)} style={s.modalCancel}>
                <Text style={s.modalCancelText}>{t("Cancel")}</Text>
              </Touchable>
              <Touchable
                onPress={() => void onCreate()}
                disabled={saving || !name.trim()}
                style={[s.modalSave, (!name.trim() || saving) && { opacity: 0.5 }]}
              >
                <Text style={s.modalSaveText}>{saving ? t("Creating…") : t("Create club")}</Text>
              </Touchable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function open(c: Community) {
  router.push(`/community/${communityPathSlug(c)}` as never);
}

function openTab(c: Community, tab: "chat" | "discussions") {
  router.push({
    pathname: "/community/[slug]",
    params: { slug: communityPathSlug(c), tab },
  } as never);
}

function SegmentButton({
  label,
  count,
  active,
  onPress,
}: {
  label: string;
  count: number;
  active: boolean;
  onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Touchable
      onPress={onPress}
      selected={active}
      accessibilityRole="tab"
      style={[s.segment, active && s.segmentActive]}
    >
      <Text style={[s.segmentText, active && s.segmentTextActive]}>{label}</Text>
      <Text style={[s.segmentCount, active && s.segmentCountActive]}>{count}</Text>
    </Touchable>
  );
}

function Section({ title, sub }: { title: string; sub: string }) {
  const s = useStyles();

  return (
    <View style={s.sectionHead}>
      <Text style={s.sectionTitle}>{title}</Text>
      <Text style={s.sectionSub}>{sub}</Text>
    </View>
  );
}

function Empty({
  title,
  copy,
  actionLabel,
  onAction,
}: {
  title: string;
  copy: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const s = useStyles();

  return (
    <ScreenEmpty title={title} body={copy} cta={actionLabel} onCta={onAction} />
  );
}

/**
 * The member's own district community — the platform's own group for their
 * area, so it must not look like one more row in a list. Mirrors the web card:
 * an accent rail, a solid initials tile, the name with a single "Official"
 * pill (the section heading above already says "Your district", so nothing is
 * stated twice), the place and member count, and one primary action.
 */
function PulseChip({
  label,
  tone = "default",
  onPress,
}: {
  label: string;
  tone?: "default" | "ask" | "event";
  onPress?: () => void;
}) {
  const s = useStyles();
  const inner = (
    <View
      style={[
        s.pulseChip,
        tone === "ask" && s.pulseChipAsk,
        tone === "event" && s.pulseChipEvent,
      ]}
    >
      <Text style={s.pulseChipText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
  if (!onPress) return inner;
  return (
    <Touchable onPress={onPress} haptics="selection" accessibilityLabel={label}>
      {inner}
    </Touchable>
  );
}

function ContinueRow({
  community: c,
  onOpen,
  onChat,
  onAsk,
}: {
  community: Community;
  onOpen: () => void;
  onChat: () => void;
  onAsk: () => void;
}) {
  const s = useStyles();
  const t = useT();
  return (
    <View style={s.continueRow}>
      <Touchable onPress={onOpen} style={s.continueMain} accessibilityLabel={c.name}>
        <Avatar name={c.name} uri={c.avatarUrl} size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.continueName} numberOfLines={1}>
            {c.name}
          </Text>
          <Text style={s.continueMeta} numberOfLines={1}>
            {c.activity || `${c.members} ${t("members")} · ${c.category || t("Business")}`}
          </Text>
        </View>
      </Touchable>
      <Touchable onPress={onChat} style={s.continueChat} accessibilityLabel={t("Chat now")}>
        <MessageSquare size={15} color="#fff" strokeWidth={2.2} />
        <Text style={s.continueChatText}>{t("Chat")}</Text>
      </Touchable>
      <Touchable onPress={onAsk} style={s.continueAsk} accessibilityLabel={t("Ask a question")}>
        <Text style={s.continueAskText}>{t("Ask")}</Text>
      </Touchable>
    </View>
  );
}

function DistrictCard({
  community: c,
  onPress,
  onJoin,
  onChat,
}: {
  community: Community;
  onPress: () => void;
  onJoin: () => void;
  onChat: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const t = useT();
  const initials = c.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const meta = [c.location, `${c.members} ${c.members === "1" ? "member" : "members"}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <Touchable onPress={onPress} style={s.districtCard}>
      <View style={s.districtRail} />
      <View style={s.districtBody}>
        <View style={s.districtTop}>
          <View style={s.districtTile}>
            <Text style={s.districtTileText}>{initials}</Text>
          </View>
          <View style={s.districtHead}>
            <View style={s.districtNameLine}>
              <Text style={s.districtName} numberOfLines={1}>
                {c.name}
              </Text>
              <View style={s.officialPill}>
                <CheckCircle2 size={11} color={colors.blue} strokeWidth={2.2} />
                <Text style={s.officialPillText}>{t("OFFICIAL")}</Text>
              </View>
            </View>
            <Text style={s.districtMeta} numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </View>
        <Text style={s.districtCopy} numberOfLines={2}>
          Meet nearby owners and hear what’s happening in {c.district || c.name}.
        </Text>
        <Touchable
          onPress={c.joined ? onChat : onJoin}
          haptics={c.joined ? "medium" : "success"}
          style={[s.districtCta, c.joined && s.districtCtaGhost]}
        >
          <Text style={[s.districtCtaText, c.joined && s.districtCtaGhostText]}>
            {c.joined ? "Chat now" : "Join your district"}
          </Text>
          {c.joined ? (
            <MessageSquare size={14} color={colors.text} strokeWidth={2.2} />
          ) : (
            <ArrowRight size={14} color="#fff" strokeWidth={2.2} />
          )}
        </Touchable>
      </View>
    </Touchable>
  );
}

function CommunityCard({
  community: c,
  onPress,
  onJoin,
  onChat,
  onAsk,
}: {
  community: Community;
  onPress: () => void;
  onJoin: () => void;
  onChat?: () => void;
  onAsk?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const t = useT();
  const description =
    c.blurb ||
    t("Get practical answers from people in {category}.").replace(
      "{category}",
      c.category || t("this field"),
    );

  return (
    <Touchable onPress={onPress} style={s.card}>
      {c.coverUrl ? (
        <Image source={{ uri: c.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : (
        /* Platform wash, not the club's own accent. Accents are seeded per club
           right around the hue circle, so a grid of coverless clubs came out as
           a patchwork of colours belonging to no palette this app uses. */
        <View style={[s.cardCover, { backgroundColor: colors.softBlue }]}>
          <View style={[s.cardCoverOrb, { backgroundColor: colors.blue + "14" }]} />
          <Users size={26} color={colors.blue} strokeWidth={1.8} />
        </View>
      )}
      <View style={s.cardBody}>
        <View style={s.cardHead}>
          <Avatar name={c.name} uri={c.avatarUrl} size={48} />
          <View style={s.cardHeading}>
            <View style={s.nameLine}>
              <Text style={s.cardName} numberOfLines={1}>
                {c.name}
              </Text>
              {c.verified ? (
                <CheckCircle2 size={15} color={colors.blue} strokeWidth={2.2} />
              ) : null}
            </View>
            <Text style={s.cardMeta} numberOfLines={1}>
              {c.members} {t("members")} · {c.category || t("Business")}
            </Text>
          </View>
          {c.joined ? (
            <View style={s.joinedPill}>
              <Check size={11} color={colors.green} strokeWidth={2.4} />
              <Text style={s.joinedPillText}>{t("Joined")}</Text>
            </View>
          ) : c.membership === "Paid" ? (
            <View style={s.paidPill}>
              <Text style={s.paidPillText}>{t("Paid")}</Text>
            </View>
          ) : null}
        </View>
        <Text style={s.cardDescription} numberOfLines={2}>
          {description}
        </Text>
        <View style={s.cardSignals}>
          <View style={s.signal}>
            <View style={s.liveDot} />
            <Text style={s.signalText} numberOfLines={1}>
              {c.activity || (c.online ? `${c.online} ${t("online")}` : t("Open for conversation"))}
            </Text>
          </View>
          {c.location ? (
            <View style={s.signal}>
              <MapPin size={13} color={colors.muted} strokeWidth={2} />
              <Text style={s.signalText} numberOfLines={1}>{c.location}</Text>
            </View>
          ) : null}
        </View>
        <View style={s.cardActions}>
          {c.joined && onChat ? (
            <>
              <Touchable onPress={onChat} style={s.chatBtn} accessibilityLabel={`${t("Chat now")} ${c.name}`}>
                <MessageSquare size={16} color="#FFFFFF" strokeWidth={2} />
                <Text style={s.chatBtnText}>{t("Chat now")}</Text>
              </Touchable>
              {onAsk ? (
                <Touchable onPress={onAsk} style={s.openBtn} accessibilityLabel={t("Ask a question")}>
                  <Text style={s.openBtnText}>{t("Ask")}</Text>
                </Touchable>
              ) : (
                <Touchable onPress={onPress} style={s.openBtn} accessibilityLabel={`${t("View")} ${c.name}`}>
                  <Text style={s.openBtnText}>{t("View")}</Text>
                  <ArrowRight size={15} color={colors.text} strokeWidth={2.4} />
                </Touchable>
              )}
            </>
          ) : (
            <>
              <Touchable
                onPress={onJoin}
                haptics="success"
                style={s.joinFull}
                accessibilityLabel={`${t("Join club")} ${c.name}`}
              >
                <UserPlus size={16} color="#FFFFFF" strokeWidth={2} />
                <Text style={s.joinFullText}>{t("Join club")}</Text>
              </Touchable>
              <Touchable onPress={onPress} style={s.openBtn} accessibilityLabel={`${t("View")} ${c.name}`}>
                <Text style={s.openBtnText}>{t("View")}</Text>
                <ArrowRight size={15} color={colors.text} strokeWidth={2.4} />
              </Touchable>
            </>
          )}
        </View>
      </View>
    </Touchable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        style={[s.fieldInput, multiline && { minHeight: 88, textAlignVertical: "top" }]}
      />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  sectionHead: { paddingHorizontal: 20, marginTop: 18, marginBottom: 10 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
  sectionSub: { color: colors.muted, fontSize: 14, marginTop: 2, fontWeight: "600" },

  /* ── Engagement intro ──────────────────────────────────────────────── */
  welcome: {
    marginHorizontal: 20,
    marginTop: 12,
    padding: 18,
    borderRadius: 22,
    borderCurve: "continuous",
    backgroundColor: colors.softBlue,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.blue + "33",
    overflow: "hidden",
    boxShadow: shadow(0, 10, 28, colors.blue, 0.18),
  },
  welcomeOrb: {
    position: "absolute",
    width: 150,
    height: 150,
    borderRadius: 75,
    right: -55,
    top: -70,
    backgroundColor: colors.blue + "15",
    borderWidth: 1,
    borderColor: colors.blue + "1F",
  },
  welcomeEye: {
    color: colors.blue,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  welcomeTitle: {
    marginTop: 5,
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  welcomeCopy: {
    marginTop: 6,
    maxWidth: 330,
    color: colors.muted,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 19,
  },
  pulseRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  pulseChip: {
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pulseChipAsk: { backgroundColor: colors.softGold, borderColor: "transparent" },
  pulseChipEvent: { backgroundColor: colors.softBlue, borderColor: "transparent" },
  pulseChipText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  continueList: { paddingHorizontal: 20, gap: 8 },
  continueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 16,
    borderCurve: "continuous",
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    boxShadow: shadow(0, 6, 16, colors.text, 0.06),
  },
  continueMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 },
  continueName: { color: colors.text, fontSize: 14, fontWeight: "600", flexShrink: 1, minWidth: 0 },
  continueMeta: { color: colors.muted, fontSize: 14, fontWeight: "600", marginTop: 2 },
  continueChat: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: colors.blue,
  },
  continueChatText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  continueAsk: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: colors.card2,
  },
  continueAskText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  welcomeActions: { flexDirection: "row", gap: 9, marginTop: 15 },
  welcomePrimary: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  welcomePrimaryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  welcomeSecondary: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 13,
    borderRadius: 13,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  welcomeSecondaryText: { color: colors.text, fontSize: 14, fontWeight: "600" },

  /* ── Find and filter ───────────────────────────────────────────────── */
  communityTools: {
    marginHorizontal: 20,
    marginTop: 22,
    padding: 10,
    borderRadius: 18,
    borderCurve: "continuous",
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  searchBox: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: colors.card2,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  segments: { flexDirection: "row", gap: 6, marginTop: 9 },
  segment: {
    flex: 1,
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 7,
    borderRadius: 12,
  },
  segmentActive: { backgroundColor: colors.text },
  segmentText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  segmentTextActive: { color: colors.card },
  segmentCount: { color: colors.muted, fontSize: 10, fontWeight: "700" },
  segmentCountActive: { color: colors.card, opacity: 0.7 },

  /* ── Your district card ─────────────────────────────────────────────── */
  districtCard: {
    marginHorizontal: 20,
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    boxShadow: shadow(0, 8, 20, colors.blue, 0.12),
  },
  // The rail is what separates "the platform's own" from an ordinary card at a
  // glance, before a single word is read.
  districtRail: { width: 4, backgroundColor: colors.blue },
  districtBody: { flex: 1, padding: 14, gap: 10 },
  districtTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  districtTile: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  districtTileText: { color: "#fff", fontWeight: "700", fontSize: 16, letterSpacing: -0.3 },
  districtHead: { flex: 1, minWidth: 0 },
  districtNameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  districtName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  officialPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.softBlue,
  },
  officialPillText: {
    color: colors.blue,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  districtMeta: { color: colors.muted, fontSize: 14, marginTop: 3, fontWeight: "600" },
  districtCopy: { color: colors.muted, fontSize: 14, lineHeight: 18 },
  districtCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  districtCtaGhost: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  districtCtaText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  districtCtaGhostText: { color: colors.text },
  // Name and badge sit on one line; the name shrinks so a long name never pushes
  // the badge out of view.
  nameLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  communityList: {
    paddingHorizontal: 20,
    gap: 10,
  },
  card: {
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: "hidden",
    boxShadow: shadow(0, 8, 18, colors.text, 0.07),
  },
  cardCover: {
    height: 64,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.softBlue,
    overflow: "hidden",
  },
  cardCoverOrb: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    right: -26,
    top: -72,
  },
  cardBody: { padding: 13 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: -28 },
  cardHeading: { flex: 1, minWidth: 0, paddingTop: 27 },
  cardName: { color: colors.text, fontWeight: "600", fontSize: 14, flexShrink: 1 },
  cardMeta: { color: colors.muted, fontSize: 14, fontWeight: "600", marginTop: 2 },
  joinedPill: {
    marginTop: 27,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.softMint,
  },
  joinedPillText: { color: colors.green, fontSize: 10, fontWeight: "600" },
  paidPill: {
    marginTop: 27,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.softGold,
  },
  paidPillText: { color: "#B45309", fontSize: 10, fontWeight: "600" },
  cardDescription: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 18,
    marginTop: 10,
  },
  cardSignals: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
    marginTop: 9,
  },
  signal: { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "70%" },
  signalText: { color: colors.muted, fontSize: 10, fontWeight: "700", flexShrink: 1 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.green },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 12 },
  joinFull: {
    flex: 1,
    minHeight: 42,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    backgroundColor: colors.blue,
    borderRadius: 12,
    alignItems: "center",
  },
  joinFullText: { color: "#FFFFFF", fontWeight: "600", fontSize: 14 },
  chatBtn: {
    flex: 1,
    minHeight: 42,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  chatBtnText: { color: "#FFFFFF", fontWeight: "600", fontSize: 14 },
  openBtn: {
    minWidth: 92,
    minHeight: 42,
    flexDirection: "row",
    gap: 5,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: colors.card2,
  },
  openBtnText: { color: colors.text, fontWeight: "600", fontSize: 14 },
  empty: {
    marginHorizontal: 20,
    padding: 22,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  emptyTitle: { color: colors.text, fontWeight: "600", fontSize: 14, textAlign: "center" },
  emptyCopy: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: 6, lineHeight: 18 },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  emptyBtnText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
  },
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: "600" },
  modalSub: { color: colors.muted, fontSize: 14, marginTop: 4, marginBottom: 16 },
  fieldLabel: { color: colors.muted, fontSize: 14, fontWeight: "600", marginBottom: 6 },
  fieldInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: colors.text,
    backgroundColor: colors.bg,
    fontSize: 14,
  },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 8 },
  modalCancel: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: { color: colors.muted, fontWeight: "600" },
  modalSave: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSaveText: { color: "#fff", fontWeight: "600" },
}));
