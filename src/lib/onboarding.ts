/**
 * Unikbiz business-community onboarding — catalogs, draft, AI personalization,
 * cloud persist to user_onboarding + profiles.
 * Excludes jobs, recruitment, students, consumer shopping, entertainment, gaming.
 */

export const BUSINESS_ROLES = [
  "Entrepreneur",
  "Founder",
  "Co-Founder",
  "Business Owner",
  "CEO",
  "Director",
  "Managing Partner",
  "Consultant",
  "Freelancer",
  "Agency Owner",
  "Investor",
  "Mentor",
  "Business Professional",
] as const;

export const LOOKING_FOR = [
  "Grow My Business",
  "Build Business Network",
  "Find Business Partners",
  "Find Suppliers",
  "Find Manufacturers",
  "Find Distributors",
  "Generate Leads",
  "Business Collaboration",
  "Local Business Networking",
  "Business Mentorship",
  "Business Learning",
  "AI Business Assistant",
  "Business Opportunities",
  "Expand to New Markets",
] as const;

export const EXPECTATIONS = [
  "Grow Revenue",
  "Build Business Network",
  "Business Opportunities",
  "Find Trusted Businesses",
  "Generate Leads",
  "Partnerships",
  "Business Mentorship",
  "Learn Business Skills",
  "AI Business Guidance",
  "Local Business Discovery",
  "Industry Updates",
  "Business Collaboration",
] as const;

export const EXPERIENCE_LEVELS = [
  "Starting a Business",
  "1–3 Years",
  "3–7 Years",
  "7–15 Years",
  "15+ Years",
] as const;

export const COMPANY_SIZES = [
  "Just me",
  "2–10",
  "11–50",
  "51–200",
  "201–500",
  "500+",
] as const;

export const INTEREST_GROUPS: { id: string; title: string; items: string[] }[] = [
  {
    id: "sales",
    title: "Sales & Growth",
    items: ["Sales", "Marketing", "Branding", "Lead Generation", "Customer Success", "Negotiation"],
  },
  {
    id: "management",
    title: "Management",
    items: ["Leadership", "Operations", "HR", "Finance", "Accounting", "GST", "Compliance"],
  },
  {
    id: "technology",
    title: "Technology",
    items: [
      "Artificial Intelligence",
      "Automation",
      "SaaS",
      "Cloud",
      "Cyber Security",
      "Digital Transformation",
    ],
  },
  {
    id: "industries",
    title: "Industries",
    items: [
      "Manufacturing",
      "Construction",
      "Retail",
      "Wholesale",
      "Agriculture",
      "Healthcare",
      "Education",
      "Hospitality",
      "Logistics",
      "Real Estate",
      "Professional Services",
    ],
  },
];

export const PRIMARY_INDUSTRIES = [
  "Technology",
  "Manufacturing",
  "Construction",
  "Retail",
  "Wholesale",
  "Healthcare",
  "Education",
  "Agriculture",
  "Hospitality",
  "Logistics",
  "Finance",
  "Real Estate",
  "Professional Services",
  "Media",
  "Others",
] as const;

export const INDUSTRIES = PRIMARY_INDUSTRIES;

export const FOLLOW_TOPICS = [
  "AI",
  "Sales",
  "Marketing",
  "Leadership",
  "Finance",
  "Branding",
  "Manufacturing",
  "Construction",
  "Retail",
  "Exports",
  "Imports",
  "Business Strategy",
  "Operations",
] as const;

export const MIN_FOLLOW_TOPICS = 5;
export const MAX_INTERESTS = 20;

export const COUNTRIES = [
  { code: "IN", name: "India", dial: "+91" },
  { code: "AE", name: "United Arab Emirates", dial: "+971" },
  { code: "SG", name: "Singapore", dial: "+65" },
  { code: "US", name: "United States", dial: "+1" },
  { code: "GB", name: "United Kingdom", dial: "+44" },
  { code: "OTHER", name: "Other", dial: "+" },
] as const;

