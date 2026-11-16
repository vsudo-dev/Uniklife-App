/* ---------------------------------------------------------------------------
   Localization catalogue. Phase-1 locales (English, Telugu, Hindi) ship with a
   small dictionary used by the Language & Region screen's live preview and the
   one-tap translation demo. Full-app i18n (every string via t()) is Phase-2.
--------------------------------------------------------------------------- */

/** App UI language (menus, chrome). Full UI strings ship for these only. */
export type LocaleId = "en" | "hi" | "te";

/**
 * Primary / native language — used when the user taps Translate on a post.
 * Broader than app UI so readers can translate into Tamil, Kannada, etc.
 */
export type NativeLangId =
  | "en"
  | "te"
  | "hi"
  | "ta"
  | "kn"
  | "ml"
  | "mr"
  | "gu"
  | "pa"
  | "bn"
  | "or"
  | "ur";

export type Language = { id: LocaleId; native: string; en: string; tag: string };
export type NativeLanguage = { id: NativeLangId; native: string; en: string; tag: string };

/** App language options (UI). */
export const LANGUAGES: Language[] = [
  { id: "en", native: "English", en: "English", tag: "en-IN" },
  { id: "te", native: "తెలుగు", en: "Telugu", tag: "te-IN" },
  { id: "hi", native: "हिन्दी", en: "Hindi", tag: "hi-IN" },
];

/** Primary / native language — post translation target on Translate tap. */
export const NATIVE_LANGUAGES: NativeLanguage[] = [
  { id: "en", native: "English", en: "English", tag: "en-IN" },
  { id: "te", native: "తెలుగు", en: "Telugu", tag: "te-IN" },
  { id: "hi", native: "हिन्दी", en: "Hindi", tag: "hi-IN" },
  { id: "ta", native: "தமிழ்", en: "Tamil", tag: "ta-IN" },
  { id: "kn", native: "ಕನ್ನಡ", en: "Kannada", tag: "kn-IN" },
  { id: "ml", native: "മലയാളം", en: "Malayalam", tag: "ml-IN" },
  { id: "mr", native: "मराठी", en: "Marathi", tag: "mr-IN" },
  { id: "gu", native: "ગુજરાતી", en: "Gujarati", tag: "gu-IN" },
  { id: "pa", native: "ਪੰਜਾਬੀ", en: "Punjabi", tag: "pa-IN" },
  { id: "bn", native: "বাংলা", en: "Bengali", tag: "bn-IN" },
  { id: "or", native: "ଓଡ଼ିଆ", en: "Odia", tag: "or-IN" },
  { id: "ur", native: "اردو", en: "Urdu", tag: "ur-IN" },
];

/**
 * The only languages a member can PICK — app language and Translate target
 * alike. The full tables above stay (other code imports them, and saved rows
 * may still hold e.g. "hi"), but every picker offers just these two, and a
 * saved value outside them reads back as English.
 */
export const OFFERED_LANG_IDS = ["en", "te"] as const;
export type OfferedLangId = (typeof OFFERED_LANG_IDS)[number];
export const APP_LANGUAGE_OPTIONS = LANGUAGES.filter((l) =>
  (OFFERED_LANG_IDS as readonly string[]).includes(l.id),
);
export const NATIVE_LANGUAGE_OPTIONS = NATIVE_LANGUAGES.filter((l) =>
  (OFFERED_LANG_IDS as readonly string[]).includes(l.id),
);
/** Clamp any stored language to en/te — unknown or retired values become English. */
export function toOfferedLang(v: unknown): OfferedLangId {
  return v === "te" ? "te" : "en";
}

/* Phase 2 UI — not full app chrome yet (native translate still supported above). */
export const PHASE2 = ["Assamese", "Nepali", "Sanskrit"];

export const langTag = (id: LocaleId) => LANGUAGES.find((l) => l.id === id)?.tag ?? "en-IN";
export const langName = (id: LocaleId) => LANGUAGES.find((l) => l.id === id)?.en ?? "English";
export const nativeLangName = (id: NativeLangId) =>
  NATIVE_LANGUAGES.find((l) => l.id === id)?.en ?? "English";
export const nativeLangNative = (id: NativeLangId) =>
  NATIVE_LANGUAGES.find((l) => l.id === id)?.native ?? "English";
