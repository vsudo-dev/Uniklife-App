"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  Crown,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Chip, Verified } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmDialog } from "@/lib/confirm";
import {
  deleteBusiness,
  getActiveBusinessId,
  listAddonPricing,
  listMyBusinesses,
  planLabel,
  roleLabel,
  setActiveBusinessId,
  setPrimaryBusinessId,
  type AddonPrice,
  type BusinessQuota,
  type MyBusiness,
  getBusinessQuota,
} from "@/lib/business-profiles";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BusinessSwitcher } from "./business-switcher";

export function BusinessProfilesScreen() {
  const authUser = useStore((s) => s.authUser);
  /** Stable primitive — never put store objects/arrays in effect deps */
  const authId = authUser?.id ?? null;
  const userBusinessId = useStore((s) => s.userBusiness.id || null);

  const [list, setList] = useState<MyBusiness[]>([]);
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [quota, setQuota] = useState<BusinessQuota | null>(null);
  const [addons, setAddons] = useState<AddonPrice[]>([]);
  /** true only until the first successful/failed load for this authId */
  const [booted, setBooted] = useState(false);
  const [settingPrimary, setSettingPrimary] = useState<string | null>(null);

  const authIdRef = useRef(authId);
  authIdRef.current = authId;
  const userBusinessIdRef = useRef(userBusinessId);
  userBusinessIdRef.current = userBusinessId;
  /** Tracks which authId we already finished loading for */
  const bootedForRef = useRef<string | null>(null);
  const fetchSeq = useRef(0);

  const applyList = useCallback((biz: MyBusiness[], activeId: string | null) => {
    setList(biz);
    const ubId = userBusinessIdRef.current;
    const resolved =
      (activeId && biz.some((b) => b.id === activeId) ? activeId : null) ||
      (ubId && biz.some((b) => b.id === ubId) ? ubId : null) ||
      biz[0]?.id ||
      null;
    setPrimaryId(resolved);
  }, []);

  const load = useCallback(async (opts?: { fresh?: boolean }) => {
    const uid = authIdRef.current;
    const seq = ++fetchSeq.current;
    try {
      const [biz, q, a, activeId] = await Promise.all([
        listMyBusinesses(uid, opts?.fresh ? { fresh: true } : undefined),
        getBusinessQuota(uid),
        listAddonPricing(),
        getActiveBusinessId(uid),
      ]);
      if (seq !== fetchSeq.current) return; // superseded
      if (authIdRef.current !== uid) return; // auth changed mid-flight
      applyList(biz, activeId);
      setQuota(q);
      setAddons(a);
    } catch {
      if (seq !== fetchSeq.current) return;
      toast("Could not load businesses — try again", "danger");
      setList([]);
    } finally {
      if (seq === fetchSeq.current) {
        bootedForRef.current = uid;
        setBooted(true);
      }
    }
  }, [applyList]);

  // ONE load per signed-in user id. Never re-run on store.businesses / live /
  // userBusiness churn — that caused permanent skeleton flicker.
  useEffect(() => {
    if (!authId) {
      setBooted(true);
      setList([]);
      setQuota(null);
      return;
    }
    // Already booted this user (e.g. soft remount) — soft refresh, no skeleton
    if (bootedForRef.current === authId) {
      void load({ fresh: false });
      return;
    }
    setBooted(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally only authId
  }, [authId]);

  const loading = !!authId && !booted;

  const canCreate = quota ? quota.remaining === -1 || quota.remaining > 0 : true;

  const summary = useMemo(() => {
    const verified = list.filter((b) => b.verified).length;
    const published = list.filter((b) => b.published && b.status === "active").length;
    const totalFans = list.reduce((n, b) => n + (b.fanCount || 0), 0);
    return { verified, published, totalFans, count: list.length };
  }, [list]);

  async function makePrimary(b: MyBusiness) {
    if (!/^[0-9a-f-]{36}$/i.test(b.id)) {
      toast("Save this business to the cloud before setting primary", "info");
      return;
    }
    setSettingPrimary(b.id);
    const res = await setPrimaryBusinessId(b.id, authUser?.id);
    setSettingPrimary(null);
    if (!res.ok) {
      toast(res.error || "Could not set primary business", "danger");
      return;
    }
    setPrimaryId(b.id);
    toast(`${b.name} is now your primary business on your profile`, "success");
    void load({ fresh: true });
  }

  if (!authUser) {
    return (
      <div className="ub-biz-manage mx-auto flex min-h-[50dvh] w-full max-w-lg items-center justify-center px-1">
        <div className="ub-biz-gate w-full">
          <span className="ub-biz-gate-icon" aria-hidden>
            <Building2 className="size-6" strokeWidth={1.75} />
          </span>
          <p className="ub-biz-eyebrow">Business community</p>
          <h1 className="ub-biz-gate-title">Manage your companies</h1>
          <p className="ub-biz-gate-copy">
            Sign in to create business profiles, set a primary listing, and open CRM workspaces.
          </p>
          <Link
            href="/login?next=/businesses"
            className={cn(btn("primary", "lg"), "mt-5 inline-flex min-h-11 w-full justify-center sm:w-auto")}
          >
            Sign in to continue
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ub-biz-manage mx-auto w-full max-w-5xl">
      {/* ── Page header ─────────────────────────────────────── */}
      <header className="ub-biz-head">
        <div className="ub-biz-head-copy">
          <p className="ub-biz-eyebrow">Business profiles</p>
          <h1 className="ub-biz-title">Your businesses</h1>
          <p className="ub-biz-sub">
            Run every company from one place — set a{" "}
            <strong className="font-semibold text-ink">Primary</strong> for your
            personal profile, open a workspace, or publish to the directory.
          </p>
        </div>
        <div className="ub-biz-head-actions">
          <div className="min-w-0 sm:min-w-[13.5rem]">
            <BusinessSwitcher className="w-full" stayOnManage />
          </div>
          <Link
            href={canCreate ? "/businesses/new" : "/pricing"}
            className={cn(
              btn("primary", "md"),
              "ub-biz-cta min-h-10 w-full justify-center sm:w-auto",
            )}
          >
            <Plus className="size-4" strokeWidth={2.25} />
            {canCreate ? "Create business" : "Upgrade plan"}
          </Link>
        </div>
      </header>

      {/* ── Insight strip ───────────────────────────────────── */}
      {!loading && list.length > 0 && (
        <div className="ub-biz-insights" role="region" aria-label="Business summary">
          <Insight label="Businesses" value={summary.count} />
          <Insight label="Verified" value={summary.verified} accent="success" />
          <Insight label="Published" value={summary.published} accent="brand" />
          <Insight label="Fans" value={summary.totalFans} />
        </div>
      )}

      {/* ── Quota meter ─────────────────────────────────────── */}
      {quota && (
        <section className="ub-biz-quota" aria-label="Plan quota">
          <div className="ub-biz-quota-icon" aria-hidden>
            <Layers className="size-4" strokeWidth={2} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-[13px] font-semibold text-ink">
                <span className="tabular-nums font-extrabold tracking-tight">
                  {quota.used}
                  {quota.included < 0 ? "" : ` / ${quota.included + quota.extra}`}
                </span>{" "}
                businesses on your plan
              </p>
              <p className="text-[12px] font-medium text-ink-3">
                {quota.remaining === -1
                  ? "Unlimited"
                  : quota.remaining > 0
                    ? `${quota.remaining} slot${quota.remaining === 1 ? "" : "s"} left`
                    : "Limit reached"}
              </p>
            </div>
            {quota.included >= 0 && (
              <div className="ub-biz-quota-bar" aria-hidden>
                <i
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (quota.used / Math.max(1, quota.included + quota.extra)) * 100,
                      ),
                    )}%`,
                  }}
                />
              </div>
            )}
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">
              {quota.extra > 0 ? `${quota.extra} add-on slot${quota.extra === 1 ? "" : "s"} active · ` : null}
              {!canCreate ? (
                <>
                  Need more? Extra from ₹
                  {addons[0]?.priceInr.toLocaleString("en-IN") ?? "1,000"}/year or{" "}
                  <Link href="/pricing" className="font-semibold text-brand hover:underline">
                    upgrade
                  </Link>
                </>
              ) : (
                "Free · Professional · Business · Enterprise plans scale with you"
              )}
            </p>
          </div>
        </section>
      )}

      {/* ── List / empty / loading ──────────────────────────── */}
      {loading ? (
        <div className="ub-biz-grid" aria-busy="true" aria-label="Loading businesses">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ub-biz-skel" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Create your first business"
          description="List your company on India’s business community — free plans include 1 profile. Professional 3, Business 10, Enterprise unlimited."
          action={
            <Link href="/businesses/new" className={cn(btn("primary", "md"), "min-h-10")}>
              <Plus className="size-4" /> Create business
            </Link>
          }
          className="ub-biz-empty"
        />
      ) : (
        <div
          className={cn(
            "ub-biz-grid",
            list.length === 1 && "ub-biz-grid--solo",
          )}
        >
          {list.map((b) => (
            <BusinessCard
              key={b.id}
              business={b}
              isPrimary={primaryId === b.id}
              settingPrimary={settingPrimary === b.id}
              onSetPrimary={() => void makePrimary(b)}
              onOpen={async () => {
                await setActiveBusinessId(b.id, authUser?.id);
              }}
              onDeleted={() => void load({ fresh: true })}
            />
          ))}
          <Link
            href={canCreate ? "/businesses/new" : "/pricing"}
            className="ub-biz-create-tile"
          >
            <span className="ub-biz-create-icon" aria-hidden>
              <Plus className="size-5" strokeWidth={2.25} />
            </span>
            <span className="ub-biz-create-title">
              {canCreate ? "Add another business" : "Get another slot"}
            </span>
            <span className="ub-biz-create-copy">
              {canCreate
                ? "Name, industry, GST — live in minutes"
                : "Upgrade your plan or buy an add-on"}
            </span>
          </Link>
        </div>
      )}

      {/* ── Add-ons ─────────────────────────────────────────── */}
      {addons.length > 0 && (
        <section className="ub-biz-addons">
          <div className="ub-biz-addons-head">
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-ink">
                Extra business slots
              </h2>
              <p className="mt-0.5 text-[12px] text-ink-3">
                Add capacity without changing your core plan
              </p>
            </div>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1 text-[12px] font-bold text-brand hover:underline"
            >
              View plans <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
          <div className="ub-biz-addons-rail">
            {addons.map((a) => (
              <div key={a.id} className="ub-biz-addon-card">
                <p className="text-[12px] font-bold tracking-tight text-ink">{a.name}</p>
                <p className="mt-1.5 text-[1.05rem] font-extrabold tabular-nums tracking-tight text-brand">
                  ₹{a.priceInr.toLocaleString("en-IN")}
                  <span className="text-[11px] font-semibold text-ink-3">/{a.period}</span>
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Insight({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: "brand" | "success";
}) {
  return (
    <div className="ub-biz-insight">
      <p
        className={cn(
          "text-[1.05rem] font-extrabold tabular-nums tracking-tight",
          accent === "success" && "text-success",
          accent === "brand" && "text-brand",
          !accent && "text-ink",
        )}
      >
        {value.toLocaleString("en-IN")}
      </p>
      <p className="text-[10px] font-semibold tracking-[0.06em] text-ink-3 uppercase">
        {label}
      </p>
    </div>
  );
}

function BusinessCard({
  business: b,
  isPrimary,
  settingPrimary,
  onSetPrimary,
  onOpen,
  onDeleted,
}: {
  business: MyBusiness;
  isPrimary: boolean;
  settingPrimary: boolean;
  onSetPrimary: () => void;
  onOpen: () => Promise<void>;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const canDelete = b.role === "owner" || b.role === "co_owner";
  const workspaceHref = b.slug
    ? `/businesses/${encodeURIComponent(b.slug)}/workspace`
    : `/businesses/${encodeURIComponent(b.id)}/workspace`;
  const publicHref = b.slug
    ? `/business/${encodeURIComponent(b.slug)}`
    : `/business/${encodeURIComponent(b.id)}`;

  const ratingLabel =
    b.reviewCount > 0 && typeof b.rating === "number" && Number.isFinite(b.rating)
      ? b.rating.toFixed(1)
      : "—";

  async function handleDelete() {
    if (!canDelete || !/^[0-9a-f-]{36}$/i.test(b.id)) {
      toast("Only the owner can delete this business profile", "danger");
      return;
    }
    const ok = await confirmDialog({
      title: `Delete “${b.name}”?`,
      description:
        "Removes this business profile from Unikbiz. Your personal account is not deleted.",
      detail: b.name,
      tone: "danger",
      confirmLabel: "Delete business",
    });
    if (!ok) return;
    setDeleting(true);
    const res = await deleteBusiness(b.id, { hard: false });
    setDeleting(false);
    if (!res.ok) {
      toast(res.error || "Could not delete business", "danger");
      return;
    }
    toast(`${b.name} deleted`, "success");
    onDeleted();
  }

  const statusChip = statusMeta(b);

  return (
    <article
      className={cn(
        "ub-biz-card",
        isPrimary && "ub-biz-card--primary",
        b.status === "deleted" && "ub-biz-card--muted",
        b.status === "suspended" && "ub-biz-card--danger",
      )}
    >
      {/* Cover */}
      <div
        className="ub-biz-card-cover"
        style={
          b.coverUrl
            ? {
                backgroundImage: `linear-gradient(180deg, transparent 40%, rgb(0 0 0 / 0.35) 100%), url(${b.coverUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {isPrimary && (
          <span className="ub-biz-primary-badge">
            <Crown className="size-3 fill-current" /> Primary
          </span>
        )}
      </div>

      <div className="ub-biz-card-body">
        {/* Identity */}
        <div className="ub-biz-card-id">
          <Avatar
            name={b.name || "Business"}
            src={b.logoUrl || undefined}
            size={48}
            shape="squircle"
            className="ub-biz-card-avatar ring-[3px] ring-card"
          />
          <div className="min-w-0 flex-1 pb-0.5">
            <div className="flex min-w-0 items-center gap-1">
              <h3 className="truncate text-[14px] font-bold tracking-tight text-ink sm:text-[15px]">
                {b.name || "Untitled business"}
              </h3>
              {b.verified && <Verified className="size-3.5 shrink-0" />}
            </div>
            <p className="mt-0.5 flex min-w-0 items-center gap-1 truncate text-[11.5px] text-ink-3">
              <span className="truncate">{b.industry || b.category || "Business"}</span>
              {b.city ? (
                <>
                  <span className="text-line" aria-hidden>
                    ·
                  </span>
                  <MapPin className="size-3 shrink-0 opacity-70" strokeWidth={2} />
                  <span className="truncate">{b.city}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>

        {/* Status chips */}
        <div className="ub-biz-chips">
          <Chip className="bg-brand/10 font-semibold text-brand">{roleLabel(b.role)}</Chip>
          <Chip className="bg-card-2 font-semibold text-ink-2">
            {planLabel(b.planKey || "free")}
          </Chip>
          {b.verified && (
            <Chip className="bg-success/10 font-semibold text-success">
              <ShieldCheck className="size-3" /> Verified
            </Chip>
          )}
          {statusChip && (
            <Chip className={statusChip.className}>{statusChip.label}</Chip>
          )}
        </div>

        {isPrimary && (
          <p className="ub-biz-hint ub-biz-hint--brand">
            <Sparkles className="size-3 shrink-0" strokeWidth={2.25} />
            Shown as the main business on your personal profile
          </p>
        )}
        {b.status === "suspended" && (
          <p className="ub-biz-hint ub-biz-hint--danger">
            Suspended by platform admins. Contact support if this is a mistake.
          </p>
        )}

        {/* Metrics */}
        <div className="ub-biz-stats">
          <Stat label="Followers" value={b.followerCount ?? 0} />
          <Stat label="Fans" value={b.fanCount ?? 0} />
          <Stat
            label="Rating"
            value={ratingLabel}
            icon={<Star className="size-3 text-gold" fill="currentColor" />}
          />
          <Stat label="Trust" value={b.trustScore ?? "—"} />
        </div>

        {/* Actions */}
        {b.status !== "deleted" && (
          <div className="ub-biz-card-actions">
            <div className="grid grid-cols-2 gap-2">
              <Link
                href={workspaceHref}
                className={cn(btn("primary", "sm"), "min-h-9 w-full justify-center")}
                onClick={() => void onOpen()}
              >
                Workspace
              </Link>
              <Link
                href={publicHref}
                className={cn(btn("outline", "sm"), "min-h-9 w-full justify-center")}
                onClick={() => void onOpen()}
              >
                <ExternalLink className="size-3.5" />
                Public page
              </Link>
            </div>
            <div className="flex gap-2">
              {!isPrimary && (
                <button
                  type="button"
                  disabled={settingPrimary}
                  className={cn(btn("soft", "sm"), "min-w-0 flex-1 justify-center")}
                  onClick={onSetPrimary}
                >
                  {settingPrimary ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Star className="size-3.5 shrink-0" />
                  )}
                  <span className="truncate">Set as primary</span>
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={deleting}
                  className={cn(
                    btn("soft", "sm"),
                    "justify-center text-danger hover:bg-danger/8",
                    isPrimary ? "flex-1" : "shrink-0 px-3",
                  )}
                  onClick={() => void handleDelete()}
                  aria-label={`Delete ${b.name || "business"}`}
                >
                  {deleting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                  {isPrimary && <span>Delete</span>}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function statusMeta(b: MyBusiness): { label: string; className: string } | null {
  if (b.status === "draft") return { label: "Draft", className: "bg-warning/10 text-warning font-semibold" };
  if (b.status === "suspended")
    return { label: "Suspended", className: "bg-danger/10 text-danger font-semibold" };
  if (b.status === "deleted") return { label: "Deleted", className: "bg-card-2 text-ink-3 font-semibold" };
  if (!b.published && b.status === "active")
    return { label: "Unpublished", className: "bg-warning/10 text-warning font-semibold" };
  return null;
}

function Stat({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
}) {
  return (
    <div className="ub-biz-stat">
      <p className="flex items-center justify-center gap-0.5 text-[13px] font-bold tabular-nums text-ink">
        {icon}
        {typeof value === "number" ? value.toLocaleString("en-IN") : value}
      </p>
      <p className="mt-0.5 text-[9px] font-semibold tracking-[0.05em] text-ink-3 uppercase">
        {label}
      </p>
    </div>
  );
}
