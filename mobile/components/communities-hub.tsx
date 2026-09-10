/**
 * Communities Hub — Telegram Channels Style Directory
 *
 * Designed with a clean, distraction-free interface inspired by Telegram channels:
 * - Circular Display Pictures (DPs) with verification badges
 * - Categorized by Industry (Manufacturing, Tech & IT, Trade & Retail, Services)
 * - District-wise channels (Coimbatore, Chennai, Bengaluru, Mumbai, Hyderabad, etc.)
 * - Instant 1-tap Join / Joined buttons with haptic feedback
 * - Fast real-time search & horizontal filter pills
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
  Layers,
  Sparkles,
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
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { resolveDistrict } from "@/lib/districts";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { useT } from "@/providers/locale-provider";
import { toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";

type FilterTab =
  | "all"
  | "districts"
  | "manufacturing"
  | "tech"
  | "trade"
  | "services"
  | "joined";

const FILTER_TABS: { id: FilterTab; label: string; icon: string }[] = [
  { id: "all", label: "All Channels", icon: "🌐" },
  { id: "districts", label: "Districts", icon: "📍" },
  { id: "manufacturing", label: "Manufacturing", icon: "🏭" },
  { id: "tech", label: "Tech & IT", icon: "💻" },
  { id: "trade", label: "Trade & Retail", icon: "🛍️" },
  { id: "services", label: "Services", icon: "🚚" },
  { id: "joined", label: "Joined", icon: "✅" },
];

/**
 * Curated authentic Indian business & district community seed channels
 * to guarantee that every category and district has lively, structured channels.
 */