export const isNativeLangId = (v: string): v is NativeLangId =>
  NATIVE_LANGUAGES.some((l) => l.id === v);

type Strings = {
  greeting: string;
  grow: string;
  samplePost: string;
  translate: string;
  seeOriginal: string;
  translatedBy: string;
  today: string;
};

export const STRINGS: Record<LocaleId, Strings> = {
  en: {
    greeting: "Good morning, Venu 👋",
    grow: "Grow your business",
    samplePost: "We just shipped our first export order to Dubai! 🎉",
    translate: "Translate",
    seeOriginal: "See original",
    translatedBy: "Translated by Unik AI",
    today: "Today",
  },
  te: {
    greeting: "శుభోదయం, వేణు 👋",
    grow: "మీ వ్యాపారాన్ని వృద్ధి చేయండి",
    samplePost: "మేము దుబాయ్‌కి మా మొదటి ఎగుమతి ఆర్డర్‌ను పంపించాము! 🎉",
    translate: "అనువదించు",
    seeOriginal: "అసలుది చూడండి",
    translatedBy: "యూనిక్ AI ద్వారా అనువదించబడింది",
    today: "ఈరోజు",
  },
  hi: {
    greeting: "सुप्रभात, वेणु 👋",
    grow: "अपना व्यापार बढ़ाएँ",
    samplePost: "हमने अभी दुबई को अपना पहला निर्यात ऑर्डर भेजा! 🎉",
    translate: "अनुवाद करें",
    seeOriginal: "मूल देखें",
    translatedBy: "Unik AI द्वारा अनुवादित",
    today: "आज",
  },
};

export type Currency = { code: string; label: string };

