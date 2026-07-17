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
export const SCOPE = ["Entire UI", "Notifications", "Emails & SMS", "Marketplace", "Communities", "Courses", "AI assistant", "Search", "Invoices", "Certificates", "Reports"];

/* ---------------------------------------------------------------------------
   UI string table — keyed by the English label so callers can wrap any label
   with t(locale, label) and get a translation, falling back to English.
   Covers the persistent app chrome (nav, groups, common actions). Full-app
   coverage is progressive; unlisted strings simply render in English.
--------------------------------------------------------------------------- */

export const UI: Partial<Record<LocaleId, Record<string, string>>> = {
  te: {
    Home: "హోమ్",
    Feed: "ఫీడ్",
    Discover: "కనుగొను",
    Workspace: "వర్క్‌స్పేస్",
    "Grow my business": "మీ వ్యాపారాన్ని పెంచుకోండి",
    Explore: "అన్వేషించు",
    Marketplace: "మార్కెట్‌ప్లేస్",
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
    Marketplace: "मार्केटप्लेस",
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