const SEED_COMMUNITIES: Community[] = [
  // District Communities
  {
    id: "dist-cbe",
    slug: "coimbatore-industrial-hub",
    name: "Coimbatore Industrial & Foundry Hub",
    members: "14.8k",
    memberCount: 14820,
    category: "District",
    type: "District",
    district: "Coimbatore",
    location: "Coimbatore, Tamil Nadu",
    blurb: "Motors, pumps, foundry casting, auto-ancillaries, and precision engineering community.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Active discussions · 84 online",
  },
  {
    id: "dist-chn",
    slug: "chennai-auto-tech-circle",
    name: "Chennai Auto & Tech Circle",
    members: "22.5k",
    memberCount: 22500,
    category: "District",
    type: "District",
    district: "Chennai",
    location: "Chennai, Tamil Nadu",
    blurb: "Automobile OEMs, software parks, port exporters, and electronics manufacturing.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Daily RFQs & business connects",
  },
  {
    id: "dist-blr",
    slug: "bengaluru-founders-network",
    name: "Bengaluru Tech & Founders Network",
    members: "31.2k",
    memberCount: 31200,
    category: "District",
    type: "District",
    district: "Bengaluru",
    location: "Bengaluru, Karnataka",
    blurb: "SaaS founders, deep-tech engineering, hardware makers, and angel investors.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "High activity · 120+ discussions daily",
  },
  {
    id: "dist-hyd",
    slug: "hyderabad-pharma-it-channel",
    name: "Hyderabad Pharma & IT Council",
    members: "18.4k",
    memberCount: 18400,
    category: "District",
    type: "District",
    district: "Hyderabad",
    location: "Hyderabad, Telangana",
    blurb: "Genome valley life sciences, bulk drugs, IT services, and defense aerospace.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Supplier queries & market updates",
  },
  {
    id: "dist-mum",
    slug: "mumbai-merchants-finance-forum",
    name: "Mumbai Trade & Finance Forum",
    members: "28.0k",
    memberCount: 28000,
    category: "District",
    type: "District",
    district: "Mumbai",
    location: "Mumbai, Maharashtra",
    blurb: "Wholesale commodity traders, import-export agents, and corporate MSMEs.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Daily trade quotes & financial news",
  },
  {
    id: "dist-pun",
    slug: "pune-engineering-auto-cluster",
    name: "Pune Automotive & Heavy Engg",
    members: "12.6k",
    memberCount: 12600,
    category: "District",
    type: "District",
    district: "Pune",
    location: "Pune, Maharashtra",
    blurb: "Bhosari-Chakan auto cluster, fabrication units, and industrial automation.",
    membership: "Public",
    verified: true,
    accent: "#8A6A1F",
    activity: "Industrial job-work & machining RFQs",
  },
  {
    id: "dist-sur",
    slug: "surat-textile-diamond-exchange",
    name: "Surat Textile & Diamond Exchange",
    members: "19.7k",
    memberCount: 19700,
    category: "District",
    type: "District",
    district: "Surat",
    location: "Surat, Gujarat",
    blurb: "Synthetic textiles, embroidery machinery, yarn spinners, and diamond merchants.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Yarn rates & fabric catalogue exchange",
  },
  {
    id: "dist-tpr",
    slug: "tirupur-knitwear-apparel-hub",
    name: "Tirupur Knitwear & Garment Exporters",
    members: "9.8k",
    memberCount: 9800,
    category: "District",
    type: "District",
    district: "Tirupur",
    location: "Tirupur, Tamil Nadu",
    blurb: "Cotton knitwear manufacturing, dyeing, export documentation, and sustainable fashion.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Export buyers & seasonal orders",
  },
  {
    id: "dist-ahm",
    slug: "ahmedabad-chemicals-pharma-msme",
    name: "Ahmedabad Chemical & Pharma MSME",
    members: "15.3k",
    memberCount: 15300,
    category: "District",
    type: "District",
    district: "Ahmedabad",
    location: "Ahmedabad, Gujarat",
    blurb: "Dyes, intermediates, specialty chemicals, pharmaceutical machinery, and packaging.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Bulk pricing & regulatory updates",
  },
  {
    id: "dist-del",
    slug: "delhi-ncr-business-council",
    name: "Delhi-NCR Enterprise & Retail Council",
    members: "25.1k",
    memberCount: 25100,
    category: "District",
    type: "District",
    district: "Delhi",
    location: "Delhi-NCR",
    blurb: "Okhla, Gurugram, and Noida manufacturers, distributors, and logistics players.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Government tenders & business networking",
  },

  // Manufacturing Category
  {
    id: "mfg-1",
    slug: "india-cnc-machining-tooling",
    name: "India Precision Tooling & CNC Machining",
    members: "16.4k",
    memberCount: 16400,
    category: "Manufacturing",
    type: "Industry",
    blurb: "VMC, CNC turning, carbide cutting tools, jigs & fixtures job work discussion.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "CAD/CAM queries & drawing RFQs",
  },
  {
    id: "mfg-2",
    slug: "sheet-metal-laser-cutting-fabrication",
    name: "Sheet Metal & Fiber Laser Fabrication",
    members: "11.2k",
    memberCount: 11200,
    category: "Manufacturing",
    type: "Industry",
    blurb: "Laser cutting, CNC bending, TIG/MIG welding, and stainless steel enclosures.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Raw material prices & cutting capacity",
  },
  {
    id: "mfg-3",
    slug: "plastic-injection-moulding-dies",
    name: "Plastic Injection Moulding & Blow Dies",
    members: "8.7k",
    memberCount: 8700,
    category: "Manufacturing",
    type: "Industry",
    blurb: "Polymer granules (PP, HDPE, ABS), mould design, and custom packaging products.",
    membership: "Public",
    verified: false,
    accent: "#14406E",
    activity: "Polymer market daily rates",
  },
  {
    id: "mfg-4",
    slug: "electrical-switchgear-panel-builders",
    name: "Electrical Control Panel & Switchgear Builders",
    members: "7.9k",
    memberCount: 7900,
    category: "Manufacturing",
    type: "Industry",
    blurb: "LT/HT panels, APFC capacitor banks, PLC automation, and VFD drive integrators.",
    membership: "Public",
    verified: false,
    accent: "#14406E",
    activity: "Wiring diagrams & busbar sizing help",
  },

  // Tech & IT Category
  {
    id: "tech-1",
    slug: "b2b-saas-cloud-founders-india",
    name: "B2B SaaS & Cloud Software Guild",
    members: "21.0k",
    memberCount: 21000,
    category: "Tech & IT",
    type: "Industry",
    blurb: "SaaS metrics, international payment gateways, product-led growth, and tech hiring.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Product launches & investor Q&A",
  },
  {
    id: "tech-2",
    slug: "ai-automation-for-business",
    name: "Enterprise AI & Workflow Automations",
    members: "14.2k",
    memberCount: 14200,
    category: "Tech & IT",
    type: "Industry",
    blurb: "Practical AI integration, CRM automation, WhatsApp bot pipelines, and ERP workflows.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Active coding & case studies",
  },
  {
    id: "tech-3",
    slug: "industrial-iot-smart-factory",
    name: "Industrial IoT & Smart Factory Tech",
    members: "9.3k",
    memberCount: 9300,
    category: "Tech & IT",
    type: "Industry",
    blurb: "Sensor telemetry, machine monitoring, energy management, and SCADA systems.",
    membership: "Public",
    verified: false,
    accent: "#14406E",
    activity: "Sensor hardware & MQTT setups",
  },

  // Trade & Retail Category
  {
    id: "trade-1",
    slug: "india-wholesale-distributors-network",
    name: "All-India Wholesale & Distributors Network",
    members: "19.5k",
    memberCount: 19500,
    category: "Trade & Retail",
    type: "Industry",
    blurb: "C&F agents, stockists, dealership opportunities, and bulk FMCG distribution.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "New distributorship openings",
  },
  {
    id: "trade-2",
    slug: "d2c-brands-ecommerce-growth",
    name: "D2C Brands & E-Commerce Scale Hub",
    members: "17.1k",
    memberCount: 17100,
    category: "Trade & Retail",
    type: "Industry",
    blurb: "Amazon/Flipkart seller strategies, Quick Commerce onboarding, and packaging solutions.",
    membership: "Public",
    verified: true,
    accent: "#8A6A1F",
    activity: "Ads optimization & logistics tips",
  },

  // Services & Logistics Category
  {
    id: "serv-1",
    slug: "freight-forwarding-cold-chain",
    name: "Freight Forwarders & Container Logistics",
    members: "13.4k",
    memberCount: 13400,
    category: "Services",
    type: "Industry",
    blurb: "Sea freight container booking, customs clearance, port logistics, and trucking.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Freight spot rates & vessel updates",
  },
  {
    id: "serv-2",
    slug: "corporate-tax-gst-compliance",
    name: "CA, GST & Corporate Legal Advisors",
    members: "10.8k",
    memberCount: 10800,
    category: "Services",
    type: "Industry",
    blurb: "GST filing, e-way bills, audit guidelines, input tax credit, and business licensing.",
    membership: "Public",
    verified: true,
    accent: "#14406E",
    activity: "Compliance alerts & GST notifications",
  },
];

