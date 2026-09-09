"use client";

/* ---------------------------------------------------------------------------
   Email Template Studio — data layer.

   Sits on top of lib/communications.ts (which owns provider + template CRUD)
   and adds the three things the studio needs and the plain template list does
   not: the event catalogue templates get tagged to, the merge-variable palette
   for those events, and the AI + test-send round trips.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import {
  compileEmailDesign,
  designToText,
  emptyDesign,
  renderTemplate,
  type EmailBlock,
  type EmailDesign,
} from "@/lib/email-design";
import type { CommTemplate } from "@/lib/communications";

export type CommEvent = {
  key: string;
  name: string;
  description: string;
  channel: string;
  group_key: string;
  is_system: boolean;
  sort_order: number;
};

export type CommVariable = {
  id: string;
  scope: string;
  token: string;
  label: string;
  example: string;
  description: string;
  is_link: boolean;
  sort_order: number;
};

/** Display order + labels for the event groups shown in the studio sidebar. */
export const EVENT_GROUPS: { key: string; label: string; hint: string }[] = [
  { key: "lifecycle", label: "Lifecycle", hint: "Signup, follow-up, win-back" },
  { key: "auth", label: "Account & security", hint: "Codes, verification, password" },
  { key: "subscription", label: "Subscriptions & billing", hint: "Plans, renewals, receipts" },
  { key: "engagement", label: "Engagement", hint: "Follows, communities, events" },
  { key: "system", label: "System", hint: "Staff, announcements" },
  /* Custom events default to group_key='custom'. Without this row the catalogue
     and the event dropdown — both of which iterate EVENT_GROUPS — would render
     a created event nowhere at all. */
  { key: "custom", label: "Your own", hint: "Events you created" },
];

/** The group an event lands in when its `group_key` matches no known group —
    retired groups (the old marketplace one) or a key written straight into the
    table. Both the catalogue and the "Send on" dropdown iterate the group list,
    so without this bucket such an event would render nowhere and its templates
    would be unreachable. */
export const FALLBACK_EVENT_GROUP = {
  key: "__other",
  label: "Other",
  hint: "Events from a group that no longer exists",
};

/** EVENT_GROUPS, plus the fallback bucket only when some event needs it. */
export function eventGroupsFor(events: { group_key: string }[]) {
  const known = new Set(EVENT_GROUPS.map((g) => g.key));
  const orphans = events.some((e) => !known.has(e.group_key));
  return orphans ? [...EVENT_GROUPS, FALLBACK_EVENT_GROUP] : EVENT_GROUPS;
}

/** True when `event` belongs in `groupKey` — the fallback bucket claims
    everything the known groups do not. */
export function eventInGroup(event: { group_key: string }, groupKey: string) {
  if (groupKey !== FALLBACK_EVENT_GROUP.key) return event.group_key === groupKey;
  return !EVENT_GROUPS.some((g) => g.key === event.group_key);
}

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

/* --------------------------------- events --------------------------------- */

export async function listCommEvents(): Promise<{ data: CommEvent[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("comm_events")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        key: s(row.key),
        name: s(row.name),
        description: s(row.description),
        channel: s(row.channel, "email"),
        group_key: s(row.group_key, "lifecycle"),
        is_system: row.is_system === true,
        sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
      };
    }),
  };
}

export async function listCommVariables(): Promise<{ data: CommVariable[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("comm_variables")
    .select("*")
    .order("scope", { ascending: true })
    .order("sort_order", { ascending: true });
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: s(row.id),
        scope: s(row.scope, "global"),
        token: s(row.token),
        label: s(row.label),
        example: s(row.example),
        description: s(row.description),
        is_link: row.is_link === true,
        sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
      };
    }),
  };
}

/* ----------------------- custom events and variables ---------------------- */

/** `[a-z0-9_]` only — the token/key alphabet the renderer's `{{…}}` regex and
    `comm_template_for_event()` both assume. */
export function slugifyKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

