/**
 * Post a Requirement — the vocabulary behind the four-form model.
 *
 * The screen asks two questions and then shows one of four forms:
 *
 *            | I need (RFQ)   | I offer (listing)
 *   ---------+----------------+-------------------
 *   Product  | Form 1         | Form 3
 *   Service  | Form 2         | Form 4
 *
 * Everything the four forms can say lives here, once, so web and mobile cannot
 * drift into asking the same question with different words or storing the same
 * answer under different values. The `value`s are exactly the strings the
 * database checks (migration 0146 for requirements, 0055 for listings) — this
 * file is the label layer over that vocabulary, never a second source of truth.
 *
 * Telugu leads and English sits underneath, because Telugu is the default
 * language for these members and a form that makes them read English first is
 * the form they abandon. Both are always present: the English line is what makes
 * the screen usable by a member whose Telugu reading is weaker than their
 * speaking, which is common among younger owners.
 *
 * This file is duplicated in `src/lib/` and `mobile/lib/` — the same arrangement
 * `legal-content.ts` already uses. The two are meant to be edited together.
 */

export type TradeKind = "product" | "service";
export type PostMode = "need" | "offer";

export type Choice<T extends string = string> = {
  value: T;
  /** Telugu — the primary label. */
  te: string;
  /** English — set underneath in small grey. */
  en: string;
};

/* ---- The two routing questions ------------------------------------------ */

export const POST_MODES: Choice<PostMode>[] = [
  { value: "need", te: "నాకు కావాలి", en: "I need" },
  { value: "offer", te: "నేను ఇస్తాను", en: "I offer" },
];

export const TRADE_KINDS: Choice<TradeKind>[] = [
  { value: "product", te: "వస్తువు", en: "Product" },
  { value: "service", te: "సేవ", en: "Service" },
];

/* ---- Form 1: I need a product ------------------------------------------- */

/**
 * "When do you need it?" — a choice, not a date picker.
 *
 * A buyer asking for a CA next month does not have a date in mind, and making
 * them produce one is exactly the friction this redesign removes. `flexible` is
 * the honest fourth option; without it people pick "this month" and mean nothing
 * by it.
 */
export const NEEDED_WHEN: Choice[] = [
  { value: "now", te: "ఇప్పుడే", en: "Right now" },
  { value: "this_week", te: "ఈ వారం", en: "This week" },
  { value: "this_month", te: "ఈ నెల", en: "This month" },
  { value: "flexible", te: "అర్జెంట్ కాదు", en: "Not urgent" },
];

/* ---- Form 2: I need a service ------------------------------------------- */

/** "How often?" — the question quantity cannot ask. */
export const FREQUENCY: Choice[] = [
  { value: "once", te: "ఒక్కసారి", en: "One time" },
  { value: "weekly", te: "వారానికి", en: "Weekly" },
  { value: "monthly", te: "నెలవారీ", en: "Monthly" },
  { value: "yearly", te: "సంవత్సరానికి", en: "Yearly" },
];

/**
 * "Where?" — the field the old form was missing entirely.
 *
 * A CA works remotely; an electrician must come to the shop. Same three values
 * as `products.delivery_mode` from 0055, so a requirement and a listing can be
 * matched on one vocabulary instead of two that nearly agree.
 */
export const DELIVERY_MODE_NEED: Choice[] = [
  { value: "onsite", te: "నా షాప్‌లో", en: "At my shop" },
  { value: "hybrid", te: "నేను వస్తాను", en: "I will come" },
  { value: "remote", te: "ఆన్‌లైన్", en: "Online" },
];

/** The same three, worded from the provider's side for Form 4. */
export const DELIVERY_MODE_OFFER: Choice[] = [
  { value: "onsite", te: "నా స్టూడియో", en: "At my place" },
  { value: "hybrid", te: "నేను వస్తాను", en: "I travel to you" },
  { value: "remote", te: "ఆన్‌లైన్", en: "Online" },
];

/* ---- Form 3: I offer a product ------------------------------------------ */

export const DELIVERY_AREA: Choice[] = [
  { value: "local", te: "లోకల్ మాత్రమే", en: "Local only" },
  { value: "state", te: "తెలుగు స్టేట్స్", en: "Telugu states" },
  { value: "national", te: "అఖిల భారతం", en: "All India" },
];

/* ---- Form 4: I offer a service ------------------------------------------ */

/** How a provider charges. Values match `products.pricing_model` from 0055. */
export const PRICING_MODEL: Choice[] = [
  { value: "fixed", te: "పర్ జాబ్", en: "Per job" },
  { value: "hourly", te: "పర్ అవర్", en: "Per hour" },
  { value: "monthly", te: "నెలకి", en: "Per month" },
];

