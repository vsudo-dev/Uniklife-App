"use client";

/**
 * Reports — exports that actually produce a file.
 *
 * This replaces seven cards whose PDF / Excel / CSV buttons called
 * `toast("<name> exported (PDF)")` and wrote nothing at all. A Platform Owner
 * clicking "Revenue report → PDF" got a green success message and no file,
 * which is the same defect already recorded against Audit Logs (an Export that
 * toasted success over `AUDIT_LOG = []`) and against the original bulk import.
 *
 * WHY CSV ONLY
 *
 * The old buttons offered PDF and Excel as well. Neither existed, and neither
 * is free: a real .xlsx needs a writer in the bundle and a real PDF needs a
 * layout for every report. Offering three formats and delivering one would
 * repeat the original problem in a smaller way. CSV opens in Excel, Sheets and
 * Numbers, so it is the honest version of all three — and the button says CSV,
 * so nobody is told they are getting something else.
 *
 * Each report is gated on the permission for the data it contains, not on
 * `reports.view` alone. Someone who may see reports but not revenue must not be
 * able to export revenue, and the RLS on the underlying tables would return an
 * empty file rather than an error — a silent, misleading success.
 */

import { useState } from "react";
import { Download, FileSpreadsheet, Loader2, ShieldAlert } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/store";
import { downloadCsv } from "@/lib/admin-overview";
import { Panel, SectionHead } from "./widgets";
import { useStaffAccess } from "./staff-access";

type ReportDef = {
  id: string;
  label: string;
  sub: string;
  /** The permission for the DATA, not for reporting in general. */
  permission: string;
  run: () => Promise<{ head: string[]; rows: (string | number)[][] }>;
};

const MAX_ROWS = 10000;

