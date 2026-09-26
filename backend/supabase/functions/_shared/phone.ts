/* Phone normalisation for SMS and WhatsApp.
 *
 * `profiles.phone` is free text — members type "98765 43210", "+91 98765-43210",
 * "091-9876543210". Every vendor here wants digits, and most want E.164, so a
 * number that reaches an adapter unnormalised is a silent delivery failure
 * rather than an error anyone sees.
 *
 * Defaults to India (+91) because that is the platform's market; a number that
 * already carries a country code keeps it.
 */

const DEFAULT_CC = "91";

export type NormalisedPhone = {
  /** Digits only, country code included: 919876543210 */
  digits: string;
  /** +919876543210 */
  e164: string;
  /** Local subscriber number without the country code: 9876543210 */
  national: string;
  ok: boolean;
};

export function normalisePhone(raw: string, defaultCc = DEFAULT_CC): NormalisedPhone {
  const bad: NormalisedPhone = { digits: "", e164: "", national: "", ok: false };
  if (!raw) return bad;

  // Strip everything that is not a digit, then shed international prefixes.
  let d = String(raw).replace(/\D+/g, "");
  if (!d) return bad;
  d = d.replace(/^00+/, "");        // 0091… → 91…
  d = d.replace(/^0+(?=\d{10}$)/, ""); // 09876543210 → 9876543210

  let cc: string;
  let national: string;

  if (d.length === 10) {
    // Bare subscriber number — assume the platform's country.
    cc = defaultCc;
    national = d;
  } else if (d.startsWith(defaultCc) && d.length === defaultCc.length + 10) {
    cc = defaultCc;
    national = d.slice(defaultCc.length);
  } else if (d.length > 10 && d.length <= 15) {
    // Some other country code. Assume the last 10 are the subscriber number,
    // which holds for the great majority of national numbering plans.
    cc = d.slice(0, d.length - 10);
    national = d.slice(-10);
  } else {
    return bad;
  }

  const digits = `${cc}${national}`;
  return { digits, e164: `+${digits}`, national, ok: true };
}