export const STATES_BY_COUNTRY: Record<string, string[]> = {
  IN: [
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhattisgarh",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
    "Andaman and Nicobar Islands",
    "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi",
    "Jammu and Kashmir",
    "Ladakh",
    "Lakshadweep",
    "Puducherry",
  ],
  AE: ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"],
  SG: ["Singapore"],
  US: [
    "California",
    "New York",
    "Texas",
    "Florida",
    "Illinois",
    "Washington",
    "Massachusetts",
    "New Jersey",
    "Other",
  ],
  GB: ["England", "Scotland", "Wales", "Northern Ireland"],
  OTHER: ["Other"],
};

export function statesForCountry(code: string): string[] {
  return STATES_BY_COUNTRY[code] || STATES_BY_COUNTRY.OTHER;
}

export type SocialLinks = {
  linkedin?: string;
  instagram?: string;
  x?: string;
  youtube?: string;
  facebook?: string;
};

export type OnboardingDraft = {
  name: string;
  /** Public @username (profiles.handle) — required at account creation. */
  handle: string;
  email: string;
  phone: string;
  password: string;
  country: string;
  dial: string;
  role: string;
  lookingFor: string[];
  interests: string[];
  company: string;
  industry: string;
  businessCategories: string[];
  products: string[];
  services: string[];
  companySize: string;
  website: string;
  socialLinks: SocialLinks;
  experience: string;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
  gpsEnabled: boolean;
  expectations: string[];
  followedTopics: string[];
  followedBusinesses: string[];
  followedLeaders: string[];
  headline: string;
  about: string;
  completedAt?: string;
};

export function emptyOnboardingDraft(): OnboardingDraft {
  return {
    name: "",
    handle: "",
    email: "",
    phone: "",
    password: "",
    country: "IN",
    dial: "+91",
    role: "",
    lookingFor: [],
    interests: [],
    company: "",
    industry: "",
    businessCategories: [],
    products: [],
    services: [],
    companySize: "",
    website: "",
    socialLinks: {},
    experience: "",
    city: "",
    state: "",
    lat: null,
    lng: null,
    gpsEnabled: false,
    expectations: [],
    followedTopics: [],
    followedBusinesses: [],
    followedLeaders: [],
    headline: "",
    about: "",
  };
}

export function buildAiBusinessProfile(d: OnboardingDraft): {
  headline: string;
  about: string;
  skills: string[];
  blurb: string;
} {
  const first = d.name.trim().split(/\s+/)[0] || "Member";
  const company = d.company.trim() || "your business";
  const role = d.role || "Business Professional";
  const industry = d.industry || "Business";
  const place = [d.city.trim(), d.state.trim()].filter(Boolean).join(", ") || "India";
  const goals = [...d.lookingFor, ...d.expectations].slice(0, 4);
  const interests = d.interests.slice(0, 8);
  const exp = d.experience ? ` with ${d.experience.toLowerCase()} experience` : "";

  const goalPhrase =
    goals.length > 0
      ? goals.map((g) => g.toLowerCase()).join(", ")
      : "grow and connect with the right partners";

  const headline = `${role} · ${company} · ${industry}`;

  const about = [
    `${first} is a ${role.toLowerCase()}${exp} building ${company} in ${industry}, based in ${place}.`,
    goals.length
      ? `Focused on ${goalPhrase} through Unikbiz — India's AI-powered business community.`
      : `Joining Unikbiz to grow with verified businesses, suppliers and partners.`,
    d.products.length
      ? `Products: ${d.products.slice(0, 4).join(", ")}.`
      : "",
    d.services.length
      ? `Services: ${d.services.slice(0, 4).join(", ")}.`
      : "",
    interests.length
      ? `Interests include ${interests.slice(0, 5).join(", ")}${interests.length > 5 ? " and more" : ""}.`
      : "",
    `Open to meaningful B2B conversations, marketplace opportunities, learning and AI-assisted growth.`,
  ]
    .filter(Boolean)
    .join(" ");

  const blurb = `${industry} business in ${place}. ${role} seeking ${
    goals[0]?.toLowerCase() || "growth and network"
  }.`;

  const skills = Array.from(
    new Set(
      [
        ...d.interests,
        ...d.lookingFor,
        ...d.followedTopics,
        ...d.expectations,
      ].slice(0, 14),
    ),
  );

  return { headline, about, skills, blurb };
}

