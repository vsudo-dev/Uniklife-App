/* send-notification — the delivery fan-out.
 *
 * POST {
 *   user_id, type, text,
 *   title?, url?, actions?, priority?, count?, entity_type?, entity_id?,
 *   event?,      // comm_events key whose templates to use (default "notification")
 *   vars?,       // extra template variables
 *   channels?    // restrict the fan-out, e.g. ["inapp","email"]
 * }
 *
 * Writes the in-app notification (Realtime streams it to the client instantly)
 * and mirrors it to push, email, SMS and WhatsApp.
 *
 * WHAT CHANGED, AND WHY IT MATTERED
 *
 * Email, SMS and WhatsApp used to be status strings:
 *
 *     channels.email = Deno.env.get("RESEND_API_KEY") ? "queued" : "no key"
 *
 * Nothing was sent, and the env vars consulted were never set — the real keys
 * live in comm_providers, managed in Admin → Communications. A caller saw
 * "queued" and reasonably concluded the message went out. All three now go
 * through the same vendor adapters the Email Studio uses, and their wording
 * comes from comm_templates, so it is editable rather than hardcoded here.
 *
 * Every channel reports what actually happened, and every attempt is written to
 * comm_logs — including the ones deliberately not attempted, with the reason.
 */

import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission } from "../_shared/staff.ts";
import { renderHtml, renderText, sendEmail } from "../_shared/email.ts";
import { sendSms } from "../_shared/sms.ts";
import { sendWhatsApp } from "../_shared/whatsapp.ts";
import { sendWebPush, type WebPushTarget } from "../_shared/webpush.ts";
import {
  appUrl,
  baseVars,
  loadDefaultProvider,
  loadEventTemplate,
  resolveRecipient,
  svc,
  writeCommLog,
} from "../_shared/comm-context.ts";
import { inQuietHours, planChannels, type NotifyChannel } from "../_shared/recipient.ts";

const TYPES = new Set([
  "connection", "marketplace", "business", "event", "community",
  "system", "security", "payment", "learning", "ai",
]);

/** Assumed member timezone for quiet hours. `notification_prefs` stores plain
    `time` values and there is no per-profile timezone, so the platform's market
    (IST, +330) is the honest default until one exists. */
const TZ_OFFSET_MIN = Number(Deno.env.get("DEFAULT_TZ_OFFSET_MINUTES") ?? "330");

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** This fan-out writes a notification to ANY user_id, so the caller must be
 *  trusted: either a server-to-server caller presenting the shared internal
 *  secret, or an authenticated platform-staff member. Deployed with
 *  verify_jwt=false, so it enforces its own authorization. */
async function isAuthorizedCaller(req: Request): Promise<boolean> {
  const secret = Deno.env.get("SEND_NOTIFICATION_SECRET") ||
    Deno.env.get("INTERNAL_FUNCTION_SECRET") || "";
  const provided = req.headers.get("x-internal-secret") ?? "";
  if (secret && provided && timingSafeEqual(provided, secret)) return true;

  const user = await callerUser(req);
  if (!user) return false;
  return (
    (await hasStaffPermission(user, "notifications.send")) ||
    (await hasStaffPermission(user, "notifications.write")) ||
    (await hasStaffPermission(user, "admin.access"))
  );
}

type ChannelResult = { status: string; detail?: string; vendor?: string };

/* ------------------------------- audiences -------------------------------- */

export type AudienceKind = "all" | "community" | "plan" | "paid" | "free";

/** Hard ceiling on one broadcast's audience. Beyond this a real queue is
    needed, and silently truncating would be worse than refusing. */
const MAX_AUDIENCE = 5000;
/** Members whose external channels are handled per request. The in-app rows go
    out for the whole audience in one insert; the API-backed channels cannot,
    so the caller pages through them. */
const PAGE_SIZE = 20;

