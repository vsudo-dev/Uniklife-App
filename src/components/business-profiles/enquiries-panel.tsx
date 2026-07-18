"use client";

/**
 * Business workspace → Enquiries.
 *
 * Every "Request a quote" on one of this business's products lands here (and in
 * Messages). The seller works the pipeline: New → Responded → Quoted → Closed.
 * Status writes are RLS-guarded to the business owner/members.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Loader2, MessageCircle, Package } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentTabs } from "@/components/ui/tabs";
import { StatTile } from "@/components/ui/stat-tile";
import { loadBusinessEnquiries, setEnquiryStatus, type ProductEnquiry } from "@/lib/rfq";
import type { MyBusiness } from "@/lib/business-profiles";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const FILTERS = [
  { id: "new", label: "New" },
  { id: "responded", label: "Responded" },
  { id: "quoted", label: "Quoted" },
  { id: "closed", label: "Closed" },
  { id: "all", label: "All" },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

const STATUS_CLS: Record<ProductEnquiry["status"], string> = {
  new: "bg-market/10 text-market",
  responded: "bg-brand/10 text-brand",
  quoted: "bg-warning/10 text-warning",
  closed: "bg-card-2 text-ink-3",
};

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function EnquiriesPanel({ business }: { business: MyBusiness }) {
  const router = useRouter();
  const [rows, setRows] = useState<ProductEnquiry[]>([]);
  const [people, setPeople] = useState<Record<string, { name: string; avatar?: string }>>({});
  const [products, setProducts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterId>("new");
  const [busyId, setBusyId] = useState<string | null>(null);
  const hasLoaded = useRef(false);

  const load = useCallback(async () => {
    if (!business.id) {
      setLoading(false);
      return;
    }
    if (!hasLoaded.current) setLoading(true);
    const list = await loadBusinessEnquiries(business.id);
    setRows(list);
    hasLoaded.current = true;
    setLoading(false);

    // Resolve enquirer names + product titles in one round-trip each.
    if (!supabase || list.length === 0) return;
    const userIds = [...new Set(list.map((r) => r.fromUserId).filter(Boolean))];
    const productIds = [...new Set(list.map((r) => r.productId).filter(Boolean))] as string[];
    if (userIds.length) {
      const { data } = await supabase.from("profiles").select("id,name,avatar_url").in("id", userIds);
      const map: Record<string, { name: string; avatar?: string }> = {};
      for (const p of data ?? []) {
        const row = p as { id: string; name?: string; avatar_url?: string };
        map[row.id] = { name: row.name || "Member", avatar: row.avatar_url || undefined };
      }
      setPeople(map);
    }
    if (productIds.length) {
      const { data } = await supabase.from("products").select("id,title").in("id", productIds);
      const map: Record<string, string> = {};
      for (const p of data ?? []) {
        const row = p as { id: string; title?: string };
        map[row.id] = row.title || "Product";
      }
      setProducts(map);
    }
  }, [business.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { new: 0, responded: 0, quoted: 0, closed: 0, all: rows.length };
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  async function move(row: ProductEnquiry, status: ProductEnquiry["status"]) {
    setBusyId(row.id);
    const { error } = await setEnquiryStatus(row.id, status);
    setBusyId(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
    toast(`Marked ${status}`, "success");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">Enquiries</h2>
          <p className="text-[12px] text-ink-3">
            Buyer requests on your products and business — reply in Messages and move them along
          </p>
        </div>
        {counts.new > 0 && (
          <Chip className="bg-market/10 font-semibold text-market">{counts.new} new</Chip>
        )}
      </div>

      {/* Pipeline at a glance */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="card p-3"><StatTile value={counts.all} label="Total" /></div>
        <div className="card p-3"><StatTile value={counts.new} label="Awaiting reply" /></div>
        <div className="card p-3"><StatTile value={counts.quoted} label="Quoted" /></div>
        <div className="card p-3">
          <StatTile
            value={counts.all ? `${Math.round(((counts.quoted + counts.closed) / counts.all) * 100)}%` : "—"}
            label="Worked"
          />
        </div>
      </div>

      <SegmentTabs
        items={FILTERS.map((f) => ({
          id: f.id,
          label: f.label,
          badge: counts[f.id] || undefined,
        }))}
        value={filter}
        onChange={(v) => setFilter(v as FilterId)}
      />

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" />
          <span className="text-[13px]">Loading enquiries…</span>
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={filter === "new" ? "No new enquiries" : "Nothing here"}
          description="When someone requests a quote on your products, it lands here and in Messages."
        />
      ) : (
        <div className="card divide-y divide-line">
          {shown.map((r) => {
            const who = people[r.fromUserId];
            const title = r.productId ? products[r.productId] : undefined;
            return (
              <div key={r.id} className="p-3.5">
                <div className="flex items-start gap-3">
                  <Avatar name={who?.name || "Member"} src={who?.avatar} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="text-[13px] font-bold">{who?.name || "Member"}</p>
                      <span className="text-[11px] text-ink-3">{timeAgo(r.createdAt)}</span>
                      <Chip className={cn("font-semibold capitalize", STATUS_CLS[r.status])}>
                        {r.status}
                      </Chip>
                    </div>
                    {title && (
                      <p className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-ink-2">
                        <Package className="size-3.5 shrink-0 text-market" /> {title}
                      </p>
                    )}
                    {r.quantity && (
                      <p className="mt-0.5 text-[12px] text-ink-2">
                        Quantity: <span className="font-semibold">{r.quantity}</span>
                      </p>
                    )}
                    {r.message && (
                      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{r.message}</p>
                    )}

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => router.push("/messages")}
                        className={btn("outline", "sm")}
                      >
                        <MessageCircle className="size-3.5" /> Open chat
                      </button>
                      {r.status === "new" && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void move(r, "responded")}
                          className={btn("soft", "sm")}
                        >
                          Mark responded
                        </button>
                      )}
                      {(r.status === "new" || r.status === "responded") && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void move(r, "quoted")}
                          className={btn("market", "sm")}
                        >
                          Mark quoted
                        </button>
                      )}
                      {r.status !== "closed" && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void move(r, "closed")}
                          className={btn("ghost", "sm")}
                        >
                          Close
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
