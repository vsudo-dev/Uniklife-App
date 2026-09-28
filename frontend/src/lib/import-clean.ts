/**
 * Clean-up applied to bulk-import rows before they are sent.
 *
 * Spreadsheets arrive with hand-typed data: "gmail.con", "9876 543 210",
 * "SAIKANTH VANGA", "Sai Sai Saikanth". Each fixer is conservative — it
 * changes a value only when the intent is unambiguous, and returns the value
 * untouched otherwise — and every change is reported back so the admin sees
 * exactly what was altered before anything is imported.
 */

/* ------------------------------------------------------------------ email */

/** Misspellings of the big providers → the real domain. Exact matches only. */
const DOMAIN_FIXES: Record<string, string> = {
  // Gmail
  "gmail.con": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com", "gmail.cmo": "gmail.com", "gmail.comm": "gmail.com",
  "gmail.coom": "gmail.com", "gmail.vom": "gmail.com", "gmail.xom": "gmail.com",
  "gmail.cpm": "gmail.com", "gmail.c0m": "gmail.com", "gmail.in": "gmail.com",
  "gmail.co.in": "gmail.com", "gmail.com.com": "gmail.com", "gmail.comn": "gmail.com",
  "gmai.com": "gmail.com", "gmial.com": "gmail.com", "gamil.com": "gmail.com",
  "gmal.com": "gmail.com", "gmaill.com": "gmail.com", "gmil.com": "gmail.com",
  "gnail.com": "gmail.com", "gmali.com": "gmail.com", "gmail.cim": "gmail.com",
  "gimal.com": "gmail.com", "gemail.com": "gmail.com", "g.mail.com": "gmail.com",
  "googlemail.con": "googlemail.com",
  // Yahoo (yahoo.co.in and yahoo.in are real — never touched)
  "yahoo.con": "yahoo.com", "yahoo.co": "yahoo.com", "yahoo.cm": "yahoo.com",
  "yahoo.om": "yahoo.com", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com",
  "yhoo.com": "yahoo.com", "yahho.com": "yahoo.com", "yahoo.co.i": "yahoo.co.in",
  "yahoo.coin": "yahoo.co.in", "yahoo.co.inn": "yahoo.co.in",
  // Microsoft
  "hotmail.con": "hotmail.com", "hotmail.co": "hotmail.com", "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com", "homail.com": "hotmail.com",
  "outlook.con": "outlook.com", "outlook.co": "outlook.com", "outlok.com": "outlook.com",
  "outllok.com": "outlook.com", "live.con": "live.com",
  // Others common in India
  "rediffmail.con": "rediffmail.com", "rediffmail.co": "rediffmail.com",
  "redifmail.com": "rediffmail.com", "rediff.com": "rediffmail.com",
  "icloud.con": "icloud.com", "icloud.co": "icloud.com", "iclould.com": "icloud.com",
  "ymail.con": "ymail.com", "protonmail.con": "protonmail.com",
};

/**
 * Tidy an email and fix unambiguous domain typos.
 *
 * Beyond the provider table, any domain ending in `.con`, `.cmo`, `.comm`,
 * `.cpm`, `.vom` or `.xom` becomes `.com` — none of those are real endings
 * anyone uses. `.co` is deliberately NOT changed in general: it is a real
 * domain ending (company.co), so it is only fixed for the known providers.
 */