async function resolveAudience(
  kind: AudienceKind,
  id: string,
): Promise<{ ids: string[]; error?: string }> {
  const db = svc();

  const paidIds = async (): Promise<string[]> => {
    const { data } = await db
      .from("user_subscriptions")
      .select("user_id")
      .eq("status", "active")
      .order("user_id", { ascending: true })
      .limit(MAX_AUDIENCE);
    return [...new Set((data ?? []).map((r) => String((r as { user_id: string }).user_id)))];
  };

  if (kind === "all") {
    const { data, error } = await db
      .from("profiles")
      .select("id")
      .order("id", { ascending: true })
      .limit(MAX_AUDIENCE);
    if (error) return { ids: [], error: error.message };
    return { ids: (data ?? []).map((r) => String((r as { id: string }).id)) };
  }

  if (kind === "community") {
    if (!id) return { ids: [], error: "community id required" };
    const { data, error } = await db
      .from("community_members")
      .select("user_id")
      .eq("community_id", id)
      .order("user_id", { ascending: true })
      .limit(MAX_AUDIENCE);
    if (error) return { ids: [], error: error.message };
    return { ids: [...new Set((data ?? []).map((r) => String((r as { user_id: string }).user_id)))] };
  }

  if (kind === "plan") {
    if (!id) return { ids: [], error: "plan key required" };
    const { data, error } = await db
      .from("user_subscriptions")
      .select("user_id")
      .eq("status", "active")
      .eq("plan_key", id)
      .order("user_id", { ascending: true })
      .limit(MAX_AUDIENCE);
    if (error) return { ids: [], error: error.message };
    return { ids: [...new Set((data ?? []).map((r) => String((r as { user_id: string }).user_id)))] };
  }

  if (kind === "paid") return { ids: await paidIds() };

  if (kind === "free") {
    /* Everyone without an active subscription. Computed by difference rather
       than a NOT IN query so one oversized list cannot silently truncate the
       other side of the comparison. */
    const paid = new Set(await paidIds());
    const { data, error } = await db
      .from("profiles")
      .select("id")
      .order("id", { ascending: true })
      .limit(MAX_AUDIENCE);
    if (error) return { ids: [], error: error.message };
    return {
      ids: (data ?? [])
        .map((r) => String((r as { id: string }).id))
        .filter((uid) => !paid.has(uid)),
    };
  }

  return { ids: [], error: `unknown audience "${kind}"` };
}

type SendSpec = {
  type: string;
  text: string;
  title: string;
  url: string;
  event: string;
  locale: string;
  extraVars: Record<string, string>;
  requested: string[] | null;
  priority: string;
};

/**
 * Everything after the in-app row: work out which channels this member allows
 * right now, then use them.
 *
 * Shared by the single send and the broadcast so a segment cannot quietly get
 * different consent handling from an individual — the preference check, the
 * quiet-hours check and the per-channel templates are the same code either way.
 */
async function deliverToMember(
  userId: string,
  noticeId: string,
  spec: SendSpec,
  bodyForPush: Record<string, unknown>,
): Promise<Record<string, ChannelResult>> {
  const channels: Record<string, ChannelResult> = { inapp: { status: "delivered" } };

  const recipient = await resolveRecipient(userId, "");
  const profile = recipient.profile;
  const phone = String((profile as { phone?: string } | null)?.phone ?? "").trim();
  const critical = spec.priority === "critical" || spec.type === "security";

  const nowMin = (() => {
    const local = new Date(Date.now() + TZ_OFFSET_MIN * 60_000);
    return local.getUTCHours() * 60 + local.getUTCMinutes();
  })();
  const quiet = inQuietHours(
    nowMin,
    recipient.prefs?.quiet_start ?? null,
    recipient.prefs?.quiet_end ?? null,
  );

  const plan = planChannels({
    prefs: recipient.prefs,
    prefsKnown: recipient.prefsKnown,
    lookupFailed: recipient.lookupFailed,
    quiet,
    critical,
    requested: spec.requested,
    hasEmail: !!recipient.to,
    hasPhone: !!phone,
  });

  /* Record the channels deliberately NOT used, not just the ones tried. "Why
     didn't I get an email?" is the most common support question about a
     notification system, and without these rows the reason existed only in an
     HTTP response nobody kept. The dashboard filters `skipped` from its default
     view so the volume does not drown real deliveries. */
  for (const [ch, reason] of Object.entries(plan.suppressed)) {
    channels[ch] = { status: "skipped", detail: reason };
    await writeCommLog({
      channel: ch,
      direction: "outbound",
      status: "skipped",
      to_identity: ch === "email" ? recipient.to || null : phone || null,
      body_preview: `notification:${noticeId} ${ch} not sent — ${reason}`,
      meta: { source: "send-notification", notification_id: noticeId, reason, channel: ch },
      created_by: userId,
    });
  }

  const vars: Record<string, string> = {
    ...(await baseVars(profile)),
    notification_title: spec.title,
    notification_text: spec.text,
    notification_type: spec.type,
    action_url: spec.url,
    ...spec.extraVars,
  };

  const attempt = new Set<NotifyChannel>(plan.attempt);

  if (attempt.has("push")) {
    channels.push = await deliverPush(userId, spec.title, spec.text, spec.type, bodyForPush, noticeId);
  }
  if (attempt.has("email")) {
    channels.email = await deliverEmail(spec.event, spec.locale, vars, recipient.to, noticeId, userId);
  }
  if (attempt.has("sms")) {
    channels.sms = await deliverSms(spec.event, spec.locale, vars, phone, noticeId, userId);
  }
  if (attempt.has("whatsapp")) {
    channels.whatsapp = await deliverWhatsApp(spec.event, spec.locale, vars, phone, noticeId, userId);
  }

  return channels;
}

