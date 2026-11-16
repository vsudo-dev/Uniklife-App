/**
 * The mapper: one partner's payload shape -> this platform's profile columns.
 *
 * This is the piece that makes the sync generic. A connection stores a JSON
 * mapping document rather than us writing code per partner, so adding a second
 * partner is configuration. Everything here is pure — no network, no database —
 * because this is the part that must be reasoned about and tested directly.
 *
 * THE RULES IT ENFORCES, AND WHY EACH EXISTS
 *
 * 1. A target column must be on the allowlist. The mapping document is user
 *    input; a mapper that can name any column is a data-export tool with an
 *    admin UI. The allowlist lives in SQL (sync_syncable_columns()) and is
 *    passed in — it is never read from the mapping.
 *
 * 2. An unmapped enum value fails the row. It never falls back to a default.
 *    This is the rule the old importer lacked: it coerced any unrecognised
 *    member level to "boss" — the LOWEST level — silently, so a partner
 *    sending "MSCB" instead of "MSGB" demoted every one of those members with
 *    no error and no trace. Refusing a row is recoverable; a silent demotion
 *    is discovered weeks later, if at all.
 *
 * 3. Required fields must resolve to something non-empty. A partner that
 *    changes its payload shape should break loudly on the first record, not
 *    quietly write nulls over good data.
 *
 * 4. Values are normalised before comparison. Timestamp formats, booleans and
 *    stray whitespace differ between systems, and a diff that is never empty
 *    is an infinite sync loop.
 */

/** A single field in the mapping document. */
export type FieldMap = {
  /** Profile column to write. Must be on the SQL allowlist. */
  target: string;
  /** Path into the partner payload: "$.a.b", "a.b", "a[0].b" all work. */
  source: string;
  /** Names a set in sync_value_map, e.g. "member_level". */
  value_map?: string;
  /** Fail the row when this resolves to nothing. */
  required?: boolean;
  /** Used only when the source resolves to nothing AND the field is optional. */
  default?: string;
};

export type MappingDoc = { fields: FieldMap[] };

/** external value (already lowercased+trimmed) -> local value, per map name. */
export type ValueMaps = Record<string, Record<string, string>>;

export type MapResult = {
  values: Record<string, string | null>;
  errors: string[];
};

/**
 * Read a path out of an arbitrary payload.
 *
 * Supports the subset that actually turns up in partner docs: dotted paths,
 * a leading "$.", and numeric array indexes. Deliberately not a full JSONPath
 * implementation — every extra feature is another way for a mapping document
 * to reach somewhere it should not, and the allowlist is the only thing
 * standing between this and arbitrary extraction.
 */
export function readPath(payload: unknown, path: string): unknown {
  if (!path) return undefined;
  const clean = path.startsWith("$.") ? path.slice(2) : path.startsWith("$") ? path.slice(1) : path;
  let cur: unknown = payload;
  for (const rawPart of clean.split(".")) {
    if (cur == null) return undefined;
    // "items[0]" -> key "items", index 0
    const m = rawPart.match(/^([^[\]]*)((\[\d+\])*)$/);
    if (!m) return undefined;
    const key = m[1];
    if (key) {
      if (typeof cur !== "object") return undefined;
      cur = (cur as Record<string, unknown>)[key];
    }
    const idx = m[2];
    if (idx) {
      for (const part of idx.matchAll(/\[(\d+)\]/g)) {
        if (!Array.isArray(cur)) return undefined;
        cur = cur[Number(part[1])];
      }
    }
  }
  return cur;
}

/**
 * Flatten a scalar to the text we store. Objects and arrays are refused rather
 * than JSON-stringified: silently writing "[object Object]" into a phone
 * column is the kind of thing nobody notices until a member cannot be called.
 */
function scalar(v: unknown): { ok: true; value: string | null } | { ok: false; why: string } {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v === "string") return { ok: true, value: v.trim() };
  if (typeof v === "number" || typeof v === "boolean") return { ok: true, value: String(v) };
  if (Array.isArray(v)) return { ok: false, why: "resolved to a list, expected a single value" };
  return { ok: false, why: "resolved to an object, expected a single value" };
}