export function cleanEmail(raw: string): string {
  let e = raw.trim().toLowerCase().replace(/^mailto:/, "").replace(/\s+/g, "");
  e = e.replace(/^[<"'(]+|[>"'),;.]+$/g, "");
  e = e.replace(/\.{2,}/g, ".").replace(/@\.+/, "@").replace(/,/g, ".");
  const at = e.lastIndexOf("@");
  if (at <= 0) return e;
  const local = e.slice(0, at);
  let domain = e.slice(at + 1);
  if (DOMAIN_FIXES[domain]) domain = DOMAIN_FIXES[domain];
  else domain = domain.replace(/\.(con|cmo|comm|cpm|vom|xom|coom)$/, ".com");
  return `${local}@${domain}`;
}

/* ------------------------------------------------------------------ phone */

/**
 * Normalise a mobile number to E.164 — the `+91XXXXXXXXXX` shape phone
 * sign-in (auth-otp) uses.
 *
 * - A 10-digit Indian mobile (starts 6–9), with or without +91 / 91 / 0 in
 *   front, becomes +91XXXXXXXXXX.
 * - A number that already carries another country code (+ and 8–15 digits)
 *   keeps its code: +<digits>.
 * - Anything else — landlines, short or garbled numbers — is returned tidied
 *   but otherwise as typed, and flagged, rather than guessed at.
 * - Excel sometimes stores a number as "9.87654321E+09" or "9876543210.0";
 *   both are recovered.
 */
export function cleanPhone(raw: string): { value: string; suspect: boolean } {
  let t = raw.trim();
  if (!t) return { value: "", suspect: false };
  // Several numbers in one cell: keep the first.
  t = t.split(/[,/;|]| or /i)[0].trim();
  if (/^\d(\.\d+)?e\+\d+$/i.test(t)) t = String(Math.round(Number(t)));
  t = t.replace(/\.0+$/, "");
  const plus = t.startsWith("+");
  let d = t.replace(/\D/g, "");
  if (d.startsWith("0091")) d = d.slice(4);
  else if (!plus && d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 12 && d.startsWith("91") && /^[6-9]/.test(d.slice(2))) d = d.slice(2);
  if (d.length === 10 && /^[6-9]/.test(d)) return { value: `+91${d}`, suspect: false };
  if (plus && d.length >= 8 && d.length <= 15 && !d.startsWith("91")) return { value: `+${d}`, suspect: false };
  return { value: t.replace(/\s+/g, " "), suspect: true };
}

/* ------------------------------------------------------------------- name */

/** Short words kept lower-case inside a name ("Syed bin Ali"). */
const LOWER_PARTICLES = new Set(["bin", "binti", "de", "da", "van", "von", "al"]);

function titleWord(w: string, first: boolean): string {
  if (!w) return w;
  const lw = w.toLowerCase();
  if (!first && LOWER_PARTICLES.has(lw)) return lw;
  // Initials: "K", "K.", "k.v." -> "K", "K.", "K.V."
  if (/^([a-z]\.?)+$/i.test(w) && w.replace(/\./g, "").length <= 3 && (w.includes(".") || w.length === 1)) {
    return w.toUpperCase();
  }
  // Capitalise after a hyphen or apostrophe too: "reddy-naidu", "d'souza".
  return lw.replace(/(^|[-'’])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

/**
 * Tidy a person's name.
 *
 * - Collapses spaces, and puts a space after an initial's dot ("K.Abhishek").
 * - Removes an immediately repeated word: "Sai Sai Saikanth" -> "Sai
 *   Saikanth", "Ravi Ravi" -> "Ravi". Only exact neighbours, so "Sai
 *   Saikanth" is left alone.
 * - Re-cases names typed ALL CAPS or all lower-case: "SAIKANTH VANGA" ->
 *   "Saikanth Vanga". A name already in mixed case ("McDonald", "DSouza") is
 *   the person's own spelling and keeps its casing.
 */
export function cleanName(raw: string): string {
  let n = raw.replace(/[ \s]+/g, " ").trim();
  if (!n) return n;
  // "K.ABHISHEK" -> "K. ABHISHEK", but "P.V.S." stays together: only a dot
  // followed by a whole word (2+ letters) gets a space.
  n = n.replace(/\.(?=[A-Za-z]{2})/g, ". ").replace(/\s+/g, " ");
  const words = n.split(" ");
  const deduped: string[] = [];
  for (const w of words) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.toLowerCase().replace(/\.$/, "") === w.toLowerCase().replace(/\.$/, "")) continue;
    deduped.push(w);
  }
  const letters = deduped.join("").replace(/[^A-Za-z]/g, "");
  const shouting = letters.length > 1 && letters === letters.toUpperCase();
  const quiet = letters === letters.toLowerCase();
  const out = shouting || quiet ? deduped.map((w, i) => titleWord(w, i === 0)) : deduped;
  return out.join(" ");
}

/* --------------------------------------------------------------- the rows */

export type CleanChange = { row: number; field: string; from: string; to: string };

/**
 * Apply every fixer to the mapped columns of each row. Returns new rows (the
 * input is untouched), the list of changes, and the rows whose phone could
 * not be normalised.
 */
export function cleanImportRows(
  rows: string[][],
  cols: { name?: number; email?: number; phone?: number; business_phone?: number; business_email?: number },
): { rows: string[][]; changes: CleanChange[]; suspectPhones: number } {
  const changes: CleanChange[] = [];
  let suspectPhones = 0;
  const out = rows.map((r, i) => {
    const copy = r.slice();
    const set = (idx: number | undefined, field: string, fn: (v: string) => string) => {
      if (idx == null || idx < 0) return;
      const before = copy[idx] ?? "";
      if (!before.trim()) return;
      const after = fn(before);
      if (after !== before.trim()) changes.push({ row: i + 1, field, from: before, to: after });
      copy[idx] = after;
    };
    set(cols.name, "name", cleanName);
    set(cols.email, "email", cleanEmail);
    set(cols.business_email, "business_email", cleanEmail);
    for (const [k, idx] of [["phone", cols.phone], ["business_phone", cols.business_phone]] as const) {
      set(idx, k, (v) => {
        const p = cleanPhone(v);
        if (p.suspect) suspectPhones++;
        return p.value;
      });
    }
    return copy;
  });
  return { rows: out, changes, suspectPhones };
}