/** Run the external fan-out for one frozen page of (member, notification) pairs. */
async function runTargets(
  page: [string, string][],
  spec: SendSpec,
  body: Record<string, unknown>,
): Promise<Record<string, { sent: number; skipped: number; failed: number }>> {
  const tally: Record<string, { sent: number; skipped: number; failed: number }> = {};
  const bump = (ch: string, status: string) => {
    tally[ch] ??= { sent: 0, skipped: 0, failed: 0 };
    if (status === "sent" || status === "delivered") tally[ch].sent += 1;
    else if (status === "skipped") tally[ch].skipped += 1;
    else tally[ch].failed += 1;
  };

  // Small concurrency: enough to be quick, not enough to trip vendor limits.
  for (let i = 0; i < page.length; i += 5) {
    const chunk = page.slice(i, i + 5);
    await Promise.all(
      chunk.map(async ([uid, noticeId]) => {
        const result = await deliverToMember(uid, noticeId, spec, body);
        for (const [ch, r] of Object.entries(result)) {
          if (ch === "inapp") continue;
          bump(ch, r.status);
        }
      }),
    );
  }
  return tally;
}

function readSpec(body: Record<string, unknown>): SendSpec {
  const type = String(body.type ?? "system");
  return {
    type,
    text: String(body.text ?? "").slice(0, 500),
    title: String(body.title ?? "").trim() || defaultTitle(type),
    url: String(body.url ?? "") || `${appUrl()}/notifications`,
    event: String(body.event ?? "") || "notification",
    locale: String(body.locale ?? "en"),
    extraVars:
      body.vars && typeof body.vars === "object"
        ? Object.fromEntries(
            Object.entries(body.vars as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]),
          )
        : {},
    requested: Array.isArray(body.channels) ? body.channels.map(String) : null,
    priority: String(body.priority ?? ""),
  };
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  if (!(await isAuthorizedCaller(req))) return json({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const spec = readSpec(body);
  if (!spec.text) return json({ error: "`text` is required" }, 400);
  if (!TYPES.has(spec.type)) return json({ error: `Unknown type "${spec.type}"` }, 400);

  const sb = svc();
  const audience = body.audience as { kind?: string; id?: string } | undefined;

  /* ------------------------------- broadcast ------------------------------ */
  if (audience?.kind) {
    const { ids, error: audErr } = await resolveAudience(
      String(audience.kind) as AudienceKind,
      String(audience.id ?? ""),
    );
    if (audErr) return json({ error: audErr }, 400);
    if (ids.length === 0) return json({ error: "That audience has no members" }, 400);
    if (ids.length >= MAX_AUDIENCE) {
      return json(
        { error: `Audience exceeds the ${MAX_AUDIENCE} ceiling for one broadcast — narrow it` },
        400,
      );
    }

    /* THE AUDIENCE IS RESOLVED ONCE AND HANDED BACK, not re-queried per page.
     *
     * Paging by numeric offset over a freshly-resolved list skips and duplicates
     * people. Two ways: the community / plan / paid queries carried no ORDER BY
     * at all, so page boundaries were undefined even against unchanging data;
     * and any membership change mid-broadcast — a signup, someone joining the
     * community, a subscription lapsing — shifts every later index by one.
     *
     * Returning the resolved (member, notification) pairs freezes the audience
     * for the whole run, so the members who get the external channels are
     * exactly the ones who got an in-app row.
     */
    const rows = ids.map((uid) => ({
      user_id: uid,
      type: spec.type,
      text: spec.text,
      actions: Array.isArray(body.actions) ? body.actions : [],
      priority: body.priority ?? null,
      entity_type: body.entity_type ?? null,
      entity_id: body.entity_id ?? null,
    }));
    const { data: inserted, error: insertError } = await sb
      .from("notifications")
      .insert(rows)
      .select("id, user_id");
    if (insertError) return json({ error: `In-app insert failed: ${insertError.message}` }, 500);

    const targets = (inserted ?? []).map((r) => {
      const row = r as { id: string; user_id: string };
      return [row.user_id, row.id] as [string, string];
    });

    const first = targets.slice(0, PAGE_SIZE);
    const tally = await runTargets(first, spec, body);

    return json({
      mode: "broadcast",
      audience: { kind: audience.kind, id: audience.id ?? null, total: targets.length },
      in_app_inserted: targets.length,
      /* The frozen work-list. The client pages through the remainder by sending
         `targets` back, so no re-resolution can shift it. */
      targets: targets.slice(PAGE_SIZE),
      processed: first.length,
      done: targets.length <= PAGE_SIZE,
      tally,
    });
  }

  /* --------------- continuation of a broadcast (frozen page) --------------- */
  if (Array.isArray(body.targets)) {
    const page = (body.targets as unknown[])
      .map((t) => (Array.isArray(t) ? [String(t[0] ?? ""), String(t[1] ?? "")] : null))
      .filter((t): t is [string, string] => !!t && !!t[0])
      .slice(0, PAGE_SIZE);
    if (page.length === 0) return json({ error: "`targets` had no usable entries" }, 400);

    const tally = await runTargets(page, spec, body);
    return json({ mode: "broadcast-page", processed: page.length, tally });
  }

  /* ----------------------------- single member ---------------------------- */
  const userId = String(body.user_id ?? "");
  if (!userId) return json({ error: "`user_id` or `audience` is required" }, 400);

  const { data: notice, error } = await sb
    .from("notifications")
    .insert({
      user_id: userId,
      type: spec.type,
      text: spec.text,
      actions: Array.isArray(body.actions) ? body.actions : [],
      priority: body.priority ?? null,
      count: typeof body.count === "number" ? body.count : null,
      entity_type: body.entity_type ?? null,
      entity_id: body.entity_id ?? null,
    })
    .select("id")
    .single();
  if (error) return json({ error: error.message }, 500);

  const channels = await deliverToMember(userId, notice.id, spec, body);

  return json({ id: notice.id, channels });
});