/** The key a value_map is looked up by. Mirrors the SQL unique index. */
export function valueMapKey(v: string): string {
  return v.trim().toLowerCase();
}

/**
 * The five member levels, exactly as the database constraint allows them.
 *
 * A partner that already uses this vocabulary needs no translation table for
 * levels — "MSGB", "msgb" and " Msgb " are all unambiguously the same level,
 * and requiring somebody to type five identity rows to say so is friction
 * that earns nothing.
 *
 * This is NOT a relaxation of the unmapped-value rule. It recognises the five
 * canonical names and nothing else: "PLATINUM" still fails, and so does
 * "MSCB", because that is not a level this platform has. Anything a partner
 * uses that is not one of these five must still be declared in the value map,
 * which is the point — the map exists so that a value nobody has thought
 * about cannot quietly become BOSS.
 */
export const CANONICAL_LEVELS = ["boss", "ubm", "msgb", "sip", "vkm"] as const;

/** The canonical level a raw value names, or null if it names none. */
export function canonicalLevel(v: string): string | null {
  const k = v.trim().toLowerCase();
  return (CANONICAL_LEVELS as readonly string[]).includes(k) ? k : null;
}

/**
 * Normalise for comparison only — never for storage.
 *
 * Two systems will disagree about "+91 98765 43210" vs "+919876543210" and
 * about "TRUE" vs "true" forever. If a diff is computed on raw values, it is
 * never empty, every sync writes, every write echoes, and the loop never ends.
 */
export function normalizeForCompare(target: string, v: string | null): string {
  if (v == null) return "";
  const s = String(v).trim();
  if (!s) return "";
  if (target === "phone") return s.replace(/[\s()\-.]/g, "");
  if (target === "email" || target === "handle" || target === "uniklife_journey") {
    return s.toLowerCase();
  }
  return s;
}

/**
 * Apply a mapping document to one partner record.
 *
 * Returns every error rather than throwing on the first, so an admin testing a
 * mapping sees everything wrong with it in one pass instead of fixing faults
 * one redeploy at a time.
 */
export function applyMapping(
  payload: unknown,
  mapping: MappingDoc,
  valueMaps: ValueMaps,
  allowlist: string[],
): MapResult {
  const values: Record<string, string | null> = {};
  const errors: string[] = [];
  const allowed = new Set(allowlist);
  const seen = new Set<string>();

  for (const f of mapping.fields ?? []) {
    const target = (f.target ?? "").trim();
    if (!target) {
      errors.push("a field has no target column");
      continue;
    }
    if (!allowed.has(target)) {
      // Not merely invalid — this is the exfiltration guard, so it is worth
      // naming the column in the error so a misconfiguration is obvious.
      errors.push(`"${target}" is not a syncable column`);
      continue;
    }
    if (seen.has(target)) {
      errors.push(`"${target}" is mapped more than once`);
      continue;
    }
    seen.add(target);

    const raw = readPath(payload, f.source ?? "");
    const flat = scalar(raw);
    if (!flat.ok) {
      errors.push(`"${target}": ${flat.why} (from ${f.source})`);
      continue;
    }

    let out = flat.value;

    // Empty -> default, or fail when required.
    if (out === null || out === "") {
      if (f.default !== undefined && f.default !== "") {
        out = f.default;
      } else if (f.required) {
        errors.push(`"${target}" is required but ${f.source} was empty`);
        continue;
      } else {
        values[target] = null;
        continue;
      }
    }

    // Vocabulary translation. An unmapped value is a hard failure.
    if (f.value_map) {
      const table = valueMaps[f.value_map] ?? {};
      const hit = table[valueMapKey(out!)];
      if (hit) {
        out = hit;
      } else {
        /* No entry. For the member level only, fall back to recognising the
           five canonical names, so a partner already using this vocabulary
           does not have to declare five identity rows. Everything else still
           fails — including near-misses like "MSCB", which is not a level. */
        const canon = target === "uniklife_journey" ? canonicalLevel(out!) : null;
        if (canon) {
          out = canon;
        } else {
          errors.push(
            `"${target}": no mapping for value "${out}" in "${f.value_map}" — ` +
              `add it to the value map rather than letting it fall back, ` +
              `or this record is written with the wrong ${target}`,
          );
          continue;
        }
      }
    } else if (target === "uniklife_journey") {
      /* Mapped without a value map at all. The database constraint only
         accepts the five lowercase names, so "MSGB" would be rejected at
         write time with a constraint error nobody can act on. Normalise what
         is recognisable and fail the rest here, where the message can say
         what was wrong. */
      const canon = canonicalLevel(out!);
      if (!canon) {
        errors.push(
          `"${target}": "${out}" is not a member level (expected BOSS, UBM, MSGB, SIP or VKM) — ` +
            `add a value map entry if the partner uses a different word for it`,
        );
        continue;
      }
      out = canon;
    }

    values[target] = out;
  }

  return { values, errors };
}

