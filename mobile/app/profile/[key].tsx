/**
 * Public member profile — web /profile/[username] parity.
 * Framer / Figma density: cover hero, trust chrome, connect, tabs, posts.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { PostCard } from "@/components/post-card";
import {
  acceptConnectionRemote,
  avgBusinessRating,
  buildPublicProfileSummary,
  ensureDmConversation,
  fetchConnectionStatus,
  fetchMyPosts,
  fetchMyProducts,
  fetchProfileBusinesses,
  fetchPublicProfile,
  fetchPublicProfileNetwork,
  formatJoined,
  profilePath,
  requestConnectionRemote,
  revokeConnectionRemote,
  trustFromProfile,
  websiteHref,
  type ConnState,
  type ProfileBusiness,
  type ProfileProduct,
  type PublicConnectionPeer,
  type PublicProfile,
} from "@/lib/profiles";
import type { FeedPost } from "@/lib/types";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastInfo, toastSuccess } from "@/lib/feedback";

type Tab = "about" | "business" | "posts" | "network" | "products";

const TABS: { id: Tab; label: string }[] = [
  { id: "about", label: "About" },
  { id: "business", label: "Business" },
  { id: "posts", label: "Posts" },
  { id: "products", label: "Products" },
  { id: "network", label: "Network" },
];

export default function PublicProfileScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const { key } = useLocalSearchParams<{ key: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [businesses, setBusinesses] = useState<ProfileBusiness[]>([]);
  const [products, setProducts] = useState<ProfileProduct[]>([]);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [peers, setPeers] = useState<PublicConnectionPeer[]>([]);
  const [connectionCount, setConnectionCount] = useState(0);
  const [conn, setConn] = useState<ConnState>("none");
  const [connBusy, setConnBusy] = useState(false);
  const [msgBusy, setMsgBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>("about");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    const res = await fetchPublicProfile(String(key));
    if (!res.profile) {
      setError(res.error || "Profile not found");
      setProfile(null);
      setLoading(false);
      return;
    }
    if (myId && res.profile.id === myId) {
      router.replace("/(tabs)/profile" as never);
      return;
    }
    setProfile(res.profile);
    setError(null);

    const pid = res.profile.id;
    const biz = await fetchProfileBusinesses(pid);
    setBusinesses(biz);
    const names = biz.map((b) => b.name).concat(res.profile.company || "").filter(Boolean);

    const [network, userPosts, prods, status] = await Promise.all([
      fetchPublicProfileNetwork(pid, { limit: 12 }),
      fetchMyPosts(pid, 20),
      fetchMyProducts(pid, names),
      myId ? fetchConnectionStatus(myId, pid) : Promise.resolve("none" as ConnState),
    ]);

    setConnectionCount(network.connectionCount);
    setPeers(network.peers);
    setPosts(userPosts);
    setProducts(prods);
    setConn(status);
    setLoading(false);
  }, [key, myId]);

  useEffect(() => {
    void load();
  }, [load]);

  const primary = businesses[0] ?? null;
  const { rating: avgRating, reviewCount } = useMemo(
    () => avgBusinessRating(businesses),
    [businesses],
  );
  const trust = useMemo(
    () =>
      trustFromProfile(profile, primary, {
        productCount: products.length,
        reviewCount,
        rating: avgRating,
        responseLabel: "—",
        responseRate: 0,
      }),
    [profile, primary, products.length, reviewCount, avgRating],
  );
  const summaryLines = useMemo(() => {
    if (!profile) return [];
    return buildPublicProfileSummary(profile, {
      businessCount: businesses.length,
      avgRating,
      reviewCount,
      connectionCount,
    });
  }, [profile, businesses.length, avgRating, reviewCount, connectionCount]);

  const joined = formatJoined(profile?.joinedAt);
  const isConnected = conn === "connected";

  async function shareProfile() {
    if (!profile) return;
    try {
      await Share.share({
        message: `${profile.name}${profile.headline ? ` — ${profile.headline}` : ""}\n@${profile.handle} on Unikbiz`,
        title: profile.name,
      });
    } catch {
      /* cancelled */
    }
  }

  async function onConnect() {
    if (!myId || !profile) {
      return toastInfo("Sign in", "Sign in to send connection requests.");
    }
    if (connBusy) return;
    setConnBusy(true);
    try {
      if (conn === "none") {
        const res = await requestConnectionRemote(myId, profile.id);
        if (res.error) toastError("Could not connect", res.error);
        else {
          setConn(res.state || "requested");
          if (res.state === "connected") {
            toastSuccess("Connected", `You're now connected with ${profile.name}`);
          }
        }
      } else if (conn === "incoming") {
        const res = await acceptConnectionRemote(myId, profile.id);
        if (res.error) toastError("Could not accept", res.error);
        else {
          setConn("connected");
          setConnectionCount((n) => n + 1);
        }
      } else if (conn === "requested" || conn === "connected") {
        const ok = await confirm({
          title: conn === "connected" ? `Disconnect from ${profile.name}?` : "Cancel request?",
          message:
            conn === "connected"
              ? "You can send a new request later."
              : "They will no longer see your pending request.",
          confirmLabel: conn === "connected" ? "Disconnect" : "Cancel request",
          cancelLabel: "Keep",
          tone: "danger",
        });
        if (ok) {
          const res = await revokeConnectionRemote(myId, profile.id);
          if (res.error) toastError("Error", res.error);
          else {
            if (conn === "connected") {
              setConnectionCount((n) => Math.max(0, n - 1));
            }
            setConn("none");
          }
        }
      }
    } finally {
      setConnBusy(false);
    }
  }

  async function onMessage() {
    if (!profile) return;
    if (!myId) {
      return toastInfo("Sign in", "Sign in to message members.");
    }
    setMsgBusy(true);
    try {
      const res = await ensureDmConversation(profile.id);
      if (res.error || !res.conversationId) {
        toastError("Could not open chat", res.error || "Try again from Messages.");
        return;
      }
      router.push(`/chat/${res.conversationId}` as never);
    } finally {
      setMsgBusy(false);
    }
  }

  if (loading) {
    return (
      <View style={[s.page, s.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.blue} size="large" />
        <Text style={s.loadingCopy}>Loading profile…</Text>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[s.page, s.centered, { paddingTop: insets.top }]}>
        <View style={s.emptyIcon}>
          <Ionicons name="person-outline" size={32} color={colors.danger} />
        </View>
        <Text style={s.emptyTitle}>{error || "Profile not found"}</Text>
        <Text style={s.emptySub}>
          This member may have changed their username, or the link is outdated.
        </Text>
        <Pressable onPress={() => router.back()} style={s.primaryBtn}>
          <Text style={s.primaryBtnText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const aboutText = profile.about?.trim() || profile.bio?.trim() || "";
  const connectLabel =
    conn === "connected"
      ? "Connected"
      : conn === "requested"
        ? "Requested"
        : conn === "incoming"
          ? "Accept"
          : "Connect";
  const connectIcon: keyof typeof Ionicons.glyphMap =
    conn === "connected"
      ? "checkmark"
      : conn === "requested"
        ? "time-outline"
        : conn === "incoming"
          ? "person-add"
          : "person-add-outline";

  return (
    <View style={s.page}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 48 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.blue}
            progressViewOffset={insets.top}
          />
        }
      >
        {/* ── Cover hero ── */}
        <View style={s.coverWrap}>
          {profile.coverUrl ? (
            <Image source={{ uri: profile.coverUrl }} style={s.cover} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={
                isDark
                  ? ["#0F1C33", "#1A1230", "#042F2E"]
                  : ["#1D4ED8", "#6366F1", "#0EA5E9"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.cover}
            />
          )}
          <LinearGradient
            colors={["rgba(0,0,0,0.45)", "transparent", "transparent"]}
            style={StyleSheet.absoluteFill}
          />

          {/* Floating chrome */}
          <View style={[s.coverChrome, { paddingTop: Math.max(insets.top, 10) }]}>
            <Pressable onPress={() => router.back()} style={s.chromeBtn} hitSlop={8}>
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
            <Text style={s.chromeTitle} numberOfLines={1}>
              @{profile.handle}
            </Text>
            <Pressable onPress={() => void shareProfile()} style={s.chromeBtn} hitSlop={8}>
              <Ionicons name="share-outline" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>

        {/* ── Identity card ── */}
        <View style={s.identityCard}>
          <View style={s.avatarRow}>
            <View style={s.avatarRing}>
              <Avatar name={profile.name} uri={profile.avatarUrl} size={92} />
            </View>
            <View style={s.ctaCompact}>
              <Pressable
                onPress={() => void onConnect()}
                disabled={connBusy}
                style={[
                  s.connectBtn,
                  conn === "connected" && s.connectBtnOn,
                  conn === "requested" && s.connectBtnPending,
                ]}
              >
                {connBusy ? (
                  <ActivityIndicator color={conn === "none" || conn === "incoming" ? "#fff" : colors.blue} size="small" />
                ) : (
                  <>
                    <Ionicons
                      name={connectIcon}
                      size={15}
                      color={
                        conn === "none" || conn === "incoming" ? "#fff" : colors.blue
                      }
                    />
                    <Text
                      style={[
                        s.connectBtnText,
                        (conn === "connected" || conn === "requested") && {
                          color: colors.blue,
                        },
                      ]}
                    >
                      {connectLabel}
                    </Text>
                  </>
                )}
              </Pressable>
              {conn === "incoming" ? (
                <Pressable
                  onPress={() => {
                    if (!myId) return;
                    void revokeConnectionRemote(myId, profile.id).then(() => setConn("none"));
                  }}
                  style={s.declineBtn}
                >
                  <Ionicons name="close" size={16} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {conn === "connected" ? (
            <View style={s.connBanner}>
              <Ionicons name="checkmark-circle" size={14} color={colors.green} />
              <Text style={s.connBannerText}>You are connected</Text>
            </View>
          ) : conn === "requested" ? (
            <View style={[s.connBanner, s.connBannerPending]}>
              <Ionicons name="time-outline" size={14} color={colors.orange} />
              <Text style={[s.connBannerText, { color: colors.orange }]}>
                Request pending
              </Text>
            </View>
          ) : conn === "incoming" ? (
            <View style={[s.connBanner, s.connBannerPending]}>
              <Ionicons name="mail-outline" size={14} color={colors.blue} />
              <Text style={[s.connBannerText, { color: colors.blue }]}>
                Wants to connect with you
              </Text>
            </View>
          ) : null}

          <View style={s.nameRow}>
            <Text style={s.name}>{profile.name}</Text>
            {profile.verified ? (
              <Ionicons name="checkmark-circle" size={20} color={colors.blue} />
            ) : null}
          </View>

          <View style={s.trustRow}>
            <View style={s.trustPill}>
              <Ionicons name="shield-checkmark" size={12} color={colors.blue} />
              <Text style={s.trustPillText}>Trust {trust.score}</Text>
            </View>
            <View style={s.levelDots}>
              {Array.from({ length: 5 }).map((_, i) => (
                <View
                  key={i}
                  style={[s.levelDot, i < trust.level && s.levelDotOn]}
                />
              ))}
            </View>
            <Text style={s.handleChip}>@{profile.handle}</Text>
          </View>

          <Text style={s.roleLine}>
            {[profile.role || "Unikbiz member", profile.company].filter(Boolean).join(" · ")}
          </Text>
          {profile.headline ? <Text style={s.headline}>{profile.headline}</Text> : null}

          {primary ? (
            <Pressable
              style={s.primaryBiz}
              onPress={() =>
                router.push(
                  (primary.slug ? `/business/${primary.slug}` : `/business/${primary.id}`) as never,
                )
              }
            >
              <Ionicons name="business-outline" size={14} color={colors.blue} />
              <Text style={s.primaryBizName} numberOfLines={1}>
                {primary.name}
              </Text>
              <View style={s.primaryChip}>
                <Text style={s.primaryChipText}>Primary</Text>
              </View>
              <Ionicons name="chevron-forward" size={14} color={colors.muted} />
            </Pressable>
          ) : null}

          <View style={s.metaRow}>
            {profile.city ? (
              <Meta icon="location-outline" label={profile.city} />
            ) : null}
            {profile.industry ? (
              <Meta icon="briefcase-outline" label={profile.industry} />
            ) : null}
            {joined ? <Meta icon="time-outline" label={`Joined ${joined}`} /> : null}
          </View>

          {profile.availableForWork ? (
            <View style={s.availPill}>
              <View style={s.availDot} />
              <Text style={s.availText}>Open to work & partnerships</Text>
            </View>
          ) : null}

          {/* Actions */}
          <View style={s.actionRow}>
            <Pressable
              style={s.msgBtn}
              onPress={() => void onMessage()}
              disabled={msgBusy}
            >
              {msgBusy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="chatbubble" size={16} color="#fff" />
                  <Text style={s.msgBtnText}>Message</Text>
                </>
              )}
            </Pressable>
            <Pressable style={s.shareBtn} onPress={() => void shareProfile()}>
              <Ionicons name="share-social-outline" size={16} color={colors.blue} />
              <Text style={s.shareBtnText}>Share</Text>
            </Pressable>
            {profile.website ? (
              <Pressable
                style={s.iconAction}
                onPress={() => {
                  const href = websiteHref(profile.website!);
                  if (href) void Linking.openURL(href);
                }}
              >
                <Ionicons name="globe-outline" size={18} color={colors.blue} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* ── Stats ── */}
        <View style={s.statsGrid}>
          <StatCard value={String(connectionCount)} label="Connections" />
          <StatCard
            value={avgRating != null ? avgRating.toFixed(1) : "—"}
            label={reviewCount > 0 ? `${reviewCount} reviews` : "Rating"}
            star={avgRating != null}
          />
          <StatCard value={String(businesses.length)} label="Businesses" />
          <StatCard value={String(trust.score)} label="Trust" />
        </View>

        {/* ── Summary ── */}
        {summaryLines.length > 0 && (
          <View style={s.summaryCard}>
            <View style={s.summaryHead}>
              <View style={s.summaryIcon}>
                <Ionicons name="sparkles" size={14} color={colors.ai} />
              </View>
              <Text style={s.summaryTitle}>Profile summary</Text>
            </View>
            {summaryLines.map((line, i) => (
              <View key={i} style={s.summaryLine}>
                <View style={s.summaryDot} />
                <Text style={s.summaryText}>{line}</Text>
              </View>
            ))}
          </View>
        )}

        {/* ── Tabs ── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabsRow}
          style={s.tabsScroll}
        >
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setTab(t.id)}
                style={[s.tab, on && s.tabOn]}
              >
                <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ── Tab panels ── */}
        {tab === "about" && (
          <View style={s.panel}>
            <Section title="About">
              <Text style={s.body}>
                {aboutText ||
                  `${profile.name} hasn't written an about section yet.`}
              </Text>
            </Section>

            {(profile.role || profile.company) && (
              <Section title="Experience">
                <View style={s.expRow}>
                  <View style={s.expIcon}>
                    <Ionicons name="briefcase-outline" size={18} color={colors.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.expTitle}>{profile.role || "Member"}</Text>
                    <Text style={s.expMeta}>
                      {[profile.company, profile.city].filter(Boolean).join(" · ") || "—"}
                    </Text>
                  </View>
                </View>
              </Section>
            )}

            {profile.skills.length > 0 && (
              <Section title="Skills & interests">
                <View style={s.chips}>
                  {profile.skills.map((sk) => (
                    <View key={sk} style={s.chip}>
                      <Text style={s.chipText}>{sk}</Text>
                    </View>
                  ))}
                </View>
              </Section>
            )}

            {profile.languages.length > 0 && (
              <Section title="Languages">
                <View style={s.chips}>
                  {profile.languages.map((lang) => (
                    <View key={lang} style={s.chip}>
                      <Text style={s.chipText}>{lang}</Text>
                    </View>
                  ))}
                </View>
              </Section>
            )}

            {profile.lookingFor.length > 0 && (
              <Section title="Looking for">
                <View style={s.chips}>
                  {profile.lookingFor.map((g) => (
                    <View key={g} style={[s.chip, s.chipBrand]}>
                      <Text style={[s.chipText, { color: colors.blue }]}>{g}</Text>
                    </View>
                  ))}
                </View>
              </Section>
            )}

            {profile.certifications.length > 0 && (
              <Section title="Certifications">
                <View style={s.chips}>
                  {profile.certifications.map((c) => (
                    <View key={c} style={s.chip}>
                      <Ionicons name="ribbon-outline" size={12} color={colors.orange} />
                      <Text style={s.chipText}>{c}</Text>
                    </View>
                  ))}
                </View>
              </Section>
            )}

            <Section
              title="Contact"
              trailing={
                !isConnected ? (
                  <View style={s.lockHint}>
                    <Ionicons name="lock-closed" size={11} color={colors.muted3} />
                    <Text style={s.lockHintText}>Connect to view</Text>
                  </View>
                ) : null
              }
            >
              {isConnected ? (
                <>
                  {profile.phone ? (
                    <ContactRow
                      icon="call-outline"
                      label={profile.phone}
                      onPress={() =>
                        void Linking.openURL(`tel:${profile.phone!.replace(/\s+/g, "")}`)
                      }
                    />
                  ) : null}
                  {profile.email ? (
                    <ContactRow
                      icon="mail-outline"
                      label={profile.email}
                      onPress={() => void Linking.openURL(`mailto:${profile.email}`)}
                    />
                  ) : null}
                  {profile.website ? (
                    <ContactRow
                      icon="globe-outline"
                      label={profile.website.replace(/^https?:\/\//i, "")}
                      onPress={() => {
                        const href = websiteHref(profile.website!);
                        if (href) void Linking.openURL(href);
                      }}
                    />
                  ) : null}
                  {!profile.email && !profile.phone && !profile.website ? (
                    <Text style={s.muted}>No public contact details shared.</Text>
                  ) : null}
                </>
              ) : (
                <View style={s.contactLocked}>
                  <Text style={s.muted}>
                    Phone, email and website are visible after you connect with{" "}
                    {profile.name}.
                  </Text>
                  <Pressable onPress={() => void onConnect()} style={s.miniConnect}>
                    <Text style={s.miniConnectText}>Connect</Text>
                  </Pressable>
                </View>
              )}
            </Section>
          </View>
        )}

        {tab === "business" && (
          <View style={s.panel}>
            {businesses.length === 0 ? (
              <EmptyBlock
                icon="business-outline"
                title="No businesses yet"
                sub={
                  profile.company
                    ? profile.company
                    : "No public business profiles listed."
                }
              />
            ) : (
              businesses.map((b) => (
                <Pressable
                  key={b.id}
                  style={s.bizCard}
                  onPress={() =>
                    router.push(
                      (b.slug ? `/business/${b.slug}` : `/business/${b.id}`) as never,
                    )
                  }
                >
                  {b.coverUrl ? (
                    <Image source={{ uri: b.coverUrl }} style={s.bizCover} contentFit="cover" />
                  ) : (
                    <LinearGradient
                      colors={["#DBEAFE", "#E0E7FF"]}
                      style={s.bizCover}
                    />
                  )}
                  <View style={s.bizBody}>
                    <Avatar name={b.name} uri={b.logoUrl} size={48} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={s.bizNameRow}>
                        <Text style={s.bizName} numberOfLines={1}>
                          {b.name}
                        </Text>
                        {primary?.id === b.id ? (
                          <View style={s.primaryChip}>
                            <Text style={s.primaryChipText}>Primary</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={s.bizMeta} numberOfLines={1}>
                        {[b.category, b.city].filter(Boolean).join(" · ") || "Business"}
                      </Text>
                      {b.blurb ? (
                        <Text style={s.bizBlurb} numberOfLines={2}>
                          {b.blurb}
                        </Text>
                      ) : null}
                      <View style={s.bizTags}>
                        {(b.rating || 0) > 0 ? (
                          <Text style={s.bizRating}>
                            ★ {(b.rating || 0).toFixed(1)}
                            {b.reviewCount ? ` (${b.reviewCount})` : ""}
                          </Text>
                        ) : (
                          <Text style={s.bizMeta}>No ratings yet</Text>
                        )}
                        {b.gst ? (
                          <View style={s.gstChip}>
                            <Text style={s.gstChipText}>GST</Text>
                          </View>
                        ) : null}
                        {b.exporter ? (
                          <View style={s.gstChip}>
                            <Text style={s.gstChipText}>Exporter</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </View>
                </Pressable>
              ))
            )}
          </View>
        )}

        {tab === "posts" && (
          <View style={s.postsPanel}>
            {posts.length === 0 ? (
              <View style={s.panel}>
                <EmptyBlock
                  icon="newspaper-outline"
                  title="No posts yet"
                  sub={`${profile.name} hasn't shared public posts recently.`}
                />
              </View>
            ) : (
              posts.map((p, i) => (
                <PostCard key={p.id} post={p} index={i} variant="feed" />
              ))
            )}
          </View>
        )}

        {tab === "products" && (
          <View style={s.panel}>
            {products.length === 0 ? (
              <EmptyBlock
                icon="cube-outline"
                title="No products"
                sub="No catalogue listings from this member yet."
              />
            ) : (
              <View style={s.productGrid}>
                {products.map((p) => (
                  <View key={p.id} style={s.productCard}>
                    <View style={s.productHero}>
                      {p.imageUrl ? (
                        <Image
                          source={{ uri: p.imageUrl }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                        />
                      ) : (
                        <Ionicons name="cube" size={28} color={colors.muted} />
                      )}
                    </View>
                    <Text style={s.productTitle} numberOfLines={2}>
                      {p.title}
                    </Text>
                    <Text style={s.productPrice}>
                      {p.price}
                      {p.unit ? ` / ${p.unit}` : ""}
                    </Text>
                    {p.moq ? (
                      <Text style={s.productMoq}>MOQ {p.moq}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {tab === "network" && (
          <View style={s.panel}>
            <Text style={s.networkCount}>
              {connectionCount === 0
                ? "No public connections yet"
                : `${connectionCount.toLocaleString("en-IN")} connection${connectionCount === 1 ? "" : "s"}`}
            </Text>
            {peers.length === 0 ? (
              <EmptyBlock
                icon="people-outline"
                title="Network building"
                sub={`When ${profile.name} connects with others, people will show up here.`}
              />
            ) : (
              peers.map((peer) => (
                <Pressable
                  key={peer.id}
                  style={s.peerRow}
                  onPress={() =>
                    router.push(
                      profilePath({
                        id: peer.id,
                        handle: peer.handle,
                        selfId: myId,
                      }) as never,
                    )
                  }
                >
                  <Avatar name={peer.name} uri={peer.avatarUrl} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={s.nameRow}>
                      <Text style={s.peerName} numberOfLines={1}>
                        {peer.name}
                      </Text>
                      {peer.verified ? (
                        <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
                      ) : null}
                    </View>
                    <Text style={s.peerMeta} numberOfLines={1}>
                      {[peer.role, peer.company || peer.city].filter(Boolean).join(" · ") ||
                        "Member"}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.muted3} />
                </Pressable>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Meta({
  icon,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.metaItem}>
      <Ionicons name={icon} size={12} color={colors.muted} />
      <Text style={s.metaText}>{label}</Text>
    </View>
  );
}

function StatCard({
  value,
  label,
  star,
}: {
  value: string;
  label: string;
  star?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.statCard}>
      <View style={s.statValueRow}>
        <Text style={s.statValue}>{value}</Text>
        {star ? <Ionicons name="star" size={12} color={colors.gold} /> : null}
      </View>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function Section({
  title,
  children,
  trailing,
}: {
  title: string;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  const s = useStyles();
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{title}</Text>
        {trailing}
      </View>
      {children}
    </View>
  );
}

function ContactRow({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Pressable style={s.contactRow} onPress={onPress} disabled={!onPress}>
      <View style={s.contactIcon}>
        <Ionicons name={icon} size={16} color={colors.blue} />
      </View>
      <Text style={s.contactText} numberOfLines={1}>
        {label}
      </Text>
      {onPress ? (
        <Ionicons name="open-outline" size={14} color={colors.muted3} />
      ) : null}
    </Pressable>
  );
}

function EmptyBlock({
  icon,
  title,
  sub,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.emptyBlock}>
      <Ionicons name={icon} size={32} color={colors.muted3} />
      <Text style={s.emptyBlockTitle}>{title}</Text>
      <Text style={s.muted}>{sub}</Text>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 12,
    padding: 28,
  },
  loadingCopy: { fontSize: 13, fontWeight: "600" as const, color: c.muted },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.softRed,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: c.text,
    textAlign: "center" as const,
  },
  emptySub: {
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: c.blue,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800" as const },

  coverWrap: {
    height: 168,
    backgroundColor: c.softBlue,
  },
  cover: { width: "100%", height: "100%" },
  coverChrome: {
    position: "absolute" as const,
    left: 0,
    right: 0,
    top: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  chromeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  chromeTitle: {
    flex: 1,
    textAlign: "center" as const,
    color: "#fff",
    fontSize: 14,
    fontWeight: "700" as const,
    textShadowColor: "rgba(0,0,0,0.4)",
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },

  identityCard: {
    backgroundColor: c.card,
    marginTop: -28,
    marginHorizontal: 12,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
      },
      android: { elevation: 4 },
    }),
  },
  avatarRow: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    justifyContent: "space-between" as const,
    marginTop: -46,
    marginBottom: 10,
  },
  avatarRing: {
    borderRadius: 52,
    borderWidth: 4,
    borderColor: c.card,
    backgroundColor: c.card,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: { elevation: 3 },
    }),
  },
  ctaCompact: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    marginBottom: 4,
  },
  connectBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    backgroundColor: c.blue,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    minWidth: 108,
    justifyContent: "center" as const,
  },
  connectBtnOn: {
    backgroundColor: c.blueSoft,
  },
  connectBtnPending: {
    backgroundColor: c.blueSoft,
  },
  connectBtnText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "800" as const,
  },
  declineBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  connBanner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    alignSelf: "flex-start" as const,
    backgroundColor: c.softMint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 10,
  },
  connBannerPending: {
    backgroundColor: c.softOrange,
  },
  connBannerText: {
    fontSize: 11.5,
    fontWeight: "700" as const,
    color: c.green,
  },

  nameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  name: {
    fontSize: 24,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
  },
  trustRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginTop: 8,
    flexWrap: "wrap" as const,
  },
  trustPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: c.blueSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  trustPillText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.blue,
  },
  levelDots: { flexDirection: "row" as const, gap: 3 },
  levelDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.border,
  },
  levelDotOn: { backgroundColor: c.blue },
  handleChip: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
    backgroundColor: c.card2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: "hidden" as const,
  },
  roleLine: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.muted,
  },
  headline: {
    marginTop: 6,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "600" as const,
    color: c.text,
  },
  primaryBiz: {
    marginTop: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.blueSoft,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
  primaryBizName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.text,
  },
  primaryChip: {
    backgroundColor: c.blue,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  primaryChipText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "800" as const,
  },
  metaRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
    marginTop: 10,
  },
  metaItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
  },
  metaText: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  availPill: {
    marginTop: 10,
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    backgroundColor: c.softMint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  availDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.green,
  },
  availText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.green,
  },
  actionRow: {
    flexDirection: "row" as const,
    gap: 8,
    marginTop: 14,
  },
  msgBtn: {
    flex: 1.2,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    backgroundColor: c.blue,
    paddingVertical: 12,
    borderRadius: 14,
    minHeight: 46,
  },
  msgBtnText: { color: "#fff", fontWeight: "800" as const, fontSize: 14 },
  shareBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    backgroundColor: c.blueSoft,
    paddingVertical: 12,
    borderRadius: 14,
  },
  shareBtnText: { color: c.blue, fontWeight: "800" as const, fontSize: 14 },
  iconAction: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  statsGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    marginHorizontal: 12,
    marginTop: 12,
  },
  statCard: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
    backgroundColor: c.card,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  statValueRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  statValue: {
    fontSize: 20,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.4,
  },
  statLabel: {
    marginTop: 3,
    fontSize: 11.5,
    fontWeight: "600" as const,
    color: c.muted,
  },

  summaryCard: {
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 18,
    padding: 14,
    backgroundColor: c.softPurple,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.ai + "33",
  },
  summaryHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 10,
  },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: c.ai + "22",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  summaryTitle: {
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.text,
  },
  summaryLine: {
    flexDirection: "row" as const,
    gap: 8,
    marginBottom: 6,
  },
  summaryDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.ai,
    marginTop: 7,
  },
  summaryText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "500" as const,
    color: c.muted,
  },

  tabsScroll: { marginTop: 14 },
  tabsRow: {
    paddingHorizontal: 12,
    gap: 8,
    paddingBottom: 4,
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  tabOn: {
    backgroundColor: c.blue,
    borderColor: c.blue,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tabTextOn: {
    color: "#fff",
    fontWeight: "800" as const,
  },

  panel: {
    marginTop: 10,
    marginHorizontal: 12,
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 2,
  },
  postsPanel: {
    marginTop: 10,
    gap: 0,
  },
  section: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  sectionHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.1,
  },
  body: {
    fontSize: 14.5,
    lineHeight: 22,
    color: c.muted,
    fontWeight: "500" as const,
  },
  muted: {
    fontSize: 13.5,
    color: c.muted,
    fontWeight: "500" as const,
    lineHeight: 19,
  },

  expRow: {
    flexDirection: "row" as const,
    gap: 12,
    alignItems: "center" as const,
  },
  expIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: c.softBlue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  expTitle: { fontSize: 14.5, fontWeight: "800" as const, color: c.text },
  expMeta: {
    marginTop: 2,
    fontSize: 12.5,
    fontWeight: "600" as const,
    color: c.muted,
  },

  chips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
  chip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: c.card2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipBrand: {
    backgroundColor: c.blueSoft,
    borderColor: c.blue + "44",
  },
  chipText: { fontSize: 12, fontWeight: "700" as const, color: c.text },

  lockHint: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  lockHintText: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  contactRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 8,
  },
  contactIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  contactText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "600" as const,
    color: c.text,
  },
  contactLocked: { gap: 10 },
  miniConnect: {
    alignSelf: "flex-start" as const,
    backgroundColor: c.blue,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  miniConnectText: {
    color: "#fff",
    fontSize: 12.5,
    fontWeight: "800" as const,
  },

  bizCard: {
    borderRadius: 16,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    marginBottom: 12,
    backgroundColor: c.card2,
  },
  bizCover: { height: 80, width: "100%", backgroundColor: c.softBlue },
  bizBody: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
  },
  bizNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  bizName: { fontSize: 14.5, fontWeight: "800" as const, color: c.text, flexShrink: 1 },
  bizMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  bizBlurb: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 16,
  },
  bizTags: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    marginTop: 6,
    alignItems: "center" as const,
  },
  bizRating: {
    fontSize: 11.5,
    fontWeight: "800" as const,
    color: c.gold,
  },
  gstChip: {
    backgroundColor: c.blueSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  gstChipText: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.blue,
  },

  productGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  productCard: {
    width: "47%",
    flexGrow: 1,
    minWidth: "45%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card2,
    overflow: "hidden" as const,
    paddingBottom: 10,
  },
  productHero: {
    height: 88,
    backgroundColor: c.softGold,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  productTitle: {
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.text,
  },
  productPrice: {
    paddingHorizontal: 10,
    marginTop: 4,
    fontSize: 13,
    fontWeight: "800" as const,
    color: c.text,
  },
  productMoq: {
    paddingHorizontal: 10,
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },

  networkCount: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
    marginBottom: 8,
  },
  peerRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  peerName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    flexShrink: 1,
  },
  peerMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },

  emptyBlock: {
    alignItems: "center" as const,
    paddingVertical: 28,
    gap: 8,
  },
  emptyBlockTitle: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: c.text,
  },
}));