export const CURRENCIES: Currency[] = [
  { code: "INR", label: "Indian Rupee (₹)" },
  { code: "USD", label: "US Dollar ($)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "GBP", label: "British Pound (£)" },
  { code: "AED", label: "UAE Dirham (د.إ)" },
  { code: "SGD", label: "Singapore Dollar (S$)" },
  { code: "JPY", label: "Japanese Yen (¥)" },
];

export const TIMEZONES = [
  { id: "Asia/Kolkata", label: "India · IST (GMT+5:30)" },
  { id: "Asia/Dubai", label: "Dubai · GST (GMT+4)" },
  { id: "Europe/London", label: "London · GMT" },
  { id: "America/New_York", label: "New York · EST" },
  { id: "Asia/Singapore", label: "Singapore · SGT (GMT+8)" },
];

/* What localization covers — reassurance chips. */
export const SCOPE = ["Entire UI", "Notifications", "Emails & SMS", "Communities", "Courses", "AI assistant", "Search", "Invoices", "Certificates", "Reports"];

/* ---------------------------------------------------------------------------
   UI string table — keyed by the English label so callers can wrap any label
   with t(locale, label) and get a translation, falling back to English.
   Covers the persistent app chrome (nav, groups, common actions). Full-app
   coverage is progressive; unlisted strings simply render in English.
--------------------------------------------------------------------------- */

export const UI: Partial<Record<LocaleId, Record<string, string>>> = {
  te: {
    /* Post a Requirement — the four-form model. */
    "Post a requirement": "అవసరాన్ని పోస్ట్ చేయండి",
    "Post a listing": "లిస్టింగ్ పోస్ట్ చేయండి",
    "What do you want to do?": "మీరు ఏం చేస్తున్నారు?",
    "What do you need?": "ఏం కావాలి?",
    "I need": "నాకు కావాలి",
    "I offer": "నేను ఇస్తాను",
    "Product": "వస్తువు",
    "Service": "సేవ",
    "What product do you need?": "ఏం వస్తువు కావాలి?",
    "How many?": "ఎన్ని?",
    "When do you need it?": "ఎప్పుడు కావాలి?",
    "Deliver to (address)": "ఎక్కడికి డెలివరీ?",
    "Deliver to": "ఎక్కడికి డెలివరీ?",
    "What service do you need?": "ఏం సేవ కావాలి?",
    "How often?": "ఎన్నిసార్లు?",
    "When?": "ఎప్పుడు?",
    "Where?": "ఎక్కడ?",
    "What are you selling?": "ఏం అమ్ముతున్నారు?",
    "Price per unit": "ధర",
    "Price": "ధర",
    "Minimum order": "కనీసం ఎన్ని?",
    "Where do you deliver?": "ఎక్కడికి డెలివరీ చేస్తారు?",
    "What service do you provide?": "ఏం సేవ ఇస్తారు?",
    "How do you charge?": "ధర ఎలా తీసుకుంటారు?",
    "Where do you work?": "ఎక్కడ చేస్తారు?",
    "Which days do you work?": "ఏ రోజులు?",
    "Photo (required)": "ఫోటో (తప్పనిసరి)",
    "Right now": "ఇప్పుడే",
    "This week": "ఈ వారం",
    "This month": "ఈ నెల",
    "Not urgent": "అర్జెంట్ కాదు",
    "One time": "ఒక్కసారి",
    "Weekly": "వారానికి",
    "Monthly": "నెలవారీ",
    "Yearly": "సంవత్సరానికి",
    "At my shop": "నా షాప్‌లో",
    "I will come": "నేను వస్తాను",
    "Online": "ఆన్‌లైన్",
    "At my place": "నా స్టూడియో",
    "I travel to you": "నేను వస్తాను",
    "Local only": "లోకల్ మాత్రమే",
    "Telugu states": "తెలుగు స్టేట్స్",
    "All India": "అఖిల భారతం",
    "Per job": "పర్ జాబ్",
    "Per hour": "పర్ అవర్",
    "Per month": "నెలకి",
    "Mon": "సోమ",
    "Tue": "మంగళ",
    "Wed": "బుధ",
    "Thu": "గురు",
    "Fri": "శుక్ర",
    "Sat": "శని",
    "Sun": "ఆది",
    "Salon & beauty": "సెలూన్ & బ్యూటీ",
    "Catering": "క్యాటరింగ్",
    "Photography": "ఫోటోగ్రఫీ",
    "Construction": "కన్‌స్ట్రక్షన్",
    "CA & legal": "CA & లీగల్",
    "Education": "ఎడ్యుకేషన్",
    "Health": "హెల్త్",
    "Transport": "ట్రాన్స్‌పోర్ట్",
    "Retail": "రిటైల్",
    "Printing": "ప్రింటింగ్",
    "IT & marketing": "IT & మార్కెటింగ్",
    "General": "జనరల్",
    "Textiles": "టెక్స్‌టైల్స్",
    "Engineering": "ఇంజనీరింగ్",
    "Packaging": "ప్యాకేజింగ్",
    "Logistics": "లాజిస్టిక్స్",
    "Food": "ఫుడ్",
    "Electronics": "ఎలక్ట్రానిక్స్",
    "Category": "కేటగిరీ",
    "City": "ఊరు",
    "Hyderabad": "హైదరాబాద్",
    "500 metres cotton twill": "500 మీటర్ల కాటన్ ట్విల్",
    "500 metres": "500 మీటర్లు",
    "Monthly accounting": "నెలవారీ అకౌంటింగ్",
    "Tubular batteries 250Ah": "ట్యూబులర్ బ్యాటరీలు 250Ah",
    "Bridal makeup": "బ్రైడల్ మేకప్",
    "Plot 42, Kukatpally, Hyderabad": "ప్లాట్ 42, కూకట్‌పల్లి, హైదరాబాద్",
    Home: "హోమ్",
    Feed: "ఫీడ్",
    Discover: "కనుగొను",
    Workspace: "వర్క్‌స్పేస్",
    "Grow my business": "మీ వ్యాపారాన్ని పెంచుకోండి",
    Explore: "అన్వేషించు",
    "Nearby & Maps": "సమీపంలో & మ్యాప్‌లు",
    Messages: "సందేశాలు",
    Inbox: "ఇన్‌బాక్స్",
    Notifications: "నోటిఫికేషన్‌లు",
    Communities: "కమ్యూనిటీలు",
    Events: "ఈవెంట్‌లు",
    Learning: "లెర్నింగ్",
    "Business Directory": "వ్యాపార డైరెక్టరీ",
    Analytics: "ఎనలిటిక్స్",
    "Unik AI": "యూనిక్ AI",
    "For You": "మీ కోసం",
    "Invite & Earn": "ఆహ్వానించి సంపాదించండి",
    Profile: "ప్రొఫైల్",
    "Billing & plan": "బిల్లింగ్ & ప్లాన్",
    "Security & privacy": "భద్రత & గోప్యత",
    "Language & region": "భాష & ప్రాంతం",
    "Sync & offline": "సింక్ & ఆఫ్‌లైన్",
    Settings: "సెట్టింగ్‌లు",
    Create: "సృష్టించు",
    Search: "వెతకండి",
    Grow: "వృద్ధి",
    You: "మీరు",
    "Admin console": "అడ్మిన్ కన్సోల్",
    "Search or type a command…": "వెతకండి లేదా కమాండ్ టైప్ చేయండి…",
  },
  hi: {
    Home: "होम",
    Feed: "फ़ीड",
    Discover: "डिस्कवर",
    Workspace: "वर्कस्पेस",
    "Grow my business": "अपना व्यापार बढ़ाएँ",
    Explore: "एक्सप्लोर",
    "Nearby & Maps": "आस-पास और मैप्स",
    Messages: "संदेश",
    Inbox: "इनबॉक्स",
    Notifications: "सूचनाएँ",
    Communities: "समुदाय",
    Events: "इवेंट",
    Learning: "लर्निंग",
    "Business Directory": "बिज़नेस डायरेक्टरी",
    Analytics: "एनालिटिक्स",
    "Unik AI": "यूनिक AI",
    "For You": "आपके लिए",
    "Invite & Earn": "आमंत्रित करें और कमाएँ",
    Profile: "प्रोफ़ाइल",
    "Billing & plan": "बिलिंग और प्लान",
    "Security & privacy": "सुरक्षा और गोपनीयता",
    "Language & region": "भाषा और क्षेत्र",
    "Sync & offline": "सिंक और ऑफ़लाइन",
    Settings: "सेटिंग्स",
    Create: "बनाएँ",
    Search: "खोजें",
    Grow: "बढ़ें",
    You: "आप",
    "Admin console": "एडमिन कंसोल",
    "Search or type a command…": "खोजें या कमांड टाइप करें…",
  },
};

export function t(locale: LocaleId, key: string): string {
  return UI[locale]?.[key] ?? key;
}

/**
 * Country decides the time zone — members never pick one.
 *
 * Settings used to offer a separate Timezone list next to a free-text Region,
 * which let the two disagree. Now the member picks a country and the zone
 * follows it. India (Asia/Kolkata) is the default for everyone, and anything
 * unrecognised also falls back to it.
 */
export const DEFAULT_COUNTRY = "India";
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export const COUNTRIES: { name: string; timezone: string }[] = [
  { name: "India", timezone: "Asia/Kolkata" },
  { name: "United Arab Emirates", timezone: "Asia/Dubai" },
  { name: "Saudi Arabia", timezone: "Asia/Riyadh" },
  { name: "Qatar", timezone: "Asia/Qatar" },
  { name: "Kuwait", timezone: "Asia/Kuwait" },
  { name: "Oman", timezone: "Asia/Muscat" },
  { name: "Bahrain", timezone: "Asia/Bahrain" },
  { name: "Singapore", timezone: "Asia/Singapore" },
  { name: "Malaysia", timezone: "Asia/Kuala_Lumpur" },
  { name: "United Kingdom", timezone: "Europe/London" },
  { name: "Germany", timezone: "Europe/Berlin" },
  { name: "United States", timezone: "America/New_York" },
  { name: "Canada", timezone: "America/Toronto" },
  { name: "Australia", timezone: "Australia/Sydney" },
  { name: "New Zealand", timezone: "Pacific/Auckland" },
];

/** The country as stored, or India when blank or unknown. */
export function toCountry(region: string | null | undefined): string {
  const r = (region ?? "").trim().toLowerCase();
  return COUNTRIES.find((c) => c.name.toLowerCase() === r)?.name ?? DEFAULT_COUNTRY;
}

/** The time zone for a country; India's when blank or unknown. */
export function timezoneForCountry(region: string | null | undefined): string {
  return COUNTRIES.find((c) => c.name === toCountry(region))?.timezone ?? DEFAULT_TIMEZONE;
}