/* --------------------------------- titles --------------------------------- */

function defaultTitle(type: string): string {
  const map: Record<string, string> = {
    connection: "New connection activity",
    marketplace: "Marketplace update",
    business: "Business update",
    event: "Event update",
    community: "Community update",
    system: "Uniklife update",
    security: "Security alert",
    payment: "Payment update",
    learning: "Learning update",
    ai: "Unik AI",
  };
  return map[type] ?? "Uniklife";
}

/* ---------------------------------- push ---------------------------------- */

/**
 * Deliver to every registered target: Expo tokens for the mobile app, Web Push
 * subscriptions for browsers.
 *
 * Two transports, one channel, because the member does not care which. A
 * partial success is reported as such rather than rounded to ok or failed.
 */
async function deliverPush(
  userId: string,
  title: string,
  text: string,
  type: string,
  body: Record<string, unknown>,
  noticeId: string,
): Promise<ChannelResult> {
  const { data: rows } = await svc()
    .from("devices")
    .select("id, push_token, platform, p256dh, auth")
    .eq("user_id", userId);

  const devices = (rows ?? []) as {
    id: string;
    push_token?: string;
    platform?: string;
    p256dh?: string | null;
    auth?: string | null;
  }[];

  const expo = devices
    .map((d) => String(d.push_token ?? "").trim())
    .filter((t) => t.startsWith("ExponentPushToken") || t.startsWith("ExpoPushToken"));

  const web: WebPushTarget[] = devices
    .filter((d) => d.p256dh && d.auth && String(d.push_token ?? "").startsWith("http"))
    .map((d) => ({
      id: d.id,
      endpoint: String(d.push_token),
      p256dh: String(d.p256dh),
      auth: String(d.auth),
    }));

  if (expo.length === 0 && web.length === 0) {
    await logPush(noticeId, userId, "skipped", "no registered device", 0, 0);
    return { status: "skipped", detail: "no registered device" };
  }

  const payload = {
    title,
    body: text,
    data: {
      noticeId: null,
      entityType: body.entity_type ?? null,
      entityId: body.entity_id ?? null,
      type,
      url: String(body.url ?? "") || `${appUrl()}/notifications`,
    },
  };

  const parts: string[] = [];
  let anyOk = false;

  if (expo.length) {
    const r = await sendExpo(expo, payload);
    parts.push(`expo ${r.detail}`);
    if (r.ok) anyOk = true;
  }

  if (web.length) {
    const r = await sendWebPush(web, payload);
    parts.push(`web ${r.sent}/${web.length}`);
    if (r.sent > 0) anyOk = true;
    // A push service answering 404/410 means the subscription is dead.
    if (r.expired.length) {
      await svc().from("devices").delete().in("id", r.expired);
      parts.push(`${r.expired.length} expired pruned`);
    }
    if (!r.sent && r.error) parts.push(r.error);
  }

  const detail = parts.join(" · ");
  await logPush(
    noticeId,
    userId,
    anyOk ? "sent" : "failed",
    detail,
    expo.length,
    web.length,
  );
  return { status: anyOk ? "sent" : "failed", detail };
}

