"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Factory,
  Loader2,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Avatar } from "@/components/ui/avatar";
import { communityPathSlug } from "@/lib/entities";
import { openComposer, toggleJoin, useStore } from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import { resolveDistrict } from "@/lib/districts";
import type { Community } from "@/lib/mock";
import { cn } from "@/lib/utils";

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
 * to ensure that every category and district has lively, structured channels on web.
 */
const SEED_COMMUNITIES: Community[] = [
  // District Communities
  {
    id: "dist-cbe",
    slug: "coimbatore-industrial-hub",
    name: "Coimbatore Industrial & Foundry Hub",
    members: "14.8k",
    category: "District",
    type: "District",
    district: "Coimbatore",
    location: "Coimbatore, Tamil Nadu",
    blurb: "Motors, pumps, foundry casting, auto-ancillaries, and precision engineering community.",
    membership: "Public",
    verified: true,
    grad: "from-emerald-600 to-teal-700",
    activity: "Active discussions · 84 online",
  },
  {
    id: "dist-chn",
    slug: "chennai-auto-tech-circle",
    name: "Chennai Auto & Tech Circle",
    members: "22.5k",
    category: "District",
    type: "District",
    district: "Chennai",
    location: "Chennai, Tamil Nadu",
    blurb: "Automobile OEMs, software parks, port exporters, and electronics manufacturing.",
    membership: "Public",
    verified: true,
    grad: "from-blue-600 to-indigo-700",
    activity: "Daily RFQs & business connects",
  },
  {
    id: "dist-blr",
    slug: "bengaluru-founders-network",
    name: "Bengaluru Tech & Founders Network",
    members: "31.2k",
    category: "District",
    type: "District",
    district: "Bengaluru",
    location: "Bengaluru, Karnataka",
    blurb: "SaaS founders, deep-tech engineering, hardware makers, and angel investors.",
    membership: "Public",
    verified: true,
    grad: "from-purple-600 to-violet-800",
    activity: "High activity · 120+ discussions daily",
  },
  {
    id: "dist-hyd",
    slug: "hyderabad-pharma-it-channel",
    name: "Hyderabad Pharma & IT Council",
    members: "18.4k",
    category: "District",
    type: "District",
    district: "Hyderabad",
    location: "Hyderabad, Telangana",
    blurb: "Genome valley life sciences, bulk drugs, IT services, and defense aerospace.",
    membership: "Public",
    verified: true,
    grad: "from-cyan-600 to-blue-800",
    activity: "Supplier queries & market updates",
  },
  {
    id: "dist-mum",
    slug: "mumbai-merchants-finance-forum",
    name: "Mumbai Trade & Finance Forum",
    members: "28.0k",
    category: "District",
    type: "District",
    district: "Mumbai",
    location: "Mumbai, Maharashtra",
    blurb: "Wholesale commodity traders, import-export agents, and corporate MSMEs.",
    membership: "Public",
    verified: true,
    grad: "from-amber-600 to-orange-700",
    activity: "Daily trade quotes & financial news",
  },
  {
    id: "dist-pun",
    slug: "pune-engineering-auto-cluster",
    name: "Pune Automotive & Heavy Engg",
    members: "12.6k",
    category: "District",
    type: "District",
    district: "Pune",
    location: "Pune, Maharashtra",
    blurb: "Bhosari-Chakan auto cluster, fabrication units, and industrial automation.",
    membership: "Public",
    verified: true,
    grad: "from-pink-600 to-rose-800",
    activity: "Industrial job-work & machining RFQs",
  },
  {
    id: "dist-sur",
    slug: "surat-textile-diamond-exchange",
    name: "Surat Textile & Diamond Exchange",
    members: "19.7k",
    category: "District",
    type: "District",
    district: "Surat",
    location: "Surat, Gujarat",
    blurb: "Synthetic textiles, embroidery machinery, yarn spinners, and diamond merchants.",
    membership: "Public",
    verified: true,
    grad: "from-teal-600 to-emerald-800",
    activity: "Yarn rates & fabric catalogue exchange",
  },
  {
    id: "dist-tpr",
    slug: "tirupur-knitwear-apparel-hub",
    name: "Tirupur Knitwear & Garment Exporters",
    members: "9.8k",
    category: "District",
    type: "District",
    district: "Tirupur",
    location: "Tirupur, Tamil Nadu",
    blurb: "Cotton knitwear manufacturing, dyeing, export documentation, and sustainable fashion.",
    membership: "Public",
    verified: true,
    grad: "from-blue-600 to-cyan-700",
    activity: "Export buyers & seasonal orders",
  },
  {
    id: "dist-ahm",
    slug: "ahmedabad-chemicals-pharma-msme",
    name: "Ahmedabad Chemical & Pharma MSME",
    members: "15.3k",
    category: "District",
    type: "District",
    district: "Ahmedabad",
    location: "Ahmedabad, Gujarat",
    blurb: "Dyes, intermediates, specialty chemicals, pharmaceutical machinery, and packaging.",
    membership: "Public",
    verified: true,
    grad: "from-amber-600 to-red-700",
    activity: "Bulk pricing & regulatory updates",
  },
  {
    id: "dist-del",
    slug: "delhi-ncr-business-council",
    name: "Delhi-NCR Enterprise & Retail Council",
    members: "25.1k",
    category: "District",
    type: "District",
    district: "Delhi",
    location: "Delhi-NCR",
    blurb: "Okhla, Gurugram, and Noida manufacturers, distributors, and logistics players.",
    membership: "Public",
    verified: true,
    grad: "from-violet-600 to-indigo-800",
    activity: "Government tenders & business networking",
  },

  // Manufacturing Category
  {
    id: "mfg-1",
    slug: "india-cnc-machining-tooling",
    name: "India Precision Tooling & CNC Machining",
    members: "16.4k",
    category: "Manufacturing",
    type: "Industry",
    blurb: "VMC, CNC turning, carbide cutting tools, jigs & fixtures job work discussion.",
    membership: "Public",
    verified: true,
    grad: "from-blue-600 to-indigo-700",
    activity: "CAD/CAM queries & drawing RFQs",
  },
  {
    id: "mfg-2",
    slug: "sheet-metal-laser-cutting-fabrication",
    name: "Sheet Metal & Fiber Laser Fabrication",
    members: "11.2k",
    category: "Manufacturing",
    type: "Industry",
    blurb: "Laser cutting, CNC bending, TIG/MIG welding, and stainless steel enclosures.",
    membership: "Public",
    verified: true,
    grad: "from-emerald-600 to-teal-700",
    activity: "Raw material prices & cutting capacity",
  },
  {
    id: "mfg-3",
    slug: "plastic-injection-moulding-dies",
    name: "Plastic Injection Moulding & Blow Dies",
    members: "8.7k",
    category: "Manufacturing",
    type: "Industry",
    blurb: "Polymer granules (PP, HDPE, ABS), mould design, and custom packaging products.",
    membership: "Public",
    verified: false,
    grad: "from-cyan-600 to-blue-800",
    activity: "Polymer market daily rates",
  },
  {
    id: "mfg-4",
    slug: "electrical-switchgear-panel-builders",
    name: "Electrical Control Panel & Switchgear Builders",
    members: "7.9k",
    category: "Manufacturing",
    type: "Industry",
    blurb: "LT/HT panels, APFC capacitor banks, PLC automation, and VFD drive integrators.",
    membership: "Public",
    verified: false,
    grad: "from-amber-600 to-orange-700",
    activity: "Wiring diagrams & busbar sizing help",
  },

  // Tech & IT Category
  {
    id: "tech-1",
    slug: "b2b-saas-cloud-founders-india",
    name: "B2B SaaS & Cloud Software Guild",
    members: "21.0k",
    category: "Tech & IT",
    type: "Industry",
    blurb: "SaaS metrics, international payment gateways, product-led growth, and tech hiring.",
    membership: "Public",
    verified: true,
    grad: "from-purple-600 to-violet-800",
    activity: "Product launches & investor Q&A",
  },
  {
    id: "tech-2",
    slug: "ai-automation-for-business",
    name: "Enterprise AI & Workflow Automations",
    members: "14.2k",
    category: "Tech & IT",
    type: "Industry",
    blurb: "Practical AI integration, CRM automation, WhatsApp bot pipelines, and ERP workflows.",
    membership: "Public",
    verified: true,
    grad: "from-blue-600 to-cyan-700",
    activity: "Active coding & case studies",
  },
  {
    id: "tech-3",
    slug: "industrial-iot-smart-factory",
    name: "Industrial IoT & Smart Factory Tech",
    members: "9.3k",
    category: "Tech & IT",
    type: "Industry",
    blurb: "Sensor telemetry, machine monitoring, energy management, and SCADA systems.",
    membership: "Public",
    verified: false,
    grad: "from-emerald-600 to-teal-700",
    activity: "Sensor hardware & MQTT setups",
  },

  // Trade & Retail Category
  {
    id: "trade-1",
    slug: "india-wholesale-distributors-network",
    name: "All-India Wholesale & Distributors Network",
    members: "19.5k",
    category: "Trade & Retail",
    type: "Industry",
    blurb: "C&F agents, stockists, dealership opportunities, and bulk FMCG distribution.",
    membership: "Public",
    verified: true,
    grad: "from-amber-600 to-orange-700",
    activity: "New distributorship openings",
  },
  {
    id: "trade-2",
    slug: "d2c-brands-ecommerce-growth",
    name: "D2C Brands & E-Commerce Scale Hub",
    members: "17.1k",
    category: "Trade & Retail",
    type: "Industry",
    blurb: "Amazon/Flipkart seller strategies, Quick Commerce onboarding, and packaging solutions.",
    membership: "Public",
    verified: true,
    grad: "from-pink-600 to-rose-700",
    activity: "Ads optimization & logistics tips",
  },

  // Services & Logistics Category
  {
    id: "serv-1",
    slug: "freight-forwarding-cold-chain",
    name: "Freight Forwarders & Container Logistics",
    members: "13.4k",
    category: "Services",
    type: "Industry",
    blurb: "Sea freight container booking, customs clearance, port logistics, and trucking.",
    membership: "Public",
    verified: true,
    grad: "from-cyan-600 to-blue-800",
    activity: "Freight spot rates & vessel updates",
  },
  {
    id: "serv-2",
    slug: "corporate-tax-gst-compliance",
    name: "CA, GST & Corporate Legal Advisors",
    members: "10.8k",
    category: "Services",
    type: "Industry",
    blurb: "GST filing, e-way bills, audit guidelines, input tax credit, and business licensing.",
    membership: "Public",
    verified: true,
    grad: "from-blue-600 to-indigo-700",
    activity: "Compliance alerts & GST notifications",
  },
];

