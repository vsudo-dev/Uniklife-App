/**
 * Localization — app UI language (en / te / hi) + translate targets.
 * Web parity with src/lib/i18n.ts + mobile chrome strings.
 */

export type LocaleId = "en" | "hi" | "te";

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
export type NativeLanguage = {
  id: NativeLangId;
  native: string;
  en: string;
  tag: string;
};

export const LANGUAGES: Language[] = [
  { id: "en", native: "English", en: "English", tag: "en-IN" },
  { id: "te", native: "తెలుగు", en: "Telugu", tag: "te-IN" },
  { id: "hi", native: "हिन्दी", en: "Hindi", tag: "hi-IN" },
];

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

export const CURRENCIES = [
  { code: "INR", label: "Indian Rupee (₹)" },
  { code: "USD", label: "US Dollar ($)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "GBP", label: "British Pound (£)" },
  { code: "AED", label: "UAE Dirham (د.إ)" },
  { code: "SGD", label: "Singapore Dollar (S$)" },
  { code: "JPY", label: "Japanese Yen (¥)" },
] as const;

export const TIMEZONES = [
  { id: "Asia/Kolkata", label: "India · IST (GMT+5:30)" },
  { id: "Asia/Dubai", label: "Dubai · GST (GMT+4)" },
  { id: "Europe/London", label: "London · GMT" },
  { id: "America/New_York", label: "New York · EST" },
  { id: "Asia/Singapore", label: "Singapore · SGT (GMT+8)" },
] as const;

export const langTag = (id: LocaleId) =>
  LANGUAGES.find((l) => l.id === id)?.tag ?? "en-IN";
export const langName = (id: LocaleId) =>
  LANGUAGES.find((l) => l.id === id)?.en ?? "English";
export const nativeLangName = (id: NativeLangId) =>
  NATIVE_LANGUAGES.find((l) => l.id === id)?.en ?? "English";
export const nativeLangNative = (id: NativeLangId) =>
  NATIVE_LANGUAGES.find((l) => l.id === id)?.native ?? "English";

const LOCALE_IDS = new Set<string>(["en", "hi", "te"]);
const NATIVE_IDS = new Set<string>(
  NATIVE_LANGUAGES.map((l) => l.id),
);

export function isLocaleId(v: string): v is LocaleId {
  return LOCALE_IDS.has(v);
}
export function isNativeLangId(v: string): v is NativeLangId {
  return NATIVE_IDS.has(v);
}

/**
 * UI string table — English keys, translated values.
 * Progressive coverage: unlisted keys fall back to English.
 */
export const UI: Partial<Record<LocaleId, Record<string, string>>> = {
  te: {
    Home: "హోమ్",
    Feed: "ఫీడ్",
    Discover: "కనుగొను",
    Workspace: "వర్క్‌స్పేస్",
    "Grow my business": "మీ వ్యాపారాన్ని పెంచుకోండి",
    "Grow your network": "మీ నెట్‌వర్క్‌ను పెంచుకోండి",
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
    "Invite members": "సభ్యులను ఆహ్వానించండి",
    Leaderboard: "లీడర్‌బోర్డ్",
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
    General: "సాధారణ",
    Plan: "ప్లాన్",
    Security: "భద్రత",
    Locale: "భాష",
    Sync: "సింక్",
    Billing: "బిల్లింగ్",
    "Account control": "ఖాతా నియంత్రణ",
    "YOUR ACCOUNT": "మీ ఖాతా",
    "How Unikbiz works for you": "యూనిక్‌బిజ్ మీకు ఎలా పనిచేస్తుంది",
    "Plan & usage": "ప్లాన్ & వినియోగం",
    "App language": "యాప్ భాష",
    "Primary language (translate)": "ప్రాథమిక భాష (అనువాదం)",
    "Translate into": "అనువదించు",
    Currency: "కరెన్సీ",
    Timezone: "సమయ మండలి",
    Formats: "ఫార్మాట్లు",
    Appearance: "రూపం",
    Account: "ఖాతా",
    Preferences: "ఇష్టాలు",
    Support: "సహాయం",
    "Sign out": "సైన్ అవుట్",
    "Sign out?": "సైన్ అవుట్ చేయాలా?",
    Synced: "సింక్ అయింది",
    "Saving…": "సేవ్ అవుతోంది…",
    "Find verified suppliers and services":
      "ధృవీకరించిన సరఫరాదారులు మరియు సేవలను కనుగొనండి",
    "Products, RFQs and quote requests":
      "ఉత్పత్తులు, RFQలు మరియు కోట్ అభ్యర్థనలు",
    "Meet people building in your industry":
      "మీ పరిశ్రమలో నిర్మిస్తున్న వ్యక్తులను కలవండి",
    "Network at relevant industry events":
      "సంబంధిత పరిశ్రమ ఈవెంట్‌లలో నెట్‌వర్క్ చేయండి",
    "Courses, mentors and certificates":
      "కోర్సులు, మెంటార్లు మరియు సర్టిఫికెట్లు",
    "Reputation rankings and how points work":
      "రెప్యుటేషన్ ర్యాంకింగ్‌లు మరియు పాయింట్లు",
    "Share your link and earn rewards":
      "మీ లింక్‌ను షేర్ చేసి రివార్డ్‌లు సంపాదించండి",
    "Your always-on business copilot":
      "మీ ఎల్లప్పుడూ-ఆన్ బిజినెస్ కోపైలట్",
    "Search people, businesses, products":
      "వ్యక్తులు, వ్యాపారాలు, ఉత్పత్తులు వెతకండి",
    "Help Center": "సహాయ కేంద్రం",
    "Profile details": "ప్రొఫైల్ వివరాలు",
    "Business profiles": "వ్యాపార ప్రొఫైల్‌లు",
    "Private profile": "ప్రైవేట్ ప్రొఫైల్",
    Theme: "థీమ్",
    Light: "లైట్",
    Dark: "డార్క్",
    "Language set": "భాష సెట్ అయింది",
    "App language updated": "యాప్ భాష నవీకరించబడింది",
    "Loading your preferences…": "మీ ప్రాధాన్యతలు లోడ్ అవుతున్నాయి…",
    "Sign in to manage settings": "సెట్టింగ్‌లను నిర్వహించడానికి సైన్ ఇన్ చేయండి",
    "Got it": "సరే",
    Cancel: "రద్దు",
    Confirm: "నిర్ధారించు",
    Stay: "ఉండండి",
    PREFERENCES: "ప్రాధాన్యతలు",
    SUBSCRIPTION: "సబ్‌స్క్రిప్షన్",
    PROTECTION: "రక్షణ",
    REGION: "ప్రాంతం",
    CLOUD: "క్లౌడ్",
    "Start here": "ఇక్కడ ప్రారంభించండి",
    "Most used by founders": "వ్యవస్థాపకులు ఎక్కువగా ఉపయోగించేవి",
    "Trade & supply": "వాణిజ్యం & సరఫరా",
    "Buy, sell and find partners": "కొనండి, అమ్మండి మరియు భాగస్వాములను కనుగొనండి",
    Network: "నెట్‌వర్క్",
    "People and events in your industry": "మీ పరిశ్రమలో వ్యక్తులు మరియు ఈవెంట్‌లు",
    "Skills, reputation and rewards": "నైపుణ్యాలు, రెప్యుటేషన్ మరియు రివార్డ్‌లు",
    Open: "తెరువు",
    "No matches": "సరిపోలికలు లేవు",
    "Clear search": "శోధన క్లియర్ చేయండి",
  },
  hi: {
    Home: "होम",
    Feed: "फ़ीड",
    Discover: "डिस्कवर",
    Workspace: "वर्कस्पेस",
    "Grow my business": "अपना व्यापार बढ़ाएँ",
    "Grow your network": "अपना नेटवर्क बढ़ाएँ",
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
    "Invite members": "सदस्यों को आमंत्रित करें",
    Leaderboard: "लीडरबोर्ड",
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
    General: "सामान्य",
    Plan: "प्लान",
    Security: "सुरक्षा",
    Locale: "भाषा",
    Sync: "सिंक",
    Billing: "बिलिंग",
    "Account control": "खाता नियंत्रण",
    "YOUR ACCOUNT": "आपका खाता",
    "How Unikbiz works for you": "यूनिकबिज़ आपके लिए कैसे काम करता है",
    "Plan & usage": "प्लान और उपयोग",
    "App language": "ऐप भाषा",
    "Primary language (translate)": "प्राथमिक भाषा (अनुवाद)",
    "Translate into": "में अनुवाद करें",
    Currency: "मुद्रा",
    Timezone: "समय क्षेत्र",
    Formats: "फ़ॉर्मैट",
    Appearance: "दिखावट",
    Account: "खाता",
    Preferences: "वरीयताएँ",
    Support: "सहायता",
    "Sign out": "साइन आउट",
    "Sign out?": "साइन आउट करें?",
    Synced: "सिंक हो गया",
    "Saving…": "सेव हो रहा है…",
    "Find verified suppliers and services":
      "सत्यापित आपूर्तिकर्ता और सेवाएँ खोजें",
    "Products, RFQs and quote requests":
      "उत्पाद, RFQ और कोट अनुरोध",
    "Meet people building in your industry":
      "अपने उद्योग में काम कर रहे लोगों से मिलें",
    "Network at relevant industry events":
      "उद्योग इवेंट्स में नेटवर्क करें",
    "Courses, mentors and certificates":
      "कोर्स, मेंटर और सर्टिफिकेट",
    "Reputation rankings and how points work":
      "रेपुटेशन रैंकिंग और पॉइंट्स",
    "Share your link and earn rewards":
      "अपना लिंक शेयर करें और इनाम कमाएँ",
    "Your always-on business copilot":
      "आपका हमेशा-ऑन बिज़नेस कोपायलट",
    "Search people, businesses, products":
      "लोग, व्यवसाय, उत्पाद खोजें",
    "Help Center": "सहायता केंद्र",
    "Profile details": "प्रोफ़ाइल विवरण",
    "Business profiles": "बिज़नेस प्रोफ़ाइल",
    "Private profile": "निजी प्रोफ़ाइल",
    Theme: "थीम",
    Light: "लाइट",
    Dark: "डार्क",
    "Language set": "भाषा सेट",
    "App language updated": "ऐप भाषा अपडेट हुई",
    "Loading your preferences…": "आपकी प्राथमिकताएँ लोड हो रही हैं…",
    "Sign in to manage settings": "सेटिंग्स प्रबंधित करने के लिए साइन इन करें",
    "Got it": "समझ गया",
    Cancel: "रद्द करें",
    Confirm: "पुष्टि करें",
    Stay: "रुकें",
    PREFERENCES: "वरीयताएँ",
    SUBSCRIPTION: "सदस्यता",
    PROTECTION: "सुरक्षा",
    REGION: "क्षेत्र",
    CLOUD: "क्लाउड",
    "Start here": "यहाँ शुरू करें",
    "Most used by founders": "संस्थापकों द्वारा सबसे अधिक उपयोग",
    "Trade & supply": "व्यापार और आपूर्ति",
    "Buy, sell and find partners": "खरीदें, बेचें और साझेदार खोजें",
    Network: "नेटवर्क",
    "People and events in your industry": "आपके उद्योग के लोग और इवेंट",
    "Skills, reputation and rewards": "कौशल, प्रतिष्ठा और पुरस्कार",
    Open: "खोलें",
    "No matches": "कोई मेल नहीं",
    "Clear search": "खोज साफ़ करें",
  },
};

/** Translate a UI key for the given locale (falls back to English key). */
export function t(locale: LocaleId, key: string): string {
  if (!key) return key;
  if (locale === "en") return key;
  return UI[locale]?.[key] ?? key;
}

/** English is identity; te/hi use dictionary. */
export function translateMany(
  locale: LocaleId,
  keys: string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) out[k] = t(locale, k);
  return out;
}
