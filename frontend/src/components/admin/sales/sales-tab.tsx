"use client";

/**
 * Sales — the offline purchase desk.
 *
 * A member requests a level or a course; they pay outside the app (UPI, bank,
 * cash…); staff confirm it here. Confirming grants the level or course and
 * credits the affiliate's one-time commission in the same database call, so
 * there is no second step to forget. Walk-in sales that never had a request go
 * through "Record a sale".
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Undo2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Modal } from "@/components/ui/modal";
import { formatInr } from "@/lib/affiliates";
import { searchMemberDirectory, type DirectoryPerson } from "@/lib/messaging-admin";
import { fetchCatalog } from "@/lib/purchases";
import {
  confirmPurchase,
  listPurchaseRequests,
  recordSale,
  refundPurchase,
  rejectPurchase,
} from "@/lib/purchases-admin";
import { toast } from "@/lib/store";
import { JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";
import { cn } from "@/lib/utils";
import type { AdminPurchaseRow } from "@/lib/purchases-admin";
import type { PurchaseStatus } from "@/lib/purchases";
import { NoteModal, when } from "../affiliate-bits";
import { Pill, Table, type Tone } from "../widgets";
import { LevelChip, PAY_METHODS, type PayMethod } from "./sales-shared";

type PurchaseRow = AdminPurchaseRow;
const memberName = (r: PurchaseRow) => r.buyerName || (r.buyerHandle ? `@${r.buyerHandle}` : "Member");

type Filter = PurchaseStatus | "all";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "paid", label: "Paid" },
  { id: "rejected", label: "Rejected" },
  { id: "refunded", label: "Refunded" },
  { id: "all", label: "All" },
];
const STATUS_TONE: Record<string, Tone> = {
  pending: "warning",
  paid: "success",
  rejected: "danger",
  refunded: "muted",
  cancelled: "muted",
};

type Catalog = Awaited<ReturnType<typeof fetchCatalog>>["data"];

export function SalesTab({
  canWrite,
  onChanged,
}: {
  canWrite: boolean;
  /** Reload the affiliate data — a confirmation writes a ledger credit. */
  onChanged: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("pending");
  const [rows, setRows] = useState<PurchaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  const [payRow, setPayRow] = useState<PurchaseRow | null>(null);
  const [rejectRow, setRejectRow] = useState<PurchaseRow | null>(null);
  const [refundRow, setRefundRow] = useState<PurchaseRow | null>(null);
  const [recording, setRecording] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listPurchaseRequests({ status: filter });
      setRows(res.data);
      setError(res.error ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read sales");
    }
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetchCatalog()
      .then((res) => setCatalog(res.error ? null : res.data))
      .catch(() => setCatalog(null));
  }, []);

  const courseTitle = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of catalog?.courses ?? []) m.set(c.courseId, c.title);
    return m;
  }, [catalog]);

  const after = () => {
    void load();
    onChanged();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-full px-3 py-1 text-[12px] font-semibold transition",
                filter === f.id ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <button type="button" className={btn("soft", "sm")} onClick={() => void load()}>
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
          </button>
          {canWrite && (
            <button type="button" className={btn("primary", "sm")} onClick={() => setRecording(true)}>
              <Plus className="size-3.5" /> Record a sale
            </button>
          )}
        </div>
      </div>

      {!canWrite && (
        <p className="text-[12px] text-warning">Read-only — confirming, rejecting and refunding need finance.write.</p>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin text-brand" /> Reading sales…
        </div>
      ) : error ? (
        <EmptyState
          icon={Receipt}
          title="Could not read sales"
          description={error}
          action={
            <button type="button" className={btn("soft", "sm")} onClick={() => void load()}>
              <RefreshCw className="size-3.5" /> Try again
            </button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={filter === "pending" ? "No requests waiting" : "Nothing here"}
          description={
            filter === "pending"
              ? "When a member requests a level or a course it appears here until someone confirms payment."
              : "No sales match this filter."
          }
        />
      ) : (
        <Table head={["Member", "Item", "Price", "Requested", "Affiliate", "Status", ""]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="grid size-7 place-items-center rounded-full bg-card-2 text-[11px] font-bold">
                    {memberName(r).replace("@", "").slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold">{memberName(r)}</span>
                    {r.buyerName && r.buyerHandle && (
                      <span className="block text-[10px] text-ink-3">@{r.buyerHandle}</span>
                    )}
                  </span>
                </div>
              </td>
              <td className="px-4 py-3">
                {r.kind === "level" ? (
                  <LevelChip level={r.level} />
                ) : (
                  <span className="text-[13px]">
                    {r.courseTitle ?? (r.courseId && courseTitle.get(r.courseId)) ?? "Course"}
                  </span>
                )}
              </td>
              <td className="px-4 py-3 tabular-nums">
                {formatInr(r.amountPaidInr ?? r.priceInr)}
                {r.paymentMethod && (
                  <p className="text-[10px] text-ink-3">
                    {r.paymentMethod.toUpperCase()}
                    {r.paymentRef ? ` · ${r.paymentRef}` : ""}
                  </p>
                )}
              </td>
              <td className="px-4 py-3 text-[12px] text-ink-2">{r.createdAt ? when(r.createdAt) : "—"}</td>
              <td className="px-4 py-3">
                {r.affiliateCode ? (
                  <span className="font-mono text-[12px]">{r.affiliateCode}</span>
                ) : (
                  <span className="text-[11px] text-ink-3">No affiliate</span>
                )}
              </td>
              <td className="px-4 py-3">
                <Pill tone={STATUS_TONE[r.status] ?? "muted"}>{r.status}</Pill>
                {r.note && <p className="mt-1 max-w-[200px] text-[10px] text-ink-3">{r.note}</p>}
              </td>
              <td className="px-4 py-3 text-right">
                {canWrite && r.status === "pending" && (
                  <div className="flex justify-end gap-1.5">
                    <button type="button" className={btn("primary", "sm")} onClick={() => setPayRow(r)}>
                      <CheckCircle2 className="size-3.5" /> Mark paid
                    </button>
                    <button type="button" className={btn("ghost", "sm")} onClick={() => setRejectRow(r)}>
                      <Ban className="size-3.5" /> Reject
                    </button>
                  </div>
                )}
                {canWrite && r.status === "paid" && (
                  <button type="button" className={btn("soft", "sm")} onClick={() => setRefundRow(r)}>
                    <Undo2 className="size-3.5" /> Refund
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}

      {payRow && (
        <MarkPaidModal
          row={payRow}
          onClose={() => setPayRow(null)}
          onDone={() => {
            setPayRow(null);
            after();
          }}
        />
      )}

      <NoteModal
        open={Boolean(rejectRow)}
        title="Reject this request"
        sub={rejectRow ? `${memberName(rejectRow)} — nothing is granted and no commission is credited.` : undefined}
        label="Reason (the member sees this)"
        placeholder="e.g. No payment received within 7 days."
        confirmLabel="Reject request"
        danger
        required
        onClose={() => setRejectRow(null)}
        onConfirm={async (reason) => {
          if (!rejectRow) return;
          const res = await rejectPurchase(rejectRow.id, reason);
          if (!res.ok) return toast(res.error || "Could not reject", "danger");
          toast("Request rejected", "info");
          setRejectRow(null);
          after();
        }}
      />

      <NoteModal
        open={Boolean(refundRow)}
        title="Refund this sale"
        sub={
          refundRow
            ? `${formatInr(refundRow.amountPaidInr ?? refundRow.priceInr)} from ${memberName(refundRow)}. This reverses the affiliate's commission. It does NOT remove the level or course — change that on the member's profile if needed.`
            : undefined
        }
        label="Why it is being refunded"
        placeholder="e.g. Paid twice — refunded the duplicate UPI transfer."
        confirmLabel="Record refund"
        danger
        required
        onClose={() => setRefundRow(null)}
        onConfirm={async (reason) => {
          if (!refundRow) return;
          const res = await refundPurchase(refundRow.id, reason);
          if (!res.ok) return toast(res.error || "Could not record the refund", "danger");
          toast("Refund recorded — affiliate commission reversed", "info");
          setRefundRow(null);
          after();
        }}
      />

      {recording && (
        <RecordSaleModal
          catalog={catalog}
          onClose={() => setRecording(false)}
          onDone={() => {
            setRecording(false);
            after();
          }}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------- mark paid -- */

function MarkPaidModal({
  row,
  onClose,
  onDone,
}: {
  row: PurchaseRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(String(row.priceInr || ""));
  const [method, setMethod] = useState<PayMethod>("upi");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const amountInr = Number(amount);
    if (!Number.isFinite(amountInr) || amountInr < 0) return toast("Enter the amount received", "danger");
    setBusy(true);
    const res = await confirmPurchase({ requestId: row.id, amountInr, method, ref: ref.trim() || null });
    setBusy(false);
    if (!res.ok) return toast(res.error || "Could not confirm the payment", "danger");
    toast(
      row.affiliateCode
        ? `Paid. Access granted and ${row.affiliateCode}'s commission credited.`
        : "Paid. Access granted.",
      "success",
    );
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Mark as paid"
      sub={`${memberName(row)} — confirming grants the ${row.kind} and credits any affiliate commission.`}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className={btn("ghost", "sm")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void submit()}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Confirm payment
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Amount received ₹">
          <input className="input" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <MethodRef method={method} setMethod={setMethod} refValue={ref} setRef={setRef} />
      </div>
    </Modal>
  );
}

function MethodRef({
  method,
  setMethod,
  refValue,
  setRef,
}: {
  method: PayMethod;
  setMethod: (m: PayMethod) => void;
  refValue: string;
  setRef: (s: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Method">
        <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
          {PAY_METHODS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reference" hint="UTR, receipt no.">
        <input className="input" value={refValue} onChange={(e) => setRef(e.target.value)} placeholder="Optional" />
      </Field>
    </div>
  );
}

/* -------------------------------------------------------- record a sale -- */

function RecordSaleModal({
  catalog,
  onClose,
  onDone,
}: {
  catalog: Catalog | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<DirectoryPerson[]>([]);
  const [searching, setSearching] = useState(false);
  const [member, setMember] = useState<DirectoryPerson | null>(null);
  const [kind, setKind] = useState<"level" | "course">("level");
  const [level, setLevel] = useState<JourneyKey>(JOURNEY_STAGES[0].key);
  const [courseId, setCourseId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PayMethod>("upi");
  const [ref, setRef] = useState("");
  const [affiliate, setAffiliate] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (member) return;
    const t = setTimeout(async () => {
      if (!q.trim()) return setPeople([]);
      setSearching(true);
      const res = await searchMemberDirectory(q, 8);
      setPeople(res.people);
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q, member]);

  /* Prefill the amount from the price list whenever the item changes. */
  useEffect(() => {
    const price =
      kind === "level"
        ? catalog?.levels.find((l) => l.level === level)?.priceInr
        : catalog?.courses.find((c) => c.courseId === courseId)?.priceInr;
    setAmount(price ? String(price) : "");
  }, [kind, level, courseId, catalog]);

  async function submit() {
    if (!member) return toast("Choose the member first", "danger");
    if (kind === "course" && !courseId) return toast("Choose a course", "danger");
    const amountInr = Number(amount);
    if (!Number.isFinite(amountInr) || amountInr < 0) return toast("Enter the amount received", "danger");
    setBusy(true);
    const res = await recordSale({
      userId: member.id,
      kind,
      level: kind === "level" ? level : null,
      courseId: kind === "course" ? courseId : null,
      amountInr,
      method,
      ref: ref.trim() || null,
      affiliateCode: affiliate.trim() || null,
    });
    setBusy(false);
    if (!res.ok) return toast(res.error || "Could not record the sale", "danger");
    toast("Sale recorded and access granted", "success");
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Record a sale"
      sub="For a payment taken without a request in the app. Grants access and credits the affiliate, if any."
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className={btn("ghost", "sm")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "sm")} disabled={busy || !member} onClick={() => void submit()}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Record sale
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Member">
          {member ? (
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <span className="text-[13px] font-semibold">
                {member.name}
                <span className="ml-2 text-[11px] font-normal text-ink-3">{member.email ?? member.handle ?? ""}</span>
              </span>
              <button type="button" className={btn("ghost", "sm")} onClick={() => setMember(null)}>
                Change
              </button>
            </div>
          ) : (
            <div>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-4 text-ink-3" />
                <input
                  className="input input-search-sm pl-8"
                  placeholder="Name, handle or email"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              {searching && <p className="mt-1 text-[11px] text-ink-3">Searching…</p>}
              {people.length > 0 && (
                <ul className="mt-1 max-h-48 overflow-auto rounded-lg border border-line">
                  {people.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-card-2"
                        onClick={() => setMember(p)}
                      >
                        <span>
                          {p.name} <span className="text-[11px] text-ink-3">{p.email ?? p.handle ?? ""}</span>
                        </span>
                        <LevelChip level={p.programme} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Field>

        <Field label="What was sold">
          <div className="flex gap-1.5">
            {(["level", "course"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-semibold",
                  kind === k ? "bg-brand text-white" : "bg-card-2 text-ink-2",
                )}
              >
                {k === "level" ? "Membership level" : "Course"}
              </button>
            ))}
          </div>
        </Field>

        {kind === "level" ? (
          <Field label="Level">
            <select className="input" value={level} onChange={(e) => setLevel(e.target.value as JourneyKey)}>
              {JOURNEY_STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.code}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Course">
            <select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Choose a course…</option>
              {(catalog?.courses ?? []).map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.title}
                  {c.priceInr ? ` — ${formatInr(c.priceInr)}` : ""}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Amount received ₹">
          <input className="input" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <MethodRef method={method} setMethod={setMethod} refValue={ref} setRef={setRef} />
        <Field label="Affiliate code" hint="Optional">
          <input
            className="input font-mono"
            value={affiliate}
            onChange={(e) => setAffiliate(e.target.value.toUpperCase())}
            placeholder="Leave blank if nobody referred them"
          />
        </Field>
      </div>
    </Modal>
  );
}
