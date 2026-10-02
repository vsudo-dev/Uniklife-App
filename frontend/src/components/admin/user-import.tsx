"use client";

/**
 * Bulk user import.
 *
 * The previous "Import" button parsed a paste with `split(",")`, pushed the rows into
 * React state, and wrote nothing anywhere — it told you it had imported users and it
 * had not. This does the real thing: creates the account, fills in the profile,
 * publishes a business page, sets the member level, and tags the user into their district's
 * community.
 *
 * Shaped around the fact that the file has 10,000 rows in it:
 *
 *   Map, don't demand.  Nobody's spreadsheet uses our column names. The header is
 *                       matched against aliases ("Mobile No.", "Dist", "Nature of
 *                       Business") and anything unmatched is mapped by hand, once,
 *                       before the run — not fixed by editing 10,000 rows.
 *
 *   Dry run first.      A dry run validates every row and reports what WOULD happen
 *                       without writing anything. At this size the difference between
 *                       finding a bad column before or after is hours of cleanup.
 *
 *   Chunked, resumable. Rows go up 100 at a time so there is real progress to watch
 *                       and a failure costs one chunk, not the import. Every row is
 *                       idempotent by email, so re-running the same file after a
 *                       closed tab continues rather than duplicating.
 *
 *   Preview, not table. Ten thousand rows are never rendered — only the first 8, plus
 *                       counts. Rendering the rest would freeze the tab for no gain.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Mail,
  MapPin,
  Upload,
  Users,
  X,
} from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { IMPORT_FIELDS, guessMapping, parseCsv, sniffColumns, toCsv, type ImportFieldKey } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { parseJourney } from "@/lib/uniklife";
import { cleanImportRows } from "@/lib/import-clean";

/* The tally key for rows whose level cell is empty. A sentinel rather than ""
   so it reads as itself in the chip, and so it can never collide with a real
   level or with the "?" prefix an unrecognised value carries. */
const BLANK_LEVEL_KEY = "(blank: BOSS if new, unchanged if existing)";
const MEMBERSHIP_KEY = "(membership name)";
/* The memberships Uniklife ships with; the dialog adds whatever staff have created. */
const DEFAULT_TIER_NAMES = ["general", "gold", "diamond"];

/** Rows per request. The server caps this at 200; 100 keeps each round trip short. */
const CHUNK = 100;
/**
 * Rows per request when welcome emails are on. The server sends them one at a
 * time 1.2s apart INSIDE the chunk request, so 100 rows would be two minutes of
 * sending in one edge-function call — past its wall clock. 20 rows is ~25s.
 */
const CHUNK_WITH_WELCOME = 20;

const CORE_FIELDS = IMPORT_FIELDS.filter((f) => !("detail" in f));
const DETAIL_FIELDS = IMPORT_FIELDS.filter((f) => "detail" in f);

type Outcome = {
  row: number;
  email: string;
  status: "created" | "updated" | "skipped" | "failed";
  reason?: string;
  districtUnmatched?: boolean;
  unmatchedGroups?: string[];
};

type Counts = {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  districtUnmatched: number;
  /** Rows that named a group or channel nothing matched. */
  groupsUnmatched: number;
  /** The distinct names that matched nothing, so the typo is visible. */
  unmatchedGroupNames?: string[];
  /** Rows that named a community nothing matched, and the names. */
  communitiesUnmatched: number;
  unmatchedCommunityNames?: string[];
  /** Batches the sheet introduced (would be / were created). */
  newBatchNames?: string[];
  /** Memberships the sheet introduced (would be / were created, with no time limit). */
  newTierNames?: string[];
  /** Rows whose batch / membership gave an LMS end date already in the past — none applied. */
  validitySkipped?: number;
  /** Rows whose explicit LMS end date is already in the past (applied — the sheet said so). */
  validityPast?: number;
};

const ZERO: Counts = {
  created: 0,
  updated: 0,
  skipped: 0,
  failed: 0,
  districtUnmatched: 0,
  groupsUnmatched: 0,
  communitiesUnmatched: 0,
};

/* The template carries every column the import understands, in the order the
   dialog maps them, so a sheet built from it maps with no manual step. Only
   name and email are required; every other column can be deleted or left
   blank, and a blank cell never overwrites existing data. */
const TEMPLATE_HEADER: string[] = IMPORT_FIELDS.map((f) => f.key);

// The sample rows show the accepted forms without a separate note: two levels
// and one blank (blank becomes BOSS), several groups in one cell, lists split
// by commas, yes/no flags, and a row that fills in only the basics.
const SAMPLE: Record<string, string>[] = [
  {
    name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210",
    business_name: "Kumar Traders", business_type: "Wholesale", city: "Kochi", district: "Ernakulam",
    uniklife_journey: "VKM", groups: "Vijayawada", communities: "Hyderabad Hub",
    batch: "Batch 12", membership_tier: "Diamond", valid_until: "31/03/2027",
    state: "Kerala", country: "India", headline: "Founder, Kumar Traders",
    about: "Spice wholesaler for 15 years, supplying 200+ retailers across Kerala.",
    website: "https://linkedin.com/in/ravikumar", languages: "Malayalam, English, Hindi",
    skills: "Sourcing, Distribution", interests: "Exports, Franchising",
    business_description: "Wholesale spices and dry fruits.", business_address: "12 MG Road, Kochi 682011",
    business_phone: "04841234567", business_email: "sales@kumartraders.in",
    business_website: "https://kumartraders.in", gstin: "32ABCDE1234F1Z5", msme: "yes", exporter: "no",
    years_in_business: "15",
  },
  {
    name: "Asha Nair", email: "asha@example.com", phone: "9876543211",
    business_type: "Retail", city: "Kollam", district: "Kollam", uniklife_journey: "BOSS", groups: "Vijayawada",
    batch: "Batch 12", membership_tier: "Gold", validity_months: "6",
    state: "Kerala", headline: "Boutique owner", languages: "Malayalam, English", msme: "yes",
  },
  {
    name: "Deepak Menon", email: "deepak@example.com", phone: "9876543212",
    business_name: "Menon Exports, Ltd", business_type: "Export", city: "Kozhikode", district: "Kozhikode",
    exporter: "yes", years_in_business: "8",
  },
];
const TEMPLATE_ROWS = SAMPLE.map((r) => TEMPLATE_HEADER.map((k) => r[k] ?? ""));

