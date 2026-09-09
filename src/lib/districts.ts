/**
 * District registry — the administrative list, as Uniklife recognises it.
 *
 * These are the official district names for Telangana (33) and Andhra Pradesh
 * (25 entries, including Vijayawada as a city rather than a district), and they
 * match the district communities in the database one for one. Two jobs:
 *   1. tell the communities directory which state a district belongs to, and
 *   2. populate the state/district pickers when someone creates a community.
 *
 * Not the same list as the auth map's pins (`MAP_HUBS` in auth-showcase), and
 * deliberately so. That one is cartographic — city-level, with coordinates and
 * hand-placed labels, folding Hanumakonda into Warangal because they are the
 * same place on a map. This one is administrative: Hanumakonda is its own
 * district and gets its own row. Merging them would make one of the two wrong.
 *
 * `aliases` carry the weight here. Rows and profiles arrive with the district's
 * former name, its headquarters city, or a local spelling — "Rajahmundry" for
 * East Godavari, "Ongole" for Prakasam, "Hanamkonda" for Hanumakonda,
 * "Secunderabad" for Hyderabad. Aliases are what keep those from resolving to
 * nothing. Every alias is lowercase; matching lowercases the input.
 */

export type StateCode = "TG" | "AP";

export const STATE_LABEL: Record<StateCode, string> = {
  AP: "Andhra Pradesh",
  TG: "Telangana",
};

/** Order used by pickers and filters. */
export const STATE_CODES: StateCode[] = ["AP", "TG"];

export type DistrictRef = {
  /** Official name, exactly as the community is named. */
  name: string;
  state: StateCode;
  /** Lowercase matchers: former names, HQ city, common spellings. */
  aliases: string[];
  /** Vijayawada is carried as a city, not a district — flagged, not hidden. */
  city?: true;
};

/** Andhra Pradesh — 25 entries (24 districts + Vijayawada city). */
const AP: DistrictRef[] = [
  { name: "Alluri Sitharama Raju", state: "AP", aliases: ["alluri", "paderu", "araku", "rampachodavaram"] },
  { name: "Anakapalli", state: "AP", aliases: ["anakapalli", "anakapalle"] },
  { name: "Annamayya", state: "AP", aliases: ["annamayya", "rayachoti", "madanapalle", "rajampet"] },
  { name: "Ananthapuramu", state: "AP", aliases: ["ananthapuramu", "anantapuramu", "anantapur", "anantapuram"] },
  { name: "Bapatla", state: "AP", aliases: ["bapatla", "chirala"] },
  { name: "Chittoor", state: "AP", aliases: ["chittoor"] },
  { name: "East Godavari", state: "AP", aliases: ["east godavari", "rajahmundry", "rajamahendravaram"] },
  { name: "Eluru", state: "AP", aliases: ["eluru", "tadepalligudem"] },
  { name: "Guntur", state: "AP", aliases: ["guntur", "mangalagiri", "tenali"] },
  { name: "Kakinada", state: "AP", aliases: ["kakinada"] },
  { name: "Konaseema", state: "AP", aliases: ["konaseema", "amalapuram", "ambedkar konaseema"] },
  { name: "Krishna", state: "AP", aliases: ["krishna", "machilipatnam", "gudivada", "bandar"] },
  { name: "Kurnool", state: "AP", aliases: ["kurnool", "adoni"] },
  { name: "Nandyal", state: "AP", aliases: ["nandyal"] },
  { name: "Palnadu", state: "AP", aliases: ["palnadu", "narasaraopet", "sattenapalli", "gurazala"] },
  { name: "Parvathipuram Manyam", state: "AP", aliases: ["parvathipuram manyam", "parvathipuram", "manyam"] },
  { name: "Prakasam", state: "AP", aliases: ["prakasam", "ongole"] },
  { name: "Sri Potti Sriramulu Nellore", state: "AP", aliases: ["sri potti sriramulu nellore", "spsr nellore", "nellore"] },
  { name: "Srikakulam", state: "AP", aliases: ["srikakulam"] },
  { name: "Tirupati", state: "AP", aliases: ["tirupati", "renigunta", "srikalahasti"] },
  { name: "Visakhapatnam", state: "AP", aliases: ["visakhapatnam", "vishakhapatnam", "vizag", "waltair"] },
  { name: "Vijayawada", state: "AP", city: true, aliases: ["vijayawada", "bezawada", "ntr", "amaravati", "tadepalli"] },
  { name: "Vizianagaram", state: "AP", aliases: ["vizianagaram"] },
  { name: "West Godavari", state: "AP", aliases: ["west godavari", "bhimavaram", "palakollu", "narsapuram"] },
  { name: "YSR Kadapa", state: "AP", aliases: ["ysr kadapa", "ysr", "kadapa", "cuddapah", "proddatur"] },
];

