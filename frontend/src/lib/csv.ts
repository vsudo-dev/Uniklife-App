/**
 * CSV parsing for the bulk importer.
 *
 * `line.split(",")` is wrong for real spreadsheet exports and wrong in a way that
 * silently corrupts data rather than failing: a business called "Kumar Traders, Kochi"
 * becomes two fields, every column after it shifts left, and the district column ends
 * up holding a plan name. Across 10,000 rows nobody finds that by eye.
 *
 * So this is a real character-level parser. It handles the four things Excel and
 * Google Sheets actually emit:
 *
 *   - quoted fields containing commas, newlines, and doubled "" escapes
 *   - CRLF, LF and lone CR line endings, mixed within one file
 *   - a UTF-8 BOM, which Excel writes by default and which would otherwise become
 *     part of the first header name so it matches nothing
 *   - tab- and semicolon-separated files, which is what Excel produces in locales
 *     where the comma is the decimal separator
 *
 * Written for the size involved: one pass, no regex backtracking, no per-row array
 * allocation beyond the row itself.
 */

export type CsvTable = {
  header: string[];
  rows: string[][];
  /** The character that separated fields, detected from the first line. */
  delimiter: string;
};

/**
 * Guesses the delimiter from the header line.
 *
 * Counts candidates outside quotes and takes the winner. Comma breaks ties because a
 * single-column file has no separators at all and comma is the safe default.
 */
