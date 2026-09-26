/* ---------------------------------------------------------------------------
   GSTIN verification — fully offline, built only on OPEN specifications:
   • Check-digit algorithm as published by GSTN (developer.gstsystem.co.in;
     MIT reference implementation: gitlab.com/srikanthlogic/gstin-validator).
   • GSTIN layout: [state(2)][PAN(10)][entity(1)]['Z'][checksum(1)].
   • PAN layout (Income Tax Dept): 4th char = holder type, 5th char = first
     letter of the legal surname/entity name — which lets us cross-check the
     entered business name against the number itself.

   What this CANNOT do (and we deliberately don't fake): a live registry
   lookup of the registered legal name. That data is only available through
   the government GSP APIs (paid) — no open-source source exists.
--------------------------------------------------------------------------- */

const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Official GSTIN check digit: base-36, alternating 1/2 weights over chars 1–14. */
export function gstinChecksumOk(gstin: string): boolean {
  if (gstin.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARSET.indexOf(gstin[i]);
    if (v < 0) return false;
    const product = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36] === gstin[14];
}

/** GST state codes (public list, gst.gov.in). */
export const GST_STATE_CODES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
  "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
  "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
  "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
  "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra",
  "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
  "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands",
  "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory",
};

/** PAN 4th character — holder type (Income Tax Dept spec). */
export const PAN_HOLDER_TYPES: Record<string, string> = {
  C: "Company", P: "Individual / Proprietor", F: "Firm / LLP", H: "HUF",
  A: "Association of Persons", T: "Trust", B: "Body of Individuals",
  L: "Local Authority", J: "Artificial Juridical Person", G: "Government",
};

export type GstCheck = {
  id: "format" | "checksum" | "state" | "nameInitial";
  label: string;
  ok: boolean;
  detail: string;
};

export type GstVerification = {
  gstin: string;
  /** All hard checks passed (format, checksum, name initial when name given). */
  valid: boolean;
  checks: GstCheck[];
  stateCode: string | null;
  stateName: string | null;
  pan: string | null;
  holderType: string | null;
};

/** First alphabetic character of a name, uppercased. */
function firstLetter(name: string): string | null {
  const m = name.trim().toUpperCase().match(/[A-Z]/);
  return m ? m[0] : null;
}

/**
 * Verify a GSTIN offline against the open GSTN/PAN specifications, and — when
 * a business name is supplied — cross-check the name's first letter against
 * the PAN's 5th character embedded in the GSTIN (per the PAN spec, that char
 * IS the first letter of the registered legal/entity name).
 */
export function verifyGstin(rawGstin: string, businessName?: string): GstVerification {
  const gstin = rawGstin.trim().toUpperCase();
  const formatOk = GSTIN_RE.test(gstin);
  const checksum = formatOk && gstinChecksumOk(gstin);
  const stateCode = formatOk ? gstin.slice(0, 2) : null;
  const stateName = stateCode ? (GST_STATE_CODES[stateCode] ?? null) : null;
  const pan = formatOk ? gstin.slice(2, 12) : null;
  const holderType = pan ? (PAN_HOLDER_TYPES[pan[3]] ?? null) : null;

  const checks: GstCheck[] = [
    {
      id: "format",
      label: "Number format",
      ok: formatOk,
      detail: formatOk
        ? "15 characters · valid GSTIN structure"
        : "Must be 15 characters: 2-digit state + PAN + entity + Z + check digit",
    },
    {
      id: "checksum",
      label: "Check digit (GSTN algorithm)",
      ok: checksum,
      detail: checksum
        ? "Checksum matches — number is internally genuine"
        : formatOk
          ? "Check digit doesn't match — typo or invalid number"
          : "—",
    },
    {
      id: "state",
      label: "State of registration",
      ok: !!stateName,
      detail: stateName ?? (formatOk ? `Unknown state code ${stateCode}` : "—"),
    },
  ];

  const trimmedName = businessName?.trim() ?? "";
  const nameLetter = trimmedName ? firstLetter(trimmedName) : null;
  if (nameLetter && pan) {
    const panNameLetter = pan[4];
    const ok = nameLetter === panNameLetter;
    checks.push({
      id: "nameInitial",
      label: "Business name ↔ GSTIN",
      ok,
      detail: ok
        ? `Registered-name initial “${panNameLetter}” matches “${trimmedName}”`
        : `This GSTIN is registered to a name starting with “${panNameLetter}” — “${trimmedName}” starts with “${nameLetter}”`,
    });
  }

  const valid = checks.every((c) => c.ok);
  return { gstin, valid, checks, stateCode, stateName, pan, holderType };
}