/** Telangana — 33 districts. */
const TG: DistrictRef[] = [
  { name: "Adilabad", state: "TG", aliases: ["adilabad"] },
  { name: "Bhadradri Kothagudem", state: "TG", aliases: ["bhadradri kothagudem", "bhadradri", "kothagudem", "palvancha"] },
  { name: "Hanumakonda", state: "TG", aliases: ["hanumakonda", "hanamkonda", "kazipet"] },
  { name: "Hyderabad", state: "TG", aliases: ["hyderabad", "secunderabad", "gachibowli", "madhapur", "kukatpally", "hitec city"] },
  { name: "Jagitial", state: "TG", aliases: ["jagitial", "jagtial", "jagityal"] },
  { name: "Jangaon", state: "TG", aliases: ["jangaon"] },
  { name: "Jayashankar Bhupalpally", state: "TG", aliases: ["jayashankar bhupalpally", "jayashankar", "bhupalpally"] },
  { name: "Jogulamba Gadwal", state: "TG", aliases: ["jogulamba gadwal", "jogulamba", "gadwal"] },
  { name: "Kamareddy", state: "TG", aliases: ["kamareddy"] },
  { name: "Karimnagar", state: "TG", aliases: ["karimnagar"] },
  { name: "Khammam", state: "TG", aliases: ["khammam"] },
  { name: "Komaram Bheem Asifabad", state: "TG", aliases: ["komaram bheem asifabad", "komaram bheem", "kumram bheem", "asifabad"] },
  { name: "Mahabubabad", state: "TG", aliases: ["mahabubabad", "manukota"] },
  { name: "Mahabubnagar", state: "TG", aliases: ["mahabubnagar", "mahbubnagar", "palamuru"] },
  { name: "Mancherial", state: "TG", aliases: ["mancherial"] },
  { name: "Medak", state: "TG", aliases: ["medak"] },
  { name: "Medchal–Malkajgiri", state: "TG", aliases: ["medchal–malkajgiri", "medchal-malkajgiri", "medchal", "malkajgiri", "kompally", "alwal"] },
  { name: "Mulugu", state: "TG", aliases: ["mulugu"] },
  { name: "Nagarkurnool", state: "TG", aliases: ["nagarkurnool"] },
  { name: "Nalgonda", state: "TG", aliases: ["nalgonda", "miryalaguda"] },
  { name: "Narayanpet", state: "TG", aliases: ["narayanpet"] },
  { name: "Nirmal", state: "TG", aliases: ["nirmal"] },
  { name: "Nizamabad", state: "TG", aliases: ["nizamabad", "bodhan"] },
  { name: "Peddapalli", state: "TG", aliases: ["peddapalli", "ramagundam"] },
  { name: "Rajanna Sircilla", state: "TG", aliases: ["rajanna sircilla", "rajanna", "sircilla", "siricilla"] },
  { name: "Rangareddy", state: "TG", aliases: ["rangareddy", "ranga reddy", "shamshabad", "shadnagar"] },
  { name: "Sangareddy", state: "TG", aliases: ["sangareddy", "patancheru", "zaheerabad"] },
  { name: "Siddipet", state: "TG", aliases: ["siddipet"] },
  { name: "Suryapet", state: "TG", aliases: ["suryapet"] },
  { name: "Vikarabad", state: "TG", aliases: ["vikarabad", "tandur"] },
  { name: "Wanaparthy", state: "TG", aliases: ["wanaparthy"] },
  { name: "Warangal", state: "TG", aliases: ["warangal"] },
  { name: "Yadadri Bhuvanagiri", state: "TG", aliases: ["yadadri bhuvanagiri", "yadadri", "bhuvanagiri", "bhongir"] },
];

export const DISTRICTS: DistrictRef[] = [...AP, ...TG];

export function districtsForState(state: StateCode): DistrictRef[] {
  return DISTRICTS.filter((d) => d.state === state);
}

/**
 * A district name, alias, or the city on someone's profile → its district row.
 *
 * Three passes, most confident first: exact name, exact alias, then containment
 * for compound official names. Containment runs last so a short alias like
 * "krishna" cannot claim a row that an exact match would have resolved
 * correctly, and longer aliases are tried before shorter ones so
 * "east godavari" wins over "godavari"-style partial hits.
 */
export function resolveDistrict(raw: string | undefined | null): DistrictRef | null {
  const q = (raw ?? "").trim().toLowerCase();
  if (!q) return null;
  for (const d of DISTRICTS) if (d.name.toLowerCase() === q) return d;
  for (const d of DISTRICTS) if (d.aliases.includes(q)) return d;

  let best: { d: DistrictRef; len: number } | null = null;
  for (const d of DISTRICTS) {
    for (const a of d.aliases) {
      if (a.length > 3 && q.includes(a) && (!best || a.length > best.len)) {
        best = { d, len: a.length };
      }
    }
  }
  return best?.d ?? null;
}

/** district name (or alias) → state code, or null when it is not a known district. */
export function districtStateCode(raw: string | undefined | null): StateCode | null {
  return resolveDistrict(raw)?.state ?? null;
}

/** Full state name for a district, e.g. "Guntur" → "Andhra Pradesh". */
export function districtState(raw: string | undefined | null): string | null {
  const code = districtStateCode(raw);
  return code ? STATE_LABEL[code] : null;
}
