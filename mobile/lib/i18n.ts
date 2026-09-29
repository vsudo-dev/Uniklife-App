/**
 * Localization — app UI language (en / te / hi) + translate targets.
 * Web parity with frontend/src/lib/i18n.ts + mobile chrome strings.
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

/**
 * The only languages a member can PICK — app language and Translate target
 * alike (same rule as the web). The full tables above stay for code that
 * imports them, but pickers offer just these two, and a saved value outside
 * them (hi, ta, …) reads back as English.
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
    /* Posting guards + results. */
    "Not available": "అందుబాటులో లేదు",
    "Requirements are switched off right now.": "అవసరాలు ప్రస్తుతం ఆఫ్‌లో ఉన్నాయి.",
    "Listings are switched off right now.": "లిస్టింగ్‌లు ప్రస్తుతం ఆఫ్‌లో ఉన్నాయి.",
    "Not on your plan": "మీ ప్లాన్‌లో లేదు",
    "Please try again": "దయచేసి మళ్లీ ప్రయత్నించండి",
    "Requirement posted": "అవసరం పోస్ట్ చేయబడింది",
    "Suppliers can now send you quotes.": "సప్లయర్లు ఇప్పుడు మీకు కోట్లు పంపగలరు.",
    "Listing posted": "లిస్టింగ్ పోస్ట్ చేయబడింది",
    "It is live in your catalogue.": "ఇది మీ కేటలాగ్‌లో లైవ్‌లో ఉంది.",
    /* Explore lead card + live strip. */
    "Happening now": "ఇప్పుడు జరుగుతున్నవి",
    "Open now": "ఇప్పుడు ఓపెన్",
    "New": "కొత్తది",
    "Send a quote": "కోట్ పంపండి",
    "View event": "ఈవెంట్ చూడండి",
    "View profile": "ప్రొఫైల్ చూడండి",
    /* Explore desk. */
    "Hello, {name}": "హలో, {name}",
    "Hello": "హలో",
    /* Post a Requirement — the four-form model. */
    "Post a listing": "లిస్టింగ్ పోస్ట్ చేయండి",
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
    "Dismiss menu": "మెనూను మూసివేయి",
    "Delete this message?": "ఈ సందేశాన్ని తొలగించాలా?",
    "Send message": "సందేశం పంపండి",
    "Delete this thread?": "ఈ చర్చను తొలగించాలా?",
    "The thread and every reply on it are removed.": "చర్చ మరియు దానిపై ఉన్న ప్రతి స్పందన తొలగించబడతాయి.",
    "Discussions": "చర్చలు",
    "Remove member?": "సభ్యుడిని తీసివేయాలా?",
    "They will lose access to this club.": "వారు ఈ క్లబ్‌కు ప్రాప్యతను కోల్పోతారు.",
    "Remove member": "సభ్యుడిని తీసివేయి",
    "Add": "జోడించు",
    "Moderation": "నిర్వహణ",
    "Name required": "పేరు అవసరం",
    "Give the club a name.": "క్లబ్‌కు ఒక పేరు ఇవ్వండి.",
    "Could not save": "సేవ్ చేయలేకపోయాము",
    "Cover": "కవర్",
    "Club photo": "క్లబ్ ఫోటో",
    "Could not add": "జోడించలేకపోయాము",
    "Try again": "మళ్లీ ప్రయత్నించండి",
    "OFFICIAL": "అధికారికం",
    "Delete": "తొలగించు",
    "Cancel": "రద్దు",
    "Remove": "తీసివేయి",
    "Could not update": "నవీకరించలేకపోయాము",
    "Could not delete": "తొలగించలేకపోయాము",
    "Could not send": "పంపలేకపోయాము",
    "Could not post": "పోస్ట్ చేయలేకపోయాము",
    "Could not remove": "తీసివేయలేకపోయాము",
    "Sign in required": "సైన్ ఇన్ అవసరం",
    "Members only": "సభ్యులకు మాత్రమే",
    "Join this club to use group chat.": "గ్రూప్ చాట్ ఉపయోగించడానికి ఈ క్లబ్‌లో చేరండి.",
    "No messages yet — say hello to the group.": "ఇంకా సందేశాలు లేవు — గ్రూప్‌కు హలో చెప్పండి.",
    "Message the group…": "గ్రూప్‌కు సందేశం పంపండి…",
    "Events hosted by this club show up here.": "ఈ క్లబ్ నిర్వహించే ఈవెంట్‌లు ఇక్కడ కనిపిస్తాయి.",
    "No events yet": "ఇంకా ఈవెంట్‌లు లేవు",
    "Start thread": "చర్చ ప్రారంభించండి",
    "Start a discussion for the group.": "గ్రూప్ కోసం ఒక చర్చ ప్రారంభించండి.",
    "Start a thread": "చర్చ ప్రారంభించండి",
    "Title": "శీర్షిక",
    "What do you want to discuss?": "మీరు దేని గురించి చర్చించాలనుకుంటున్నారు?",
    "No members yet": "ఇంకా సభ్యులు లేరు",
    "About this club": "ఈ క్లబ్ గురించి",
    "Club rules": "క్లబ్ నియమాలు",
    "Leave club": "క్లబ్ నుండి నిష్క్రమించండి",
    "Location": "ప్రాంతం",
    "Close": "మూసివేయి",
    "Search people by name…": "పేరుతో వ్యక్తులను వెతకండి…",
    "No description yet.": "ఇంకా వివరణ లేదు.",
    "Meet other business owners": "ఇతర వ్యాపార యజమానులను కలవండి",
    "Chat with other owners, ask a question, or see your next meeting.": "ఇతర యజమానులతో చాట్ చేయండి, ప్రశ్న అడగండి, లేదా మీ తదుపరి సమావేశం చూడండి.",
    "A club is a group of business owners. Join one to ask questions and meet people near you.": "క్లబ్ అంటే వ్యాపార యజమానుల బృందం. ప్రశ్నలు అడగడానికి, మీ దగ్గరి వారిని కలవడానికి ఒకదానిలో చేరండి.",
    "Open chat": "చాట్ తెరవండి",
    "Your clubs": "మీ క్లబ్‌లు",
    "Tap a club to open it": "తెరవడానికి క్లబ్‌పై నొక్కండి",
    "Your district club": "మీ జిల్లా క్లబ్",
    "The official club for your area, run by Uniklife": "మీ ప్రాంతానికి అధికారిక క్లబ్, Uniklife నిర్వహిస్తుంది",
    "No district club yet": "ఇంకా జిల్లా క్లబ్ లేదు",
    "Add your city to your profile and we will put you in your district's official club.": "మీ ప్రొఫైల్‌లో నగరాన్ని జోడించండి, మేము మిమ్మల్ని మీ జిల్లా అధికారిక క్లబ్‌లో చేరుస్తాము.",
    "Try a different word, or see all clubs.": "వేరే పదం ప్రయత్నించండి, లేదా అన్ని క్లబ్‌లను చూడండి.",
    "No clubs yet": "ఇంకా క్లబ్‌లు లేవు",
    "Clubs started by members appear here. Start the first one for your trade or your city.": "సభ్యులు ప్రారంభించిన క్లబ్‌లు ఇక్కడ కనిపిస్తాయి. మీ వ్యాపారం లేదా నగరం కోసం మొదటిది ప్రారంభించండి.",
    "Other owners will see this and decide whether to join.": "ఇతర యజమానులు దీన్ని చూసి చేరాలా వద్దా అని నిర్ణయిస్తారు.",
    "Club name": "క్లబ్ పేరు",
    "Trade or place": "వ్యాపారం లేదా ప్రాంతం",
    "What is this club for?": "ఈ క్లబ్ దేని కోసం?",
    "Create club": "క్లబ్ సృష్టించండి",
    "Creating…": "సృష్టిస్తోంది…",
    "Overview": "అవలోకనం",
    "Club": "క్లబ్",
    "This club is not available": "ఈ క్లబ్ అందుబాటులో లేదు",
    "See all clubs": "అన్ని క్లబ్‌లను చూడండి",
    "You are a member": "మీరు సభ్యులు",
    "You have not joined yet": "మీరు ఇంకా చేరలేదు",
    "What happens here": "ఇక్కడ ఏమి జరుగుతుంది",
    "Ask a question, chat with members, or see the next meeting.": "ప్రశ్న అడగండి, సభ్యులతో చాట్ చేయండి, లేదా తదుపరి సమావేశం చూడండి.",
    "Join this club to ask questions and chat with other owners.": "ప్రశ్నలు అడగడానికి, ఇతర యజమానులతో చాట్ చేయడానికి ఈ క్లబ్‌లో చేరండి.",
    "Edit club": "క్లబ్‌ను సవరించండి",
    "Delete club": "క్లబ్‌ను తొలగించండి",
    "Delete this club?": "ఈ క్లబ్‌ను తొలగించాలా?",
    "This cannot be undone.": "దీన్ని తిరిగి పొందలేరు.",
    "Copy invite link": "ఆహ్వాన లింక్‌ను కాపీ చేయండి",
    "What do you want to do?": "మీరు ఏమి చేయాలనుకుంటున్నారు?",
    "Choose a shortcut to get started": "ప్రారంభించడానికి ఒక ఎంపికను ఎంచుకోండి",
    "Buy & sell": "కొనండి & అమ్మండి",
    "Browse products or post a business requirement":
      "ఉత్పత్తులను చూడండి లేదా వ్యాపార అవసరాన్ని పోస్ట్ చేయండి",
    "Find suppliers": "సరఫరాదారులను కనుగొనండి",
    "Search verified businesses and professional services":
      "ధృవీకరించిన వ్యాపారాలు మరియు వృత్తిపరమైన సేవలను వెతకండి",
    "Join business clubs": "వ్యాపార క్లబ్‌లలో చేరండి",
    "Meet peers who work in your industry": "మీ పరిశ్రమలో పనిచేసే వారిని కలవండి",
    "Find business events": "వ్యాపార ఈవెంట్‌లను కనుగొనండి",
    "Discover meetups, exhibitions and networking events":
      "సమావేశాలు, ప్రదర్శనలు మరియు నెట్‌వర్కింగ్ ఈవెంట్‌లను కనుగొనండి",
    "Learn new skills": "కొత్త నైపుణ్యాలను నేర్చుకోండి",
    "Take practical courses built for business growth":
      "వ్యాపార వృద్ధికి ఉపయోగపడే ప్రాయోగిక కోర్సులు నేర్చుకోండి",
    "Build your reputation": "మీ పేరు ప్రతిష్ఠను పెంచుకోండి",
    "See your rank, points and community progress":
      "మీ ర్యాంక్, పాయింట్లు మరియు కమ్యూనిటీ పురోగతిని చూడండి",
    "Invite & earn rewards": "ఆహ్వానించండి & రివార్డులు పొందండి",
    "Bring trusted people to Uniklife and unlock rewards":
      "నమ్మకమైన వారిని Uniklifeకు ఆహ్వానించి రివార్డులు పొందండి",
    "Ask Unik AI": "Unik AIని అడగండి",
    "Get ideas, answers and help with your next business task":
      "మీ తదుపరి వ్యాపార పనికి ఆలోచనలు, సమాధానాలు మరియు సహాయం పొందండి",
    Trade: "వ్యాపారం",
    "Buy, sell or find the right supplier":
      "కొనండి, అమ్మండి లేదా సరైన సరఫరాదారును కనుగొనండి",
    "Meet people": "వ్యక్తులను కలవండి",
    "Join your industry community in person and online":
      "మీ పరిశ్రమ కమ్యూనిటీతో ప్రత్యక్షంగా మరియు ఆన్‌లైన్‌లో కలవండి",
    "Grow your business": "మీ వ్యాపారాన్ని పెంచుకోండి",
    "Learn, build trust and get practical help":
      "నేర్చుకోండి, నమ్మకాన్ని పెంచుకోండి మరియు ప్రాయోగిక సహాయం పొందండి",
    Home: "హోమ్",
    Feed: "ఫీడ్",
    Discover: "కనుగొను",
    Workspace: "వర్క్‌స్పేస్",
    "Grow my business": "మీ వ్యాపారాన్ని పెంచుకోండి",
    "Grow your network": "మీ నెట్‌వర్క్‌ను పెంచుకోండి",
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
    "How Uniklife works for you": "యూనిక్‌బిజ్ మీకు ఎలా పనిచేస్తుంది",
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
    Morning: "ఉదయం",
    Afternoon: "మధ్యాహ్నం",
    Evening: "సాయంత్రం",
    "Your business desk": "మీ వ్యాపార డెస్క్",
    "Set up your business so buyers can find you":
      "మీ వ్యాపారాన్ని జోడించండి, కొనుగోలుదారులు మిమ్మల్ని కనుగొనగలరు",
    "Search a supplier, GST name, product, or city":
      "సరఫరాదారు, GST పేరు, ఉత్పత్తి లేదా నగరం వెతకండి",
    "Post a requirement": "అవసరాన్ని పోస్ట్ చేయండి",
    "Tell suppliers what you need": "మీకు కావలసింది సరఫరాదారులకు చెప్పండి",
    "Find a supplier": "సరఫరాదారును కనుగొనండి",
    "Verified businesses, GST and reviews":
      "ధృవీకరించిన వ్యాపారాలు, GST మరియు సమీక్షలు",
    "List or sell": "జాబితా చేయండి లేదా అమ్మండి",
    "Put your catalogue in front of buyers":
      "మీ కేటలాగ్‌ను కొనుగోలుదారుల ముందు ఉంచండి",
    "Live on the network": "నెట్‌వర్క్‌లో ప్రస్తుతం",
    "Open requirements, nearby businesses and events":
      "తెరిచిన అవసరాలు, సమీప వ్యాపారాలు మరియు ఈవెంట్‌లు",
    "Go somewhere": "ఇక్కడికి వెళ్లండి",
    "Add your business": "మీ వ్యాపారాన్ని జోడించండి",
    "Add GST so buyers trust you":
      "GST జోడించండి, కొనుగోలుదారులు నమ్ముతారు",
    "List your first product": "మీ మొదటి ఉత్పత్తిని జాబితా చేయండి",
    "Buyers can find you once your listing is public":
      "మీ లిస్టింగ్ పబ్లిక్ అయితే కొనుగోలుదారులు మిమ్మల్ని కనుగొంటారు",
    "GST on your profile is the fastest trust signal":
      "మీ ప్రొఫైల్‌పై GST అత్యంత వేగమైన నమ్మక సంకేతం",
    "Show what you sell so buyers can enquire":
      "మీరు అమ్మేది చూపించండి, కొనుగోలుదారులు అడగగలరు",
    Directory: "డైరెక్టరీ",
    Clubs: "క్లబ్‌లు",
    Reputation: "ప్రతిష్ఠ",
    Invite: "ఆహ్వానం",
    Requirement: "అవసరం",
    Business: "వ్యాపారం",
    Event: "ఈవెంట్",
    "Buy, sell, products and business requirements":
      "కొనండి, అమ్మండి, ఉత్పత్తులు మరియు వ్యాపార అవసరాలు",
    "Find suppliers — verified businesses and professional services":
      "సరఫరాదారులను కనుగొనండి — ధృవీకరించిన వ్యాపారాలు మరియు వృత్తి సేవలు",
    "Join business clubs and meet peers in your industry":
      "వ్యాపార క్లబ్‌లలో చేరి మీ పరిశ్రమలోని వారిని కలవండి",
    "Meetups, exhibitions and networking events":
      "సమావేశాలు, ప్రదర్శనలు మరియు నెట్‌వర్కింగ్ ఈవెంట్‌లు",
    "Ask Unik AI — ideas, answers and help with the next task":
      "Unik AIని అడగండి — ఆలోచనలు, సమాధానాలు మరియు తదుపరి పనికి సహాయం",
    "Practical courses built for business growth":
      "వ్యాపార వృద్ధికి ఉపయోగపడే ప్రాయోగిక కోర్సులు",
    "Build your reputation — rank, points and community progress":
      "మీ ప్రతిష్ఠను పెంచుకోండి — ర్యాంక్, పాయింట్లు మరియు కమ్యూనిటీ పురోగతి",
    "Invite trusted people to Uniklife and unlock rewards":
      "నమ్మకమైన వారిని Uniklifeకు ఆహ్వానించి రివార్డులు పొందండి",
    "Try a name, business, product, community, event or course.":
      "పేరు, వ్యాపారం, ఉత్పత్తి, కమ్యూనిటీ, ఈవెంట్ లేదా కోర్సు ప్రయత్నించండి.",
    "Your circles": "మీ సర్కిల్స్",
    "Welcome back, {name}": "తిరిగి స్వాగతం, {name}",
    "Your daily club desk": "మీ రోజువారీ క్లబ్ డెస్క్",
    "Chat with owners, ask a practical question, and show up to the next meetup.":
      "యజమానులతో చాట్ చేయండి, ఆచరణాత్మక ప్రశ్న అడగండి, తదుపరి మీటప్‌కు రండి.",
    "Join your district and industry clubs — this is where members come back every day.":
      "మీ జిల్లా మరియు పరిశ్రమ క్లబ్‌లలో చేరండి — సభ్యులు ప్రతిరోజూ ఇక్కడకే తిరిగి వస్తారు.",
    "1 club": "1 క్లబ్",
    "{n} clubs": "{n} క్లబ్‌లు",
    "1 open question": "1 తెరిచిన ప్రశ్న",
    "{n} open questions": "{n} తెరిచిన ప్రశ్నలు",
    "Next: {title}": "తర్వాత: {title}",
    "Open group chat": "గ్రూప్ చాట్ తెరవండి",
    "Find a club": "క్లబ్ కనుగొనండి",
    "Jump into chat": "చాట్‌లోకి వెళ్లండి",
    "Start a club": "క్లబ్ ప్రారంభించండి",
    Continue: "కొనసాగించండి",
    "Pick up where you left off": "మీరు ఆగిన చోట నుంచి మళ్లీ మొదలుపెట్టండి",
    "Your district": "మీ జిల్లా",
    "Run by Uniklife": "Uniklife నడుపుతుంది",
    "No district community yet": "జిల్లా కమ్యూనిటీ ఇంకా లేదు",
    "Add your city in your profile and we'll place you in your district's official community.":
      "ప్రొఫైల్‌లో మీ నగరం జోడించండి, మీ జిల్లా అధికారిక కమ్యూనిటీలో చేర్పిస్తాం.",
    "Discover clubs": "క్లబ్‌లను కనుగొనండి",
    "Industry and topic groups worth joining":
      "చేరదగిన పరిశ్రమ మరియు అంశ గ్రూపులు",
    "You're in every club we have": "ఉన్న ప్రతి క్లబ్‌లో మీరు ఉన్నారు",
    "Start one for your trade or city if you still need a room.":
      "మీ వృత్తి లేదా నగరానికి ఇంకా ఒక గది కావాలంటే ఒకటి ప్రారంభించండి.",
    "Search clubs, skills or industries": "క్లబ్‌లు, నైపుణ్యాలు లేదా పరిశ్రమలు వెతకండి",
    "Clear club search": "క్లబ్ వెతుకులాటను క్లియర్ చేయండి",
    All: "అన్నీ",
    "My clubs": "నా క్లబ్‌లు",
    "Matching clubs": "సరిపోలిన క్లబ్‌లు",
    club: "క్లబ్",
    clubs: "క్లబ్‌లు",
    "No clubs match that search": "ఆ వెతుకులాటకు క్లబ్‌లు లేవు",
    "No clubs here yet": "ఇక్కడ ఇంకా క్లబ్‌లు లేవు",
    "Join a club to keep its conversations one tap away.":
      "సంభాషణలు ఒక ట్యాప్ దూరంలో ఉండేలా క్లబ్‌లో చేరండి.",
    "Try another search or browse every community group.":
      "మరో వెతుకులాట ప్రయత్నించండి లేదా అన్ని గ్రూపులు చూడండి.",
    "Show all clubs": "అన్ని క్లబ్‌లు చూపించు",
    "No community groups yet": "కమ్యూనిటీ గ్రూపులు ఇంకా లేవు",
    "Member-made groups show up here. Start the first one for your industry or city.":
      "సభ్యులు చేసిన గ్రూపులు ఇక్కడ కనిపిస్తాయి. మీ పరిశ్రమ లేదా నగరానికి మొదటిది ప్రారంభించండి.",
    "Loading…": "లోడ్ అవుతోంది…",
    "{n} joined · tap chat to return": "{n} చేరారు · తిరిగి రావడానికి చాట్ నొక్కండి",
    "Find people who understand your work": "మీ పనిని అర్థం చేసుకునే వారిని కనుగొనండి",
    members: "సభ్యులు",
    "Chat now": "ఇప్పుడు చాట్",
    Chat: "చాట్",
    "Ask a question": "ప్రశ్న అడగండి",
    Ask: "అడగండి",
    "Get practical answers from people in {category}.":
      "{category}లోని వారి నుంచి ఆచరణాత్మక సమాధానాలు పొందండి.",
    "this field": "ఈ రంగం",
    Joined: "చేరారు",
    Paid: "పెయిడ్",
    online: "ఆన్‌లైన్",
    "Open for conversation": "సంభాషణకు సిద్ధం",
    View: "చూడండి",
    "Join club": "క్లబ్‌లో చేరండి",
    Room: "గది",
    People: "వ్యక్తులు",
    Official: "అధికారికం",
    Owner: "యజమాని",
    Post: "పోస్ట్",
    Share: "షేర్",
    More: "మరిన్ని",
    "Your club room": "మీ క్లబ్ గది",
    "Preview this club": "ఈ క్లబ్‌ను చూడండి",
    "Add members": "సభ్యులను జోడించండి",
    "About & rules": "గురించి & నియమాలు",
    "Today in this club": "ఈ క్లబ్‌లో ఈరోజు",
    "The room is open — chat, ask, or show up.":
      "గది తెరిచి ఉంది — చాట్ చేయండి, అడగండి లేదా హాజరవ్వండి.",
    "Join to talk with owners in this circle.":
      "ఈ సర్కిల్‌లోని యజమానులతో మాట్లాడటానికి చేరండి.",
    "Be the first to ask": "మొదట అడిగేది మీరే",
    "Open the room": "గదిని తెరవండి",
    "Share an update with {name}…": "{name}తో ఒక అప్‌డేట్ షేర్ చేయండి…",
    "Latest questions": "తాజా ప్రశ్నలు",
    "See all": "అన్నీ చూడండి",
    "No threads yet": "థ్రెడ్‌లు ఇంకా లేవు",
    "Ask a practical question the group can answer today.":
      "గ్రూపు ఈరోజు సమాధానం ఇవ్వగల ఆచరణాత్మక ప్రశ్న అడగండి.",
    "1 reply": "1 ప్రత్యుత్తరం",
    "{n} replies": "{n} ప్రత్యుత్తరాలు",
    Upcoming: "రాబోయేవి",
  },
  hi: {
    "Dismiss menu": "मेनू बंद करें",
    "Delete this message?": "यह संदेश हटाएँ?",
    "Send message": "संदेश भेजें",
    "Delete this thread?": "यह चर्चा हटाएँ?",
    "The thread and every reply on it are removed.": "चर्चा और उस पर आए सभी जवाब हट जाएँगे।",
    "Discussions": "चर्चाएँ",
    "Remove member?": "सदस्य को हटाएँ?",
    "They will lose access to this club.": "उनकी इस क्लब तक पहुँच खत्म हो जाएगी।",
    "Remove member": "सदस्य हटाएँ",
    "Add": "जोड़ें",
    "Moderation": "प्रबंधन",
    "Name required": "नाम ज़रूरी है",
    "Give the club a name.": "क्लब को एक नाम दें।",
    "Could not save": "सेव नहीं हो सका",
    "Cover": "कवर",
    "Club photo": "क्लब फ़ोटो",
    "Could not add": "जोड़ा नहीं जा सका",
    "Try again": "फिर कोशिश करें",
    "OFFICIAL": "आधिकारिक",
    "Delete": "हटाएँ",
    "Cancel": "रद्द करें",
    "Remove": "हटाएँ",
    "Could not update": "अपडेट नहीं हो सका",
    "Could not delete": "हटाया नहीं जा सका",
    "Could not send": "भेजा नहीं जा सका",
    "Could not post": "पोस्ट नहीं हो सका",
    "Could not remove": "हटाया नहीं जा सका",
    "Sign in required": "साइन इन ज़रूरी है",
    "Members only": "केवल सदस्यों के लिए",
    "Join this club to use group chat.": "ग्रुप चैट के लिए इस क्लब में शामिल हों।",
    "No messages yet — say hello to the group.": "अभी कोई संदेश नहीं — ग्रुप को नमस्ते कहें।",
    "Message the group…": "ग्रुप को संदेश भेजें…",
    "Events hosted by this club show up here.": "इस क्लब के इवेंट यहाँ दिखेंगे।",
    "No events yet": "अभी कोई इवेंट नहीं",
    "Start thread": "चर्चा शुरू करें",
    "Start a discussion for the group.": "ग्रुप के लिए चर्चा शुरू करें।",
    "Start a thread": "चर्चा शुरू करें",
    "Title": "शीर्षक",
    "What do you want to discuss?": "आप किस बारे में चर्चा करना चाहते हैं?",
    "No members yet": "अभी कोई सदस्य नहीं",
    "About this club": "इस क्लब के बारे में",
    "Club rules": "क्लब के नियम",
    "Leave club": "क्लब छोड़ें",
    "Location": "जगह",
    "Close": "बंद करें",
    "Search people by name…": "नाम से लोग खोजें…",
    "No description yet.": "अभी कोई विवरण नहीं।",
    "Meet other business owners": "दूसरे व्यापार मालिकों से मिलें",
    "Chat with other owners, ask a question, or see your next meeting.": "दूसरे मालिकों से बात करें, सवाल पूछें, या अपनी अगली मीटिंग देखें।",
    "A club is a group of business owners. Join one to ask questions and meet people near you.": "क्लब व्यापार मालिकों का समूह है। सवाल पूछने और अपने आसपास के लोगों से मिलने के लिए इसमें शामिल हों।",
    "Open chat": "चैट खोलें",
    "Your clubs": "आपके क्लब",
    "Tap a club to open it": "खोलने के लिए क्लब पर टैप करें",
    "Your district club": "आपका ज़िला क्लब",
    "The official club for your area, run by Uniklife": "आपके क्षेत्र का आधिकारिक क्लब, Uniklife द्वारा संचालित",
    "No district club yet": "अभी कोई ज़िला क्लब नहीं",
    "Add your city to your profile and we will put you in your district's official club.": "अपनी प्रोफ़ाइल में शहर जोड़ें, हम आपको आपके ज़िले के आधिकारिक क्लब में जोड़ देंगे।",
    "Try a different word, or see all clubs.": "कोई दूसरा शब्द आज़माएँ, या सभी क्लब देखें।",
    "No clubs yet": "अभी कोई क्लब नहीं",
    "Clubs started by members appear here. Start the first one for your trade or your city.": "सदस्यों द्वारा बनाए क्लब यहाँ दिखते हैं। अपने व्यापार या शहर के लिए पहला क्लब बनाएँ।",
    "Other owners will see this and decide whether to join.": "दूसरे मालिक इसे देखकर तय करेंगे कि शामिल होना है या नहीं।",
    "Club name": "क्लब का नाम",
    "Trade or place": "व्यापार या जगह",
    "What is this club for?": "यह क्लब किसलिए है?",
    "Create club": "क्लब बनाएँ",
    "Creating…": "बन रहा है…",
    "Overview": "ओवरव्यू",
    "Club": "क्लब",
    "This club is not available": "यह क्लब उपलब्ध नहीं है",
    "See all clubs": "सभी क्लब देखें",
    "You are a member": "आप सदस्य हैं",
    "You have not joined yet": "आप अभी शामिल नहीं हुए",
    "What happens here": "यहाँ क्या होता है",
    "Ask a question, chat with members, or see the next meeting.": "सवाल पूछें, सदस्यों से बात करें, या अगली मीटिंग देखें।",
    "Join this club to ask questions and chat with other owners.": "सवाल पूछने और दूसरे मालिकों से बात करने के लिए इस क्लब में शामिल हों।",
    "Edit club": "क्लब संपादित करें",
    "Delete club": "क्लब हटाएँ",
    "Delete this club?": "यह क्लब हटाएँ?",
    "This cannot be undone.": "इसे वापस नहीं लाया जा सकता।",
    "Copy invite link": "आमंत्रण लिंक कॉपी करें",
    "What do you want to do?": "आप क्या करना चाहते हैं?",
    "Choose a shortcut to get started": "शुरू करने के लिए एक विकल्प चुनें",
    "Buy & sell": "खरीदें और बेचें",
    "Browse products or post a business requirement":
      "उत्पाद देखें या अपनी व्यावसायिक आवश्यकता पोस्ट करें",
    "Find suppliers": "सप्लायर खोजें",
    "Search verified businesses and professional services":
      "सत्यापित व्यवसाय और पेशेवर सेवाएँ खोजें",
    "Join business clubs": "बिज़नेस क्लबों से जुड़ें",
    "Meet peers who work in your industry": "अपने उद्योग के लोगों से मिलें",
    "Find business events": "बिज़नेस इवेंट खोजें",
    "Discover meetups, exhibitions and networking events":
      "मीटअप, प्रदर्शनियाँ और नेटवर्किंग इवेंट खोजें",
    "Learn new skills": "नए कौशल सीखें",
    "Take practical courses built for business growth":
      "व्यवसाय बढ़ाने वाले व्यावहारिक कोर्स करें",
    "Build your reputation": "अपनी प्रतिष्ठा बनाएँ",
    "See your rank, points and community progress":
      "अपनी रैंक, पॉइंट्स और सामुदायिक प्रगति देखें",
    "Invite & earn rewards": "आमंत्रित करें और रिवॉर्ड पाएँ",
    "Bring trusted people to Uniklife and unlock rewards":
      "भरोसेमंद लोगों को Uniklife पर लाएँ और रिवॉर्ड पाएँ",
    "Ask Unik AI": "Unik AI से पूछें",
    "Get ideas, answers and help with your next business task":
      "अगले बिज़नेस काम के लिए विचार, जवाब और मदद पाएँ",
    Trade: "व्यापार",
    "Buy, sell or find the right supplier":
      "खरीदें, बेचें या सही सप्लायर खोजें",
    "Meet people": "लोगों से मिलें",
    "Join your industry community in person and online":
      "अपने उद्योग समुदाय से ऑनलाइन और आमने-सामने जुड़ें",
    "Grow your business": "अपना व्यवसाय बढ़ाएँ",
    "Learn, build trust and get practical help":
      "सीखें, भरोसा बनाएँ और व्यावहारिक मदद पाएँ",
    Home: "होम",
    Feed: "फ़ीड",
    Discover: "डिस्कवर",
    Workspace: "वर्कस्पेस",
    "Grow my business": "अपना व्यापार बढ़ाएँ",
    "Grow your network": "अपना नेटवर्क बढ़ाएँ",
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
    "How Uniklife works for you": "यूनिकबिज़ आपके लिए कैसे काम करता है",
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
    Morning: "सुबह",
    Afternoon: "दोपहर",
    Evening: "शाम",
    "Your business desk": "आपका बिज़नेस डेस्क",
    "Set up your business so buyers can find you":
      "अपना व्यवसाय जोड़ें, ताकि खरीदार आपको ढूँढ सकें",
    "Search a supplier, GST name, product, or city":
      "सप्लायर, GST नाम, उत्पाद या शहर खोजें",
    "Post a requirement": "आवश्यकता पोस्ट करें",
    "Tell suppliers what you need": "सप्लायर को बताएँ कि आपको क्या चाहिए",
    "Find a supplier": "सप्लायर खोजें",
    "Verified businesses, GST and reviews":
      "सत्यापित व्यवसाय, GST और समीक्षाएँ",
    "List or sell": "लिस्ट करें या बेचें",
    "Put your catalogue in front of buyers":
      "अपना कैटलॉग खरीदारों के सामने रखें",
    "Live on the network": "नेटवर्क पर अभी",
    "Open requirements, nearby businesses and events":
      "खुली आवश्यकताएँ, आस-पास के व्यवसाय और इवेंट",
    "Go somewhere": "कहीं और जाएँ",
    "Add your business": "अपना व्यवसाय जोड़ें",
    "Add GST so buyers trust you":
      "GST जोड़ें, ताकि खरीदार आप पर भरोसा करें",
    "List your first product": "अपना पहला उत्पाद लिस्ट करें",
    "Buyers can find you once your listing is public":
      "लिस्टिंग सार्वजनिक होने पर खरीदार आपको ढूँढेंगे",
    "GST on your profile is the fastest trust signal":
      "प्रोफ़ाइल पर GST सबसे तेज़ भरोसे का संकेत है",
    "Show what you sell so buyers can enquire":
      "जो आप बेचते हैं वह दिखाएँ, ताकि खरीदार पूछ सकें",
    Directory: "डायरेक्टरी",
    Clubs: "क्लब",
    Reputation: "प्रतिष्ठा",
    Invite: "आमंत्रण",
    Requirement: "आवश्यकता",
    Business: "व्यवसाय",
    Event: "इवेंट",
    "Buy, sell, products and business requirements":
      "खरीदें, बेचें, उत्पाद और व्यावसायिक आवश्यकताएँ",
    "Find suppliers — verified businesses and professional services":
      "सप्लायर खोजें — सत्यापित व्यवसाय और पेशेवर सेवाएँ",
    "Join business clubs and meet peers in your industry":
      "बिज़नेस क्लबों से जुड़ें और अपने उद्योग के लोगों से मिलें",
    "Meetups, exhibitions and networking events":
      "मीटअप, प्रदर्शनियाँ और नेटवर्किंग इवेंट",
    "Ask Unik AI — ideas, answers and help with the next task":
      "Unik AI से पूछें — विचार, जवाब और अगले काम में मदद",
    "Practical courses built for business growth":
      "व्यवसाय बढ़ाने वाले व्यावहारिक कोर्स",
    "Build your reputation — rank, points and community progress":
      "अपनी प्रतिष्ठा बनाएँ — रैंक, पॉइंट्स और सामुदायिक प्रगति",
    "Invite trusted people to Uniklife and unlock rewards":
      "भरोसेमंद लोगों को Uniklife पर लाएँ और रिवॉर्ड पाएँ",
    "Try a name, business, product, community, event or course.":
      "नाम, व्यवसाय, उत्पाद, समुदाय, इवेंट या कोर्स आज़माएँ।",
    "Your circles": "आपके सर्कल",
    "Welcome back, {name}": "वापसी पर स्वागत है, {name}",
    "Your daily club desk": "आपका रोज़ का क्लब डेस्क",
    "Chat with owners, ask a practical question, and show up to the next meetup.":
      "मालिकों से बात करें, एक व्यावहारिक सवाल पूछें, और अगली मीटअप पर आएँ।",
    "Join your district and industry clubs — this is where members come back every day.":
      "अपने ज़िले और उद्योग क्लबों से जुड़ें — सदस्य हर दिन यहीं लौटते हैं।",
    "1 club": "1 क्लब",
    "{n} clubs": "{n} क्लब",
    "1 open question": "1 खुला सवाल",
    "{n} open questions": "{n} खुले सवाल",
    "Next: {title}": "अगला: {title}",
    "Open group chat": "ग्रुप चैट खोलें",
    "Find a club": "क्लब खोजें",
    "Jump into chat": "चैट में जाएँ",
    "Start a club": "क्लब शुरू करें",
    Continue: "जारी रखें",
    "Pick up where you left off": "जहाँ छोड़ा था वहीं से शुरू करें",
    "Your district": "आपका ज़िला",
    "Run by Uniklife": "Uniklife चलाता है",
    "No district community yet": "ज़िला कम्युनिटी अभी नहीं है",
    "Add your city in your profile and we'll place you in your district's official community.":
      "प्रोफ़ाइल में अपना शहर जोड़ें, हम आपको ज़िले की आधिकारिक कम्युनिटी में रखेंगे।",
    "Discover clubs": "क्लब खोजें",
    "Industry and topic groups worth joining":
      "जुड़ने लायक उद्योग और विषय ग्रुप",
    "You're in every club we have": "हमारे हर क्लब में आप हैं",
    "Start one for your trade or city if you still need a room.":
      "अगर अभी भी एक कमरा चाहिए तो अपने व्यापार या शहर के लिए एक शुरू करें।",
    "Search clubs, skills or industries": "क्लब, हुनर या उद्योग खोजें",
    "Clear club search": "क्लब खोज साफ़ करें",
    All: "सभी",
    "My clubs": "मेरे क्लब",
    "Matching clubs": "मिलते क्लब",
    club: "क्लब",
    clubs: "क्लब",
    "No clubs match that search": "उस खोज से कोई क्लब नहीं मिला",
    "No clubs here yet": "यहाँ अभी क्लब नहीं हैं",
    "Join a club to keep its conversations one tap away.":
      "बातचीत एक टैप दूर रखने के लिए क्लब जॉइन करें।",
    "Try another search or browse every community group.":
      "दूसरी खोज आज़माएँ या सभी ग्रुप देखें।",
    "Show all clubs": "सभी क्लब दिखाएँ",
    "No community groups yet": "कम्युनिटी ग्रुप अभी नहीं हैं",
    "Member-made groups show up here. Start the first one for your industry or city.":
      "सदस्यों के बनाए ग्रुप यहाँ दिखते हैं। अपने उद्योग या शहर के लिए पहला शुरू करें।",
    "Loading…": "लोड हो रहा है…",
    "{n} joined · tap chat to return": "{n} जुड़े · लौटने के लिए चैट दबाएँ",
    "Find people who understand your work": "आपके काम को समझने वाले लोग खोजें",
    members: "सदस्य",
    "Chat now": "अभी चैट",
    Chat: "चैट",
    "Ask a question": "सवाल पूछें",
    Ask: "पूछें",
    "Get practical answers from people in {category}.":
      "{category} के लोगों से व्यावहारिक जवाब पाएँ।",
    "this field": "इस क्षेत्र",
    Joined: "जुड़े",
    Paid: "पेड",
    online: "ऑनलाइन",
    "Open for conversation": "बातचीत के लिए खुला",
    View: "देखें",
    "Join club": "क्लब जॉइन करें",
    Room: "कमरा",
    People: "लोग",
    Official: "आधिकारिक",
    Owner: "ओनर",
    Post: "पोस्ट",
    Share: "शेयर",
    More: "और",
    "Your club room": "आपका क्लब रूम",
    "Preview this club": "इस क्लब का पूर्वावलोकन",
    "Add members": "सदस्य जोड़ें",
    "About & rules": "परिचय और नियम",
    "Today in this club": "आज इस क्लब में",
    "The room is open — chat, ask, or show up.":
      "कमरा खुला है — चैट करें, पूछें, या आएँ।",
    "Join to talk with owners in this circle.":
      "इस सर्कल के मालिकों से बात करने के लिए जुड़ें।",
    "Be the first to ask": "पहले आप पूछें",
    "Open the room": "कमरा खोलें",
    "Share an update with {name}…": "{name} के साथ अपडेट शेयर करें…",
    "Latest questions": "नए सवाल",
    "See all": "सभी देखें",
    "No threads yet": "अभी कोई थ्रेड नहीं",
    "Ask a practical question the group can answer today.":
      "एक व्यावहारिक सवाल पूछें जिसका जवाब ग्रुप आज दे सके।",
    "1 reply": "1 जवाब",
    "{n} replies": "{n} जवाब",
    Upcoming: "आगामी",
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