function download(name: string, body: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([body], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function UserImportModal({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  /** Called once after a real (non-dry) run so the caller can refresh its list. */
  onDone: () => void;
}) {
  const [header, setHeader] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<ImportFieldKey, number>>(
    {} as Record<ImportFieldKey, number>,
  );
  const [sourceName, setSourceName] = useState("");
  const [pasted, setPasted] = useState("");

  const [joinDistrict, setJoinDistrict] = useState(true);
  // Batches the sheet names that do not exist yet are created (on by default; the dry run lists them).
  const [createBatches, setCreateBatches] = useState(true);
  const [createTiers, setCreateTiers] = useState(true);
  // Work each member's LMS end date out from their batch / membership when those change.
  const [recomputeValidity, setRecomputeValidity] = useState(true);
  const [tierNames, setTierNames] = useState<string[]>(DEFAULT_TIER_NAMES);
  // Off by default, on purpose: see the note on the checkbox.
  const [sendWelcome, setSendWelcome] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  // On by default: fixes email typos, phone formats and name casing before
  // anything is sent. Every change is counted and downloadable.
  const [autoClean, setAutoClean] = useState(true);
  const [welcomeCounts, setWelcomeCounts] = useState({ sent: 0, failed: 0 });

  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [counts, setCounts] = useState<Counts>(ZERO);
  const [failures, setFailures] = useState<Outcome[]>([]);
  const [lastWasDry, setLastWasDry] = useState(false);
  const [finished, setFinished] = useState(false);
  const cancelRef = useRef(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // The membership names staff have set up, so a column of them is recognised as membership.
  useEffect(() => {
    if (!open) return;
    void (async () => {
      const { supabase } = await import("@/lib/supabase/client");
      const { data } = (await supabase?.from("membership_tiers").select("key, name")) ?? { data: null };
      if (data?.length) {
        setTierNames([...new Set(data.flatMap((t) => [String(t.key).toLowerCase(), String(t.name).toLowerCase()]))]);
      }
    })();
  }, [open]);

  const reset = useCallback(() => {
    setHeader([]);
    setRows([]);
    setMapping({} as Record<ImportFieldKey, number>);
    setSourceName("");
    setPasted("");
    setRunning(false);
    setDone(0);
    setCounts(ZERO);
    setFailures([]);
    setFinished(false);
    setSendWelcome(false);
    setWelcomeCounts({ sent: 0, failed: 0 });
    cancelRef.current = false;
  }, []);

  function load(text: string, name: string) {
    const table = parseCsv(text);
    if (!table.header.length || !table.rows.length) {
      toast("No rows found — is the first line a header?", "danger");
      return;
    }
    loadTable(table, name);
  }

  /** Everything after parsing, shared by the CSV and Excel paths. */
  function loadTable(table: { header: string[]; rows: string[][] }, name: string) {
    setHeader(table.header);
    setRows(table.rows);
    setMapping(sniffColumns(table.header, table.rows, guessMapping(table.header), tierNames));
    setSourceName(name);
    setCounts(ZERO);
    setFailures([]);
    setDone(0);
    setFinished(false);
  }

  /**
   * Read an .xlsx/.xls workbook's first sheet into the same shape `parseCsv`
   * produces, so everything downstream — mapping, de-duplication, chunking —
   * stays unaware of where the rows came from.
   *
   * The parser is imported only when an Excel file is actually chosen. Most
   * imports are CSV, and there is no reason to put a spreadsheet parser in the
   * bundle of everyone who opens the admin.
   *
   * Every cell is stringified because the rest of the pipeline works in text: a
   * phone number Excel has helpfully stored as the number 919876543210 must not
   * reach the server as `9.19876543e+11`, and a date cell must not arrive as a
   * Date object. Dates are taken as their ISO day, which is what a "joined on"
   * column means.
   */
  async function loadWorkbook(file: File) {
    // The `/browser` entry point specifically: the package exports no bare root,
    // and the default `/node` build reaches for `fs`.
    const readXlsx = (await import("read-excel-file/browser")).default;
    // v9 always answers `[{ sheet, data }]`, one entry per sheet, whatever the
    // `sheet` option says — so the rows have to be unwrapped rather than asked
    // for. Tolerant of a bare grid too, in case a future version returns one.
    const raw = (await readXlsx(file)) as unknown;
    const first = (raw as unknown[])[0];
    const grid = (Array.isArray(first)
      ? raw
      : ((first as { data?: unknown[][] })?.data ?? [])) as unknown[][];
    const cell = (v: unknown) =>
      v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();

    const rowsOut = grid.map((r) => r.map(cell));
    // Excel keeps trailing blank rows and columns from any stray formatting.
    const body = rowsOut.filter((r) => r.some((c) => c !== ""));
    if (!body.length) return null;

    const header = body[0];
    const width = header.length;
    // Padded to the header's width: Excel omits trailing empty cells, and the
    // column mapping indexes into each row by position.
    return {
      header,
      rows: body.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")),
    };
  }

  async function onFile(file: File | null | undefined) {
    if (!file) return;
    // A 10,000-row CSV is around 1MB; reading it whole is fine. The guard is for
    // someone dragging in the wrong file entirely.
    if (file.size > 25 * 1024 * 1024) {
      toast("That file is over 25MB — split it before importing", "danger");
      return;
    }

    if (/\.xlsx?$/i.test(file.name)) {
      try {
        const table = await loadWorkbook(file);
        if (!table || !table.header.length || !table.rows.length) {
          toast("No rows found in that workbook's first sheet", "danger");
          return;
        }
        loadTable(table, file.name);
      } catch {
        // Usually a genuine .xls (the old binary format) renamed to .xlsx, which
        // this parser cannot read. Saying so beats "something went wrong".
        toast("Could not read that workbook — re-save it as .xlsx or CSV", "danger");
      }
      return;
    }

    load(await file.text(), file.name);
  }

  /**
   * Rows worth sending, and the duplicates among them.
   *
   * Duplicate emails are dropped HERE rather than on the server, because only the
   * browser can see the whole file. The server processes one chunk at a time, so the
   * same address in rows 50 and 150 arrives in two separate requests and the second
   * looks like an ordinary pre-existing user — it would quietly overwrite the first
   * row's data. In a 10,000-row export duplicate addresses are close to certain.
   *
   * The FIRST occurrence wins, so the count also tells the admin how many rows their
   * sheet is going to lose before they run it.
   */
  /* The rows as they will actually be sent: cleaned when the option is on.
     Everything below — de-duplication, counts, preview, the import itself —
     reads `data`, so the dry run and the real run see the same values. */
  const cleaned = useMemo(() => {
    if (!autoClean) return { rows, changes: [], suspectPhones: 0 };
    return cleanImportRows(rows, {
      name: mapping.name,
      email: mapping.email,
      phone: mapping.phone,
      business_phone: mapping.business_phone,
      business_email: mapping.business_email,
    });
  }, [rows, mapping, autoClean]);
  const data = cleaned.rows;

  const validity = useMemo(() => {
    const iName = mapping.name ?? -1;
    const iEmail = mapping.email ?? -1;
    if (iName < 0 || iEmail < 0) {
      return { ok: 0, bad: data.length, dupes: 0, missingCols: true, keep: [] as number[] };
    }
    const seen = new Set<string>();
    const keep: number[] = [];
    let bad = 0;
    let dupes = 0;
    data.forEach((r, i) => {
      const email = (r[iEmail] ?? "").trim().toLowerCase();
      const name = (r[iName] ?? "").trim();
      if (!name || !email.includes("@")) {
        bad++;
        // Still sent, so the server reports the reason and it lands in the failure
        // CSV. Dropping bad rows silently would leave the admin with a file that
        // "imported fine" and 300 people missing.
        keep.push(i);
        return;
      }
      if (seen.has(email)) {
        dupes++;
        return;
      }
      seen.add(email);
      keep.push(i);
    });
    return { ok: keep.length - bad, bad, dupes, missingCols: false, keep };
  }, [data, mapping]);

  const districts = useMemo(() => {
    const i = mapping.district ?? -1;
    if (i < 0) return [];
    const set = new Set<string>();
    for (const r of data) {
      const d = (r[i] ?? "").trim();
      if (d) set.add(d);
    }
    return [...set].sort();
  }, [data, mapping]);

  /* What levels this sheet will produce. A blank cell is counted separately
     from a recognised level and from a misspelling, because the three need
     different reactions: blank is fine (it becomes BOSS), a level is fine, and
     an unknown value will fail its row in the dry run. */
  const levelTally = useMemo(() => {
    const i = mapping.uniklife_journey ?? -1;
    const t: Record<string, number> = {};
    for (const r of data) {
      const raw = i < 0 ? "" : (r[i] ?? "").trim();
      const parsed = parseJourney(raw);
      const isTier = !parsed && !!raw && tierNames.includes(raw.toLowerCase());
      const key = !raw ? BLANK_LEVEL_KEY : parsed ? parsed.toUpperCase() : isTier ? MEMBERSHIP_KEY : "?" + raw;
      t[key] = (t[key] ?? 0) + 1;
    }
    return t;
  }, [data, mapping, tierNames]);

  function rowToPayload(r: string[], rowNumber: number) {
    const at = (k: ImportFieldKey) => {
      const i = mapping[k] ?? -1;
      return i >= 0 ? (r[i] ?? "").trim() : "";
    };
    const out: Record<string, string | number> = { row_number: rowNumber };
    for (const f of IMPORT_FIELDS) out[f.key] = at(f.key);
    return out as Record<ImportFieldKey, string> & { row_number: number };
  }

  async function run(dryRun: boolean) {
    if (!rows.length) return;
    if (validity.missingCols) {
      toast("Map the Name and Email columns first", "danger");
      return;
    }

    const { supabase } = await import("@/lib/supabase/client");
    if (!supabase) {
      toast("Service unavailable", "danger");
      return;
    }

    setRunning(true);
    setLastWasDry(dryRun);
    setDone(0);
    setCounts(ZERO);
    setFailures([]);
    setFinished(false);
    setWelcomeCounts({ sent: 0, failed: 0 });
    cancelRef.current = false;
    const welcome = sendWelcome && !dryRun;
    const chunk = welcome ? CHUNK_WITH_WELCOME : CHUNK;
    const mail = { sent: 0, failed: 0 };

    const call = async (body: Record<string, unknown>) => {
      const { data, error } = await supabase.functions.invoke("admin-import", { body });
      if (error) {
        // The function's own error body is more useful than "non-2xx status code".
        let detail = error.message;
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.text === "function") {
          try {
            const parsed = JSON.parse(await ctx.text()) as { error?: string };
            if (parsed?.error) detail = parsed.error;
          } catch {
            /* keep the original */
          }
        }
        throw new Error(detail);
      }
      return data as Record<string, unknown>;
    };

    let jobId = "";
    const allFailures: Outcome[] = [];
    const badGroupNames = new Set<string>();
    const badCommNames = new Set<string>();
    const newBatchSet = new Set<string>();
    const newTierSet = new Set<string>();
    const total = { ...ZERO };

    try {
      const started = await call({
        action: "start",
        source_name: sourceName || "pasted rows",
        total_rows: rows.length,
        dry_run: dryRun,
        options: {
          join_district: joinDistrict,
          send_welcome: welcome,
          create_batches: createBatches,
          create_tiers: createTiers,
          recompute_validity: recomputeValidity,
        },
      });
      jobId = String(started.jobId ?? "");
      if (!jobId) throw new Error("The import job could not be started");

      // Only the de-duplicated rows go up, but each keeps its ORIGINAL row number so
      // the failure report points at the right line of the admin's file.
      const send = validity.keep.map((i) => rowToPayload(data[i], i + 1));
      total.skipped += validity.dupes;
      setCounts({ ...total });

      for (let i = 0; i < send.length; i += chunk) {
        if (cancelRef.current) break;
        const slice = send.slice(i, i + chunk);
        const res = await call({ action: "chunk", jobId, rows: slice, send_welcome: welcome });
        mail.sent += Number(res.welcomeSent ?? 0);
        mail.failed += Number(res.welcomeFailed ?? 0);
        setWelcomeCounts({ ...mail });
        const c = (res.counts ?? {}) as Counts;
        total.created += c.created ?? 0;
        total.updated += c.updated ?? 0;
        total.skipped += c.skipped ?? 0;
        total.failed += c.failed ?? 0;
        total.districtUnmatched += c.districtUnmatched ?? 0;
        total.groupsUnmatched += c.groupsUnmatched ?? 0;
        // The names, not one entry per row: the same typo on 400 rows is one
        // thing to fix, and it is the name the admin needs to see.
        for (const n of c.unmatchedGroupNames ?? []) badGroupNames.add(n);
        total.unmatchedGroupNames = [...badGroupNames];
        total.communitiesUnmatched += c.communitiesUnmatched ?? 0;
        for (const n of c.unmatchedCommunityNames ?? []) badCommNames.add(n);
        total.unmatchedCommunityNames = [...badCommNames];
        for (const n of c.newBatchNames ?? []) newBatchSet.add(n);
        total.newBatchNames = [...newBatchSet];
        for (const n of c.newTierNames ?? []) newTierSet.add(n);
        total.newTierNames = [...newTierSet];
        total.validitySkipped = (total.validitySkipped ?? 0) + (c.validitySkipped ?? 0);
        total.validityPast = (total.validityPast ?? 0) + (c.validityPast ?? 0);
        const results = (res.results ?? []) as Outcome[];
        for (const o of results) if (o.status === "failed") allFailures.push(o);

        setCounts({ ...total });
        // Cap what is kept in state: a pathological file could fail every row, and
        // holding 10,000 objects to render 20 of them is pointless.
        setFailures(allFailures.slice(0, 500));
        setDone(Math.min(i + chunk, send.length));
      }

      await call({ action: "finish", jobId, status: cancelRef.current ? "cancelled" : "done" });
      setFinished(true);

      if (cancelRef.current) {
        toast(`Stopped after ${total.created + total.updated} of ${rows.length}`, "info");
      } else if (dryRun) {
        toast(
          total.failed > 0
            ? `Dry run: ${total.failed} row${total.failed === 1 ? "" : "s"} would fail`
            : total.groupsUnmatched > 0
              ? `Dry run: ${total.groupsUnmatched} row${total.groupsUnmatched === 1 ? "" : "s"} name a group that does not exist`
              : `Dry run clean — ${total.created} new, ${total.updated} existing`,
          total.failed > 0 ? "danger" : total.groupsUnmatched > 0 ? "info" : "success",
        );
      } else {
        toast(
          `Imported ${total.created} new and updated ${total.updated}` +
            (welcome ? ` · ${mail.sent} welcome email${mail.sent === 1 ? "" : "s"} sent` : ""),
          mail.failed ? "info" : "success",
        );
        onDone();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Import failed";
      toast(msg, "danger");
      if (jobId) {
        try {
          await call({ action: "finish", jobId, status: "failed" });
        } catch {
          /* the job row stays 'running'; the counters are still correct */
        }
      }
    } finally {
      setRunning(false);
    }
  }

  /* Every accepted level, district, community, group and channel name, live
     from the server, as one CSV — so the sheet is filled with names that
     actually match instead of guesses. */
  async function downloadNames() {
    const { supabase } = await import("@/lib/supabase/client");
    if (!supabase) return toast("Service unavailable", "danger");
    const { data, error } = await supabase.functions.invoke("admin-import", { body: { action: "names" } });
    if (error || !data) return toast("Could not load the names list", "danger");
    const d = data as {
      levels: string[];
      conversations: { kind: string; name: string; slug: string; note: string }[];
      communities: { name: string; slug: string; district: string; official: boolean }[];
    };
    const out: string[][] = [];
    for (const l of d.levels) out.push(["uniklife_journey", l, "", "Member level"]);
    for (const c of d.communities) {
      if (c.official && c.district) out.push(["district", c.district, c.slug, "Official district community"]);
    }
    for (const c of d.communities) {
      out.push(["communities", c.name, c.slug, c.official ? "Official district community" : "Community"]);
    }
    for (const g of d.conversations) {
      out.push(["groups", g.name, g.slug, [g.kind === "channel" ? "Channel" : "Group", g.note].filter(Boolean).join(" — ")]);
    }
    download("uniklife-import-valid-names.csv", toCsv(["column", "name", "slug", "notes"], out));
  }

  function downloadCleanups() {
    download(
      `import-cleanups-${cleaned.changes.length}.csv`,
      toCsv(["row", "column", "before", "after"], cleaned.changes.map((c) => [c.row, c.field, c.from, c.to])),
    );
  }

  function downloadFailures() {
    download(
      `import-failures-${failures.length}.csv`,
      toCsv(["row", "email", "reason"], failures.map((f) => [f.row, f.email, f.reason ?? ""])),
    );
  }

  const sendCount = validity.keep.length;
  const pct = sendCount ? Math.round((done / sendCount) * 100) : 0;
  const hasFile = rows.length > 0;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (running) return;
        reset();
        onClose();
      }}
      title="Import users"
      sub="Creates the account, profile, business page, member level, district community and group memberships for every row."
    >
      <div className="space-y-4">
        {/* ---------------------------- pick a file --------------------------- */}
        {!hasFile && (
          <>
            <div className="rounded-xl border border-dashed border-line bg-card-2/40 p-6 text-center">
              <FileSpreadsheet className="mx-auto size-7 text-ink-3" />
              <p className="mt-2 text-[13px] font-semibold">Choose a CSV or Excel file</p>
              <p className="mt-0.5 text-[11px] text-ink-3">
                .xlsx, or CSV separated by comma, semicolon or tab. Column names are
                matched automatically.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className={btn("primary", "sm")}>
                  <Upload className="size-3.5" /> Choose file
                </button>
                <button
                  type="button"
                  onClick={() => download("uniklife-import-template.csv", toCsv(TEMPLATE_HEADER, TEMPLATE_ROWS))}
                  className={btn("soft", "sm")}
                >
                  <Download className="size-3.5" /> Template (opens in Excel)
                </button>
                <button type="button" onClick={() => void downloadNames()} className={btn("soft", "sm")}>
                  <Download className="size-3.5" /> Valid names
                </button>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                Or paste rows
              </p>
              <textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder={"name,email,phone,business_name,business_type,city,district,level\nRavi Kumar,ravi@example.com,9876543210,Kumar Traders,Wholesale,Kochi,Ernakulam,ubm"}
                className="min-h-24 w-full resize-y rounded-xl border border-line bg-card p-3 font-mono text-[11px] outline-none placeholder:text-ink-3 focus:border-brand/40"
              />
              <button
                type="button"
                disabled={!pasted.trim()}
                onClick={() => load(pasted, "pasted rows")}
                className={btn("soft", "sm", "mt-2 disabled:opacity-40")}
              >
                Read pasted rows
              </button>
            </div>
          </>
        )}

        {/* ------------------------- map and preview -------------------------- */}
        {hasFile && (
          <>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-card-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{sourceName}</p>
                <p className="text-[11px] text-ink-3">
                  {rows.length.toLocaleString("en-IN")} rows · {header.length} columns
                </p>
              </div>
              {!running && (
                <button type="button" onClick={reset} className={btn("soft", "sm")} aria-label="Choose a different file">
                  <X className="size-3.5" /> Change
                </button>
              )}
            </div>

            {/* Mapping. Shown always, not hidden behind "advanced": a wrong guess here
                is what silently imports 10,000 districts into the city field. */}
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">Columns</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CORE_FIELDS.map((f) => {
                  const value = mapping[f.key] ?? -1;
                  const missing = f.required && value < 0;
                  return (
                    <label key={f.key} className="flex items-center gap-2">
                      <span className={cn("w-28 shrink-0 text-[12px]", missing ? "font-bold text-danger" : "text-ink-2")}>
                        {f.label}
                        {f.required && " *"}
                      </span>
                      <select
                        value={value}
                        disabled={running}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, [f.key]: Number(e.target.value) }))
                        }
                        className={cn(
                          "input min-w-0 flex-1 py-1.5 text-[12px]",
                          missing && "border-danger/50",
                        )}
                      >
                        <option value={-1}>— not in file —</option>
                        {header.map((h, i) => (
                          <option key={`${h}-${i}`} value={i}>
                            {h || `Column ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Optional details. Collapsed by default so the core mapping stays
                readable, but it opens itself when the sheet carries any of them
                and says how many were found, so nothing maps silently. */}
            {(() => {
              const found = DETAIL_FIELDS.filter((f) => (mapping[f.key] ?? -1) >= 0).length;
              return (
                <div className="rounded-xl border border-line">
                  <button
                    type="button"
                    onClick={() => setShowDetails((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                      Profile &amp; business details
                    </span>
                    <span className="text-[11px] text-ink-3">
                      {found} of {DETAIL_FIELDS.length} found · {showDetails ? "Hide" : "Show"}
                    </span>
                  </button>
                  {showDetails && (
                    <div className="space-y-2 border-t border-line p-3">
                      <p className="text-[11px] text-ink-3">
                        Optional. Filled into the member&rsquo;s profile and business page. A blank
                        cell never overwrites what is already there. Lists (languages, skills,
                        interests) are comma separated; MSME and Exporter take yes / no.
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {DETAIL_FIELDS.map((f) => (
                          <label key={f.key} className="flex items-center gap-2">
                            <span className="w-28 shrink-0 text-[12px] text-ink-2">{f.label}</span>
                            <select
                              value={mapping[f.key] ?? -1}
                              disabled={running}
                              onChange={(e) => setMapping((m) => ({ ...m, [f.key]: Number(e.target.value) }))}
                              className="input min-w-0 flex-1 py-1.5 text-[12px]"
                            >
                              <option value={-1}>— not in file —</option>
                              {header.map((h, i) => (
                                <option key={`${h}-${i}`} value={i}>
                                  {h || `Column ${i + 1}`}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* What the import will do, in numbers, before it does it. */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Rows" value={rows.length.toLocaleString("en-IN")} />
              <Stat label="Districts" value={String(districts.length)} />
              <Stat label="Ready" value={validity.ok.toLocaleString("en-IN")} tone={validity.ok ? "good" : undefined} />
              <Stat
                label="Missing name / email"
                value={validity.bad.toLocaleString("en-IN")}
                tone={validity.bad ? "bad" : undefined}
              />
              <Stat
                label="Duplicate emails"
                value={validity.dupes.toLocaleString("en-IN")}
                tone={validity.dupes ? "bad" : undefined}
              />
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {Object.entries(levelTally)
                .sort((a, b) => b[1] - a[1])
                .map(([level, n]) => {
                  const unknown = level.startsWith("?");
                  const blank = level === BLANK_LEVEL_KEY;
                  return (
                    <span
                      key={level}
                      className={cn(
                        "rounded-full px-2 py-0.5 font-semibold",
                        unknown
                          ? "bg-danger/10 text-danger"
                          : blank
                            ? "bg-card-2 text-ink-2"
                            : "bg-info/10 text-info",
                      )}
                      title={
                        unknown
                          ? "Not a member level — these rows will fail the dry run"
                          : blank
                            ? "No level in these rows — new members start as BOSS; existing members keep their level"
                            : level === MEMBERSHIP_KEY
                              ? "This column holds membership names (Diamond, Gold…) — they are read as membership, not level"
                            : undefined
                      }
                    >
                      {unknown ? level.slice(1) : level}: {n.toLocaleString("en-IN")}
                    </span>
                  );
                })}
            </div>

            {/* Options */}
            <div className="space-y-2 rounded-xl bg-card-2 p-3">
              <label className="flex items-center gap-2 text-[12px] text-ink-2">
                <input
                  type="checkbox"
                  checked={joinDistrict}
                  disabled={running}
                  onChange={(e) => setJoinDistrict(e.target.checked)}
                  className="size-3.5 accent-[var(--brand)]"
                />
                <MapPin className="size-3.5 text-ink-3" />
                Add each user to their district&rsquo;s official community
              </label>
              <p className="flex items-start gap-1.5 text-[11px] text-ink-3">
                <Users className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  The <b>Member level</b> — BOSS, UBM, MSGB, SIP or VKM — decides which courses,
                  events and feed posts the member sees, and also puts them in that
                  programme&rsquo;s cohort group and announcements channel. A blank cell makes a
                  new member BOSS and leaves an existing member&rsquo;s level as it is. The{" "}
                  <b>Groups / channels</b> column adds them to any other group or channel by name —
                  separate several with a comma. Anyone who left a group stays out.
                </span>
              </p>
              <div className="space-y-1.5 rounded-lg border border-line bg-card p-2.5">
                <p className="text-[11px] font-bold text-ink">Existing members</p>
                <p className="text-[11px] text-ink-3">
                  A member already in the system (matched by email) is <b>updated with what your
                  sheet says</b>. A cell you leave <b>empty keeps the current value</b> — it never
                  clears anything — so a sheet with only a few columns is safe to import.
                </p>
              </div>
              <div className="space-y-1.5 rounded-lg border border-line bg-card p-2.5">
                <p className="text-[11px] font-bold text-ink">Batch &amp; LMS access</p>
                <label className="flex items-start gap-2 text-[12px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={createBatches}
                    disabled={running}
                    onChange={(e) => setCreateBatches(e.target.checked)}
                    className="mt-0.5 size-3.5 accent-[var(--brand)]"
                  />
                  <span>
                    Create batches that do not exist yet
                    <span className="block text-[11px] text-ink-3">
                      &ldquo;Batch 12&rdquo;, &ldquo;batch 12&rdquo; and &ldquo; BATCH  12 &rdquo; are one batch. Off = a row naming an
                      unknown batch fails, so a typo cannot start a new batch. The test run lists the
                      batches it would create.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[12px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={createTiers}
                    disabled={running}
                    onChange={(e) => setCreateTiers(e.target.checked)}
                    className="mt-0.5 size-3.5 accent-[var(--brand)]"
                  />
                  <span>
                    Create memberships that do not exist yet
                    <span className="block text-[11px] text-ink-3">
                      A new name in the Membership column (say &ldquo;Platinum&rdquo;) becomes a membership with <b>no time limit</b>
                      until you set its months in People &rarr; Batches &amp; plans. &ldquo;Platinum Plus&rdquo; and &ldquo;platinum-plus&rdquo; are one.
                      Off = a row naming an unknown membership fails, so a typo cannot start a new one. At most 25 memberships.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[12px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={recomputeValidity}
                    disabled={running}
                    onChange={(e) => setRecomputeValidity(e.target.checked)}
                    className="mt-0.5 size-3.5 accent-[var(--brand)]"
                  />
                  <span>
                    Set LMS access length from the batch / membership when those change
                    <span className="block text-[11px] text-ink-3">
                      Uses the batch&rsquo;s months or end date and the membership&rsquo;s months (Diamond 12, Gold 6 …);
                      the later one wins. An end date in your sheet always wins. A date that would
                      already be over is <b>never</b> applied — the member keeps their current access.
                    </span>
                  </span>
                </label>
              </div>
              <label className="flex items-start gap-2 text-[12px] text-ink-2">
                <input
                  type="checkbox"
                  checked={autoClean}
                  disabled={running}
                  onChange={(e) => setAutoClean(e.target.checked)}
                  className="mt-0.5 size-3.5 accent-[var(--brand)]"
                />
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                <span>
                  Clean up data before importing
                  <span className="block text-[11px] text-ink-3">
                    Fixes email typos (gmail.con, gmail.co, gamil.com → gmail.com), writes mobiles
                    as +91XXXXXXXXXX, removes repeated words in names (Sai Sai Saikanth → Sai
                    Saikanth) and fixes ALL-CAPS names (SAIKANTH VANGA → Saikanth Vanga).
                    {autoClean && (
                      <>
                        {" "}
                        <b>
                          {cleaned.changes.length.toLocaleString("en-IN")} value
                          {cleaned.changes.length === 1 ? "" : "s"} will be changed
                        </b>
                        {cleaned.changes.length > 0 && (
                          <>
                            {" — "}
                            <button type="button" onClick={downloadCleanups} className="font-semibold text-brand underline">
                              see every change
                            </button>
                          </>
                        )}
                        {cleaned.suspectPhones > 0 && (
                          <>
                            . {cleaned.suspectPhones.toLocaleString("en-IN")} phone number
                            {cleaned.suspectPhones === 1 ? " doesn't" : "s don't"} look like a mobile
                            and {cleaned.suspectPhones === 1 ? "is" : "are"} kept as typed
                          </>
                        )}
                        .
                      </>
                    )}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-[12px] text-ink-2">
                <input
                  type="checkbox"
                  checked={sendWelcome}
                  disabled={running}
                  onChange={(e) => setSendWelcome(e.target.checked)}
                  className="mt-0.5 size-3.5 accent-[var(--brand)]"
                />
                <Mail className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                <span>
                  Send a welcome email to each <b>new</b> member
                  <span className="block text-[11px] text-ink-3">
                    {sendWelcome ? (
                      <>
                        Each new member gets their sign-in email, a one-time temporary password
                        and the sign-in link, and must choose their own password at first sign-in.
                        Members who already have an account are not emailed. Emails go out one
                        at a time (about 50 a minute), so{" "}
                        <b>
                          {validity.ok.toLocaleString("en-IN")} rows take about{" "}
                          {Math.max(1, Math.ceil((validity.ok * 1.3) / 60)).toLocaleString("en-IN")} min
                        </b>{" "}
                        — keep this tab open. The dry run never sends anything.
                      </>
                    ) : (
                      <>Off: nobody is emailed. Tell members to sign in with their email — they get
                      a one-time code, then set their password.</>
                    )}
                  </span>
                </span>
              </label>
            </div>

            {/* First few rows, as mapped. Catches a wrong mapping instantly. */}
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-[11px]">
                <thead className="bg-card-2 text-left text-ink-3">
                  <tr>
                    {CORE_FIELDS.map((f) => (
                      <th key={f.key} className="whitespace-nowrap px-2 py-1.5 font-semibold">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.slice(0, 8).map((r, i) => {
                    const p = rowToPayload(r, i + 1);
                    return (
                      <tr key={i} className="border-t border-line">
                        {CORE_FIELDS.map((f) => (
                          <td key={f.key} className="max-w-32 truncate px-2 py-1.5">
                            {p[f.key] || <span className="text-ink-3">—</span>}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > 8 && (
                <p className="border-t border-line px-2 py-1.5 text-[10px] text-ink-3">
                  + {(rows.length - 8).toLocaleString("en-IN")} more rows
                </p>
              )}
            </div>

            {/* ----------------------------- progress --------------------------- */}
            {(running || finished) && (
              <div className="space-y-2 rounded-xl border border-line p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold">
                    {running ? (lastWasDry ? "Checking…" : "Importing…") : lastWasDry ? "Dry run complete" : "Import complete"}
                  </span>
                  <span className="tabular-nums text-ink-3">
                    {done.toLocaleString("en-IN")} / {sendCount.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-card-2">
                  <div
                    className="h-full rounded-full bg-brand transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                  <Count label={lastWasDry ? "would create" : "created"} n={counts.created} tone="good" />
                  <Count label={lastWasDry ? "would update" : "updated"} n={counts.updated} tone="info" />
                  <Count label="skipped" n={counts.skipped} />
                  <Count label="failed" n={counts.failed} tone="bad" />
                  {!lastWasDry && (welcomeCounts.sent > 0 || welcomeCounts.failed > 0) && (
                    <>
                      <Count label="emails sent" n={welcomeCounts.sent} tone="good" />
                      <Count label="emails failed" n={welcomeCounts.failed} tone="bad" />
                    </>
                  )}
                </div>
                {!lastWasDry && welcomeCounts.failed > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-warn">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    {welcomeCounts.failed.toLocaleString("en-IN")} welcome email
                    {welcomeCounts.failed === 1 ? "" : "s"} could not be sent. Those accounts work —
                    the members can sign in with an email code and will be asked to set a password.
                  </p>
                )}
                {counts.groupsUnmatched > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-warn">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    <span>
                      {counts.groupsUnmatched.toLocaleString("en-IN")} row
                      {counts.groupsUnmatched === 1 ? "" : "s"} named a group or channel that does
                      not exist
                      {(counts.unmatchedGroupNames ?? []).length > 0 && (
                        <>
                          {": "}
                          {(counts.unmatchedGroupNames ?? [])
                            .slice(0, 6)
                            .map((n) => `“${n}”`)
                            .join(", ")}
                          {(counts.unmatchedGroupNames ?? []).length > 6 && ", …"}
                        </>
                      )}
                      . {lastWasDry
                        ? "Fix the spelling, or create the group, before importing."
                        : "Those members were imported but not added — fix the name and re-run the same file."}
                    </span>
                  </p>
                )}
                {counts.communitiesUnmatched > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-warn">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    <span>
                      {counts.communitiesUnmatched.toLocaleString("en-IN")} row
                      {counts.communitiesUnmatched === 1 ? "" : "s"} named a community that does not
                      exist
                      {(counts.unmatchedCommunityNames ?? []).length > 0 &&
                        ": " +
                          (counts.unmatchedCommunityNames ?? [])
                            .slice(0, 6)
                            .map((n) => `“${n}”`)
                            .join(", ")}
                      . Use “Valid names” for the exact spelling.
                    </span>
                  </p>
                )}
                {(counts.newBatchNames ?? []).length > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-info">
                    <Users className="mt-0.5 size-3 shrink-0" />
                    <span>
                      {lastWasDry ? "Will create" : "Created"} {(counts.newBatchNames ?? []).length} new batch
                      {(counts.newBatchNames ?? []).length === 1 ? "" : "es"}:{" "}
                      {(counts.newBatchNames ?? []).slice(0, 8).map((n) => `“${n}”`).join(", ")}
                      {(counts.newBatchNames ?? []).length > 8 && ", …"}
                      {lastWasDry ? ". Check the spelling — a typo would start a batch of its own." : "."}
                    </span>
                  </p>
                )}
                {(counts.newTierNames ?? []).length > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-info">
                    <Users className="mt-0.5 size-3 shrink-0" />
                    <span>
                      {lastWasDry ? "Will create" : "Created"} {(counts.newTierNames ?? []).length} new membership
                      {(counts.newTierNames ?? []).length === 1 ? "" : "s"}:{" "}
                      {(counts.newTierNames ?? []).slice(0, 8).map((n) => `“${n}”`).join(", ")}
                      {(counts.newTierNames ?? []).length > 8 && ", …"}
                      {lastWasDry
                        ? ". Check the spelling — a typo would start a membership of its own."
                        : " — with no time limit. Set their months in People → Batches & plans."}
                    </span>
                  </p>
                )}
                {(counts.validityPast ?? 0) > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-warn">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    {(counts.validityPast ?? 0).toLocaleString("en-IN")} row
                    {(counts.validityPast ?? 0) === 1 ? "" : "s"} give an LMS end date that has already passed —{" "}
                    {lastWasDry ? "those members would lose lesson access" : "those members now have no lesson access"}.
                    Check the dates.
                  </p>
                )}
                {(counts.validitySkipped ?? 0) > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-warn">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    {(counts.validitySkipped ?? 0).toLocaleString("en-IN")} row
                    {(counts.validitySkipped ?? 0) === 1 ? "" : "s"} belong to a batch whose period is already over, so no
                    LMS end date was set and their access is unchanged. Give an explicit date if they should expire.
                  </p>
                )}
                {counts.districtUnmatched > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] text-warn">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    {counts.districtUnmatched.toLocaleString("en-IN")} rows name a district with no
                    official community yet — create those communities and re-run to tag them.
                  </p>
                )}
                {finished && !lastWasDry && counts.failed === 0 && (
                  <p className="flex items-center gap-1.5 text-[11px] text-success">
                    <CheckCircle2 className="size-3" /> Every row imported.
                  </p>
                )}
              </div>
            )}

            {/* ----------------------------- failures --------------------------- */}
            {failures.length > 0 && (
              <div className="rounded-xl border border-danger/30 bg-danger/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-semibold text-danger">
                    {counts.failed.toLocaleString("en-IN")} failed
                  </p>
                  <button type="button" onClick={downloadFailures} className={btn("soft", "sm")}>
                    <Download className="size-3.5" /> Download
                  </button>
                </div>
                <ul className="mt-1.5 space-y-0.5 text-[11px] text-ink-2">
                  {failures.slice(0, 6).map((f) => (
                    <li key={`${f.row}-${f.email}`} className="truncate">
                      Row {f.row} · {f.email || "no email"} — {f.reason}
                    </li>
                  ))}
                </ul>
                {failures.length > 6 && (
                  <p className="mt-1 text-[10px] text-ink-3">
                    Download the list to see all of them. Fix and re-import the same file — rows
                    that already imported are updated, not duplicated.
                  </p>
                )}
              </div>
            )}

            {/* ------------------------------ actions -------------------------- */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              {running ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                  className={btn("soft", "md")}
                >
                  Stop
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void run(true)}
                    disabled={validity.missingCols || !validity.ok}
                    className={btn("soft", "md", "disabled:opacity-40")}
                  >
                    Dry run
                  </button>
                  <button
                    type="button"
                    onClick={() => void run(false)}
                    disabled={validity.missingCols || !validity.ok}
                    className={btn("primary", "md", "disabled:opacity-40")}
                  >
                    <Upload className="size-4" />
                    Import {validity.ok.toLocaleString("en-IN")} user{validity.ok === 1 ? "" : "s"}
                    {sendWelcome ? " + email" : ""}
                  </button>
                </>
              )}
              {running && <Loader2 className="size-4 animate-spin text-ink-3" />}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl bg-card-2 px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-wide text-ink-3">{label}</p>
      <p
        className={cn(
          "text-[15px] font-extrabold tabular-nums",
          tone === "good" && "text-success",
          tone === "bad" && "text-danger",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function Count({ label, n, tone }: { label: string; n: number; tone?: "good" | "bad" | "info" }) {
  return (
    <span className="flex items-center gap-1">
      <span
        className={cn(
          "font-bold tabular-nums",
          tone === "good" && "text-success",
          tone === "bad" && n > 0 && "text-danger",
          tone === "info" && "text-info",
        )}
      >
        {n.toLocaleString("en-IN")}
      </span>
      <span className="text-ink-3">{label}</span>
    </span>
  );
}