/**
 * Create an event of your own.
 *
 * The 28 seeded events cover the platform's own moments; anything an operator
 * dreams up — a festival offer, a district announcement, a partner campaign —
 * needs its own. Written with `is_system = false` so it stays deletable, unlike
 * the seeded ones whose keys the platform code depends on.
 */
export async function createCommEvent(input: {
  name: string;
  description?: string;
  group?: string;
  transactional?: boolean;
}): Promise<{ key?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const name = input.name.trim();
  if (name.length < 3) return { error: "Give the event a name of at least 3 characters" };

  const key = slugifyKey(name);
  if (!key) return { error: "That name has no usable letters or digits" };

  const { data: clash } = await supabase
    .from("comm_events")
    .select("key, is_system")
    .eq("key", key)
    .maybeSingle();
  if (clash) {
    return {
      error: `An event with the key "${key}" already exists — pick a different name`,
    };
  }

  const { error } = await supabase.from("comm_events").insert({
    key,
    name,
    description: input.description?.trim() ?? "",
    channel: "any",
    group_key: input.group || "custom",
    is_system: false,
    is_transactional: !!input.transactional,
    // After the seeded rows so custom events collect at the end of the list.
    sort_order: 900,
  });
  if (error) return { error: error.message };
  return { key };
}

/** Delete a custom event. System events are refused: platform code resolves
    templates by those keys, so removing one silently stops a real email. */
export async function deleteCommEvent(key: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };

  const { data: row } = await supabase
    .from("comm_events")
    .select("key, is_system")
    .eq("key", key)
    .maybeSingle();
  if (!row) return { error: "Event not found" };
  if ((row as { is_system?: boolean }).is_system) {
    return { error: "Built-in events cannot be deleted — the platform sends on them" };
  }

  const { count } = await supabase
    .from("comm_templates")
    .select("id", { count: "exact", head: true })
    .eq("event_key", key);
  if ((count ?? 0) > 0) {
    return {
      error: `${count} template${count === 1 ? "" : "s"} still tagged to this event — delete or retag ${count === 1 ? "it" : "them"} first`,
    };
  }

  await supabase.from("comm_variables").delete().eq("scope", key);
  const { error } = await supabase.from("comm_events").delete().eq("key", key);
  if (error) return { error: error.message };
  return {};
}

/**
 * Add a merge variable to an event.
 *
 * This is what makes a custom template genuinely yours: the token appears in the
 * palette, the live preview substitutes the example, the linter stops calling it
 * unknown, and — because the AI prompt is built from the same list — the model
 * is told to use it.
 */
export async function addCommVariable(input: {
  scope: string;
  token: string;
  label: string;
  example?: string;
  isLink?: boolean;
}): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const token = slugifyKey(input.token);
  if (!token) return { error: "Token must contain letters or digits" };
  if (!/^[a-z][a-z0-9_]*$/.test(token)) return { error: "Token must start with a letter" };

  const { error } = await supabase.from("comm_variables").insert({
    scope: input.scope || "global",
    token,
    label: input.label.trim() || token,
    example: input.example?.trim() ?? "",
    is_link: !!input.isLink,
    sort_order: 500,
  });
  if (error) {
    return {
      error: /duplicate|unique/i.test(error.message)
        ? `{{${token}}} already exists for this event`
        : error.message,
    };
  }
  return {};
}

export async function deleteCommVariable(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("comm_variables").delete().eq("id", id);
  if (error) return { error: error.message };
  return {};
}

/** Variables offered for a template: the globals plus that event's own. */
export function variablesForEvent(all: CommVariable[], eventKey: string): CommVariable[] {
  const globals = all.filter((v) => v.scope === "global");
  const scoped = eventKey ? all.filter((v) => v.scope === eventKey) : [];
  return [...scoped, ...globals];
}

/** Sample values for the live preview: saved test data wins, catalogue examples
    fill the gaps, so a fresh template still previews with realistic content. */