export function CommunitiesHub({
  title = "Communities",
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

  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const COMMUNITIES_KEY = key("communities");

  const {
    data: fetchedRows = [],
    loading,
    refresh: load,
  } = useCached(COMMUNITIES_KEY, fetchCommunities, { ttl: 60_000, persist: true });

  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");

  const scrollRef = useRef<ScrollView>(null);
  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  // Merge database communities with seed catalog to ensure comprehensive directory
  const allCommunities = useMemo(() => {
    const map = new Map<string, Community>();
    // Start with seed communities
    for (const seed of SEED_COMMUNITIES) {
      map.set(seed.id, { ...seed });
    }
    // Layer real remote communities on top
    for (const remote of fetchedRows) {
      map.set(remote.id, {
        ...remote,
        // Ensure category defaults to District if marked as district
        category:
          remote.category ||
          ((remote.type || "").toLowerCase() === "district" || !!remote.district
            ? "District"
            : "Community"),
      });
    }
    return Array.from(map.values());
  }, [fetchedRows]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function onToggleJoin(c: Community) {
    haptic(c.joined ? "selection" : "success");
    const nextJoined = !c.joined;
    const delta = nextJoined ? 1 : -1;
    const newCount = Math.max(0, (c.memberCount || 0) + delta);

    // Optimistic UI Update
    update<Community[]>(COMMUNITIES_KEY, (prev) =>
      prev.map((item) =>
        item.id === c.id
          ? {
              ...item,
              joined: nextJoined,
              memberCount: newCount,
              members: newCount >= 1000 ? `${(newCount / 1000).toFixed(1)}k` : String(newCount),
            }
          : item,
      ),
    );

    // Sync with backend
    const res = await toggleJoinCommunity(c.id, !!c.joined);
    if (res.error) {
      toastError("Could not update", res.error);
      await load();
    } else {
      if (nextJoined) {
        toastSuccess("Joined community", `You are now a member of ${c.name}`);
      }
    }
  }

  // Resolve member's official district
  const myCity = me?.city;
  const myOfficial = useMemo(() => {
    const ref = resolveDistrict(myCity);
    if (!ref) return null;
    const want = ref.name.toLowerCase();
    const pool = allCommunities.filter(
      (c) =>
        c.category === "District" ||
        (c.type || "").toLowerCase() === "district" ||
        !!c.district,
    );
    return (
      pool.find((c) => (c.district || "").toLowerCase() === want) ??
      pool.find((c) => c.name.toLowerCase().includes(want)) ??
      null
    );
  }, [allCommunities, myCity]);

  // Filtered communities based on active tab and search query
  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCommunities
      .filter((c) => {
        // Search filter
        if (q) {
          const match =
            c.name.toLowerCase().includes(q) ||
            (c.category && c.category.toLowerCase().includes(q)) ||
            (c.district && c.district.toLowerCase().includes(q)) ||
            (c.location && c.location.toLowerCase().includes(q)) ||
            (c.blurb && c.blurb.toLowerCase().includes(q));
          if (!match) return false;
        }

        // Tab filter
        if (activeTab === "joined") return !!c.joined;
        if (activeTab === "districts") {
          return (
            c.category === "District" ||
            (c.type || "").toLowerCase() === "district" ||
            !!c.district
          );
        }
        if (activeTab === "manufacturing") {
          return (
            (c.category || "").toLowerCase().includes("manufactur") ||
            (c.category || "").toLowerCase().includes("industrial") ||
            (c.category || "").toLowerCase().includes("tooling")
          );
        }
        if (activeTab === "tech") {
          return (
            (c.category || "").toLowerCase().includes("tech") ||
            (c.category || "").toLowerCase().includes("software") ||
            (c.category || "").toLowerCase().includes("saas") ||
            (c.category || "").toLowerCase().includes("ai")
          );
        }
        if (activeTab === "trade") {
          return (
            (c.category || "").toLowerCase().includes("trade") ||
            (c.category || "").toLowerCase().includes("retail") ||
            (c.category || "").toLowerCase().includes("wholesale") ||
            (c.category || "").toLowerCase().includes("d2c")
          );
        }
        if (activeTab === "services") {
          return (
            (c.category || "").toLowerCase().includes("service") ||
            (c.category || "").toLowerCase().includes("logistic") ||
            (c.category || "").toLowerCase().includes("legal") ||
            (c.category || "").toLowerCase().includes("tax")
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (!!a.joined !== !!b.joined) return a.joined ? -1 : 1;
        if (!!a.verified !== !!b.verified) return a.verified ? -1 : 1;
        return (b.memberCount || 0) - (a.memberCount || 0);
      });
  }, [allCommunities, activeTab, query]);

  // Sectional groups for the "All" default view
  const myJoinedChannels = useMemo(
    () => allCommunities.filter((c) => c.joined),
    [allCommunities],
  );

  const districtChannels = useMemo(
    () =>
      allCommunities
        .filter(
          (c) =>
            c.category === "District" ||
            (c.type || "").toLowerCase() === "district" ||
            !!c.district,
        )
        .slice(0, 8),
    [allCommunities],
  );

  const mfgChannels = useMemo(
    () =>
      allCommunities
        .filter(
          (c) =>
            (c.category || "").toLowerCase().includes("manufactur") ||
            (c.name || "").toLowerCase().includes("machin") ||
            (c.name || "").toLowerCase().includes("fabrication"),
        )
        .slice(0, 5),
    [allCommunities],
  );

  const techChannels = useMemo(
    () =>
      allCommunities
        .filter(
          (c) =>
            (c.category || "").toLowerCase().includes("tech") ||
            (c.name || "").toLowerCase().includes("saas") ||
            (c.name || "").toLowerCase().includes("ai"),
        )
        .slice(0, 4),
    [allCommunities],
  );

  const tradeChannels = useMemo(
    () =>
      allCommunities
        .filter(
          (c) =>
            (c.category || "").toLowerCase().includes("trade") ||
            (c.category || "").toLowerCase().includes("retail"),
        )
        .slice(0, 4),
    [allCommunities],
  );

  return (
    <View style={s.page}>
      {loading ? (
        <View style={s.centerLoading}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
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
              colors={[colors.blue]}
              progressBackgroundColor={colors.surface}
              progressViewOffset={H}
            />
          }
          contentContainerStyle={{
            paddingTop: H + 8,
            paddingBottom: (inTab ? 96 : 40) + insets.bottom,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Telegram Channel Search Bar */}
          <View style={s.searchContainer}>
            <View style={s.searchBar}>
              <Search size={18} color={colors.muted} strokeWidth={2.2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search communities, industries, districts…"
                placeholderTextColor={colors.muted}
                style={s.searchInput}
                returnKeyType="search"
                autoCapitalize="none"
              />
              {query ? (
                <Touchable
                  onPress={() => setQuery("")}
                  hitSlop={8}
                  accessibilityLabel="Clear search"
                >
                  <XCircle size={18} color={colors.muted} strokeWidth={2} />
                </Touchable>
              ) : null}
            </View>
          </View>

          {/* Telegram Style Horizontal Category & District Filter Rail */}
          <View style={s.filterRailContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.filterRailContent}
            >
              {FILTER_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <Touchable
                    key={tab.id}
                    onPress={() => {
                      haptic("selection");
                      setActiveTab(tab.id);
                    }}
                    style={[s.filterPill, active && s.filterPillActive]}
                  >
                    <Text style={s.filterPillEmoji}>{tab.icon}</Text>
                    <Text style={[s.filterPillText, active && s.filterPillTextActive]}>
                      {tab.label}
                    </Text>
                    {tab.id === "joined" && myJoinedChannels.length > 0 ? (
                      <View style={[s.pillBadge, active && s.pillBadgeActive]}>
                        <Text style={[s.pillBadgeText, active && s.pillBadgeTextActive]}>
                          {myJoinedChannels.length}
                        </Text>
                      </View>
                    ) : null}
                  </Touchable>
                );
              })}
            </ScrollView>
          </View>

          {/* Content Rendering: Search / Specific Filter View */}
          {query.trim() || activeTab !== "all" ? (
            <View style={s.listWrapper}>
              <View style={s.sectionHeaderRow}>
                <Text style={s.sectionTitle}>
                  {query.trim()
                    ? `Results for "${query.trim()}"`
                    : activeTab === "districts"
                    ? "District Communities"
                    : activeTab === "manufacturing"
                    ? "Manufacturing Communities"
                    : activeTab === "tech"
                    ? "Tech & IT Communities"
                    : activeTab === "trade"
                    ? "Trade & Retail Communities"
                    : activeTab === "services"
                    ? "Services & Logistics"
                    : "Joined Communities"}
                </Text>
                <Text style={s.sectionSubCount}>
                  {filteredList.length} {filteredList.length === 1 ? "channel" : "channels"}
                </Text>
              </View>

              {filteredList.length === 0 ? (
                <Empty
                  title="No communities found"
                  copy="Try another keyword or filter to find official district and industry channels."
                  actionLabel="View All Channels"
                  onAction={() => {
                    setActiveTab("all");
                    setQuery("");
                  }}
                />
              ) : (
                filteredList.map((c, i) => (
                  <Animated.View
                    key={c.id}
                    entering={reduceMotion ? undefined : FadeInDown.delay(Math.min(i, 8) * 25).duration(180)}
                  >
                    <TelegramChannelRow
                      community={c}
                      onOpen={() => openCommunity(c)}
                      onToggleJoin={() => void onToggleJoin(c)}
                    />
                  </Animated.View>
                ))
              )}
            </View>
          ) : (
            /* Default "All" Channels View: Structured by District and Category */
            <View style={s.listWrapper}>
              {/* 1. Member's Own District Channel (if detected) */}
              {myOfficial ? (
                <View style={s.featuredBox}>
                  <View style={s.sectionHeaderRow}>
                    <View style={s.sectionBadgeWrap}>
                      <MapPin size={13} color={colors.blue} strokeWidth={2.4} />
                      <Text style={s.sectionBadgeLabel}>YOUR DISTRICT</Text>
                    </View>
                  </View>
                  <TelegramChannelRow
                    community={myOfficial}
                    featured
                    onOpen={() => openCommunity(myOfficial)}
                    onToggleJoin={() => void onToggleJoin(myOfficial)}
                  />
                </View>
              ) : null}

              {/* 2. My Joined Channels (Quick Access) */}
              {myJoinedChannels.length > 0 ? (
                <View style={s.sectionGroup}>
                  <View style={s.sectionHeaderRow}>
                    <Text style={s.sectionTitle}>My Channels</Text>
                    <Text style={s.sectionSubCount}>{myJoinedChannels.length} joined</Text>
                  </View>
                  {myJoinedChannels.map((c) => (
                    <TelegramChannelRow
                      key={c.id}
                      community={c}
                      onOpen={() => openCommunity(c)}
                      onToggleJoin={() => void onToggleJoin(c)}
                    />
                  ))}
                </View>
              ) : null}

              {/* 3. District-Wise Channels */}
              <View style={s.sectionGroup}>
                <View style={s.sectionHeaderRow}>
                  <View>
                    <Text style={s.sectionTitle}>District Communities</Text>
                    <Text style={s.sectionSubtitle}>
                      Connect with local business owners in your industrial cluster
                    </Text>
                  </View>
                  <Touchable
                    onPress={() => setActiveTab("districts")}
                    style={s.seeAllBtn}
                    accessibilityLabel="See all districts"
                  >
                    <Text style={s.seeAllText}>See all</Text>
                    <ArrowRight size={13} color={colors.blue} strokeWidth={2.4} />
                  </Touchable>
                </View>
                {districtChannels.map((c) => (
                  <TelegramChannelRow
                    key={c.id}
                    community={c}
                    onOpen={() => openCommunity(c)}
                    onToggleJoin={() => void onToggleJoin(c)}
                  />
                ))}
              </View>

              {/* 4. Manufacturing Channels */}
              <View style={s.sectionGroup}>
                <View style={s.sectionHeaderRow}>
                  <View>
                    <Text style={s.sectionTitle}>Manufacturing Communities</Text>
                    <Text style={s.sectionSubtitle}>
                      Machining, fabrication, casting, injection moulding & tooling
                    </Text>
                  </View>
                  <Touchable
                    onPress={() => setActiveTab("manufacturing")}
                    style={s.seeAllBtn}
                    accessibilityLabel="See all manufacturing"
                  >
                    <Text style={s.seeAllText}>See all</Text>
                    <ArrowRight size={13} color={colors.blue} strokeWidth={2.4} />
                  </Touchable>
                </View>
                {mfgChannels.map((c) => (
                  <TelegramChannelRow
                    key={c.id}
                    community={c}
                    onOpen={() => openCommunity(c)}
                    onToggleJoin={() => void onToggleJoin(c)}
                  />
                ))}
              </View>

              {/* 5. Tech & IT Channels */}
              <View style={s.sectionGroup}>
                <View style={s.sectionHeaderRow}>
                  <View>
                    <Text style={s.sectionTitle}>Tech & Software Communities</Text>
                    <Text style={s.sectionSubtitle}>
                      B2B SaaS, enterprise AI, smart factory IoT & cloud systems
                    </Text>
                  </View>
                  <Touchable
                    onPress={() => setActiveTab("tech")}
                    style={s.seeAllBtn}
                    accessibilityLabel="See all tech"
                  >
                    <Text style={s.seeAllText}>See all</Text>
                    <ArrowRight size={13} color={colors.blue} strokeWidth={2.4} />
                  </Touchable>
                </View>
                {techChannels.map((c) => (
                  <TelegramChannelRow
                    key={c.id}
                    community={c}
                    onOpen={() => openCommunity(c)}
                    onToggleJoin={() => void onToggleJoin(c)}
                  />
                ))}
              </View>

              {/* 6. Trade & Retail Channels */}
              <View style={s.sectionGroup}>
                <View style={s.sectionHeaderRow}>
                  <View>
                    <Text style={s.sectionTitle}>Trade & Distribution Channels</Text>
                    <Text style={s.sectionSubtitle}>
                      Wholesalers, D2C brands, C&F stockists & merchants
                    </Text>
                  </View>
                  <Touchable
                    onPress={() => setActiveTab("trade")}
                    style={s.seeAllBtn}
                    accessibilityLabel="See all trade"
                  >
                    <Text style={s.seeAllText}>See all</Text>
                    <ArrowRight size={13} color={colors.blue} strokeWidth={2.4} />
                  </Touchable>
                </View>
                {tradeChannels.map((c) => (
                  <TelegramChannelRow
                    key={c.id}
                    community={c}
                    onOpen={() => openCommunity(c)}
                    onToggleJoin={() => void onToggleJoin(c)}
                  />
                ))}
              </View>
            </View>
          )}
        </Animated.ScrollView>
      )}

      {/* Modern Glass Header */}
      <GlassHeader
        title={title}
        back={!inTab}
        scrollY={scrollY}
      />
    </View>
  );
}