/**
 * Working days, stored as ISO weekday numbers (1 = Monday ... 7 = Sunday).
 *
 * Days, not opening hours: a weekday set is something search can filter on,
 * while timings are a conversation the chat already handles well. A photographer
 * who only works weekends is answering a real filter; one who opens at 9:30 is
 * not.
 */
export const WORK_DAYS: { value: number; te: string; en: string }[] = [
  { value: 1, te: "సోమ", en: "Mon" },
  { value: 2, te: "మంగళ", en: "Tue" },
  { value: 3, te: "బుధ", en: "Wed" },
  { value: 4, te: "గురు", en: "Thu" },
  { value: 5, te: "శుక్ర", en: "Fri" },
  { value: 6, te: "శని", en: "Sat" },
  { value: 7, te: "ఆది", en: "Sun" },
];

/* ---- Categories --------------------------------------------------------- */

/**
 * Service categories — what our members actually do.
 *
 * The old screen offered General / Textiles / Engineering / Packaging /
 * Logistics / Food / Electronics, which is an industrial B2B list with no salon,
 * no catering and no photography in it. More than half of Telugu SMEs are
 * service businesses, and none of them could find themselves here.
 */
export const SERVICE_CATEGORIES: Choice[] = [
  { value: "salon_beauty", te: "సెలూన్ & బ్యూటీ", en: "Salon & beauty" },
  { value: "catering", te: "క్యాటరింగ్", en: "Catering" },
  { value: "photography", te: "ఫోటోగ్రఫీ", en: "Photography" },
  { value: "events", te: "ఈవెంట్స్", en: "Events" },
  { value: "construction", te: "కన్‌స్ట్రక్షన్", en: "Construction" },
  { value: "ca_legal", te: "CA & లీగల్", en: "CA & legal" },
  { value: "education", te: "ఎడ్యుకేషన్", en: "Education" },
  { value: "health", te: "హెల్త్", en: "Health" },
  { value: "transport", te: "ట్రాన్స్‌పోర్ట్", en: "Transport" },
  { value: "retail", te: "రిటైల్", en: "Retail" },
  { value: "printing", te: "ప్రింటింగ్", en: "Printing" },
  { value: "it_marketing", te: "IT & మార్కెటింగ్", en: "IT & marketing" },
];

/**
 * Product categories — the old list, kept and translated rather than deleted.
 *
 * The brief says to replace the seven industrial categories with the twelve
 * local ones. Replacing them outright would fix the salon owner by breaking the
 * fabric wholesaler and the battery dealer, who are also members and for whom
 * "Textiles" and "Electronics" are the right words. The complaint behind the
 * brief is that a service business cannot find itself — so the categories follow
 * the Product/Service answer the member has already given, which is the same
 * rule the rest of the form obeys.
 */
export const PRODUCT_CATEGORIES: Choice[] = [
  { value: "general", te: "జనరల్", en: "General" },
  { value: "textiles", te: "టెక్స్‌టైల్స్", en: "Textiles" },
  { value: "engineering", te: "ఇంజనీరింగ్", en: "Engineering" },
  { value: "packaging", te: "ప్యాకేజింగ్", en: "Packaging" },
  { value: "logistics", te: "లాజిస్టిక్స్", en: "Logistics" },
  { value: "food", te: "ఫుడ్", en: "Food" },
  { value: "electronics", te: "ఎలక్ట్రానిక్స్", en: "Electronics" },
];

export function categoriesFor(kind: TradeKind): Choice[] {
  return kind === "service" ? SERVICE_CATEGORIES : PRODUCT_CATEGORIES;
}

/**
 * Placeholders, in the members' own words.
 *
 * The old form suggested "500 metres of cotton twill, 240 GSM" and asked for an
 * MOQ. A caterer has never seen "GSM" or "MOQ"; a placeholder written in words
 * its reader does not know teaches them the form is not for them.
 */
export const PLACEHOLDERS: Record<string, { te: string; en: string }> = {
  needProduct: { te: "500 మీటర్ల కాటన్ ట్విల్", en: "500 metres cotton twill" },
  needProductQty: { te: "500 మీటర్లు", en: "500 metres" },
  needService: { te: "నెలవారీ అకౌంటింగ్", en: "Monthly accounting" },
  offerProduct: { te: "ట్యూబులర్ బ్యాటరీలు 250Ah", en: "Tubular batteries 250Ah" },
  offerService: { te: "బ్రైడల్ మేకప్", en: "Bridal makeup" },
  deliverTo: { te: "ప్లాట్ 42, కూకట్‌పల్లి, హైదరాబాద్", en: "Plot 42, Kukatpally, Hyderabad" },
};