/** Push had no comm_logs row at all, which is why the dashboard's Push tile
    read 0 sent however many devices had been reached. */
async function logPush(
  noticeId: string,
  userId: string,
  status: string,
  detail: string,
  expoTargets: number,
  webTargets: number,
): Promise<void> {
  await writeCommLog({
    channel: "push",
    direction: "outbound",
    status,
    vendor: webTargets && expoTargets ? "expo+webpush" : webTargets ? "webpush" : "expo",
    to_identity: userId,
    body_preview: `notification:${noticeId} ${detail}`.slice(0, 200),
    error: status === "failed" ? detail.slice(0, 200) : null,
    meta: {
      source: "send-notification",
      notification_id: noticeId,
      expo_targets: expoTargets,
      web_targets: webTargets,
    },
    created_by: userId,
  });
}

async function sendExpo(
  tokens: string[],
  payload: { title: string; body: string; data: Record<string, unknown> },
): Promise<{ ok: boolean; detail: string }> {
  const messages = tokens.map((to) => ({
    to,
    title: payload.title,
    body: payload.body,
    sound: "default",
    data: payload.data,
  }));

  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(Deno.env.get("EXPO_ACCESS_TOKEN")
          ? { Authorization: `Bearer ${Deno.env.get("EXPO_ACCESS_TOKEN")}` }
          : {}),
      },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return { ok: false, detail: `failed (${res.status})` };
    const out = (await res.json()) as { data?: { status?: string; message?: string }[] };
    const ok = (out.data ?? []).filter((d) => d.status === "ok").length;
    const firstErr = (out.data ?? []).find((d) => d.status !== "ok")?.message;
    return {
      ok: ok > 0,
      detail: ok > 0 ? `${ok}/${tokens.length}` : `rejected${firstErr ? `: ${firstErr}` : ""}`,
    };
  } catch (e) {
    return { ok: false, detail: `error: ${e instanceof Error ? e.message : "unknown"}` };
  }
}

/* --------------------------------- email ---------------------------------- */

async function deliverEmail(
  event: string,
  locale: string,
  vars: Record<string, string>,
  to: string,
  noticeId: string,
  userId: string,
): Promise<ChannelResult> {
  const provider = await loadDefaultProvider("email");
  if (!provider) return { status: "failed", detail: "no enabled email provider" };

  const tpl = await loadEventTemplate(event, locale, "email");
  if (!tpl) return { status: "failed", detail: `no active email template for "${event}"` };

  const subject = renderText(String(tpl.subject ?? "{{notification_title}}"), vars);
  const result = await sendEmail(provider, {
    to,
    subject,
    html: renderHtml(String(tpl.body_html ?? ""), vars),
    text: renderText(String(tpl.body_text ?? ""), vars),
    fromName: tpl.from_name ? String(tpl.from_name) : undefined,
    replyTo: tpl.reply_to ? String(tpl.reply_to) : undefined,
  });

  await writeCommLog({
    channel: "email",
    provider_id: provider.id,
    template_id: tpl.id,
    vendor: result.vendor,
    direction: "outbound",
    status: result.ok ? "sent" : "failed",
    to_identity: to,
    from_identity: String(provider.from_identity ?? ""),
    subject,
    body_preview: `notification:${noticeId} event:${event}`,
    error: result.error ?? null,
    external_id: result.external_id ?? null,
    meta: { source: "send-notification", notification_id: noticeId, event },
    created_by: userId,
  });

  return {
    status: result.ok ? "sent" : "failed",
    vendor: result.vendor,
    detail: result.error,
  };
}