export type PersonalizationHints = {
  feedTopics: string[];
  marketplaceFocus: string[];
  communityTags: string[];
  eventTags: string[];
  learningTopics: string[];
  aiSuggestions: string[];
  searchBoost: string[];
  notificationPrefs: string[];
  aiContext: string;
};

export function personalizationFromDraft(d: OnboardingDraft): PersonalizationHints {
  const looking = new Set([...d.lookingFor, ...d.expectations]);
  const interests = d.interests;
  const topics = d.followedTopics;

  const marketplaceFocus: string[] = ["catalogue"];
  if (looking.has("Find Suppliers") || looking.has("Find Trusted Businesses")) {
    marketplaceFocus.push("suppliers", "trusted");
  }
  if (looking.has("Find Manufacturers") || topics.includes("Manufacturing")) {
    marketplaceFocus.push("manufacturers");
  }
  if (looking.has("Find Distributors") || topics.includes("Retail")) {
    marketplaceFocus.push("distributors", "wholesale");
  }
  if (looking.has("Generate Leads") || looking.has("Grow Revenue")) {
    marketplaceFocus.push("buyers", "leads");
  }
  if (d.gpsEnabled || d.city) marketplaceFocus.push("local");

  const communityTags = [
    d.industry,
    d.city || d.state,
    d.experience === "Starting a Business" ? "Startup" : null,
    ...interests.slice(0, 3),
  ].filter(Boolean) as string[];

  const eventTags = [
    "networking",
    looking.has("Business Mentorship") || looking.has("Business Mentorship")
      ? "mentorship"
      : null,
    looking.has("Learn Business Skills") || looking.has("Learn Business Skills")
      ? "workshop"
      : "meetup",
    d.city || d.state || "local",
  ].filter(Boolean) as string[];

  const learningTopics = Array.from(
    new Set(
      [
        ...topics.filter((t) =>
          ["AI", "Sales", "Marketing", "Leadership", "Finance", "Operations"].includes(t),
        ),
        ...interests.filter((i) =>
          ["Sales", "Marketing", "Leadership", "GST", "Artificial Intelligence"].includes(i),
        ),
        "Business Growth",
      ].slice(0, 8),
    ),
  );

  // Full AI assistant palette from product spec (order by relevance)
  const aiSuggestions = Array.from(
    new Set(
      [
        "Business Strategy",
        looking.has("Grow Revenue") || looking.has("Generate Leads") || topics.includes("Sales")
          ? "Sales Improvement"
          : null,
        topics.includes("Marketing") ||
        interests.includes("Marketing") ||
        looking.has("Grow Revenue")
          ? "Marketing Ideas"
          : null,
        "Business Analysis",
        looking.has("Grow Revenue") || looking.has("Generate Leads")
          ? "Revenue Growth"
          : "Productivity",
        looking.has("Expand to New Markets") ||
        topics.includes("Exports") ||
        topics.includes("Imports")
          ? "Expansion Planning"
          : null,
        "Productivity",
        "Marketing Ideas",
        "Sales Improvement",
        "Revenue Growth",
        "Expansion Planning",
      ].filter(Boolean) as string[],
    ),
  ).slice(0, 7);

  const feedTopics = Array.from(
    new Set(
      [
        d.industry,
        d.state,
        d.city,
        ...d.lookingFor.slice(0, 3),
        ...d.expectations.slice(0, 3),
        ...topics.slice(0, 5),
        ...interests.slice(0, 4),
      ].filter(Boolean) as string[],
    ),
  );

  const searchBoost = Array.from(
    new Set([d.industry, d.city, d.state, ...topics, ...d.businessCategories].filter(Boolean)),
  );

  const notificationPrefs = [
    "industry_posts",
    "connection_updates",
    looking.has("Business Opportunities") ? "opportunities" : null,
    d.gpsEnabled ? "local_events" : "events",
    "marketplace",
  ].filter(Boolean) as string[];

  const aiContext = [
    `Role: ${d.role}`,
    `Company: ${d.company}`,
    `Industry: ${d.industry}`,
    `Experience: ${d.experience}`,
    `Size: ${d.companySize}`,
    `Location: ${[d.city, d.state, d.country].filter(Boolean).join(", ")}`,
    `GPS: ${d.gpsEnabled ? `${d.lat},${d.lng}` : "off"}`,
    `Goals: ${d.lookingFor.join("; ")}`,
    `Expectations: ${d.expectations.join("; ")}`,
    `Interests: ${d.interests.join("; ")}`,
    `Topics: ${d.followedTopics.join("; ")}`,
    `Products: ${d.products.join("; ")}`,
    `Services: ${d.services.join("; ")}`,
  ].join("\n");

  return {
    feedTopics,
    marketplaceFocus,
    communityTags,
    eventTags,
    learningTopics,
    aiSuggestions,
    searchBoost,
    notificationPrefs,
    aiContext,
  };
}

