/**
 * Phone and WhatsApp links for a business.
 *
 * WHY WHATSAPP IS A FIRST-CLASS ACTION HERE. This platform's users are MSME
 * owners in Andhra Pradesh and Telangana. They already run their businesses on
 * WhatsApp and the phone — an in-app message from a stranger is the unfamiliar
 * channel, not the familiar one. Offering "Enquire" as the loudest button and
 * hiding "Call" in a small grey slot at the end asks people to adopt our habits
 * before they will trust us. Meeting them where they already are costs one
 * link.
 *
 * Nothing here needs a WhatsApp Business API account: wa.me is a public
 * click-to-chat URL that opens the app with a number and an optional prefilled
 * message. It works from the mobile app and the web, signed in or not.
 *
 * ── The number normalising is the whole difficulty ────────────────────────
 * `tel:` is forgiving; wa.me is not. wa.me requires a bare international number
 * with no plus, no spaces, no dashes — "919876543210". Numbers in this database
 * were typed by hand into a free-text field over months, so they arrive as
 * "+91 98765 43210", "098765 43210", "98765-43210" and every other shape a
 * person might use. Passing any of those through unchanged opens WhatsApp on an
 * invalid contact, which reads to the user as "this app is broken" rather than
 * "that number was stored oddly".
 */

/** Digits only, with Indian trunk/country prefixes resolved to E.164 minus the plus. */
function normaliseIndianNumber(raw: string): string | null {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return null;

  // Already carries the country code: 91XXXXXXXXXX
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  // 0091XXXXXXXXXX — the old ISD prefix, still typed by plenty of people.
  if (digits.length === 14 && digits.startsWith("0091")) return digits.slice(2);
  // Domestic trunk prefix: 0XXXXXXXXXX
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  // Bare mobile number. Indian mobiles start 6-9; anything else is a landline
  // or a typo, and WhatsApp will not have it either way.
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;

  // Some other country's number, already international. Leave it alone rather
  // than forcing +91 onto it — a wrong country code is worse than no link.
  if (digits.length > 12) return digits;

  return null;
}

/** `tel:` href, or null when there is no usable number. */
export function telHref(phone?: string | null): string | null {
  const digits = (phone || "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

/**
 * wa.me click-to-chat href, or null when the number cannot be normalised.
 *
 * Returning null rather than a best-effort link is deliberate: a WhatsApp
 * button that opens on "number not on WhatsApp" is worse than no button.
 */
export function whatsappHref(phone?: string | null, message?: string): string | null {
  const number = normaliseIndianNumber(phone || "");
  if (!number) return null;
  const text = message?.trim();
  return text
    ? `https://wa.me/${number}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${number}`;
}

/**
 * The opening line for a click-to-chat.
 *
 * Written as the buyer, naming where they found the business, because the
 * receiving owner's first question is always "who is this and how did you get
 * my number". Answering it in the message itself is the difference between a
 * reply and a block.
 */
export function whatsappIntro(businessName: string, context?: string): string {
  const where = context ? ` about ${context}` : "";
  return `Hello ${businessName}, I found you on Uniklife and would like to enquire${where}.`;
}
