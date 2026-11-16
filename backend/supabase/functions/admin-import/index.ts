/* admin-import — bulk user import for staff.
 *
 *   POST { action: "start",  source_name, total_rows, dry_run, options } -> { jobId }
 *   POST { action: "chunk",  jobId, rows: [...] }                        -> { results, counts }
 *   POST { action: "finish", jobId, status? }                            -> { job }
 *
 * WHY IT IS CHUNKED FROM THE BROWSER
 *
 * A 10,000-row import means 10,000 calls to the auth admin API. At roughly 150ms
 * each that is nearly half an hour — far past any edge function's wall clock, so a
 * single "import everything" request cannot work no matter how it is written. The
 * options are a queue with a worker, or letting the caller drive the loop.
 *
 * The caller drives it, because it needs a progress bar anyway: an admin watching
 * 10,000 rows go past with no feedback cannot tell a slow import from a dead one.
 * Chunking also makes it resumable — every row is idempotent by email, so a tab that
 * closes at row 6,000 is recovered by re-running the same file.
 *
 * WHAT IT DOES NOT DO
 *
 * It sends nothing UNLESS the caller passes `send_welcome: true`. The default is
 * silence on purpose: ten thousand unsolicited emails from a domain with no
 * sending history is how a domain gets blocked, and it is far easier to run an
 * import again than to recover a burned sending reputation.
 *
 * With `send_welcome`, each newly created member is emailed their username, a
 * readable temporary password and the sign-in link, one at a time with a gap
 * (WELCOME_SEND_GAP_MS). The password survives exactly one sign-in, because
 * `must_set_password` puts them on the set-password screen immediately — the
 * flag is written BEFORE any mail goes out, so the email never promises
 * something that is not already true.
 *
 * Without `send_welcome` the old behaviour is unchanged: accounts are ready to
 * use, people sign in with the normal email OTP flow, and the password is
 * random and never returned, only because the accounts should not sit
 * password-less.
 */

import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import {
  applyMemberships,
  auditMembershipChanges,
  batchOf,
  ensureBatch,
  ensureTier,
  loadBatches,
  loadTiers,
  normCode,
  parseMonths,
  parseValidUntil,
  MAX_TIERS,
  snapshot,
  tierKeyOf,
  tierNameOk,
  tierOf,
  type MembershipRow,
} from "../_shared/membership.ts";

/** Rows per request. Kept small so one chunk stays well inside the wall clock. */
const MAX_ROWS_PER_CHUNK = 200;
/** Parallel auth-admin calls. Above this the auth API starts rate-limiting. */
const CREATE_CONCURRENCY = 4;

type Row = {
  row_number?: number;
  name?: string;
  email?: string;
  phone?: string;
  business_name?: string;
  business_type?: string;
  city?: string;
  district?: string;
  uniklife_journey?: string;
  /** One or more group/channel names, comma, semicolon or pipe separated. */
  groups?: string;
  /** Communities to join by name or slug, comma separated (migration 0262). */
  communities?: string;
  /** Cohort / batch number or code (migration 0276). */
  batch?: string;
  /** Membership tier name: Diamond, Gold, General, or any tier staff added. */
  membership_tier?: string;
  /** LMS access end date: DD/MM/YYYY, 31 Mar 2027 or 2027-03-31. */
  valid_until?: string;
  /** LMS access length, in months from today. Ignored when valid_until is given. */
  validity_months?: string;
} & Partial<Record<(typeof DETAIL_KEYS)[number], string>>;

/**
 * The optional columns of the richer template, written by
 * import_set_member_details (migration 0261) — profile first, then the member's
 * business page. Keep in step with IMPORT_FIELDS in frontend/src/lib/csv.ts.
 */
const DETAIL_KEYS = [
  "state",
  "country",
  "headline",
  "about",
  "website",
  "languages",
  "skills",
  "interests",
  "business_description",
  "business_address",
  "business_phone",
  "business_email",
  "business_website",
  "gstin",
  "msme",
  "exporter",
  "years_in_business",
] as const;

type Outcome = {
  row: number;
  email: string;
  status: "created" | "updated" | "skipped" | "failed";
  reason?: string;
  /** Set when the row named a district with no community behind it yet. */
  districtUnmatched?: boolean;
  /** Group/channel names on this row that matched nothing. */
  unmatchedGroups?: string[];
  /** Community names on this row that matched nothing. */
  unmatchedCommunities?: string[];
  /** Batch that this row will create (dry run) or created. */
  newBatch?: string;
  /** Membership that this row will create (dry run) or created — with no time limit until staff set one. */
  newTier?: string;
  /** The row's batch/membership produced an end date already in the past, so none was applied. */
  validitySkipped?: boolean;
  /** An explicit valid_until that is already in the past (applied — the sheet said so). */
  validityPast?: boolean;
};

const clean = (v: unknown) => String(v ?? "").trim();
const lower = (v: unknown) => clean(v).toLowerCase();

/* Deliberately permissive. This is a paste from a spreadsheet, not a signup form:
   the job is to catch "not an email at all" (a stray header, a phone number in the
   wrong column), not to adjudicate RFC 5322. Anything shaped like an address is
   passed to the auth API, which is the real authority on what it will accept. */
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

/**
 * Uniklife stages, lowest to highest. Mirrors src/lib/uniklife.ts and
 * uniklife_journey_rank() — an edge function cannot import from the app, so the
 * list is repeated here and the three copies point at each other.
 */