export const AI_LOAD_STEPS = [
  "Building your business profile",
  "Finding relevant businesses",
  "Joining business communities",
  "Preparing marketplace",
  "Personalizing learning",
  "Configuring AI Business Assistant",
  "Almost ready…",
] as const;

const STORAGE_KEY = "ub-onboarding-draft";
const DONE_KEY = "ub-onboarding-done";
const SKIPPED_KEY = "ub-onboarding-skipped";

export function saveDraftLocal(d: OnboardingDraft) {
  if (typeof window === "undefined") return;
  try {
    const { password: _p, ...safe } = d;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
  } catch {
    /* ignore */
  }
}

export function loadDraftLocal(): Partial<OnboardingDraft> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<OnboardingDraft>;
  } catch {
    return null;
  }
}

export function clearDraftLocal() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function markOnboardingDoneLocal() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DONE_KEY, "1");
    window.localStorage.removeItem(SKIPPED_KEY);
  } catch {
    /* ignore */
  }
}

export function clearOnboardingDoneLocal() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DONE_KEY);
  } catch {
    /* ignore */
  }
}

export function isOnboardingDoneLocal(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return false;
  }
}

/** User chose “Skip all” after account creation — personalization still open. */
export function markOnboardingSkippedLocal() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SKIPPED_KEY, "1");
    window.localStorage.removeItem(DONE_KEY);
  } catch {
    /* ignore */
  }
}

export function clearOnboardingSkippedLocal() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SKIPPED_KEY);
  } catch {
    /* ignore */
  }
}

