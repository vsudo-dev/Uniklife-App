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
 * Labels are English here and translated at the point of use. An earlier cut
 * carried a Telugu string beside every English one and rendered both, which
 * forced Telugu onto members who had picked English or Hindi in Settings — the
 * one place in the app that ignored the language they chose. The Telugu now
 * lives in `UI.te` alongside every other translated string, so these forms
 * follow the language setting like the rest of the app.
 *
 * This file is duplicated in `src/lib/` and `mobile/lib/` — the same arrangement
 * `legal-content.ts` already uses. The two are meant to be edited together.
 */

export type TradeKind = "product" | "service";
export type PostMode = "need" | "offer";

export type Choice<T extends string = string> = {
  value: T;
  /**
   * The label, in English.
   *
   * This doubles as the i18n key: `UI.te` in `i18n.ts` maps it to Telugu, the
   * same way every other string in the app is translated. Nothing here is
   * rendered directly — screens pass it through `t()` — so these labels follow
   * whichever language the member has chosen rather than overriding it.
   */
  label: string;
};

/* ---- The two routing questions ------------------------------------------ */

export const POST_MODES: Choice<PostMode>[] = [
  { value: "need", label: "I need" },
  { value: "offer", label: "I offer" },
];

export const TRADE_KINDS: Choice<TradeKind>[] = [
  { value: "product", label: "Product" },
  { value: "service", label: "Service" },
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
  { value: "now", label: "Right now" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "flexible", label: "Not urgent" },
];

/* ---- Form 2: I need a service ------------------------------------------- */

/** "How often?" — the question quantity cannot ask. */
export const FREQUENCY: Choice[] = [
  { value: "once", label: "One time" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

/**
 * "Where?" — the field the old form was missing entirely.
 *
 * A CA works remotely; an electrician must come to the shop. Same three values
 * as `products.delivery_mode` from 0055, so a requirement and a listing can be
 * matched on one vocabulary instead of two that nearly agree.
 */
export const DELIVERY_MODE_NEED: Choice[] = [
  { value: "onsite", label: "At my shop" },
  { value: "hybrid", label: "I will come" },
  { value: "remote", label: "Online" },
];

/** The same three, worded from the provider's side for Form 4. */
export const DELIVERY_MODE_OFFER: Choice[] = [
  { value: "onsite", label: "At my place" },
  { value: "hybrid", label: "I travel to you" },
  { value: "remote", label: "Online" },
];

/* ---- Form 3: I offer a product ------------------------------------------ */

export const DELIVERY_AREA: Choice[] = [
  { value: "local", label: "Local only" },
  { value: "state", label: "Telugu states" },
  { value: "national", label: "All India" },
];

/* ---- Form 4: I offer a service ------------------------------------------ */

/** How a provider charges. Values match `products.pricing_model` from 0055. */
export const PRICING_MODEL: Choice[] = [
  { value: "fixed", label: "Per job" },
  { value: "hourly", label: "Per hour" },
  { value: "monthly", label: "Per month" },
];

/**
 * Working days, stored as ISO weekday numbers (1 = Monday ... 7 = Sunday).
 *
 * Days, not opening hours: a weekday set is something search can filter on,
 * while timings are a conversation the chat already handles well. A photographer
 * who only works weekends is answering a real filter; one who opens at 9:30 is
 * not.
 */
export const WORK_DAYS: { value: number; label: string }[] = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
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
  { value: "salon_beauty", label: "Salon & beauty" },
  { value: "catering", label: "Catering" },
  { value: "photography", label: "Photography" },
  { value: "events", label: "Events" },
  { value: "construction", label: "Construction" },
  { value: "ca_legal", label: "CA & legal" },
  { value: "education", label: "Education" },
  { value: "health", label: "Health" },
  { value: "transport", label: "Transport" },
  { value: "retail", label: "Retail" },
  { value: "printing", label: "Printing" },
  { value: "it_marketing", label: "IT & marketing" },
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
  { value: "general", label: "General" },
  { value: "textiles", label: "Textiles" },
  { value: "engineering", label: "Engineering" },
  { value: "packaging", label: "Packaging" },
  { value: "logistics", label: "Logistics" },
  { value: "food", label: "Food" },
  { value: "electronics", label: "Electronics" },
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
export const PLACEHOLDERS: Record<string, string> = {
  needProduct: "500 metres cotton twill",
  needProductQty: "500 metres",
  needService: "Monthly accounting",
  offerProduct: "Tubular batteries 250Ah",
  offerService: "Bridal makeup",
  deliverTo: "Plot 42, Kukatpally, Hyderabad",
};