/**
 * Static checks on a mapping document, before it is ever run.
 *
 * These are the mistakes that are cheap to catch now and expensive to catch
 * after ten thousand records have been written.
 */
export function validateMapping(
  mapping: MappingDoc,
  allowlist: string[],
  valueMapNames: string[],
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const allowed = new Set(allowlist);
  const maps = new Set(valueMapNames);
  const targets = (mapping.fields ?? []).map((f) => (f.target ?? "").trim());

  if (!mapping.fields?.length) errors.push("the mapping has no fields");

  for (const f of mapping.fields ?? []) {
    const t = (f.target ?? "").trim();
    if (!t) errors.push("a field has no target column");
    else if (!allowed.has(t)) errors.push(`"${t}" is not a syncable column`);
    if (!(f.source ?? "").trim()) errors.push(`"${t || "?"}" has no source path`);
    if (f.value_map && !maps.has(f.value_map)) {
      errors.push(`"${t}" refers to value map "${f.value_map}", which does not exist`);
    }
  }

  for (const t of new Set(targets)) {
    if (targets.filter((x) => x === t).length > 1) errors.push(`"${t}" is mapped more than once`);
  }

  // Warnings: legal, but usually a mistake worth a second look.
  if (!targets.includes("email")) {
    warnings.push("email is not mapped — without it new members cannot sign in");
  }
  const level = (mapping.fields ?? []).find((f) => f.target === "uniklife_journey");
  if (level && !level.value_map) {
    warnings.push(
      "member level has no value map — BOSS, UBM, MSGB, SIP and VKM are recognised as they are, " +
        "but any other word the partner uses for a level will fail the record until it is mapped",
    );
  }
  if (level?.default) {
    warnings.push(
      `member level has a default of "${level.default}" — a member whose level is missing ` +
        "will be written at that level rather than reported, which is how silent demotions happen",
    );
  }
  return { errors, warnings };
}

/**
 * What actually changes, after ownership is applied.
 *
 * `owners` decides per field who wins: 'remote' means the partner's value is
 * taken, 'local' means ours stands and theirs is ignored, 'both' means take it
 * but record the disagreement. Fields with no entry default to local — the
 * safe direction, because doing nothing is recoverable and overwriting is not.
 */
export function diffForUpdate(
  incoming: Record<string, string | null>,
  current: Record<string, unknown>,
  owners: Record<string, "local" | "remote" | "both">,
): {
  update: Record<string, string | null>;
  conflicts: { field: string; local: string | null; remote: string | null }[];
  ignored: string[];
} {
  const update: Record<string, string | null> = {};
  const conflicts: { field: string; local: string | null; remote: string | null }[] = [];
  const ignored: string[] = [];

  for (const [field, remoteVal] of Object.entries(incoming)) {
    const owner = owners[field] ?? "local";
    const localRaw = current[field];
    const localVal = localRaw == null ? null : String(localRaw);

    if (normalizeForCompare(field, remoteVal) === normalizeForCompare(field, localVal)) {
      continue; // genuinely identical — writing would only create an echo
    }

    if (owner === "local") {
      ignored.push(field);
      continue;
    }
    if (owner === "both") {
      conflicts.push({ field, local: localVal, remote: remoteVal });
    }
    update[field] = remoteVal;
  }

  return { update, conflicts, ignored };
}