export function isOnboardingSkippedLocal(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SKIPPED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * True when the member still needs business personalization
 * (skipped signup steps, incomplete cloud row, or never finished).
 */
export async function needsPersonalization(userId?: string | null): Promise<boolean> {
  if (isOnboardingDoneLocal() && !isOnboardingSkippedLocal()) return false;
  if (isOnboardingSkippedLocal()) return true;

  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return !isOnboardingDoneLocal();

  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return false;

  const { data: prof } = await supabase
    .from("profiles")
    .select("onboarding_completed_at")
    .eq("id", uid)
    .maybeSingle();
  if (prof && (prof as { onboarding_completed_at?: string | null }).onboarding_completed_at) {
    return false;
  }

  const { data: ob } = await supabase
    .from("user_onboarding")
    .select("onboarding_completed")
    .eq("user_id", uid)
    .maybeSingle();
  if (ob && (ob as { onboarding_completed?: boolean }).onboarding_completed === true) {
    return false;
  }
  return true;
}

/** Persist “skipped personalization” so post-payment resume still works. */
export async function markPersonalizationSkippedCloud(
  userId: string,
): Promise<{ ok: boolean; error?: string }> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return { ok: false, error: "Supabase not configured" };

  const { error: obErr } = await supabase.from("user_onboarding").upsert(
    {
      user_id: userId,
      onboarding_completed: false,
      completed_at: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  // Clear completed flag if it was set
  const { error: pErr } = await supabase
    .from("profiles")
    .update({ onboarding_completed_at: null })
    .eq("id", userId);

  if (obErr && pErr) return { ok: false, error: obErr.message || pErr.message };
  return { ok: true };
}

export type RecommendBiz = {
  id: string;
  name: string;
  city: string;
  category: string;
  verified: boolean;
  tag: string;
};

export type RecommendLeader = {
  id: string;
  name: string;
  role: string;
  company: string;
  city: string;
  tag: string;
};

/** Live businesses for follow step — real rows only. */
export async function loadRecommendedBusinesses(opts: {
  industry?: string;
  city?: string;
  state?: string;
  limit?: number;
}): Promise<RecommendBiz[]> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return [];
  let q = supabase
    .from("businesses")
    .select("id, name, city, category, verified, industry")
    .eq("published", true)
    .limit(opts.limit ?? 24);
  // Prefer industry match when available
  const { data, error } = await q;
  if (error || !data) return [];
  const rows = data as Record<string, unknown>[];
  const scored = rows.map((r) => {
    const city = String(r.city || "");
    const cat = String(r.category || r.industry || "");
    let tag = "Business";
    if (r.verified) tag = "Verified";
    else if (opts.industry && cat.toLowerCase().includes(opts.industry.toLowerCase().slice(0, 6)))
      tag = "Industry";
    else if (opts.city && city.toLowerCase().includes(opts.city.toLowerCase())) tag = "Local";
    else if (/manufact/i.test(cat)) tag = "Manufacturer";
    else if (/suppl/i.test(cat)) tag = "Supplier";
    else if (/service/i.test(cat)) tag = "Service";
    return {
      id: String(r.id),
      name: String(r.name || "Business"),
      city,
      category: cat,
      verified: r.verified === true,
      tag,
      _score:
        (r.verified ? 3 : 0) +
        (opts.industry && cat.toLowerCase().includes(String(opts.industry).toLowerCase().slice(0, 5))
          ? 2
          : 0) +
        (opts.city && city.toLowerCase().includes(String(opts.city).toLowerCase()) ? 2 : 0) +
        (opts.state && city.toLowerCase().includes(String(opts.state).toLowerCase().slice(0, 4))
          ? 1
          : 0),
    };
  });
  return scored
    .sort((a, b) => b._score - a._score)
    .slice(0, opts.limit ?? 18)
    .map(({ _score: _, ...rest }) => rest);
}

/** Live profiles for follow leaders — real members only. */
export async function loadRecommendedLeaders(opts: {
  industry?: string;
  city?: string;
  limit?: number;
}): Promise<RecommendLeader[]> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, role, company, city, verified")
    .not("name", "is", null)
    .limit(opts.limit ?? 30);
  if (error || !data) return [];
  const roles = /founder|ceo|entrepreneur|mentor|investor|director|owner/i;
  return (data as Record<string, unknown>[])
    .filter((r) => String(r.name || "").trim().length > 1)
    .map((r) => {
      const role = String(r.role || "Business Professional");
      let tag = "Professional";
      if (/mentor/i.test(role)) tag = "Mentor";
      else if (/investor/i.test(role)) tag = "Investor";
      else if (/founder|co-founder/i.test(role)) tag = "Founder";
      else if (/ceo|director|owner/i.test(role)) tag = "Leader";
      else if (/entrepreneur/i.test(role)) tag = "Entrepreneur";
      return {
        id: String(r.id),
        name: String(r.name),
        role,
        company: String(r.company || "—"),
        city: String(r.city || ""),
        tag,
        _boost: roles.test(role) ? 2 : 0 + (r.verified ? 1 : 0),
      };
    })
    .sort((a, b) => b._boost - a._boost)
    .slice(0, opts.limit ?? 18)
    .map(({ _boost: _, ...rest }) => rest);
}

export async function requestGps(): Promise<{
  ok: boolean;
  lat?: number;
  lng?: number;
  error?: string;
}> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return { ok: false, error: "Geolocation not available" };
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      (err) => resolve({ ok: false, error: err.message || "Location denied" }),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60_000 },
    );
  });
}

/** Split comma/newline list into trimmed unique tags. */
export function parseTagList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ).slice(0, 30);
}

