/* SMS length and segment counting, for the template editor's live counter.
 *
 * Carriers bill per segment. A message in the GSM-7 alphabet fits 160
 * characters in one SMS and 153 per part once it splits (the rest is the
 * concatenation header). One character outside GSM-7 — an emoji, a rupee sign,
 * any Indic script — switches the whole message to UCS-2: 70 in one, 67 per
 * part. The GSM "extension" characters (^ { } \ [ ] ~ | €) are legal GSM-7
 * but take two slots each.
 */

const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?" +
  "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXT = "^{}\\[]~|€\f";

export type SmsSegmentInfo = {
  encoding: "GSM-7" | "UCS-2";
  /** Slots used: GSM extension chars count 2, UCS-2 counts UTF-16 units. */
  length: number;
  segments: number;
  /** Capacity of one segment at the current size (160/153 or 70/67). */
  perSegment: number;
};

export function smsSegments(text: string): SmsSegmentInfo {
  const t = text ?? "";
  let gsmLen = 0;
  let gsm = true;
  for (const ch of t) {
    if (GSM_BASIC.includes(ch)) gsmLen += 1;
    else if (GSM_EXT.includes(ch)) gsmLen += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (gsm) {
    const perSegment = gsmLen <= 160 ? 160 : 153;
    return { encoding: "GSM-7", length: gsmLen, segments: gsmLen === 0 ? 0 : Math.ceil(gsmLen / perSegment), perSegment };
  }
  const len = t.length; // UTF-16 code units, which is what UCS-2 bills
  const perSegment = len <= 70 ? 70 : 67;
  return { encoding: "UCS-2", length: len, segments: Math.ceil(len / perSegment), perSegment };
}