const JOURNEY_KEYS = ["boss", "ubm", "msgb", "sip", "vkm"];

/** Null for blank or unrecognised, so a stray cell never becomes a stage. */
function journeyOf(v: unknown): string | null {
  const k = lower(v);
  return JOURNEY_KEYS.includes(k) ? k : null;
}

/**
 * Split one spreadsheet cell into group/channel names.
 *
 * An admin filling a sheet writes "BOSS cohort, Vijayawada" in a single cell and
 * expects both. Comma, semicolon and pipe are all accepted because all three turn
 * up in exports; blanks are dropped so "A,,B" is two names, not three.
 */
function groupNamesOf(v: unknown): string[] {
  return String(v ?? "")
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * The same comparison `add_member_to_conversations_by_name` uses, so the dry run
 * cannot say a name matches when the real run would miss it: case-insensitive,
 * with runs of whitespace collapsed.
 */
const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Pause between welcome emails, in milliseconds.
 *
 * 1.2s is roughly 50/minute — slow enough that a new domain looks like a
 * product rather than a blast, and slow enough to stay inside provider rate
 * limits without special-casing them. Raise it for the first few large
 * imports; there is no hurry that is worth the domain's reputation.
 */
const WELCOME_SEND_GAP_MS = 1200;

/** import_join_communities' comparison (0262): normName, with an en dash read as a hyphen. */
const commKey = (s: string) => normName(s.replace(/\u2013/g, "-"));

/** A password nobody needs to know: sign-in is by email OTP. */
function randomPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A temporary password a human has to read off a screen and type.
 *
 * Deliberately not `randomPassword()`: that is 48 hex characters, which is
 * unreadable and unusable by someone typing it on a phone. This is short,
 * unambiguous and grouped.
 *
 * It does not need to resist offline attack, because it cannot survive first
 * use: `must_set_password` puts the member straight on the set-password screen
 * (migration 0229), so the window is one sign-in. What it does need is to
 * resist being guessed from another one in the same import — hence
 * `crypto.getRandomValues` rather than anything seeded per run.
 *
 * The alphabet omits O/0, I/l/1 and similar: a password that is read aloud or
 * copied by hand and fails is a support ticket, not security.
 */
const TEMP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
function temporaryPassword(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => TEMP_ALPHABET[b % TEMP_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

/**
 * Send one welcome-with-credentials email through comm-gateway.
 *
 * Server-to-server with the internal secret, because this runs with no member
 * session. Failure is swallowed on purpose — see the call site.
 */
async function sendWelcomeCredentials(input: {
  to: string;
  firstName: string;
  username: string;
  tempPassword: string;
}): Promise<boolean> {
  const secret = Deno.env.get("INTERNAL_FUNCTION_SECRET") ??
    Deno.env.get("SEND_NOTIFICATION_SECRET") ?? "";
  if (!secret) return false;
  try {
    const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/comm-gateway`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": secret,
        apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      },
      body: JSON.stringify({
        action: "send-event",
        event: "welcome_credentials",
        to: input.to,
        vars: {
          user_first_name: input.firstName,
          user_username: input.username,
          user_email: input.to,
          temp_password: input.tempPassword,
          login_url: "https://app.uniklife.com/login",
        },
      }),
    });
    const j = await res.json().catch(() => ({}));
    return res.ok && (j as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
}

/** Runs tasks with a fixed number in flight, preserving result order. */
async function pooled<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  // Importing users creates accounts and sets member levels, so it needs the same
  // level of trust as deleting them.
  const can =
    (await hasStaffPermission(user, "users.create")) ||
    (await hasStaffPermission(user, "users.delete")) ||
    (await hasStaffPermission(user, "admin.access"));
  if (!can) return json({ error: "Forbidden — admin.access required" }, 403);

  let body: {
    action?: string;
    jobId?: string;
    source_name?: string;
    total_rows?: number;
    dry_run?: boolean;
    status?: string;
    options?: Record<string, unknown>;
    rows?: Row[];
  /** Opt-in: email each newly created member their sign-in details. Off unless
      explicitly true — see the note at the send site about sending reputation. */
  send_welcome?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const sb = serviceClient();
  const action = body.action ?? "";

  /* ============================== start ================================== */
  /* ============================== names ==================================
     Every value the name-matched columns accept, straight from the live
     tables, so whoever fills the sheet copies real names instead of guessing.
     Staff-only like the rest of this function; read-only. */
  if (action === "names") {
    const [{ data: convs }, { data: comms }] = await Promise.all([
      sb.from("conversations")
        .select("kind, title, slug, programme, community_id")
        .is("archived_at", null)
        .neq("kind", "direct")
        .order("title"),
      sb.from("communities")
        .select("name, slug, district, verified")
        .is("deleted_at", null)
        .order("name"),
    ]);
    const [tiersList, batchList] = await Promise.all([loadTiers(sb), loadBatches(sb)]);
    return json({
      levels: JOURNEY_KEYS.map((k) => k.toUpperCase()),
      tiers: tiersList.filter((t) => t.active).map((t) => ({ name: t.name, months: t.validity_months })),
      batches: batchList.filter((b) => b.active).map((b) => ({ code: b.code, name: b.name ?? "", months: b.validity_months, starts_on: b.starts_on, ends_on: b.ends_on })),
      conversations: (convs ?? []).map((c) => {
        const r = c as { kind: string; title: string | null; slug: string | null; programme: string | null; community_id: string | null };
        return {
          kind: r.kind,
          name: r.title ?? "",
          slug: r.slug ?? "",
          note: r.programme
            ? `automatic for ${r.programme.toUpperCase()} members`
            : r.community_id
              ? "community chat — joined automatically with the community"
              : "",
        };
      }),
      communities: (comms ?? []).map((c) => {
        const r = c as { name: string; slug: string | null; district: string | null; verified: boolean | null };
        return { name: r.name, slug: r.slug ?? "", district: r.district ?? "", official: r.verified === true };
      }),
    });
  }

  if (action === "start") {
    /* Refuse up front rather than let every welcome email fail one by one:
       without the shared secret comm-gateway rejects the call, and a whole
       import would finish "successfully" with nobody emailed. */
    const wantsWelcome = body.dry_run !== true && body.options?.send_welcome === true;
    const mailSecret = Deno.env.get("INTERNAL_FUNCTION_SECRET") ??
      Deno.env.get("SEND_NOTIFICATION_SECRET") ?? "";
    if (wantsWelcome && !mailSecret) {
      return json({
        error:
          "Welcome emails are not set up on the server (INTERNAL_FUNCTION_SECRET is missing). " +
          "Untick “Send a welcome email”, or ask an admin to set the secret, then try again.",
      }, 400);
    }
    const { data, error } = await sb
      .from("user_import_jobs")
      .insert({
        actor_id: user.id,
        source_name: clean(body.source_name) || null,
        total_rows: Math.max(0, Math.round(Number(body.total_rows ?? 0))),
        dry_run: body.dry_run === true,
        options: body.options ?? {},
        status: "running",
      })
      .select("id")
      .single();
    if (error) return json({ error: "Could not start the import" }, 500);
    return json({ jobId: (data as { id: string }).id });
  }

  /* ============================== chunk ================================== */
  if (action === "chunk") {
    const jobId = clean(body.jobId);
    if (!jobId) return json({ error: "jobId is required" }, 400);

    const { data: job } = await sb
      .from("user_import_jobs")
      .select("id, dry_run, options")
      .eq("id", jobId)
      .maybeSingle();
    if (!job) return json({ error: "Unknown import job" }, 404);

    const dryRun = (job as { dry_run: boolean }).dry_run === true;
    const opts = ((job as { options: Record<string, unknown> }).options ?? {}) as {
      join_district?: boolean;
      /** Create a batch the sheet names that does not exist yet (default on). */
      create_batches?: boolean;
      /** Create a membership the sheet names that does not exist yet (default on). */
      create_tiers?: boolean;
      /** Work the LMS end date out from batch + membership when those change (default on). */
      recompute_validity?: boolean;
    };
    const joinDistrict = opts.join_district !== false;
    const createBatches = opts.create_batches !== false;
    const createTiers = opts.create_tiers !== false;
    const recomputeValidity = opts.recompute_validity !== false;
    const [tiers, batches] = await Promise.all([loadTiers(sb), loadBatches(sb)]);

    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) return json({ error: "No rows in this chunk" }, 400);
    if (rows.length > MAX_ROWS_PER_CHUNK) {
      return json({ error: `Too many rows in one chunk (max ${MAX_ROWS_PER_CHUNK})` }, 400);
    }

    /* ---- validate + de-duplicate within the chunk ----------------------- */
    const outcomes: Outcome[] = [];
    const journeyWrites: { id: string; level: string }[] = [];
    const detailWrites: Record<string, string>[] = [];
    const usable: {
      row: Row;
      index: number;
      email: string;
      /** Only an EXPLICIT level in the sheet; blank leaves a member's level alone. */
      level: string | null;
      tier: string | null;
      batchCode: string | null;
      validUntil: string | null;
      months: number | null;
    }[] = [];
    const seen = new Set<string>();
    /* Memberships this chunk's valid rows name that do not exist yet: key → name as written. */
    const pendingTiers = new Map<string, string>();

    rows.forEach((row, i) => {
      const rowNo = Number(row.row_number ?? i + 1);
      const email = lower(row.email);
      const name = clean(row.name);
      if (!email) {
        outcomes.push({ row: rowNo, email: "", status: "failed", reason: "email is missing" });
        return;
      }
      if (!EMAIL_RE.test(email)) {
        outcomes.push({ row: rowNo, email, status: "failed", reason: "not a valid email address" });
        return;
      }
      if (!name) {
        outcomes.push({ row: rowNo, email, status: "failed", reason: "name is missing" });
        return;
      }
      /* A misspelled member level fails the row here, before any account is
         touched — not later, and not only in the dry run.

         It used to be caught in the dry run alone. A real run fell through to
         `journeyOf(...) ?? "boss"` and coerced anything unrecognised to BOSS,
         the LOWEST level, silently: no error, no audit row, and afterwards no
         way to tell which members had been downgraded from what. A sheet
         written "MSCB" instead of "MSGB" would demote every one of those
         members, and the import would report complete success.

         Blank is still fine and still becomes BOSS — absence is not a mistake,
         a misspelling is. Rejecting here rather than after creation keeps the
         account untouched, so the sheet can be corrected and re-run; the
         import is idempotent by row. */
      const level = journeyOf(row.uniklife_journey);
      const rawLevel = clean(row.uniklife_journey);
      let tier: string | null = null;
      const rawTier = clean(row.membership_tier);
      if (rawTier) {
        tier = tierOf(rawTier, tiers);
        if (!tier) {
          if (!createTiers) {
            outcomes.push({
              row: rowNo, email, status: "failed",
              reason: `unknown membership "${rawTier}" (expected ${tiers.filter((t) => t.active).map((t) => t.name).join(", ")}) — or tick "Create memberships that do not exist yet"`,
            });
            return;
          }
          if (!tierNameOk(rawTier)) {
            outcomes.push({
              row: rowNo, email, status: "failed",
              reason: `"${rawTier.slice(0, 40)}" cannot be used as a membership name (2–40 characters: letters, digits, spaces)`,
            });
            return;
          }
          // A new membership: created once, with no time limit, before any account is touched.
          tier = tierKeyOf(rawTier);
          if (!pendingTiers.has(tier)) pendingTiers.set(tier, rawTier.replace(/\s+/g, " "));
        }
      }
      if (rawLevel && !level) {
        /* Old sheets put the plan in the "Member level" column, and a column headed
           "Membership" or "Tier" lands there too. When the cell is really a MEMBERSHIP
           name (Diamond, Gold, …) it is one — not a misspelled level. Anything that is
           neither still fails the row. */
        const asTier = tierOf(rawLevel, tiers);
        if (asTier) {
          if (!tier) tier = asTier;
        } else {
          outcomes.push({
            row: rowNo,
            email,
            status: "failed",
            reason: `unknown member level "${rawLevel}" (expected BOSS, UBM, MSGB, SIP or VKM)`,
          });
          return;
        }
      }

      const rawBatch = clean(row.batch);
      if (rawBatch.length > 40) {
        outcomes.push({ row: rowNo, email, status: "failed", reason: "batch is longer than 40 characters" });
        return;
      }
      if (rawBatch && !batchOf(rawBatch, batches) && !createBatches) {
        outcomes.push({
          row: rowNo, email, status: "failed",
          reason: `unknown batch "${rawBatch}" — create it first, or tick "Create batches that do not exist yet"`,
        });
        return;
      }
      const vu = parseValidUntil(row.valid_until);
      if (!vu.ok) {
        outcomes.push({ row: rowNo, email, status: "failed", reason: vu.error });
        return;
      }
      const vm = parseMonths(row.validity_months);
      if (!vm.ok) {
        outcomes.push({ row: rowNo, email, status: "failed", reason: vm.error });
        return;
      }
      // A duplicate inside one chunk would otherwise race itself: two concurrent
      // createUser calls for the same address, one of which fails confusingly.
      if (seen.has(email)) {
        outcomes.push({ row: rowNo, email, status: "skipped", reason: "duplicate email in this file" });
        return;
      }
      seen.add(email);
      usable.push({
        row, index: rowNo, email, level, tier,
        batchCode: rawBatch || null,
        validUntil: vu.value,
        months: vu.value ? null : vm.value, // an explicit date wins over "N months"
      });
    });

    /* ---- who already exists, in ONE query ------------------------------- */
    // The alternative is a lookup per row. At 10,000 rows that is 10,000 extra round
    // trips for information one `in` query answers.
    const existing = new Map<string, string>();
    if (usable.length) {
      const { data: found } = await sb
        .from("profiles")
        .select("id, email")
        .in("email", usable.map((u) => u.email));
      for (const p of found ?? []) {
        const e = lower((p as { email?: string }).email);
        if (e) existing.set(e, String((p as { id: string }).id));
      }
    }

    /* ---- dry run stops here -------------------------------------------- */
    if (dryRun) {
      // Which districts have a community behind them, so the preview can warn about
      // the ones that do not.
      const districts = [...new Set(usable.map((u) => lower(u.row.district)).filter(Boolean))];
      const matched = new Set<string>();
      if (districts.length && joinDistrict) {
        const { data: comms } = await sb
          .from("communities")
          .select("district")
          .eq("verified", true)
          .is("deleted_at", null)
          .not("district", "is", null);
        for (const c of comms ?? []) {
          const d = lower((c as { district?: string }).district);
          if (d && districts.includes(d)) matched.add(d);
        }
      }
      /* Which named groups and channels actually exist. Checked here rather than
         only at write time because a typo'd group name does not fail a row — the
         member simply never lands in the group, and that is discovered weeks
         later. One query for the whole chunk; conversations are few. */
      const anyGroups = usable.some((u) => groupNamesOf(u.row.groups).length > 0);
      const knownNames = new Set<string>();
      if (anyGroups) {
        const { data: convs } = await sb
          .from("conversations")
          .select("slug, title")
          .is("archived_at", null);
        for (const c of convs ?? []) {
          const s = (c as { slug?: string }).slug;
          const t = (c as { title?: string }).title;
          if (s) knownNames.add(normName(s));
          if (t) knownNames.add(normName(t));
        }
      }

      const anyComms = usable.some((u) => groupNamesOf(u.row.communities).length > 0);
      const knownComms = new Set<string>();
      if (anyComms) {
        const { data: cs } = await sb.from("communities").select("name, slug").is("deleted_at", null);
        for (const c of cs ?? []) {
          const n = (c as { name?: string }).name;
          const sl = (c as { slug?: string }).slug;
          if (n) knownComms.add(commKey(n));
          if (sl) knownComms.add(commKey(sl));
        }
      }

      for (const u of usable) {
        /* The member-level check that used to live here now runs for every
           row, dry run or not, before any account is created — see the guard
           in the validation loop above. A row with a bad level never reaches
           `usable`, so repeating the check here would be unreachable. */
        const d = lower(u.row.district);
        const missedGroups = groupNamesOf(u.row.groups).filter((n) => !knownNames.has(normName(n)));
        const newBatch = u.batchCode && !batchOf(u.batchCode, batches) ? u.batchCode : undefined;
        const newTier = u.tier && pendingTiers.has(u.tier) ? pendingTiers.get(u.tier) : undefined;
        outcomes.push({
          row: u.index,
          email: u.email,
          status: existing.has(u.email) ? "updated" : "created",
          newBatch,
          newTier,
          validityPast: !!u.validUntil && Date.parse(u.validUntil) < Date.now(),
          districtUnmatched: joinDistrict && !!d && !matched.has(d),
          unmatchedGroups: missedGroups.length ? missedGroups : undefined,
          unmatchedCommunities: (() => {
            const m = groupNamesOf(u.row.communities).filter((n) => !knownComms.has(commKey(n)));
            return m.length ? m : undefined;
          })(),
        });
      }
      return json({ results: outcomes, counts: tally(outcomes), dryRun: true });
    }

    /* ---- create the accounts that do not exist yet ---------------------- */
    /* Opt-in, and off unless the caller says otherwise.

       The default matters more than the feature: ten thousand unsolicited
       emails from a domain with no sending history is how a domain gets
       blocked, which is why this function sent nothing at all until now. An
       operator who wants the mail asks for it; nobody gets it by forgetting a
       flag. */
    const sendWelcome = body.send_welcome === true;

    /* Batches the sheet names that do not exist yet — created once each, before any
       account is touched, and only when the operator left "create missing batches" on
       (rows that need one fail in validation otherwise). */
    const batchIdByCode = new Map<string, string>();
    for (const u of usable) {
      if (!u.batchCode) continue;
      const key = normCode(u.batchCode);
      if (batchIdByCode.has(key)) continue;
      const known = batchOf(u.batchCode, batches);
      if (known) batchIdByCode.set(key, known.id);
      else {
        const id = await ensureBatch(sb, u.batchCode, user.id);
        if (id) batchIdByCode.set(key, id);
      }
    }
    /* Memberships the sheet names that do not exist yet — created once each, with no time limit,
       before any account is touched. If one cannot be created (unusable name, or the limit of
       ${MAX_TIERS} memberships is reached) the chunk stops here, so nothing is half-imported. */
    const createdTierByKey = new Map<string, string>();
    for (const [slug, written] of pendingTiers) {
      if (!usable.some((u) => u.tier === slug)) continue; // its only rows failed validation
      const made = await ensureTier(sb, written, user.id);
      if (!made) {
        return json(
          { error: `Could not create the membership "${written}" — a name must be 2–40 characters, and there can be at most ${MAX_TIERS} memberships. Nothing in this chunk was imported.` },
          400,
        );
      }
      for (const u of usable) if (u.tier === slug) u.tier = made.key;
      if (made.created) createdTierByKey.set(made.key, written);
    }
    const membershipRows: MembershipRow[] = [];
    const emailById = new Map<string, string>();
    const createdBatchCodes = new Set(
      usable.filter((u) => u.batchCode && !batchOf(u.batchCode, batches)).map((u) => u.batchCode as string),
    );

    const created = await pooled(usable, CREATE_CONCURRENCY, async (u) => {
      const known = existing.get(u.email);
      if (known) {
        return {
          u,
          userId: known,
          isNew: false as boolean,
          error: null as string | null,
          tempPassword: null as string | null,
        };
      }

      /* A password that can be emailed only when it is going to be emailed.
         When the operator did not ask for mail, the old unknowable random one
         is still the right answer: a readable credential nobody is ever told
         is strictly worse than an unreadable one. */
      const tempPassword = sendWelcome ? temporaryPassword() : null;

      const { data, error } = await sb.auth.admin.createUser({
        email: u.email,
        password: tempPassword ?? randomPassword(),
        // Confirmed on creation: these are accounts the platform owner is vouching
        // for, and an unconfirmed account cannot sign in with an OTP.
        email_confirm: true,
        // `created_by_admin` is what tells the signup gate this is not somebody
        // registering themselves — an import is staff adding members, and must
        // keep working while public signup is closed. See migration 0229.
        user_metadata: {
          name: clean(u.row.name),
          imported: true,
          created_by_admin: true,
        },
      });

      if (error) {
        // Two callers can reach here for the same address, and the file may contain
        // an address that exists in auth but has no profile row. Either way the
        // account exists, so find it and carry on rather than failing the row.
        if (/already|exists|registered|duplicate/i.test(error.message)) {
          const { data: again } = await sb
            .from("profiles")
            .select("id")
            .eq("email", u.email)
            .maybeSingle();
          if (again) {
            return {
              u,
              userId: String((again as { id: string }).id),
              isNew: false,
              error: null,
              tempPassword: null,
            };
          }
          return {
            u,
            userId: null,
            isNew: false,
            error: "email already registered to another account",
            tempPassword: null,
          };
        }
        return { u, userId: null, isNew: false, error: error.message, tempPassword: null };
      }
      const id = data?.user?.id ? String(data.user.id) : null;
      return {
        u,
        userId: id,
        isNew: true,
        error: id ? null : "account was not created",
        tempPassword: id ? tempPassword : null,
      };
    });

    /* ---- fill in profile, business, level and community ----------------- */
    for (const c of created) {
      if (!c.userId) {
        outcomes.push({
          row: c.u.index,
          email: c.u.email,
          status: "failed",
          reason: c.error ?? "could not create the account",
        });
        continue;
      }

      const { data: res, error } = await sb.rpc("p_import_user_row", {
        p_user_id: c.userId,
        p_name: clean(c.u.row.name),
        p_phone: clean(c.u.row.phone) || null,
        p_business_name: clean(c.u.row.business_name) || null,
        p_business_type: clean(c.u.row.business_type) || null,
        p_city: clean(c.u.row.city) || null,
        p_district: clean(c.u.row.district) || null,
        p_join_district: joinDistrict,
      });

      if (error) {
        outcomes.push({ row: c.u.index, email: c.u.email, status: "failed", reason: error.message });
        continue;
      }
      const r = (res ?? {}) as Record<string, unknown>;
      if (r.ok !== true) {
        outcomes.push({
          row: c.u.index,
          email: c.u.email,
          status: "failed",
          reason: String(r.error ?? "import failed"),
        });
        continue;
      }
      /* ---- named groups and channels ---------------------------------------
         Done after the profile exists, one call per row. The function matches by
         slug or title and returns the names it could not resolve instead of
         failing, because an unknown group is a typo in one cell and refusing to
         import the person over it would be the worse trade. The unmatched names
         are carried back to the dialog so the typo is visible, not swallowed.

         Deliberately NOT done for the programme column: writing
         `uniklife_journey` fires a trigger on `profiles` that joins the cohort
         group and announcements channel already (migration 0174). */
      let unmatchedGroups: string[] | undefined;
      const wanted = groupNamesOf(c.u.row.groups);
      if (wanted.length) {
        const { data: gRes, error: gErr } = await sb.rpc("add_member_to_conversations_by_name", {
          p_user: c.userId,
          p_names: wanted,
          p_source: "import",
        });
        if (gErr) {
          // The account is real and the membership is recoverable by re-running
          // the same sheet, so this never fails the row — but every name on it is
          // reported as unresolved, because none of them were joined.
          console.error("group add failed:", gErr.message);
          unmatchedGroups = wanted;
        } else {
          const miss = (gRes as { unmatched?: unknown } | null)?.unmatched;
          if (Array.isArray(miss) && miss.length) unmatchedGroups = miss.map((m) => String(m));
        }
      }

      /* ---- named communities (migration 0262) ----------------------------
         Same shape as groups: unknown names come back instead of failing the
         row. Joining a community also joins its chat group, by trigger. */
      let unmatchedCommunities: string[] | undefined;
      const wantedComms = groupNamesOf(c.u.row.communities);
      if (wantedComms.length) {
        const { data: cRes, error: cErr } = await sb.rpc("import_join_communities", {
          p_user: c.userId,
          p_names: wantedComms,
        });
        if (cErr) {
          console.error("community join failed:", cErr.message);
          unmatchedCommunities = wantedComms;
        } else {
          const miss = (cRes as { unmatched?: unknown } | null)?.unmatched;
          if (Array.isArray(miss) && miss.length) unmatchedCommunities = miss.map((m) => String(m));
        }
      }

      outcomes.push({
        row: c.u.index,
        email: c.u.email,
        status: c.isNew ? "created" : "updated",
        unmatchedCommunities,
        districtUnmatched: r.district_unmatched === true,
        unmatchedGroups,
      });
      /* Blank means BOSS; a misspelling never reaches here, because rows with
         an unrecognised level are rejected before any account is created.
         See the guard above the dry-run block. */
      /* ONLY an explicit level is written. This used to be `?? "boss"`, which — for a
         member who already existed — wrote BOSS over their level whenever the cell was
         blank: re-importing a sheet without a level column quietly demoted everyone it
         touched. A brand-new member needs no write at all: the column defaults to BOSS. */
      if (c.u.level) journeyWrites.push({ id: c.userId, level: c.u.level });

      const hasMembership = c.u.batchCode || c.u.tier || c.u.validUntil || c.u.months;
      if (hasMembership) {
        const mr: MembershipRow = { id: c.userId, source: "import" };
        if (c.u.batchCode) mr.batch_id = batchIdByCode.get(normCode(c.u.batchCode)) ?? null;
        if (c.u.tier) mr.tier = c.u.tier;
        if (c.u.validUntil) mr.valid_until = c.u.validUntil;
        else if (c.u.months) mr.months = c.u.months;
        membershipRows.push(mr);
        emailById.set(c.userId, c.u.email);
      }
      const d: Record<string, string> = { id: c.userId };
      for (const k of DETAIL_KEYS) {
        const v = clean(c.u.row[k]);
        if (v) d[k] = v.slice(0, 2000);
      }
      if (Object.keys(d).length > 1) detailWrites.push(d);
    }

    /* ---- Uniklife stage --------------------------------------------------
       Written here rather than through p_import_user_row, whose signature is
       fixed and shared.

       This used to be `upsert(..., { onConflict: "id" })` on `profiles`, on the
       belief that PostgREST merges only the columns present. It does not: it
       compiles to INSERT ... ON CONFLICT, and the INSERT is rejected for a
       missing `handle` (NOT NULL, no default) before the conflict clause is
       ever reached. The error was logged and swallowed, so every import
       reported success while leaving every member on the BOSS default,
       whatever the sheet said. See migration 0230.

       `import_set_member_levels` is a plain set-based UPDATE, so it touches
       only the journey columns and cannot trip over `handle`. One statement per
       chunk, whatever the chunk size.

       A blank cell is left alone on purpose: a sheet that omits the column must
       not un-enrol everyone it mentions.
    --------------------------------------------------------------------- */
    /* ---- first-sign-in password -----------------------------------------
       An imported member's account is created with a random password nobody
       has ever seen, so they arrive via OTP or Google and would otherwise
       never hold a credential of their own. Flagging them puts them on the
       set-password screen at first sign-in, exactly like a member added one at
       a time through "Add member". See migration 0229.

       Only accounts created by THIS chunk are flagged: an existing member
       re-imported from a corrected sheet already has a password, and must not
       be sent back to a set-password screen for it.

       An UPDATE, never an upsert — see the note on the level write below.
    --------------------------------------------------------------------- */
    const newIds = created.filter((c) => c.isNew && c.userId).map((c) => c.userId as string);
    if (newIds.length) {
      const { error: pErr } = await sb
        .from("profiles")
        .update({ must_set_password: true })
        .in("id", newIds);
      if (pErr) console.error("must_set_password write failed:", pErr.message);
    }

    let levelWriteError: string | null = null;
    if (journeyWrites.length) {
      const { error: jErr } = await sb.rpc("import_set_member_levels", {
        p_rows: journeyWrites,
      });
      if (jErr) {
        // The accounts themselves are real, so the import still stands — but a
        // silent failure here is exactly what produced a whole sheet of wrong
        // levels, so it goes on the job's error list and back to the browser.
        // Re-running the same sheet repairs the levels.
        levelWriteError = jErr.message;
        console.error("uniklife stage write failed:", jErr.message);
        await sb.from("user_import_errors").insert({
          job_id: jobId,
          row_number: null,
          email: null,
          reason: `member levels not applied to ${journeyWrites.length} row(s): ${jErr.message}`,
          raw: null,
        });
      }
    }

    /* ---- batch / membership / LMS validity (migrations 0276–0278) -------------
       After the accounts exist. Only the keys a row actually carries are written, so
       a sheet without a batch column leaves every member's batch alone; a blank cell
       never clears anything. One audit entry per member whose batch, tier or end date
       really changed, with before and after. */
    let membershipError: string | null = null;
    if (membershipRows.length) {
      const ids = membershipRows.map((m) => m.id);
      const before = await snapshot(sb, ids);
      const applied = await applyMemberships(sb, membershipRows, user.id, { recompute_on_change: recomputeValidity });
      if (applied.error || !applied.data) {
        membershipError = applied.error ?? "membership write failed";
        console.error("membership write failed:", membershipError);
        await sb.from("user_import_errors").insert({
          job_id: jobId, row_number: null, email: null,
          reason: `batch/membership not applied to ${membershipRows.length} row(s): ${membershipError}`,
          raw: null,
        });
      } else {
        const skippedEmails = new Set((applied.data.skipped_past_ids ?? []).map((id) => emailById.get(id)));
        for (const o of outcomes) {
          if (skippedEmails.has(o.email)) o.validitySkipped = true;
          if (o.status !== "failed") {
            const u = usable.find((x) => x.email === o.email);
            if (u?.batchCode && createdBatchCodes.has(u.batchCode)) o.newBatch = u.batchCode;
            if (u?.tier && createdTierByKey.has(u.tier)) o.newTier = createdTierByKey.get(u.tier);
            // An explicit end date that is already past is applied (the sheet said so) — and flagged.
            if (u?.validUntil && Date.parse(u.validUntil) < Date.now()) o.validityPast = true;
          }
        }
        const after = await snapshot(sb, ids);
        await auditMembershipChanges(sb, user.id, before, after, "Member membership updated (import)", null, { job_id: jobId });
      }
    }

    /* ---- profile + business-page details (migration 0261) ---------------
       The optional columns of the richer template. One set-based call per
       chunk; a blank cell never overwrites anything, so re-running a sheet
       cannot wipe what a member has since written themselves. A failure here
       leaves the accounts standing and is reported like a level failure. */
    if (detailWrites.length) {
      const { error: dErr } = await sb.rpc("import_set_member_details", { p_rows: detailWrites });
      if (dErr) {
        console.error("member details write failed:", dErr.message);
        await sb.from("user_import_errors").insert({
          job_id: jobId,
          row_number: null,
          email: null,
          reason: `profile/business details not applied to ${detailWrites.length} row(s): ${dErr.message}`,
          raw: null,
        });
      }
    }

    /* ---- the welcome email ----------------------------------------------
       AFTER the must_set_password write, never before. The email says the
       password is temporary and will have to be replaced at first sign-in;
       if the flag write failed and the mail had already gone, that sentence
       would be false and the emailed password would be permanent.

       THROTTLED, and slowly. A new sending domain has no reputation, and
       nothing destroys one faster than a burst: providers read ten thousand
       messages in an hour from an unknown domain as a compromised account.
       One at a time with a gap is the point, not a limitation — an import of
       ten thousand is meant to take hours of background sending.

       FAILURES ARE SWALLOWED, DELIBERATELY. The import already succeeded by
       the time this runs; the accounts exist and work. Failing the chunk
       because a mail provider was briefly down would roll a successful
       import back into a confusing partial one. Counted and reported
       instead, so an operator can see it and resend.
    --------------------------------------------------------------------- */
    let welcomeSent = 0;
    let welcomeFailed = 0;
    if (sendWelcome) {
      const recipients = created.filter((c) => c.isNew && c.userId && c.tempPassword);
      for (const c of recipients) {
        const name = clean(c.u.row.name);
        const ok = await sendWelcomeCredentials({
          to: c.u.email,
          firstName: name.split(/\s+/)[0] || "there",
          username: c.u.email,
          tempPassword: c.tempPassword as string,
        });
        if (ok) welcomeSent++;
        else welcomeFailed++;
        await new Promise((r) => setTimeout(r, WELCOME_SEND_GAP_MS));
      }
    }

    /* ---- record the failures, and only the failures --------------------- */
    const failed = outcomes.filter((o) => o.status === "failed");
    if (failed.length) {
      await sb.from("user_import_errors").insert(
        failed.map((f) => ({
          job_id: jobId,
          row_number: f.row,
          email: f.email || null,
          reason: f.reason ?? "unknown",
          raw: rows.find((r) => Number(r.row_number ?? -1) === f.row) ?? null,
        })),
      );
    }

    const counts = tally(outcomes);
    // Counters are bumped through an RPC-free read-then-write, which is safe here
    // because one browser drives one job strictly sequentially.
    const { data: cur } = await sb
      .from("user_import_jobs")
      .select("created_count, updated_count, skipped_count, failed_count")
      .eq("id", jobId)
      .maybeSingle();
    const c0 = (cur ?? {}) as Record<string, number>;
    await sb
      .from("user_import_jobs")
      .update({
        created_count: Number(c0.created_count ?? 0) + counts.created,
        updated_count: Number(c0.updated_count ?? 0) + counts.updated,
        skipped_count: Number(c0.skipped_count ?? 0) + counts.skipped,
        failed_count: Number(c0.failed_count ?? 0) + counts.failed,
      })
      .eq("id", jobId);

    return json({ results: outcomes, counts, levelWriteError, membershipError, welcomeSent, welcomeFailed });
  }

  /* ============================== finish ================================= */
  if (action === "finish") {
    const jobId = clean(body.jobId);
    if (!jobId) return json({ error: "jobId is required" }, 400);
    const status = ["done", "cancelled", "failed"].includes(clean(body.status))
      ? clean(body.status)
      : "done";

    const { data } = await sb
      .from("user_import_jobs")
      .update({ status, finished_at: new Date().toISOString() })
      .eq("id", jobId)
      .select("*")
      .maybeSingle();

    const j = (data ?? {}) as Record<string, unknown>;
    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action: `User import ${status}`,
      subject_type: "user_import",
      subject_id: jobId,
      meta: {
        source: j.source_name ?? null,
        dry_run: j.dry_run ?? false,
        created: j.created_count ?? 0,
        updated: j.updated_count ?? 0,
        skipped: j.skipped_count ?? 0,
        failed: j.failed_count ?? 0,
      },
    });

    return json({ job: data ?? null });
  }

  return json({ error: `Unknown action "${action}"` }, 400);
});

function tally(outcomes: Outcome[]) {
  // The distinct bad names, not one per row: 400 rows with the same "BOSS Chort"
  // is one typo to fix. Capped so a wrecked column cannot bloat the response.
  const names = new Set<string>();
  for (const o of outcomes) for (const n of o.unmatchedGroups ?? []) names.add(n);
  const commNames = new Set<string>();
  for (const o of outcomes) for (const n of o.unmatchedCommunities ?? []) commNames.add(n);
  return {
    created: outcomes.filter((o) => o.status === "created").length,
    updated: outcomes.filter((o) => o.status === "updated").length,
    skipped: outcomes.filter((o) => o.status === "skipped").length,
    failed: outcomes.filter((o) => o.status === "failed").length,
    districtUnmatched: outcomes.filter((o) => o.districtUnmatched).length,
    groupsUnmatched: outcomes.filter((o) => (o.unmatchedGroups ?? []).length > 0).length,
    unmatchedGroupNames: [...names].slice(0, 25),
    communitiesUnmatched: outcomes.filter((o) => (o.unmatchedCommunities ?? []).length > 0).length,
    unmatchedCommunityNames: [...commNames].slice(0, 25),
    // Batches the sheet introduced (distinct names, capped), and rows whose computed
    // LMS end date was already past (so none was applied) / whose explicit date is past.
    newBatchNames: [...new Set(outcomes.map((o) => o.newBatch).filter(Boolean) as string[])].slice(0, 25),
    newTierNames: [...new Set(outcomes.map((o) => o.newTier).filter(Boolean) as string[])].slice(0, 25),
    validitySkipped: outcomes.filter((o) => o.validitySkipped).length,
    validityPast: outcomes.filter((o) => o.validityPast).length,
  };
}