/** Load saved personalization for the signed-in member (dashboard + AI). */
export async function loadUserPersonalization(
  userId?: string | null,
): Promise<PersonalizationHints | null> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return null;
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return null;

  const { data: ob } = await supabase
    .from("user_onboarding")
    .select("personalization, onboarding_completed, industry, city, state, followed_topics")
    .eq("user_id", uid)
    .maybeSingle();

  if (ob?.personalization && typeof ob.personalization === "object") {
    return ob.personalization as PersonalizationHints;
  }

  const { data: prof } = await supabase
    .from("profiles")
    .select("personalization")
    .eq("id", uid)
    .maybeSingle();

  if (prof?.personalization && typeof prof.personalization === "object") {
    return prof.personalization as PersonalizationHints;
  }
  return null;
}

export async function persistOnboardingToCloud(
  userId: string,
  d: OnboardingDraft,
): Promise<{ ok: boolean; error?: string }> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return { ok: false, error: "Supabase not configured" };

  const ai = buildAiBusinessProfile(d);
  const personalization = personalizationFromDraft(d);
  const locationLabel = [d.city, d.state].filter(Boolean).join(", ");

  const onboardingRow = {
    user_id: userId,
    business_role: d.role || null,
    business_goals: d.lookingFor,
    business_interests: d.interests,
    industry: d.industry || null,
    business_categories: d.businessCategories.length
      ? d.businessCategories
      : d.industry
        ? [d.industry]
        : [],
    business_name: d.company.trim() || null,
    products: d.products,
    services: d.services,
    company_size: d.companySize || null,
    website: d.website.trim() || null,
    social_links: d.socialLinks,
    experience: d.experience || null,
    country: d.country || null,
    state: d.state || null,
    city: d.city || null,
    lat: d.lat,
    lng: d.lng,
    gps_enabled: d.gpsEnabled,
    followed_topics: d.followedTopics,
    followed_businesses: d.followedBusinesses,
    followed_leaders: d.followedLeaders,
    expectations: d.expectations,
    personalization,
    onboarding_completed: true,
    completed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { error: obErr } = await supabase
    .from("user_onboarding")
    .upsert(onboardingRow, { onConflict: "user_id" });

  if (obErr) {
    // Table may not exist yet — still try profiles
    console.warn("user_onboarding upsert:", obErr.message);
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      name: d.name.trim(),
      role: d.role || null,
      company: d.company.trim() || null,
      city: locationLabel || d.city.trim() || null,
      headline: ai.headline,
      about: ai.about,
      phone: d.phone ? `${d.dial}${d.phone.replace(/\D/g, "")}` : null,
      website: d.website.trim() || null,
      business_role: d.role || null,
      looking_for: d.lookingFor,
      interests: d.interests,
      industry: d.industry || null,
      country: d.country || null,
      state: d.state || null,
      onboarding_completed_at: new Date().toISOString(),
      personalization,
    })
    .eq("id", userId);

  if (error) {
    const { error: e2 } = await supabase
      .from("profiles")
      .update({
        name: d.name.trim(),
        role: d.role || null,
        company: d.company.trim() || null,
        city: locationLabel || d.city.trim() || null,
      })
      .eq("id", userId);
    if (e2 && obErr) return { ok: false, error: e2.message || obErr.message };
  }

  if (d.company.trim()) {
    try {
      const { listMyBusinesses, createBusiness } = await import("@/lib/business-profiles");
      const existing = await listMyBusinesses(userId);
      if (!existing.length) {
        await createBusiness({
          name: d.company.trim(),
          category: d.industry,
          city: locationLabel || d.city.trim(),
          blurb: ai.blurb,
          website: d.website.trim() || undefined,
          phone: d.phone ? `${d.dial}${d.phone.replace(/\D/g, "")}` : undefined,
        });
      }
    } catch {
      /* optional */
    }
  }

  // Follow leaders only (profiles). Business IDs stay in followed_businesses JSON —
  // public.follows is profile→profile, not businesses.
  try {
    for (const lid of d.followedLeaders.slice(0, 20)) {
      if (lid === userId) continue;
      await supabase.from("follows").upsert(
        { follower_id: userId, following_id: lid },
        { onConflict: "follower_id,following_id" },
      );
    }
  } catch {
    /* follows optional */
  }

  markOnboardingDoneLocal();
  clearDraftLocal();
  return { ok: true };
}