export function CommunitiesScreen() {
  const storeCommunities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const myCity = useStore((s) => s.userProfile.city);

  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setRefreshing(true);
    void refetchNow().finally(() => {
      if (active) setRefreshing(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function refresh() {
    setRefreshing(true);
    await refetchNow();
    setRefreshing(false);
  }

  const isJoined = (c: Community) => !!joinedMap[c.id] || !!c.joined;

  // Merge store communities with seed catalog to ensure a rich directory
  const allCommunities = useMemo(() => {
    const map = new Map<string, Community>();
    for (const seed of SEED_COMMUNITIES) {
      map.set(seed.id, { ...seed });
    }
    for (const remote of storeCommunities) {
      map.set(remote.id, {
        ...remote,
        category:
          remote.category ||
          ((remote.type || "").toLowerCase() === "district" || !!remote.district
            ? "District"
            : "Community"),
      });
    }
    return Array.from(map.values());
  }, [storeCommunities]);

  // Resolve member's official district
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

  // Filtered list based on active tab and query
  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCommunities
      .filter((c) => {
        // Query search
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
        if (activeTab === "joined") return isJoined(c);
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
            (c.name || "").toLowerCase().includes("machin") ||
            (c.name || "").toLowerCase().includes("fabrication")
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
        if (isJoined(a) !== isJoined(b)) return isJoined(a) ? -1 : 1;
        if (!!a.verified !== !!b.verified) return a.verified ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCommunities, activeTab, query, joinedMap]);

  const myJoinedChannels = useMemo(
    () => allCommunities.filter(isJoined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allCommunities, joinedMap],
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
    <div className="mx-auto max-w-4xl space-y-5 pb-16">
      {/* Clean Minimalist Telegram Channels Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Communities</h1>
          <p className="mt-1 text-[13px] text-ink-3">
            Join business channels across Indian industrial clusters and districts
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label="Refresh communities"
          >
            {refreshing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => openComposer("question")}
            className={btn("outline", "sm")}
          >
            <MessagesSquare className="size-3.5" />
            <span className="hidden sm:inline">Ask Question</span>
          </button>
        </div>
      </header>

      {/* Telegram Channel Search Bar */}
      <div className="relative">
        <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-card px-3.5 py-2.5 shadow-sm transition-focus-within focus-within:border-community/60 focus-within:ring-2 focus-within:ring-community/20">
          <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search communities, industries, districts…"
            className="min-w-0 flex-1 bg-transparent text-[14px] font-medium text-ink outline-none placeholder:text-ink-3"
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="shrink-0 rounded-full p-1 text-ink-3 transition hover:bg-card-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Telegram-Style Horizontal Filter Rail */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {FILTER_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-all",
                active
                  ? "bg-ink text-card shadow-sm"
                  : "bg-card border border-line/80 text-ink-2 hover:bg-card-2 hover:text-ink",
              )}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.id === "joined" && myJoinedChannels.length > 0 ? (
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-bold",
                    active ? "bg-card text-ink" : "bg-card-2 text-ink-3",
                  )}
                >
                  {myJoinedChannels.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Content Rendering: Search / Specific Filter View */}
      {query.trim() || activeTab !== "all" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold tracking-tight text-ink">
              {query.trim()
                ? `Results for “${query.trim()}”`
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
            </h2>
            <span className="text-[12px] font-semibold text-ink-3">
              {filteredList.length} {filteredList.length === 1 ? "channel" : "channels"}
            </span>
          </div>

          {filteredList.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No communities found"
              description="Try another keyword or filter to discover official district and industry channels."
              action={
                <button
                  type="button"
                  className={btn("soft", "sm")}
                  onClick={() => {
                    setActiveTab("all");
                    setQuery("");
                  }}
                >
                  View All Channels
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {filteredList.map((c) => (
                <TelegramChannelRow
                  key={c.id}
                  community={c}
                  joined={isJoined(c)}
                  onToggleJoin={() => toggleJoin(c.id)}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Default "All" Channels View: Structured by District and Category */
        <div className="space-y-6">
          {/* 1. Member's Own District Channel */}
          {myOfficial ? (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold tracking-wider text-community uppercase">
                <MapPin className="size-3.5" />
                <span>Your District Channel</span>
              </div>
              <div className="overflow-hidden rounded-2xl border border-community/30 bg-community/5 p-1">
                <TelegramChannelRow
                  community={myOfficial}
                  joined={isJoined(myOfficial)}
                  onToggleJoin={() => toggleJoin(myOfficial.id)}
                  featured
                />
              </div>
            </section>
          ) : null}

          {/* 2. My Joined Channels */}
          {myJoinedChannels.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold tracking-tight text-ink">My Channels</h2>
                <span className="text-[11.5px] font-semibold text-ink-3">
                  {myJoinedChannels.length} joined
                </span>
              </div>
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
                {myJoinedChannels.slice(0, 4).map((c) => (
                  <TelegramChannelRow
                    key={c.id}
                    community={c}
                    joined={true}
                    onToggleJoin={() => toggleJoin(c.id)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {/* 3. District-Wise Channels */}
          <section className="space-y-2.5">
            <div className="flex items-end justify-between px-1">
              <div>
                <h2 className="text-sm font-bold tracking-tight text-ink">
                  District Communities
                </h2>
                <p className="mt-0.5 text-[12px] text-ink-3">
                  Connect with business owners in your local industrial cluster
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("districts")}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-community hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {districtChannels.map((c) => (
                <TelegramChannelRow
                  key={c.id}
                  community={c}
                  joined={isJoined(c)}
                  onToggleJoin={() => toggleJoin(c.id)}
                />
              ))}
            </div>
          </section>

          {/* 4. Manufacturing Communities */}
          <section className="space-y-2.5">
            <div className="flex items-end justify-between px-1">
              <div>
                <h2 className="text-sm font-bold tracking-tight text-ink">
                  Manufacturing Communities
                </h2>
                <p className="mt-0.5 text-[12px] text-ink-3">
                  Precision machining, fabrication, casting, injection moulding & tooling
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("manufacturing")}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-community hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {mfgChannels.map((c) => (
                <TelegramChannelRow
                  key={c.id}
                  community={c}
                  joined={isJoined(c)}
                  onToggleJoin={() => toggleJoin(c.id)}
                />
              ))}
            </div>
          </section>

          {/* 5. Tech & IT Communities */}
          <section className="space-y-2.5">
            <div className="flex items-end justify-between px-1">
              <div>
                <h2 className="text-sm font-bold tracking-tight text-ink">
                  Tech & Software Communities
                </h2>
                <p className="mt-0.5 text-[12px] text-ink-3">
                  B2B SaaS, enterprise AI, smart factory IoT & software systems
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("tech")}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-community hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {techChannels.map((c) => (
                <TelegramChannelRow
                  key={c.id}
                  community={c}
                  joined={isJoined(c)}
                  onToggleJoin={() => toggleJoin(c.id)}
                />
              ))}
            </div>
          </section>

          {/* 6. Trade & Retail Communities */}
          <section className="space-y-2.5">
            <div className="flex items-end justify-between px-1">
              <div>
                <h2 className="text-sm font-bold tracking-tight text-ink">
                  Trade & Distribution Communities
                </h2>
                <p className="mt-0.5 text-[12px] text-ink-3">
                  Wholesalers, D2C brands, C&F stockists & merchant exporters
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("trade")}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-community hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {tradeChannels.map((c) => (
                <TelegramChannelRow
                  key={c.id}
                  community={c}
                  joined={isJoined(c)}
                  onToggleJoin={() => toggleJoin(c.id)}
                />
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/**
 * Telegram Channel Row Component (Web)
 * Features a round Display Picture (DP), verified badge, category/district pill,
 * member count, and a 1-tap Join button.
 */
function TelegramChannelRow({
  community: c,
  joined = false,
  featured = false,
  onToggleJoin,
}: {
  community: Community;
  joined?: boolean;
  featured?: boolean;
  onToggleJoin: () => void;
}) {
  const isDistrict =
    c.category === "District" ||
    (c.type || "").toLowerCase() === "district" ||
    !!c.district;
  const href = `/community/${communityPathSlug(c)}`;

  return (
    <div
      className={cn(
        "group flex items-center justify-between gap-3.5 p-3.5 transition-colors hover:bg-card-2/50",
        featured && "bg-card",
      )}
    >
      {/* Left: Circular DP Avatar */}
      <Link href={href} className="relative shrink-0">
        <Avatar
          name={c.name}
          src={c.avatarUrl}
          size={48}
          shape="circle"
          className="ring-2 ring-line/50 transition-transform group-hover:scale-105"
        />
        {c.verified && (
          <span
            className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-community text-white ring-2 ring-card"
            title="Official community"
          >
            <Check className="size-2.5 stroke-[3]" />
          </span>
        )}
      </Link>

      {/* Center: Channel Details */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Link
            href={href}
            className="truncate text-[14.5px] font-bold text-ink transition group-hover:text-community"
          >
            {c.name}
          </Link>
          {c.verified && (
            <BadgeCheck
              className="size-4 shrink-0 text-community fill-community/15"
              aria-label="Verified community"
            />
          )}
        </div>

        {/* Tag & Member Info Row */}
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
          {isDistrict ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-community/10 px-1.5 py-0.5 font-bold text-community">
              <MapPin className="size-3" />
              {c.district || c.location || "District"}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md bg-card-2 px-1.5 py-0.5 font-bold text-ink-2">
              {c.category || "Industry"}
            </span>
          )}

          <span className="text-ink-4">•</span>

          <span className="font-semibold text-ink-2">
            {c.members} members
          </span>
        </div>

        {/* Channel Activity / Blurb Snippet */}
        <p className="mt-1 line-clamp-1 text-[12px] text-ink-3">
          {c.activity || c.blurb || "Active discussions & business networking"}
        </p>
      </div>

      {/* Right: 1-Tap Join / Joined Button */}
      <div className="shrink-0 pl-2">
        {joined ? (
          <button
            type="button"
            onClick={onToggleJoin}
            className={cn(
              btn("soft", "sm"),
              "min-w-[82px] justify-center text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15 border-emerald-500/20 font-bold",
            )}
          >
            <Check className="size-3.5 stroke-[2.5]" />
            <span>Joined</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleJoin}
            className={cn(
              btn("community", "sm"),
              "min-w-[76px] justify-center font-bold shadow-sm",
            )}
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            <span>Join</span>
          </button>
        )}
      </div>
    </div>
  );
}
