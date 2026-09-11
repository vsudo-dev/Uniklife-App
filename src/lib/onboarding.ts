/**
 * What is left of onboarding: an account draft, the country/state lists the
 * form needs, and the reader for personalisation members gave us BEFORE the
 * questions were removed.
 *
 * This file used to be 1,300 lines and 54 exports, because signup used to ask
 * eleven pages of questions — role, goals, interests, industry, experience,
 * company details, expectations, topics — to personalise a business networking
 * product. The product is an LMS and a community now, and those questions stood
 * between a person and the thing they came for.
 *
 * `loadUserPersonalization` survives deliberately. Members who answered before
 * today still have rows in `user_onboarding.personalization`, and the For You
 * feed still ranks on them: not collecting new answers is the change that was
 * asked for, throwing away existing ones is not. New members rank on what they
 * engage with, which was doing most of the work regardless.
 */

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

export type PersonalizationHints = {
  feedTopics: string[];
  communityTags: string[];
  eventTags: string[];
  learningTopics: string[];
  aiSuggestions: string[];
  searchBoost: string[];
  notificationPrefs: string[];
  aiContext: string;
};

const STORAGE_KEY = "ub-onboarding-draft";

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