export function previewVars(
  all: CommVariable[],
  eventKey: string,
  testData: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const v of variablesForEvent(all, eventKey)) out[v.token] = v.example;
  for (const [k, v] of Object.entries(testData ?? {})) if (v) out[k] = v;
  return out;
}

/* -------------------------- design <-> template --------------------------- */

/** Read the stored design, falling back to a starter when a template was made
    before the studio existed (or was hand-written in code mode). */
export function templateDesign(tpl: CommTemplate): EmailDesign | null {
  const raw = tpl.design as unknown as EmailDesign | undefined;
  if (raw && Array.isArray(raw.blocks) && raw.blocks.length) return raw;
  return null;
}

export function hasDesign(tpl: CommTemplate): boolean {
  return templateDesign(tpl) !== null;
}

/** Compile design → html + text before save. Templates edited in code mode
    (no blocks) keep their hand-written HTML untouched. */
export function applyDesign(tpl: CommTemplate): CommTemplate {
  const design = templateDesign(tpl);
  if (!design) return tpl;
  return {
    ...tpl,
    body_html: compileEmailDesign(design, tpl.preview_text),
    body_text: designToText(design),
  };
}

export function newEmailTemplate(base: CommTemplate, design: EmailDesign): CommTemplate {
  return {
    ...base,
    design: design as unknown as Record<string, unknown>,
    body_html: compileEmailDesign(design, base.preview_text),
    body_text: designToText(design),
  };
}

/* ------------------------------- test sends ------------------------------- */

export type SendTestResult = {
  ok: boolean;
  error?: string;
  vendor?: string;
  latency_ms?: number;
};