function csv(head: string[], rows: (string | number)[][]): string {
  return [head, ...rows]
    .map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

async function grab(table: string, columns: string, order: string) {
  if (!supabase) throw new Error("Not connected");
  const { data, error } = await supabase
    .from(table)
    .select(columns)
    .order(order, { ascending: false })
    .limit(MAX_ROWS);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as Record<string, unknown>[];
}

const v = (x: unknown): string | number =>
  x == null ? "" : typeof x === "number" ? x : typeof x === "string" ? x : JSON.stringify(x);

const REPORTS: ReportDef[] = [
  {
    id: "users",
    label: "Members",
    sub: "Every account, with level, location and business",
    permission: "users.view",
    run: async () => {
      const rows = await grab(
        "profiles",
        "handle, name, phone, city, district, company, uniklife_journey, created_at",
        "created_at",
      );
      return {
        head: ["Handle", "Name", "Phone", "City", "District", "Business", "Level", "Joined"],
        rows: rows.map((r) => [
          v(r.handle), v(r.name), v(r.phone), v(r.city), v(r.district),
          v(r.company), v(r.uniklife_journey), v(r.created_at),
        ]),
      };
    },
  },
  {
    id: "businesses",
    label: "Businesses",
    sub: "The directory, as it stands",
    permission: "businesses.view",
    run: async () => {
      const rows = await grab(
        "businesses",
        "name, slug, category, city, district, phone, email, status, published, created_at",
        "created_at",
      );
      return {
        head: ["Name", "Slug", "Category", "City", "District", "Phone", "Email", "Status", "Published", "Created"],
        rows: rows.map((r) => [
          v(r.name), v(r.slug), v(r.category), v(r.city), v(r.district),
          v(r.phone), v(r.email), v(r.status), r.published ? "yes" : "no", v(r.created_at),
        ]),
      };
    },
  },
  {
    id: "revenue",
    label: "Revenue",
    sub: "Payments taken, with gateway and status",
    permission: "finance.view_revenue",
    run: async () => {
      const rows = await grab(
        "payments",
        "email, amount_inr, discount_inr, currency, status, gateway_vendor, method, coupon_code, created_at",
        "created_at",
      );
      return {
        head: ["Email", "Amount (₹)", "Discount (₹)", "Currency", "Status", "Gateway", "Method", "Coupon", "When"],
        rows: rows.map((r) => [
          v(r.email), v(r.amount_inr), v(r.discount_inr), v(r.currency),
          v(r.status), v(r.gateway_vendor), v(r.method), v(r.coupon_code), v(r.created_at),
        ]),
      };
    },
  },
  {
    id: "learning",
    label: "Learning",
    sub: "Course enrolments",
    permission: "learning.view",
    run: async () => {
      const rows = await grab("enrollments", "course_id, user_id, enrolled_at", "enrolled_at");
      return {
        head: ["Course", "Member", "Enrolled"],
        rows: rows.map((r) => [v(r.course_id), v(r.user_id), v(r.enrolled_at)]),
      };
    },
  },
  {
    id: "communities",
    label: "Communities",
    sub: "Every space and its member count",
    permission: "communities.view",
    run: async () => {
      const rows = await grab(
        "communities",
        "name, slug, district, member_count, verified, created_at",
        "created_at",
      );
      return {
        head: ["Name", "Slug", "District", "Members", "Verified", "Created"],
        rows: rows.map((r) => [
          v(r.name), v(r.slug), v(r.district), v(r.member_count),
          r.verified ? "yes" : "no", v(r.created_at),
        ]),
      };
    },
  },
  {
    id: "support",
    label: "Support",
    sub: "Tickets and how they were handled",
    permission: "support.view",
    run: async () => {
      const rows = await grab(
        "support_tickets",
        "ref, subject, requester_email, priority, status, created_at, first_reply_at, resolved_at, csat",
        "created_at",
      );
      return {
        head: ["Ref", "Subject", "Requester", "Priority", "Status", "Opened", "First reply", "Resolved", "CSAT"],
        rows: rows.map((r) => [
          v(r.ref), v(r.subject), v(r.requester_email), v(r.priority), v(r.status),
          v(r.created_at), v(r.first_reply_at), v(r.resolved_at), v(r.csat),
        ]),
      };
    },
  },
  {
    id: "crm",
    label: "CRM pipeline",
    sub: "Leads and where each one has got to",
    permission: "crm.view",
    run: async () => {
      const rows = await grab(
        "crm_leads",
        "name, company, email, phone, city, source, stage, value_paise, next_follow_up_at, created_at",
        "created_at",
      );
      return {
        head: ["Name", "Business", "Email", "Phone", "City", "Source", "Stage", "Value (₹)", "Follow-up", "Created"],
        rows: rows.map((r) => [
          v(r.name), v(r.company), v(r.email), v(r.phone), v(r.city), v(r.source),
          v(r.stage), typeof r.value_paise === "number" ? r.value_paise / 100 : 0,
          v(r.next_follow_up_at), v(r.created_at),
        ]),
      };
    },
  },
  {
    id: "audit",
    label: "Audit trail",
    sub: "What staff did, and when",
    permission: "audit.view",
    run: async () => {
      const rows = await grab("audit_logs", "action, entity, entity_id, actor_id, created_at", "created_at");
      return {
        head: ["Action", "Entity", "Entity id", "Actor", "When"],
        rows: rows.map((r) => [v(r.action), v(r.entity), v(r.entity_id), v(r.actor_id), v(r.created_at)]),
      };
    },
  },
];

export function ReportsAdmin() {
  const { can } = useStaffAccess();
  const [running, setRunning] = useState<string | null>(null);

  const allowed = REPORTS.filter((r) => can(r.permission));

  async function run(def: ReportDef) {
    if (running) return;
    setRunning(def.id);
    try {
      const { head, rows } = await def.run();
      if (!rows.length) {
        // Not an error, and not a silent success either — a file with only a
        // header row is a confusing thing to be handed.
        toast(`Nothing to export — the ${def.label.toLowerCase()} report is empty`, "info");
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(`${def.id}-report-${stamp}.csv`, csv(head, rows));
      toast(
        rows.length >= MAX_ROWS
          ? `Exported the newest ${MAX_ROWS.toLocaleString()} rows`
          : `Exported ${rows.length.toLocaleString()} row(s)`,
        "success",
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export failed", "danger");
    } finally {
      setRunning(null);
    }
  }

  if (!allowed.length) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No reports available to you"
        description="Each report needs the permission for the data inside it. Ask a Platform Owner to widen your role."
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Reports"
        sub={`CSV exports, straight from the database — opens in Excel, Sheets or Numbers${
          allowed.length < REPORTS.length
            ? `. ${REPORTS.length - allowed.length} more need a permission you do not have.`
            : ""
        }`}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {allowed.map((r) => (
          <Panel key={r.id} title={r.label} sub={r.sub}>
            <button
              onClick={() => void run(r)}
              disabled={running !== null}
              className={btn("soft", "sm")}
            >
              {running === r.id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              {running === r.id ? "Building…" : "Download CSV"}
            </button>
          </Panel>
        ))}
      </div>
      <p className="flex items-start gap-1.5 text-[11px] text-ink-3">
        <FileSpreadsheet className="mt-0.5 size-3.5 shrink-0" />
        Capped at the newest {MAX_ROWS.toLocaleString()} rows per report. Rows you are not entitled to see
        are filtered by the database, so an export never contains more than the screen would.
      </p>
    </div>
  );
}
