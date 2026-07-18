"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  ExternalLink,
  Loader2,
  Plus,
  ShieldCheck,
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
  const storeBusinesses = useStore((s) => s.businesses);
  const userBusiness = useStore((s) => s.userBusiness);
  const live = useStore((s) => s.live);
  const [list, setList] = useState<MyBusiness[]>([]);
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [quota, setQuota] = useState<BusinessQuota | null>(null);
  const [addons, setAddons] = useState<AddonPrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [settingPrimary, setSettingPrimary] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [biz, q, a, activeId] = await Promise.all([
        listMyBusinesses(authUser?.id),
        getBusinessQuota(authUser?.id),
        listAddonPricing(),
        getActiveBusinessId(authUser?.id),
      ]);
      setList(biz);
      setQuota(q);
      setAddons(a);
      const resolved =
        (activeId && biz.some((b) => b.id === activeId) ? activeId : null) ||
        (userBusiness.id && biz.some((b) => b.id === userBusiness.id) ? userBusiness.id : null) ||
        biz[0]?.id ||
        null;
      setPrimaryId(resolved);
    } catch {
      toast("Could not load businesses — try again", "danger");
      setList([]);
    } finally {
      setLoading(false);
    }
  }, [authUser?.id, userBusiness.id]);

  useEffect(() => {
    void load();
  }, [load, storeBusinesses, userBusiness.name, userBusiness.id, live]);

  const canCreate = quota ? quota.remaining === -1 || quota.remaining > 0 : true;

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
    void load();
  }

  if (!authUser) {
    return (
      <div className="card mx-auto max-w-md space-y-3 p-6 text-center">
        <Building2 className="mx-auto size-10 text-brand" />
        <h1 className="text-lg font-bold tracking-tight">Business Profiles</h1>
        <p className="text-[13px] text-ink-3">Sign in to manage your businesses.</p>
        <Link href="/login?next=/businesses" className={cn(btn("primary", "md"), "inline-flex")}>
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="ub-biz-manage mx-auto w-full max-w-5xl space-y-5">
      {/* Header — matches modern directory / learning chrome */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand">
            <Building2 className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.08em] text-brand uppercase">
              Businesses
            </p>
            <h1 className="text-[1.35rem] font-extrabold tracking-tight text-ink sm:text-[1.5rem]">
              Your businesses
            </h1>
            <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-3">
              Manage every company, set a{" "}
              <strong className="font-semibold text-ink">Primary</strong> listing for your profile,
              and open a full CRM workspace.
            </p>
          </div>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <div className="min-w-0 sm:w-56">
            <BusinessSwitcher className="w-full" stayOnManage />
          </div>
          <Link
            href={canCreate ? "/businesses/new" : "/pricing"}
            className={cn(btn("primary", "md"), "min-h-10 w-full justify-center sm:w-auto")}
          >
            <Plus className="size-4" />
            {canCreate ? "Create business" : "Upgrade"}
          </Link>
        </div>
      </header>

      {/* Quota — soft SaaS meter */}
      {quota && (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Building2 className="size-4" />
          </span>
          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <p className="font-semibold text-ink">
              <span className="tabular-nums font-extrabold">
                {quota.used}
                {quota.included < 0 ? "" : ` / ${quota.included + quota.extra}`}
              </span>{" "}
              businesses used
              {quota.extra > 0 ? <span className="text-ink-3"> · {quota.extra} extra</span> : null}
            </p>
            <p className="mt-0.5 text-[12px] font-medium text-ink-3">
              {quota.remaining === -1
                ? "Unlimited on your plan"
                : `${quota.remaining} remaining on your plan`}
              {!canCreate && (
                <>
                  {" · "}
                  Extra from ₹
                  {addons[0]?.priceInr.toLocaleString("en-IN") ?? "1,000"}/year
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
          <span className="text-sm font-medium">Loading businesses…</span>
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No businesses yet"
          description="Create your first business profile. Free plans include 1 business — Professional 3, Business 10, Enterprise unlimited."
          action={
            <Link href="/businesses/new" className={btn("primary", "md")}>
              <Plus className="size-4" /> Create business
            </Link>
          }
        />
      ) : (
        <div
          className={cn(
            "grid gap-3 sm:gap-4",
            "grid-cols-1 sm:grid-cols-2",
            list.length >= 2 && "xl:grid-cols-3",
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
              onDeleted={() => void load()}
            />
          ))}
          <Link
            href={canCreate ? "/businesses/new" : "/pricing"}
            className={cn(
              "flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-card p-5 text-center shadow-soft",
              "transition hover:border-brand/35 hover:bg-brand/[0.02] active:scale-[0.99]",
            )}
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
              <Plus className="size-5" />
            </span>
            <span className="text-[13px] font-extrabold tracking-tight text-ink">
              {canCreate ? "Create business" : "Get another slot"}
            </span>
            <span className="max-w-[15rem] text-[12px] leading-snug text-ink-3">
              {canCreate
                ? "Name, industry, GST — live in minutes"
                : "Upgrade plan or purchase an add-on"}
            </span>
          </Link>
        </div>
      )}

      {addons.length > 0 && (
        <section className="space-y-2">
          <div>
            <h2 className="text-[14px] font-bold tracking-tight">Additional businesses</h2>
            <p className="mt-0.5 text-[12px] text-ink-3">Admin-configurable pricing</p>
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
            {addons.map((a) => (
              <div
                key={a.id}
                className="card w-[min(70vw,14rem)] shrink-0 p-3.5 sm:w-auto sm:min-w-0 sm:shrink"
              >
                <p className="text-[13px] font-bold">{a.name}</p>
                <p className="mt-1 text-[15px] font-extrabold tabular-nums text-brand">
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
        "Deletes this business profile only. Your personal account is not deleted.",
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

  return (
    <article
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition hover:shadow-lift",
        b.status === "deleted" && "opacity-60",
        isPrimary && "border-brand/30 ring-1 ring-brand/25",
      )}
    >
      <div
        className="relative h-[4.25rem] shrink-0 bg-gradient-to-br from-brand/20 via-brand/5 to-card sm:h-[4.75rem]"
        style={
          b.coverUrl
            ? {
                backgroundImage: `linear-gradient(to top, transparent, transparent), url(${b.coverUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {isPrimary && (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
            <Star className="size-2.5 fill-current" /> Primary
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5 pt-0 sm:p-4 sm:pt-0">
        <div className="-mt-6 flex items-end gap-2.5 sm:-mt-7">
          <Avatar
            name={b.name || "Business"}
            src={b.logoUrl || undefined}
            size={48}
            shape="squircle"
            className="ring-[3px] ring-card"
          />
          <div className="min-w-0 flex-1 pb-0.5">
            <div className="flex min-w-0 items-center gap-1">
              <h3 className="truncate text-[14px] font-bold tracking-tight sm:text-[15px]">
                {b.name || "Untitled business"}
              </h3>
              {b.verified && <Verified className="size-3.5 shrink-0" />}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-ink-3">
              {b.industry || b.category || "Business"}
              {b.city ? ` · ${b.city}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <Chip className="bg-brand/10 font-semibold text-brand">{roleLabel(b.role)}</Chip>
          <Chip className="bg-card-2 font-semibold text-ink-2">{planLabel(b.planKey || "free")}</Chip>
          {b.verified && (
            <Chip className="bg-success/10 font-semibold text-success">
              <ShieldCheck className="size-3" /> Verified
            </Chip>
          )}
          {b.status === "draft" && <Chip className="bg-warning/10 text-warning">Draft</Chip>}
          {b.status === "suspended" && (
            <Chip className="bg-danger/10 font-semibold text-danger">Suspended</Chip>
          )}
          {b.status === "deleted" && <Chip className="bg-card-2 text-ink-3">Deleted</Chip>}
          {!b.published && b.status === "active" && (
            <Chip className="bg-warning/10 text-warning">Unpublished</Chip>
          )}
        </div>

        {isPrimary && (
          <p className="mt-2 text-[11px] leading-snug text-brand">
            Main business on your personal profile header.
          </p>
        )}
        {b.status === "suspended" && (
          <p className="mt-2 text-[11px] leading-snug text-danger">
            Suspended by platform admins. Contact support if this is a mistake.
          </p>
        )}

        <div className="mt-3 grid grid-cols-4 gap-1.5">
          <Stat label="Followers" value={b.followerCount ?? 0} />
          <Stat label="Fans" value={b.fanCount ?? 0} />
          <Stat
            label="Rating"
            value={ratingLabel}
            icon={<Star className="size-3 text-gold" />}
          />
          <Stat label="Trust" value={b.trustScore ?? "—"} />
        </div>

        {b.status !== "deleted" && (
          <div className="mt-auto flex flex-col gap-2 pt-3.5">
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
                Public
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
                  <span className="truncate">Set primary</span>
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={deleting}
                  className={cn(
                    btn("soft", "sm"),
                    "justify-center text-danger",
                    isPrimary ? "flex-1" : "shrink-0 px-3",
                  )}
                  onClick={() => void handleDelete()}
                  aria-label="Delete business"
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
    <div className="rounded-[10px] bg-card-2 px-1 py-2 text-center">
      <p className="flex items-center justify-center gap-0.5 text-[13px] font-bold tabular-nums">
        {icon}
        {value}
      </p>
      <p className="mt-0.5 text-[9px] font-semibold tracking-wide text-ink-3 uppercase">
        {label}
      </p>
    </div>
  );
}