async function edgeCall(
  fn: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; json: Record<string, unknown>; error?: string }> {
  if (!supabase) return { ok: false, json: {}, error: "Service unavailable" };
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !token) return { ok: false, json: {}, error: "Sign in required" };

  try {
    const res = await fetch(`${base}/functions/v1/${fn}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        apikey:
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          "",
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        json,
        error: s(json.error) || s(json.detail) || s(json.message) || `HTTP ${res.status}`,
      };
    }
    return { ok: true, json };
  } catch (e) {
    return { ok: false, json: {}, error: e instanceof Error ? e.message : "Request failed" };
  }
}

/**
 * Send the template to a real inbox through the default email provider.
 *
 * The rendered subject/html/text go with the request rather than just the
 * template id: the studio can send unsaved edits, which is the whole point of a
 * test button.
 */
export async function sendTestEmail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
  template_id?: string;
  from_name?: string;
  reply_to?: string;
}): Promise<SendTestResult> {
  const { ok, json, error } = await edgeCall("comm-gateway", {
    action: "send-test",
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
    template_id: input.template_id || null,
    from_name: input.from_name || null,
    reply_to: input.reply_to || null,
  });
  if (!ok) return { ok: false, error };
  return {
    ok: json.ok === true,
    error: json.ok === true ? undefined : s(json.error, "Send failed"),
    vendor: s(json.vendor),
    latency_ms: typeof json.latency_ms === "number" ? json.latency_ms : undefined,
  };
}

/* ----------------------------------- AI ----------------------------------- */

export type AiEmailDraft = {
  subject?: string;
  preview_text?: string;
  blocks?: EmailBlock[];
  error?: string;
};

/**
 * Ask the platform AI for a whole email, as blocks rather than an HTML blob.
 *
 * Blocks are what the visual editor can actually edit afterwards — asking for
 * HTML would produce a draft that opens straight into code mode and drops the
 * admin out of the designer.
 */
export async function generateEmailDraft(input: {
  eventKey: string;
  eventName: string;
  brief: string;
  tone: string;
  variables: CommVariable[];
}): Promise<AiEmailDraft> {
  /* One retry, with a terser schema-only instruction.
   *
   * A model asked for strict JSON complies most of the time, so the failures are
   * intermittent — which is what made this look like random breakage rather than
   * a parsing gap. A single retry converts most of them, and it is far cheaper
   * than making the operator press Generate again and hope. */
  const first = await requestEmailDraft(input, false);
  if (first.blocks?.length) return first;

  const second = await requestEmailDraft(input, true);
  if (second.blocks?.length) return second;

  // Report the more informative of the two failures.
  return second.error ? second : first;
}

async function requestEmailDraft(
  input: {
    eventKey: string;
    eventName: string;
    brief: string;
    tone: string;
    variables: CommVariable[];
  },
  strict: boolean,
): Promise<AiEmailDraft> {
  const tokens = input.variables.map((v) => `{{${v.token}}} (${v.label})`).join(", ");

  /* The retry drops the explanation and shows only the shape. A model that
     narrated its way out of JSON the first time usually complies when the
     request is nothing but a schema. */
  const prompt = strict
    ? `Output ONE JSON object. No prose. No markdown. No comments.

{"subject":"...","preview_text":"...","blocks":[{"type":"heading","text":"...","level":1},{"type":"text","text":"..."},{"type":"button","text":"...","url":"{{app_url}}"}]}

Topic: ${input.brief}
Tone: ${input.tone}
Allowed "type" values: heading, text, button, list, panel, otp, divider, spacer.
Use these variables verbatim where they fit: ${tokens || "{{user_first_name}}, {{app_name}}, {{app_url}}"}
4 to 7 blocks. Double quotes only. No trailing commas.`
    : `Write a transactional email for Uniklife, an Indian B2B platform for MSMEs.

Event: ${input.eventName || input.eventKey || "general"}
Brief: ${input.brief}
Tone: ${input.tone}

Available merge variables — use them literally, including the double braces:
${tokens || "{{user_first_name}}, {{app_name}}, {{app_url}}"}

Return JSON only, no markdown fence, in exactly this shape:
{
  "subject": "short subject line, under 60 characters",
  "preview_text": "inbox preheader, under 90 characters",
  "blocks": [
    {"type":"heading","text":"...","level":1},
    {"type":"text","text":"..."},
    {"type":"list","items":["...","..."]},
    {"type":"panel","tone":"brand","text":"..."},
    {"type":"button","text":"...","url":"{{some_link_variable}}"},
    {"type":"otp","text":"{{otp}}"}
  ]
}

Rules:
- Allowed block types: heading, text, button, list, panel, otp, divider, spacer.
- panel tone is one of brand, muted, success, warning, danger.
- Inside "text" you may use **bold** and [label](url) only — never raw HTML.
- Exactly one button unless the brief calls for more, and its url must be a merge variable.
- 4 to 7 blocks. Indian business English, direct, no filler, no emoji spam.`;

  const { ok, json, error } = await edgeCall("ai-gateway", {
    prompt,
    source: "email-studio",
    /* The gateway defaults to 1024, which truncated a full block document
       mid-object — the studio then had valid-but-incomplete JSON and no way to
       finish it. A whole email is comfortably under 2048. */
    max_tokens: 2048,
    system:
      "You write high-converting transactional email for Indian MSMEs. You output ONE valid JSON object and nothing else — no prose before or after, no markdown fences. Keep it compact.",
  });
  if (!ok) return { error };

  const raw = s(json.text) || s(json.content) || s(json.message);
  if (!raw.trim()) return { error: "The AI service returned an empty response — try again" };

  /* Be generous about the shape. The platform's AI provider is configurable and
     is currently a custom model, so the reply may be fenced markdown, JSON with
     prose wrapped around it, a bare array of blocks, or block types under names
     this file does not use. Rejecting any of that and showing "try again" threw
     away a usable draft the model had already produced — and cost a call. */
  const parsed = parseDraftJson(raw);

  const blocks = (parsed?.blocks ?? [])
    .map((b, i) => normaliseBlock(b, i))
    .filter((b): b is EmailBlock => b !== null);

  if (blocks.length) {
    return {
      subject: parsed?.subject?.trim(),
      preview_text: parsed?.preview_text?.trim(),
      blocks,
    };
  }

  /* A JSON-shaped reply that yielded nothing must NOT go through prose
     conversion. Doing so put one Text block per line of JSON source into the
     designer — `{`, `"subject": "…"`, `"blocks": [` — which is a worse outcome
     than saying the draft failed. */
  if (looksLikeJson(raw)) {
    return {
      error:
        "The AI reply was cut off before it finished — try a shorter brief, or press Generate again",
    };
  }

  /* Genuine prose. Turning that into blocks is more useful than an error,
     because the words are the part that is hard to produce — the structure is
     not. */
  const fromProse = blocksFromProse(raw);
  if (fromProse.length) {
    return {
      subject: parsed?.subject?.trim() || firstLine(raw),
      preview_text: parsed?.preview_text?.trim(),
      blocks: fromProse,
    };
  }

  return { error: "The AI reply could not be turned into a draft — try rewording the brief" };
}

/** Pull the JSON out of a reply that may be fenced, prefixed with prose, or a
    bare array of blocks. */
function parseDraftJson(
  raw: string,
): { subject?: string; preview_text?: string; blocks?: Record<string, unknown>[] } | null {
  const unfenced = raw
    .replace(/```(?:json|javascript)?\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  /* A reply cut off by the token budget is the common failure, not a malformed
     one: the JSON is well-formed right up to where it stops. Salvaging the
     blocks that did arrive beats discarding the whole draft, and beats the prose
     fallback, which would render the JSON source as body copy. */
  const repaired = repairJson(unfenced);
  const salvaged = salvageBlocks(repaired).blocks.length
    ? salvageBlocks(repaired)
    : salvageBlocks(unfenced);

  for (const candidate of [
    unfenced,
    repaired,
    balancedSlice(unfenced, "{", "}"),
    balancedSlice(repaired, "{", "}"),
    balancedSlice(unfenced, "[", "]"),
    balancedSlice(repaired, "[", "]"),
  ]) {
    if (!candidate) continue;
    try {
      const value = JSON.parse(candidate) as unknown;
      if (Array.isArray(value)) return { blocks: value as Record<string, unknown>[] };
      if (value && typeof value === "object") {
        const obj = value as Record<string, unknown>;
        const blocks =
          (Array.isArray(obj.blocks) && obj.blocks) ||
          (Array.isArray(obj.body) && obj.body) ||
          (Array.isArray(obj.content) && obj.content) ||
          undefined;
        return {
          subject: typeof obj.subject === "string" ? obj.subject : undefined,
          preview_text:
            typeof obj.preview_text === "string"
              ? obj.preview_text
              : typeof obj.preheader === "string"
                ? obj.preheader
                : undefined,
          blocks: blocks as Record<string, unknown>[] | undefined,
        };
      }
    } catch {
      /* try the next candidate */
    }
  }

  if (salvaged.blocks.length) return salvaged;
  return null;
}

/**
 * Repair the JSON defects a language model actually produces.
 *
 * Asking for strict JSON gets it *most* of the time, which is the problem — the
 * failures are intermittent, so they read as random breakage. These four are
 * almost the whole distribution: a trailing comma before `}` or `]`, curly
 * quotes from a model that formats prose, `// …` commentary inside the object,
 * and unquoted keys. Each is unambiguous to undo.
 *
 * Single-quoted strings are only converted when the reply contains no double
 * quotes at all, i.e. the model used single quotes throughout. Doing it
 * otherwise would corrupt every apostrophe in the copy.
 */
function repairJson(text: string): string {
  let t = text
    // Curly quotes → straight, but only around structure, not inside prose.
    .replace(/[“”]/g, '"')
    .replace(/^﻿/, "")
    // Line comments the model added to explain itself.
    .replace(/^\s*\/\/.*$/gm, "");

  if (!t.includes('"') && t.includes("'")) {
    t = t.replace(/'/g, '"');
  }

  return t
    // Unquoted keys: { type: "text" } → { "type": "text" }
    .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":')
    // Trailing commas before a close.
    .replace(/,(\s*[}\]])/g, "$1")
    .trim();
}

/** True when a reply is plainly meant to be JSON, however broken. Prose
    conversion must never touch one of these — rendering JSON source as email
    copy is worse than reporting the failure. */
function looksLikeJson(raw: string): boolean {
  const t = raw.replace(/```(?:json|javascript)?\s*/gi, "").replace(/```/g, "").trim();
  return t.startsWith("{") || t.startsWith("[") || /"blocks"\s*:/.test(t);
}

/**
 * Recover whatever complete pieces a truncated reply contains.
 *
 * Scans the `blocks` array for balanced `{…}` objects and keeps the ones that
 * finished, so a draft cut off in its fifth block still yields four. Subject and
 * preheader are read with narrow patterns because they appear before the array
 * and therefore survive truncation.
 */
function salvageBlocks(text: string): {
  subject?: string;
  preview_text?: string;
  blocks: Record<string, unknown>[];
} {
  const out: { subject?: string; preview_text?: string; blocks: Record<string, unknown>[] } = {
    blocks: [],
  };

  const subject = /"subject"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  if (subject) out.subject = unescapeJsonString(subject[1]);
  const preview = /"(?:preview_text|preheader)"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  if (preview) out.preview_text = unescapeJsonString(preview[1]);

  const arrayAt = text.search(/"(?:blocks|body|content)"\s*:\s*\[/);
  const from = arrayAt >= 0 ? text.indexOf("[", arrayAt) + 1 : text.indexOf("[") + 1;
  if (from <= 0) return out;

  let i = from;
  while (i < text.length && out.blocks.length < 12) {
    const start = text.indexOf("{", i);
    if (start < 0) break;
    const span = balancedSlice(text.slice(start), "{", "}");
    if (!span) break; // truncated mid-object — everything after is incomplete
    try {
      const parsed = JSON.parse(span) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") out.blocks.push(parsed);
    } catch {
      /* skip this one and continue past it */
    }
    i = start + span.length;
  }
  return out;
}

function unescapeJsonString(s: string): string {
  try {
    return JSON.parse(`"${s}"`) as string;
  } catch {
    return s;
  }
}

/** The first balanced {...} or [...] span, so trailing prose does not break
    JSON.parse the way a greedy first-to-last match does. */
function balancedSlice(text: string, open: string, close: string): string | null {
  const start = text.indexOf(open);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function firstLine(raw: string): string {
  return raw.trim().split(/\r?\n/)[0].replace(/^#+\s*/, "").slice(0, 78);
}

/**
 * Build blocks from a plain-text reply.
 *
 * A markdown-ish heading becomes a heading, a bullet run becomes a list, a line
 * that is plainly a call to action becomes a button, everything else becomes a
 * paragraph. Rough, but it puts the model's words into the designer where they
 * can be edited, instead of discarding them.
 */
function blocksFromProse(raw: string): EmailBlock[] {
  const cleaned = raw
    .replace(/```(?:json|javascript)?\s*/gi, "")
    .replace(/```/g, "")
    .trim();
  if (!cleaned) return [];

  const lines = cleaned.split(/\r?\n/).map((l) => l.trim());
  const blocks: EmailBlock[] = [];
  let bullets: string[] = [];
  let i = 0;

  const flushBullets = () => {
    if (bullets.length) {
      blocks.push({ id: `ai-p${i++}`, type: "list", items: bullets.slice(0, 8) });
      bullets = [];
    }
  };

  for (const line of lines) {
    if (!line) {
      flushBullets();
      continue;
    }
    if (/^[-*•]\s+/.test(line)) {
      bullets.push(line.replace(/^[-*•]\s+/, ""));
      continue;
    }
    flushBullets();

    if (/^#{1,3}\s+/.test(line)) {
      blocks.push({ id: `ai-p${i++}`, type: "heading", text: line.replace(/^#+\s*/, ""), level: 2 });
      continue;
    }
    // "Subject: …" / "Preview: …" are metadata the model narrated, not body copy.
    if (/^(subject|preview(\s*text)?|preheader)\s*:/i.test(line)) continue;

    const cta = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(line);
    if (cta) {
      blocks.push({ id: `ai-p${i++}`, type: "button", text: cta[1], url: cta[2], variant: "solid" });
      continue;
    }

    blocks.push({ id: `ai-p${i++}`, type: "text", text: line });
  }
  flushBullets();

  if (blocks.length && !blocks.some((b) => b.type === "button")) {
    blocks.push({ id: `ai-p${i++}`, type: "button", text: "Open {{app_name}}", url: "{{app_url}}", variant: "solid" });
  }
  return blocks.slice(0, 12);
}

const ALLOWED_TYPES = new Set([
  "heading",
  "text",
  "button",
  "list",
  "panel",
  "otp",
  "divider",
  "spacer",
]);

/* Names other models reach for. The allowlist stays closed — anything unmapped
   is still dropped — but a draft is no longer thrown away because the model
   said "paragraph" where this file says "text". */
const TYPE_SYNONYMS: Record<string, string> = {
  paragraph: "text",
  p: "text",
  body: "text",
  copy: "text",
  title: "heading",
  header: "heading",
  headline: "heading",
  subheading: "heading",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  cta: "button",
  link: "button",
  action: "button",
  bullets: "list",
  bullet_list: "list",
  bulletlist: "list",
  ul: "list",
  items: "list",
  callout: "panel",
  note: "panel",
  quote: "panel",
  alert: "panel",
  code_box: "otp",
  otp_code: "otp",
  hr: "divider",
  separator: "divider",
  space: "spacer",
};

/** Model output is untrusted input: keep known block types with known fields
    and drop the rest, so a hallucinated `{"type":"script"}` never reaches the
    compiler. */
function normaliseBlock(raw: Record<string, unknown>, i: number): EmailBlock | null {
  const declared = s(raw.type).trim().toLowerCase();
  const type = ALLOWED_TYPES.has(declared) ? declared : (TYPE_SYNONYMS[declared] ?? "");
  if (!type || !ALLOWED_TYPES.has(type)) return null;
  const id = `ai${Date.now().toString(36)}${i}`;
  const block: EmailBlock = { id, type: type as EmailBlock["type"] };

  /* Text arrives under several names too. */
  if (typeof raw.text === "string") block.text = raw.text;
  else if (typeof raw.content === "string") block.text = raw.content;
  else if (typeof raw.value === "string") block.text = raw.value;
  else if (typeof raw.label === "string") block.text = raw.label;
  else if (typeof raw.body === "string") block.text = raw.body;
  if (typeof raw.url === "string") block.url = raw.url;
  else if (typeof raw.href === "string") block.url = raw.href;
  else if (typeof raw.link === "string") block.url = raw.link;
  if (Array.isArray(raw.items)) block.items = raw.items.map((x) => String(x)).slice(0, 8);
  else if (Array.isArray(raw.values)) block.items = raw.values.map((x) => String(x)).slice(0, 8);
  else if (type === "list" && typeof raw.text === "string") {
    // A list whose items came back as one newline-joined string.
    block.items = raw.text.split(/\r?\n/).map((l) => l.replace(/^[-*•]\s*/, "").trim()).filter(Boolean).slice(0, 8);
  }
  if (raw.level === 1 || raw.level === 2 || raw.level === 3) block.level = raw.level;
  if (typeof raw.size === "number") block.size = Math.max(4, Math.min(80, raw.size));
  if (raw.align === "left" || raw.align === "center" || raw.align === "right") {
    block.align = raw.align;
  }
  if (raw.variant === "solid" || raw.variant === "outline") block.variant = raw.variant;
  const tone = s(raw.tone);
  if (["brand", "muted", "success", "warning", "danger"].includes(tone)) {
    block.tone = tone as EmailBlock["tone"];
  }

  if (type === "button" && !block.url) block.url = "{{app_url}}";
  if (type === "list" && !block.items?.length) return null;
  if (type === "otp" && !block.text) block.text = "{{otp}}";
  return block;
}

/* ------------------------------- validation ------------------------------- */

export type TemplateIssue = { level: "error" | "warn"; message: string };

/**
 * What gets checked before an admin marks a template live. These are the
 * failures that are invisible in the editor but obvious in an inbox: an unfilled
 * merge token, a button pointing nowhere, a subject that gets truncated.
 */
export function lintTemplate(
  tpl: CommTemplate,
  design: EmailDesign | null,
  known: CommVariable[],
): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const knownTokens = new Set(known.map((v) => v.token));
  const used = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  const haystack = `${tpl.subject}\n${tpl.preview_text}\n${tpl.body_html}`;
  let m: RegExpExecArray | null;
  while ((m = re.exec(haystack))) used.add(m[1]);

  if (!tpl.subject.trim()) issues.push({ level: "error", message: "Subject line is empty." });
  if (tpl.subject.length > 78) {
    issues.push({ level: "warn", message: `Subject is ${tpl.subject.length} characters — most inboxes cut off around 60.` });
  }
  if (!tpl.preview_text.trim()) {
    issues.push({ level: "warn", message: "No preview text — inboxes will scrape the first line of the body instead." });
  }
  if (!tpl.event_key) {
    issues.push({ level: "warn", message: "Not tagged to an event, so nothing will ever send it." });
  }
  if (tpl.event_key && tpl.status === "active" && !tpl.is_default) {
    issues.push({ level: "warn", message: "Active but not the default for its event — another template is being sent instead." });
  }

  for (const token of used) {
    if (!knownTokens.has(token)) {
      issues.push({ level: "warn", message: `{{${token}}} isn't in this event's variable list — it will send as empty.` });
    }
  }

  if (design) {
    for (const b of design.blocks) {
      if (b.type === "button" && !(b.url ?? "").trim()) {
        issues.push({ level: "error", message: `Button "${b.text || "untitled"}" has no link.` });
      }
      if (b.type === "image" && !(b.src ?? "").trim()) {
        issues.push({ level: "error", message: "An image block has no source URL." });
      }
    }
    if (!design.blocks.some((b) => b.type === "button")) {
      issues.push({ level: "warn", message: "No call-to-action button." });
    }
  }

  return issues;
}

/* -------------------------------- helpers --------------------------------- */

/**
 * Subtitle for the studio's AI bar.
 *
 * Event names are arbitrary text — seeded, editable, and extensible — so the
 * sentence must not try to be grammatical prose around them. Appending a noun
 * gave "Drafts the Verify email email" for the seeded `email_verify`; guarding
 * that with a regex would then break the opposite case, where a name contains
 * "email" without it being the head noun ("Email preferences changed" →
 * "Drafts the Email preferences changed"). Quoting the name as a label sidesteps
 * both: no name can make the sentence ungrammatical, including ones that do not
 * exist yet.
 */
export function aiBlurb(eventName: string): string {
  const name = eventName.trim();
  if (!name) return "Drafts the subject, preview text and blocks — you keep editing after.";
  return `Drafts this email for “${name}” using the event’s variables — you keep editing after.`;
}

export function renderPreview(
  tpl: CommTemplate,
  vars: Record<string, string>,
): { subject: string; html: string; text: string } {
  return {
    subject: renderTemplate(tpl.subject, vars, true),
    html: renderTemplate(tpl.body_html, vars, true),
    text: renderTemplate(tpl.body_text, vars, true),
  };
}

export function duplicateOf(tpl: CommTemplate): CommTemplate {
  return {
    ...tpl,
    id: "",
    key: `${tpl.key}_copy_${Math.random().toString(36).slice(2, 6)}`,
    name: `${tpl.name} (copy)`,
    status: "draft",
    is_default: false,
    version: 1,
  };
}

export { emptyDesign };
