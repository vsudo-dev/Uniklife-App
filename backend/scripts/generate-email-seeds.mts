/* Generate the starter email templates migration.
 *
 *   node --experimental-strip-types backend/scripts/generate-email-seeds.mts
 *
 * The seeded body_html is compiled by the SAME function the studio uses
 * (src/lib/email-design.ts), so a seeded template and one saved from the
 * designer render identically. Hand-writing the HTML in SQL would have made
 * the compiler a second source of truth and guaranteed drift.
 *
 * Re-run this after changing compileEmailDesign() or the starter designs, then
 * commit the regenerated migration.
 */

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  compileEmailDesign,
  designToText,
  starterDesign,
  STARTER_SUBJECTS,
} from "../../frontend/src/lib/email-design.ts";

/* otp_login is deliberately absent: migration 0139 tags the live
   auth.otp.email template to it, and a second is_default row would collide. */
const EVENTS = [
  { event: "welcome", name: "Welcome email", category: "lifecycle" },
  { event: "follow_up", name: "Follow-up nudge", category: "lifecycle" },
  { event: "password_reset", name: "Password reset", category: "auth" },
  { event: "email_verify", name: "Verify email", category: "auth" },
  { event: "subscription_started", name: "Subscription started", category: "subscription" },
  { event: "subscription_expiring", name: "Subscription expiring", category: "subscription" },
  { event: "payment_succeeded", name: "Payment receipt", category: "subscription" },
  { event: "payment_failed", name: "Payment failed", category: "subscription" },
  { event: "rfq_received", name: "New RFQ", category: "marketplace" },
  { event: "staff_invite", name: "Staff invite", category: "system" },
];

const q = (v: string) => `'${v.replace(/'/g, "''")}'`;

const rows = EVENTS.map(({ event, name, category }) => {
  const design = starterDesign(event);
  const subject = STARTER_SUBJECTS[event]?.subject ?? "";
  const preview = STARTER_SUBJECTS[event]?.preview ?? "";
  const html = compileEmailDesign(design, preview);
  const text = designToText(design);
  const vars = [...new Set([...`${subject} ${html}`.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]))];

  return `(
  'email', ${q(`email.${event}`)}, ${q(name)}, ${q(category)}, ${q(event)}, true,
  ${q(subject)}, ${q(preview)},
  ${q(html)},
  ${q(text)},
  ${q(JSON.stringify(vars))}::jsonb,
  ${q(JSON.stringify(design))}::jsonb,
  'en', 'active'
)`;
}).join(",\n");

const sql = `-- ============================================================================
--  0140_email_starter_templates.sql
--  Ten ready-to-send email templates, one per common event.
--
--  GENERATED — do not hand-edit. Produced by:
--    node --experimental-strip-types backend/scripts/generate-email-seeds.mts
--  body_html comes from compileEmailDesign() in src/lib/email-design.ts, the
--  same compiler the studio runs on save, so seeded and edited templates are
--  byte-identical in structure.
--
--  Seeded as status='active' + is_default so each event works out of the box.
--  Existing rows with the same key are left alone: an admin's edits outrank a
--  re-run of this migration.
-- ============================================================================

insert into public.comm_templates (
  channel, key, name, category, event_key, is_default,
  subject, preview_text, body_html, body_text, variables, design, locale, status
) values
${rows}
on conflict (key) do nothing;
`;

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "supabase", "migrations", "0140_email_starter_templates.sql");
writeFileSync(out, sql, "utf8");
console.log(`Wrote ${out} — ${EVENTS.length} templates`);
