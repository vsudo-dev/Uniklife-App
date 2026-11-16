"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useUrlChoice } from "@/lib/url-state";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Check,
  Factory,
  Laptop,
  Layers,
  Loader2,
  MapPin,
  MessagesSquare,
  Plus,
  RefreshCw,
  Search,
  Store,
  Users,
  X,
} from "@/components/ui/icons";
import type { LucideIcon } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Avatar } from "@/components/ui/avatar";
import { communityPathSlug } from "@/lib/entities";
import { openComposer, toggleJoin, useStore } from "@/lib/store";
import { refetchIfStale, refetchNow } from "@/lib/supabase/live";
import { supabase } from "@/lib/supabase/client";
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

const FILTER_TABS: { id: FilterTab; label: string; Icon: LucideIcon }[] = [
  { id: "all", label: "All", Icon: Layers },
  { id: "districts", label: "Districts", Icon: MapPin },
  { id: "manufacturing", label: "Manufacturing", Icon: Factory },
  { id: "tech", label: "Tech", Icon: Laptop },
  { id: "trade", label: "Trade", Icon: Store },
  { id: "services", label: "Services", Icon: Briefcase },
  { id: "joined", label: "Joined", Icon: Check },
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
  /* Districts, Manufacturing, Joined — the strip reads as tabs and now behaves
     like them: linkable, and back moves between the ones you linked to. */
  const writeTabUrl = useUrlChoice(
    "tab",
    FILTER_TABS.map((item) => item.id),
    "all",
    (id) => setActiveTab(id as FilterTab),
  );

  function selectTab(id: FilterTab) {
    setActiveTab(id);
    writeTabUrl(id);
  }
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setRefreshing(true);
    // Store already holds the list; re-read only if older than 60s.
    void refetchIfStale().finally(() => {
      if (active) setRefreshing(false);
    });
    return () => {
      active = false;
    };
  }, []);

  /* Live while the list is open. `communities` is low-write, so it is watched
     unfiltered here (debounced 1s); the viewer's own joins/leaves already arrive
     on live.ts's user-filtered community_members channel. Returning to the tab
     re-reads instead of waiting for the ~90s shared-content poll. */
  useEffect(() => {
    const sb = supabase;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refetchNow({ force: true }), 1000);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refetchIfStale();
    };
    document.addEventListener("visibilitychange", onVisible);
    const channel = sb
      ? sb
          .channel(`communities-list-${Date.now()}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "communities" }, bump)
          .subscribe()
      : null;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
      if (sb && channel) void sb.removeChannel(channel);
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
    <div className="mx-auto max-w-3xl space-y-6 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-ink">Communities</h1>
          <p className="mt-1 text-[13px] text-ink-3">
            Districts and industries — join the ones that match your work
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

      <div className="relative">
        <div className="flex items-center gap-2.5 rounded-full bg-card-2 px-4 py-2.5 ring-0 transition focus-within:bg-card focus-within:ring-2 focus-within:ring-brand/25">
          <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search communities, industries, districts…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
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

      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
        {FILTER_TABS.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition",
                active
                  ? "bg-brand text-white"
                  : "bg-card-2 text-ink-2 hover:bg-card-2/80 hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
              <span>{tab.label}</span>
              {tab.id === "joined" && myJoinedChannels.length > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px] font-bold",
                    active ? "bg-white/20 text-white" : "bg-card text-ink-3",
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
              {filteredList.length} {filteredList.length === 1 ? "community" : "communities"}
            </span>
          </div>

          {filteredList.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No communities found"
              description="Try another keyword or filter to discover official district and industry communities."
              action={
                <button
                  type="button"
                  className={btn("soft", "sm")}
                  onClick={() => {
                    selectTab("all");
                    setQuery("");
                  }}
                >
                  View all
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-line">
              {filteredList.map((c) => (
                <CommunityListRow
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
            <DistrictFeature
              community={myOfficial}
              joined={isJoined(myOfficial)}
              onToggleJoin={() => toggleJoin(myOfficial.id)}
            />
          ) : null}

          {/* 2. My Joined Channels */}
          {myJoinedChannels.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[15px] font-bold tracking-tight text-ink">Yours</h2>
                <span className="text-[11.5px] font-semibold text-ink-3">
                  {myJoinedChannels.length} joined
                </span>
              </div>
              <div className="divide-y divide-line">
                {myJoinedChannels.slice(0, 4).map((c) => (
                  <CommunityListRow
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
                <h2 className="text-[15px] font-bold tracking-tight text-ink">Near you</h2>
                <p className="mt-0.5 text-[12px] text-ink-3">District communities</p>
              </div>
              <button
                type="button"
                onClick={() => selectTab("districts")}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {districtChannels.map((c) => (
                <CommunityListRow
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
                <h2 className="text-[15px] font-bold tracking-tight text-ink">Manufacturing</h2>
                <p className="mt-0.5 text-[12px] text-ink-3">Machining, fabrication, tooling</p>
              </div>
              <button
                type="button"
                onClick={() => selectTab("manufacturing")}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {mfgChannels.map((c) => (
                <CommunityListRow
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
                <h2 className="text-[15px] font-bold tracking-tight text-ink">Tech</h2>
                <p className="mt-0.5 text-[12px] text-ink-3">SaaS, AI, factory software</p>
              </div>
              <button
                type="button"
                onClick={() => selectTab("tech")}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {techChannels.map((c) => (
                <CommunityListRow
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
                <h2 className="text-[15px] font-bold tracking-tight text-ink">Trade</h2>
                <p className="mt-0.5 text-[12px] text-ink-3">Wholesale, D2C, distribution</p>
              </div>
              <button
                type="button"
                onClick={() => selectTab("trade")}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline"
              >
                See all <ArrowRight className="size-3.5" />
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
              {tradeChannels.map((c) => (
                <CommunityListRow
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

function CommunityListRow({
  community: c,
  joined = false,
  onToggleJoin,
}: {
  community: Community;
  joined?: boolean;
  featured?: boolean;
  onToggleJoin: () => void;
}) {
  const href = `/community/${communityPathSlug(c)}`;
  const place =
    c.district ||
    c.location ||
    c.category ||
    ((c.type || "").toLowerCase() === "district" ? "District" : "Community");

  return (
    <div className="group flex items-center gap-3 py-3">
      <Link href={href} className="relative size-[52px] shrink-0 overflow-hidden rounded-2xl bg-card-2">
        {c.coverUrl || c.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={c.coverUrl || c.avatarUrl}
            alt=""
            className="size-full object-cover"
          />
        ) : (
          <Avatar name={c.name} src={c.avatarUrl} size={52} shape="squircle" />
        )}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Link href={href} className="truncate text-[15px] font-semibold tracking-tight text-ink hover:text-brand">
            {c.name}
          </Link>
          {c.verified ? (
            <BadgeCheck className="size-4 shrink-0 text-brand" aria-label="Official" />
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-[13px] text-ink-3">
          {place} · {c.members} members
        </p>
      </div>
      <button
        type="button"
        onClick={onToggleJoin}
        className={cn(
          "inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold transition",
          joined
            ? "bg-card-2 text-ink-3 hover:bg-card-2/80"
            : "bg-brand text-white hover:opacity-90",
        )}
      >
        {joined ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
        {joined ? "Joined" : "Join"}
      </button>
    </div>
  );
}

function DistrictFeature({
  community: c,
  joined,
  onToggleJoin,
}: {
  community: Community;
  joined: boolean;
  onToggleJoin: () => void;
}) {
  const href = `/community/${communityPathSlug(c)}`;
  return (
    <section className="relative overflow-hidden rounded-2xl bg-card-2">
      <Link href={href} className="block h-44">
        {c.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div className={cn("absolute inset-0 bg-gradient-to-br", c.grad || "from-brand to-ink")} />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-4 pr-28">
          <p className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider text-white/80 uppercase">
            <MapPin className="size-3" /> Your district
          </p>
          <h2 className="mt-1 text-[18px] font-bold tracking-tight text-white">{c.name}</h2>
          <p className="mt-0.5 text-[13px] text-white/75">
            {c.members} members
            {c.location ? ` · ${c.location}` : ""}
          </p>
        </div>
      </Link>
      <button
        type="button"
        onClick={onToggleJoin}
        className={cn(
          "absolute right-4 bottom-4 inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-semibold",
          joined ? "bg-white/20 text-white" : "bg-white text-brand",
        )}
      >
        {joined ? "Joined" : "Join"}
      </button>
    </section>
  );
}
