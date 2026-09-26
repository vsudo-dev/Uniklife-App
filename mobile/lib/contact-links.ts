/**
 * Phone and WhatsApp links for a business.
 *
 * Mirror of frontend/src/lib/contact-links.ts on web — see that file for why WhatsApp
 * is a first-class action for this audience rather than a nice-to-have.
 *
 * ── Why the normalising matters ───────────────────────────────────────────
 * `tel:` is forgiving; wa.me is not. It needs a bare international number with
 * no plus, no spaces, no dashes. Numbers in this database were typed by hand
 * into a free-text field, so they arrive as "+91 98765 43210", "098765 43210"
 * and everything in between.
 *
 * The pattern this replaces — `wa.me/91${digits.slice(-10)}` — is right for a
 * bare Indian mobile and wrong for everything else: a number already stored as
 * +91… became 91 followed by its own last ten digits, and a non-Indian number
 * was silently relabelled Indian. Both open WhatsApp on a contact that does not
 * exist, which reads to the user as a broken app rather than a bad record.
 */

function normaliseIndianNumber(raw: string): string | null {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return null;

  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length === 14 && digits.startsWith("0091")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  // Indian mobiles start 6-9; anything else is a landline or a typo, and
  // WhatsApp will not have it either way.
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  // Already international for some other country — leave it be rather than
  // forcing +91 onto it.
  if (digits.length > 12) return digits;

  return null;
}

export function telHref(phone?: string | null): string | null {
  const digits = (phone || "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

/**
 * wa.me href, or null when the number cannot be normalised.
 *
 * Null rather than best-effort on purpose: a WhatsApp button that lands on
 * "number not on WhatsApp" is worse than no button at all.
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
 * Names where the buyer found the business, because the receiving owner's
 * first question is always "who is this and how did you get my number".
 * Answering it in the message is the difference between a reply and a block.
 */
export function whatsappIntro(businessName: string, context?: string): string {
  const where = context ? ` about ${context}` : "";
  return `Hello ${businessName}, I found you on Uniklife and would like to enquire${where}.`;
}