function detectDelimiter(sample: string): string {
  const counts = new Map<string, number>([[",", 0], ["\t", 0], [";", 0], ["|", 0]]);
  let inQuotes = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"') {
      if (inQuotes && sample[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === "\n" || ch === "\r") break;
    if (counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  let best = ",";
  let bestN = 0;
  for (const [ch, n] of counts) {
    if (n > bestN) {
      best = ch;
      bestN = n;
    }
  }
  return best;
}

/** Parses CSV text into a header and rows. Blank lines are dropped. */
export function parseCsv(text: string): CsvTable {
  // Excel writes a BOM; left in place it becomes part of the first header name.
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const delimiter = detectDelimiter(src);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldWasQuoted = false;

  const endField = () => {
    // Unquoted fields are trimmed (spreadsheets pad after the comma); quoted ones are
    // not, because the quotes were the author saying the spaces matter.
    row.push(fieldWasQuoted ? field : field.trim());
    field = "";
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    // A trailing newline produces one empty field, not a row.
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      fieldWasQuoted = true;
      continue;
    }
    if (ch === delimiter) {
      endField();
      continue;
    }
    if (ch === "\r") {
      // CRLF and a lone CR both end the row; swallow the LF if it follows.
      if (src[i + 1] === "\n") i++;
      endRow();
      continue;
    }
    if (ch === "\n") {
      endRow();
      continue;
    }
    field += ch;
  }
  // Whatever is left when the text runs out is the last row, with or without a
  // trailing newline.
  if (field !== "" || row.length > 0) endRow();

  const header = rows.shift() ?? [];
  return { header: header.map((h) => h.trim()), rows, delimiter };
}

/**
 * Maps a header row onto the fields the importer understands.
 *
 * Real spreadsheets do not use the column names in our docs — they say "Mobile",
 * "Whatsapp No.", "Business Name", "Dist". Matching is normalised (lower case,
 * punctuation and spaces removed) and each field has a list of aliases, so the common
 * cases need no manual mapping. Anything unmatched is left for the admin to map by
 * hand in the dialog.
 */
export const IMPORT_FIELDS = [
  { key: "name", label: "Name", required: true,
    aliases: ["name", "username", "fullname", "user", "person", "contactname", "ownername", "customername"] },
  { key: "email", label: "Email", required: true,
    aliases: ["email", "emailaddress", "mail", "emailid", "useremail"] },
  { key: "phone", label: "Phone", required: false,
    aliases: ["phone", "mobile", "phonenumber", "mobileno", "mobilenumber", "contact", "contactno", "whatsapp", "whatsappno", "phoneno"] },
  { key: "business_name", label: "Business name", required: false,
    aliases: ["businessname", "business", "company", "companyname", "shopname", "firmname", "organisation", "organization", "orgname", "tradename"] },
  { key: "business_type", label: "Business type", required: false,
    aliases: ["businesstype", "type", "category", "industry", "sector", "businesscategory", "nature", "natureofbusiness"] },
  { key: "city", label: "City", required: false,
    aliases: ["city", "town", "place", "location", "taluk", "panchayat"] },
  { key: "district", label: "District", required: false,
    aliases: ["district", "dist", "districtname", "zone", "region"] },
  // THE member level, and much of the reason a row is worth importing at all:
  // it decides which courses, events and feed posts the member will see.
  //
  // Not `required`, deliberately. A required column blocks the entire import
  // when a sheet simply does not carry one, and an honest fallback exists — a
  // blank cell lands on BOSS, exactly as the database default does. A
  // MIS-SPELLED level is a different thing and still fails its row in the dry
  // run, because that is a typo rather than an absence.
  //
  // The aliases are generous because this column arrives from the old
  // platform's exports under half a dozen names. "plan", "tier" and
  // "membership" are among them because that is what the retired subscription
  // column was called: a sheet exported before levels existed maps straight
  // through instead of silently importing ten thousand blank members.
  { key: "uniklife_journey", label: "Member level", required: false,
    aliases: ["uniklifejourney", "journey", "uniklife", "uniklifestage", "stage", "level",
      "memberlevel", "userlevel", "program", "programme", "journeystage",
      "uniklifelevel", "course", "plan", "plankey", "tier", "membership", "planname"] },
  // Groups and channels to drop the member into, by name. One cell may hold
  // several, separated by comma, semicolon or pipe — an admin writing
  // "BOSS cohort, Vijayawada" means both. The aliases cover what people
  // actually call these columns; "whatsappgroup" is listed EXACTLY so the
  // exact-match pass claims it before the looser pass lets Phone's "whatsapp"
  // alias swallow it.
  { key: "groups", label: "Groups / channels", required: false,
    aliases: ["group", "groups", "channel", "channels", "groupname", "groupnames",
      "channelname", "channelnames", "whatsappgroup", "whatsappgroups", "telegramchannel",
      "telegramchannels", "groupsandchannels", "groupschannels"] },
  // Communities to join by name or slug, beyond the district's official one
  // (migration 0262). Joining a community also joins its chat group.
  { key: "communities", label: "Communities", required: false,
    aliases: ["communities", "community", "communitynames", "communityname", "hub", "hubs",
      "chapter", "chapters", "club", "clubs"] },

  /* ---- batch, membership and LMS access (migration 0276) ------------------
     "batch" was once an alias of the Member-level column; it is the batch NUMBER now,
     and the dialog still recognises an old sheet whose "batch" column actually holds
     BOSS / UBM / … and moves it to Member level. The membership column accepts any
     membership name staff have set up (Diamond, Gold, General, …); bare "tier" and
     "membership" stay with Member level for old sheets, and a Member-level column that
     really holds Diamond / Gold is read as membership (here and on the server). */
  { key: "batch", label: "Batch no.", required: false,
    aliases: ["batch", "batchno", "batchnumber", "batchcode", "batchname", "batchid",
      "cohort", "cohortno", "cohortnumber", "cohortname"] },
  { key: "membership_tier", label: "Membership (Diamond / Gold / General…)", required: false,
    aliases: ["membershiptier", "membershiplevel", "membershiptype", "membershipname",
      "membertier", "tiername", "package", "packagename", "plantype"] },
  { key: "valid_until", label: "LMS valid until (date)", required: false,
    aliases: ["validuntil", "validtill", "validthrough", "validupto", "lmsvaliduntil", "lmsvalidtill",
      "accessuntil", "accesstill", "accessexpiry", "accessexpires", "lmsexpiry", "lmsenddate",
      "expirydate", "expiry", "expireson", "enddate"] },
  { key: "validity_months", label: "LMS validity (months)", required: false,
    aliases: ["validitymonths", "lmsvaliditymonths", "lmsmonths", "accessmonths", "durationmonths",
      "lmsvalidity", "accessduration", "validity"] },

  /* ---- optional details (migration 0261) --------------------------------
     `detail: true` puts them in the dialog's "Profile & business details"
     block. All optional, and a blank cell never overwrites existing data.
     Listed AFTER the core fields on purpose: the loose containment pass runs
     in this order, so "Business email" is claimed by its exact alias before
     Email's looser "email" could reach it, and so on. Keep the keys in step
     with DETAIL_KEYS in backend/supabase/functions/admin-import. */
  { key: "state", label: "State", required: false, detail: true,
    aliases: ["state", "statename", "province"] },
  { key: "country", label: "Country", required: false, detail: true,
    aliases: ["country", "countryname", "nation"] },
  { key: "headline", label: "Headline", required: false, detail: true,
    aliases: ["headline", "designation", "title", "jobtitle", "role", "position", "tagline"] },
  { key: "about", label: "About", required: false, detail: true,
    aliases: ["about", "bio", "aboutme", "profile", "summary", "introduction", "intro"] },
  { key: "website", label: "Personal website", required: false, detail: true,
    aliases: ["website", "personalwebsite", "linkedin", "url", "profileurl"] },
  { key: "languages", label: "Languages", required: false, detail: true,
    aliases: ["languages", "language", "languagesknown", "speaks"] },
  { key: "skills", label: "Skills", required: false, detail: true,
    aliases: ["skills", "skill", "expertise", "services"] },
  { key: "interests", label: "Interests", required: false, detail: true,
    aliases: ["interests", "interest", "hobbies", "lookingfor"] },
  { key: "business_description", label: "Business description", required: false, detail: true,
    aliases: ["businessdescription", "companydescription", "description", "aboutbusiness", "businessabout", "products"] },
  { key: "business_address", label: "Business address", required: false, detail: true,
    aliases: ["businessaddress", "companyaddress", "officeaddress", "shopaddress", "address", "fulladdress"] },
  { key: "business_phone", label: "Business phone", required: false, detail: true,
    aliases: ["businessphone", "companyphone", "officephone", "landline", "shopphone"] },
  { key: "business_email", label: "Business email", required: false, detail: true,
    aliases: ["businessemail", "companyemail", "officeemail", "workemail"] },
  { key: "business_website", label: "Business website", required: false, detail: true,
    aliases: ["businesswebsite", "companywebsite", "companyurl", "businessurl", "web"] },
  { key: "gstin", label: "GSTIN", required: false, detail: true,
    aliases: ["gstin", "gst", "gstno", "gstnumber", "gstregistration"] },
  { key: "msme", label: "MSME (yes/no)", required: false, detail: true,
    aliases: ["msme", "udyam", "msmeregistered", "ismsme"] },
  { key: "exporter", label: "Exporter (yes/no)", required: false, detail: true,
    aliases: ["exporter", "exports", "isexporter", "export"] },
  { key: "years_in_business", label: "Years in business", required: false, detail: true,
    aliases: ["yearsinbusiness", "years", "experience", "businessage", "yearsofexperience"] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Best-guess column index for each field, or -1.
 *
 * First exact alias match wins; a header is never claimed by two fields, so
 * "business name" cannot also satisfy "name".
 */
export function guessMapping(header: string[]): Record<ImportFieldKey, number> {
  const used = new Set<number>();
  const out = {} as Record<ImportFieldKey, number>;
  const normed = header.map(norm);

  // Exact alias matches first, across all fields, so a later field cannot steal a
  // column that an earlier one matches exactly.
  for (const f of IMPORT_FIELDS) {
    out[f.key] = -1;
    for (let i = 0; i < normed.length; i++) {
      if (used.has(i)) continue;
      if ((f.aliases as readonly string[]).includes(normed[i])) {
        out[f.key] = i;
        used.add(i);
        break;
      }
    }
  }
  // Then a looser containment pass for the ones still unmatched ("cust email id").
  for (const f of IMPORT_FIELDS) {
    if (out[f.key] !== -1) continue;
    for (let i = 0; i < normed.length; i++) {
      if (used.has(i) || !normed[i]) continue;
      if ((f.aliases as readonly string[]).some((a) => normed[i].includes(a))) {
        out[f.key] = i;
        used.add(i);
        break;
      }
    }
  }
  return out;
}

/** Serialises rows back to CSV — used for the failure report and the template. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n");
}

/* A header can lie: old sheets call the BOSS/UBM column "batch", and a column headed
   "Membership" or "Tier" (which Member level answers to for old sheets) often holds
   Diamond / Gold. Look at the VALUES, and move a column to the field it really is —
   only when the target field has no column yet, and only when almost everything in
   it fits (so one stray cell cannot hijack a column). */
export function sniffColumns(
  header: string[],
  rows: string[][],
  guess: Record<ImportFieldKey, number>,
  tierNames: string[],
): Record<ImportFieldKey, number> {
  const out = { ...guess };
  const LEVELS = ["boss", "ubm", "msgb", "sip", "vkm"];
  const share = (col: number, set: string[]) => {
    const vals = rows.map((r) => (r[col] ?? "").trim().toLowerCase()).filter(Boolean);
    if (vals.length < 3) return 0;
    return vals.filter((v) => set.includes(v)).length / vals.length;
  };
  const has = (k: ImportFieldKey) => (out[k] ?? -1) >= 0;
  if (has("batch") && !has("uniklife_journey") && share(out.batch, LEVELS) >= 0.8) {
    out.uniklife_journey = out.batch;
    out.batch = -1;
  }
  if (has("uniklife_journey") && !has("membership_tier") && share(out.uniklife_journey, tierNames) >= 0.8) {
    out.membership_tier = out.uniklife_journey;
    out.uniklife_journey = -1;
  }
  void header;
  return out;
}