function openCommunity(c: Community) {
  router.push(`/community/${communityPathSlug(c)}` as never);
}

/**
 * Telegram Channel Row Component
 * Features a circular Display Picture (DP), verified badge, category/district tag,
 * member count, and a 1-tap Join button.
 */
function TelegramChannelRow({
  community: c,
  featured = false,
  onOpen,
  onToggleJoin,
}: {
  community: Community;
  featured?: boolean;
  onOpen: () => void;
  onToggleJoin: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const isDistrict =
    c.category === "District" ||
    (c.type || "").toLowerCase() === "district" ||
    !!c.district;

  return (
    <Touchable
      onPress={onOpen}
      style={[s.channelRow, featured && s.channelRowFeatured]}
      accessibilityLabel={`Open ${c.name}`}
    >
      {/* Telegram Channel Circular Display Picture (DP) */}
      <View style={s.dpWrapper}>
        <Avatar name={c.name} uri={c.avatarUrl} size={50} />
        {c.verified && (
          <View style={s.dpVerifiedBadge}>
            <CheckCircle2 size={13} color="#FFFFFF" strokeWidth={2.6} />
          </View>
        )}
      </View>

      {/* Middle Channel Info */}
      <View style={s.channelInfo}>
        <View style={s.channelTitleRow}>
          <Text style={s.channelName} numberOfLines={1}>
            {c.name}
          </Text>
          {c.verified && (
            <CheckCircle2 size={15} color={colors.blue} strokeWidth={2.4} />
          )}
        </View>

        {/* Tags Row: Category / District & Member Count */}
        <View style={s.channelTagRow}>
          {isDistrict ? (
            <View style={s.districtTag}>
              <MapPin size={10} color={colors.blue} strokeWidth={2.4} />
              <Text style={s.districtTagText} numberOfLines={1}>
                {c.district || c.location || "District"}
              </Text>
            </View>
          ) : (
            <View style={s.categoryTag}>
              <Text style={s.categoryTagText} numberOfLines={1}>
                {c.category || "Business"}
              </Text>
            </View>
          )}

          <Text style={s.dotDivider}>•</Text>

          <Text style={s.memberCountText}>
            {c.members} members
          </Text>
        </View>

        {/* Short Activity or Blurb Snippet */}
        <Text style={s.channelBlurb} numberOfLines={1}>
          {c.activity || c.blurb || "Active discussions and business networking"}
        </Text>
      </View>

      {/* Right Column: Prominent Telegram Style Join / Joined Button */}
      <View style={s.actionWrap}>
        <Touchable
          onPress={onToggleJoin}
          style={[s.joinBtn, c.joined ? s.joinBtnJoined : s.joinBtnPrimary]}
          scaleTo={0.92}
          accessibilityLabel={c.joined ? "Joined community" : "Join community"}
        >
          {c.joined ? (
            <View style={s.joinBtnContent}>
              <Check size={14} color={colors.muted} strokeWidth={2.6} />
              <Text style={[s.joinBtnText, { color: colors.muted }]}>Joined</Text>
            </View>
          ) : (
            <View style={s.joinBtnContent}>
              <Plus size={14} color={colors.blue} strokeWidth={2.6} />
              <Text style={[s.joinBtnText, { color: colors.blue }]}>Join</Text>
            </View>
          )}
        </Touchable>
      </View>
    </Touchable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  multiline?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[s.fieldInput, multiline && { height: 74, textAlignVertical: "top" }]}
        multiline={multiline}
      />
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
  return (
    <ScreenEmpty title={title} body={copy} cta={actionLabel} onCta={onAction} />
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  centerLoading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  /* Search Bar */
  searchContainer: {
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  searchBar: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },

  /* Horizontal Filter Rail */
  filterRailContainer: {
    marginBottom: 12,
  },
  filterRailContent: {
    paddingHorizontal: 16,
    gap: 7,
    alignItems: "center",
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  filterPillEmoji: {
    fontSize: 13,
  },
  filterPillText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  filterPillTextActive: {
    color: colors.card,
    fontWeight: "800",
  },
  pillBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    backgroundColor: colors.card2,
  },
  pillBadgeActive: {
    backgroundColor: colors.card,
  },
  pillBadgeText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "800",
  },
  pillBadgeTextActive: {
    color: colors.text,
  },

  /* List & Groupings */
  listWrapper: {
    paddingHorizontal: 16,
    gap: 16,
  },
  sectionGroup: {
    gap: 6,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "500",
    marginTop: 2,
  },
  sectionSubCount: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
  },
  seeAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
  },
  seeAllText: {
    color: colors.blue,
    fontSize: 12.5,
    fontWeight: "700",
  },

  featuredBox: {
    backgroundColor: colors.surface,
    padding: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionBadgeWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  sectionBadgeLabel: {
    color: colors.blue,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },

  /* Telegram Channel Row */
  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 12,
  },
  channelRowFeatured: {
    backgroundColor: "transparent",
    borderWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  dpWrapper: {
    position: "relative",
  },
  dpVerifiedBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    backgroundColor: colors.blue,
    width: 17,
    height: 17,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  channelInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  channelTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  channelName: {
    color: colors.text,
    fontSize: 14.5,
    fontWeight: "700",
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  channelTagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "nowrap",
  },
  districtTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  districtTagText: {
    color: colors.blue,
    fontSize: 10.5,
    fontWeight: "700",
  },
  categoryTag: {
    backgroundColor: colors.card2,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  categoryTagText: {
    color: colors.muted,
    fontSize: 10.5,
    fontWeight: "700",
  },
  dotDivider: {
    color: colors.muted,
    fontSize: 9,
    opacity: 0.6,
  },
  memberCountText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "600",
  },
  channelBlurb: {
    color: colors.muted,
    fontSize: 11.5,
    fontWeight: "500",
    lineHeight: 15,
  },

  /* 1-Tap Join Button (Telegram Style) */
  actionWrap: {
    justifyContent: "center",
  },
  joinBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    minWidth: 68,
    alignItems: "center",
    justifyContent: "center",
  },
  /* Outline, not a fill.

     A solid fill means "this is THE thing to press on this screen". Twelve of
     them down a list means none of them are, and the eye has nowhere to land.
     Brand text on a hairline reads as an action just as clearly and lets the
     community's own name and city come first, which is the right order. */
  joinBtnPrimary: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.blue,
  },
  /* Joined is a status, not an action, so it is quieter still. */
  joinBtnJoined: {
    backgroundColor: colors.card2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  joinBtnContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  joinBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },

  /* Create Sheet Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.5)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  modalHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: 14,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  modalSub: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 3,
    marginBottom: 16,
    lineHeight: 17,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 5,
  },
  fieldInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: colors.bg,
    fontSize: 14,
  },
  catSelectPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  catSelectPillActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  catSelectPillText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  catSelectPillTextActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  modalCancel: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    color: colors.muted,
    fontWeight: "700",
    fontSize: 14,
  },
  modalSave: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSaveText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
}));