/* ---------------------------------- sms ----------------------------------- */

function tplMessageType(tpl: Record<string, unknown> | null): string | undefined {
  const meta = tpl?.meta && typeof tpl.meta === "object" ? (tpl.meta as Record<string, unknown>) : {};
  return typeof meta.message_type === "string" && meta.message_type ? meta.message_type : undefined;
}

async function deliverSms(
  event: string,
  locale: string,
  vars: Record<string, string>,
  phone: string,
  noticeId: string,
  userId: string,
): Promise<ChannelResult> {
  const provider = await loadDefaultProvider("sms");
  if (!provider) return { status: "failed", detail: "no enabled SMS provider" };

  const tpl = await loadEventTemplate(event, locale, "sms");
  const text = renderText(
    String(tpl?.body_text ?? "{{app_name}}: {{notification_text}}"),
    vars,
  );

  const result = await sendSms(provider, {
    to: phone,
    text,
    templateId: tpl?.provider_tpl_id ? String(tpl.provider_tpl_id) : undefined,
    // Per-template DLT category (Airtel IQ); blank falls back to the provider's.
    messageType: tplMessageType(tpl),
  });

  await writeCommLog({
    channel: "sms",
    provider_id: provider.id,
    template_id: tpl?.id ?? null,
    vendor: result.vendor,
    direction: "outbound",
    status: result.ok ? "sent" : "failed",
    to_identity: result.to ?? phone,
    from_identity: String(provider.from_identity ?? ""),
    body_preview: `notification:${noticeId} event:${event}`,
    error: result.error ?? null,
    external_id: result.external_id ?? null,
    meta: { source: "send-notification", notification_id: noticeId, event },
    created_by: userId,
  });

  return { status: result.ok ? "sent" : "failed", vendor: result.vendor, detail: result.error };
}

/* -------------------------------- whatsapp -------------------------------- */

async function deliverWhatsApp(
  event: string,
  locale: string,
  vars: Record<string, string>,
  phone: string,
  noticeId: string,
  userId: string,
): Promise<ChannelResult> {
  const provider = await loadDefaultProvider("whatsapp");
  if (!provider) return { status: "failed", detail: "no enabled WhatsApp provider" };

  const tpl = await loadEventTemplate(event, locale, "whatsapp");
  const text = renderText(
    String(tpl?.body_text ?? "*{{notification_title}}*\n{{notification_text}}"),
    vars,
  );

  const result = await sendWhatsApp(provider, {
    to: phone,
    text,
    /* The approved template name, when the admin has recorded one. Without it
       this is a free-form send, which WhatsApp only delivers inside the 24-hour
       service window — the vendor's rejection is surfaced verbatim so that is
       distinguishable from a credential problem. */
    templateName: tpl?.provider_tpl_id ? String(tpl.provider_tpl_id) : undefined,
    params: [vars.notification_title ?? "", vars.notification_text ?? ""],
    language: locale,
  });

  await writeCommLog({
    channel: "whatsapp",
    provider_id: provider.id,
    template_id: tpl?.id ?? null,
    vendor: result.vendor,
    direction: "outbound",
    status: result.ok ? "sent" : "failed",
    to_identity: result.to ?? phone,
    from_identity: String(provider.from_identity ?? ""),
    body_preview: `notification:${noticeId} event:${event}${result.templated ? " (template)" : " (free-form)"}`,
    error: result.error ?? null,
    external_id: result.external_id ?? null,
    meta: { source: "send-notification", notification_id: noticeId, event, templated: !!result.templated },
    created_by: userId,
  });

  return { status: result.ok ? "sent" : "failed", vendor: result.vendor, detail: result.error };
}
