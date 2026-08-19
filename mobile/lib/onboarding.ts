/**
 * Onboarding catalogs + persistence for the mobile signup wizard.
 * Mirrors the web src/lib/onboarding.ts model (business-community focus).
 * Writes to `profiles` (via updateMyProfile) and `user_onboarding`.
 */
import { supabase } from "@/lib/supabase";
import { updateMyProfile } from "@/lib/profiles";

/* ------------------------------- catalogs -------------------------------- */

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

export const COMPANY_SIZES = ["Just me", "2–10", "11–50", "51–200", "201–500", "500+"] as const;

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
    items: ["Artificial Intelligence", "Automation", "SaaS", "Cloud", "Cyber Security", "Digital Transformation"],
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
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat",
    "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
    "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
    "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
  ],
  AE: ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"],
  SG: ["Singapore"],
  US: ["California", "New York", "Texas", "Florida", "Illinois", "Washington", "Massachusetts", "New Jersey", "Other"],
  GB: ["England", "Scotland", "Wales", "Northern Ireland"],
  OTHER: ["Other"],
};

export function statesForCountry(code: string): string[] {
  return STATES_BY_COUNTRY[code] || STATES_BY_COUNTRY.OTHER;
}

export const AI_LOAD_STEPS = [
  "Building your business profile",
  "Finding relevant businesses",
  "Joining business communities",
  "Preparing your marketplace",
  "Personalizing your learning",
  "Configuring AI Business Assistant",
  "Almost ready…",
] as const;

/* ------------------------------- draft ----------------------------------- */

export type OnboardingDraft = {
  role: string;
  lookingFor: string[];
  interests: string[];
  industry: string;
  country: string; // country code
  state: string;
  city: string;
  experience: string;
  company: string;
  businessCategory: string;
  products: string;
  services: string;
  companySize: string;
  website: string;
  expectations: string[];
  followedTopics: string[];
};

export function emptyDraft(): OnboardingDraft {
  return {
    role: "",
    lookingFor: [],
    interests: [],
    industry: "",
    country: "IN",
    state: "",
    city: "",
    experience: "",
    company: "",
    businessCategory: "",
    products: "",
    services: "",
    companySize: "",
    website: "",
    expectations: [],
    followedTopics: [],
  };
}

/* ------------------------------- username -------------------------------- */

const RESERVED = new Set([
  "admin", "api", "app", "auth", "home", "login", "signup", "settings", "unikbiz", "support",
  "help", "about", "explore", "marketplace", "messages", "notifications", "profile", "you",
  // "explore" stays reserved even though it is no longer a tab — its URL still
  // resolves — and "clubs" joins it now that it is one.
  "clubs", "communities",
]);

export function slugifyHandle(v: string): string {
  return v
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

/** Local shape validation (mirrors web usernames.ts rules). */
export function validateUsername(raw: string): { ok: boolean; reason?: string; value: string } {
  const value = slugifyHandle(raw);
  if (!value) return { ok: false, reason: "Username required", value };
  if (value.length < 3) return { ok: false, reason: "At least 3 characters", value };
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(value)) return { ok: false, reason: "Letters, numbers, - and _ only", value };
  if (value.includes("--")) return { ok: false, reason: "No double hyphens", value };
  if (RESERVED.has(value)) return { ok: false, reason: "That username is reserved", value };
  return { ok: true, value };
}

/** Live availability against the unified RPC (profiles.handle + businesses.slug). */
export async function isUsernameAvailable(desired: string): Promise<{ available: boolean; error?: string }> {
  if (!supabase) return { available: true }; // offline — don't block; DB constraint is the backstop
  try {
    const { data, error } = await supabase.rpc("is_username_available", {
      desired,
      exclude_profile_id: null,
      exclude_business_id: null,
    });
    if (error) return { available: true, error: error.message }; // soft-pass on RPC error
    return { available: data === true };
  } catch {
    return { available: true };
  }
}

/* ------------------------------- persist --------------------------------- */

/** Persist collected onboarding data to profiles + user_onboarding. Every write
 *  is best-effort (wrapped) so finishing the wizard never hard-fails. */
export async function persistOnboarding(
  userId: string,
  identity: { name: string; handle: string; phone?: string },
  draft: OnboardingDraft,
): Promise<void> {
  if (!supabase) return;

  const cityLabel = [draft.city.trim(), draft.state.trim()].filter(Boolean).join(", ");
  const parseList = (v: string) =>
    v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 30);

  // 1) profiles — reuse the existing helper (camelCase → snake_case mapping).
  try {
    await updateMyProfile(userId, {
      name: identity.name,
      handle: identity.handle,
      role: draft.role || undefined,
      company: draft.company || undefined,
      city: cityLabel || undefined,
      website: draft.website || undefined,
      phone: identity.phone || undefined,
    });
  } catch {
    /* non-fatal */
  }

  // 2) user_onboarding — full enrichment row (mirror of web columns).
  try {
    await supabase.from("user_onboarding").upsert(
      {
        user_id: userId,
        business_role: draft.role || null,
        business_goals: draft.lookingFor,
        business_interests: draft.interests,
        industry: draft.industry || null,
        business_categories: draft.businessCategory ? [draft.businessCategory] : [],
        business_name: draft.company || null,
        products: parseList(draft.products),
        services: parseList(draft.services),
        company_size: draft.companySize || null,
        website: draft.website || null,
        experience: draft.experience || null,
        country: draft.country || null,
        state: draft.state || null,
        city: draft.city || null,
        expectations: draft.expectations,
        followed_topics: draft.followedTopics,
        onboarding_completed: true,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  } catch {
    /* table/columns may differ — non-fatal */
  }

  // 3) mark profile onboarding complete (gates the web "personalize" prompt too).
  try {
    await supabase
      .from("profiles")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("id", userId);
  } catch {
    /* non-fatal */
  }
}
