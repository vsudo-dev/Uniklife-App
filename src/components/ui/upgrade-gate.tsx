"use client";

/**
 * The one paywall surface. Three pieces, deliberately small:
 *
 *   <FeatureGate>   wraps an action; renders the upgrade card instead of its
 *                   children when the plan doesn't include the feature.
 *   <LimitMeter>    the honest counter — "7 of 10 posts left this month" — so a
 *                   limit is visible before it is hit, not discovered at submit.
 *   showDenial()    turns a server 403 from consume_entitlement into a toast
 *                   plus an upgrade route, for the paths that can only fail late.
 *
 * Everything reads from `useEntitlements`, which reads `resolve_user_access` —
 * no component ever hardcodes `plan === "max"`.
 */

import { Lock, Sparkles, TriangleAlert } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  atLimit,
  describeLimit,
  entitlementDenial,
  featureLabel,
  isUnlimited,
  useEntitlements,
  type UserAccess,
} from "@/lib/entitlements";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Where a blocked member is sent.
 *
 * Support, not a shop. Uniklife is free and has no plan to buy, so the old
 * "/pricing" destination offered something that does not exist — a member who
 * hit a limit followed an Upgrade button and arrived at a page selling nothing
 * they could buy. Features and limits are set per account from the admin side,
 * so the honest next step is to ask.
 */
const HELP_HREF = "mailto:support@unikbiz.com?subject=Feature%20access";

export function UpgradeCard({
  feature,
  plan,
  reason,
  className,
}: {
  feature: string;
  plan: string;
  reason: "not_in_plan" | "limit_reached";
  className?: string;
}) {
  const label = featureLabel(feature);
  const blocked = reason === "not_in_plan";
  return (
    <div className={cn("card flex flex-col items-center gap-3 p-6 text-center", className)}>
      <span className="flex size-11 items-center justify-center rounded-2xl bg-brand/10 text-brand">
        {blocked ? <Lock className="size-5" /> : <Sparkles className="size-5" />}
      </span>
      <div>
        <p className="text-[14px] font-bold">
          {blocked ? `${label} isn't enabled on your account` : `You've used all your ${label}`}
        </p>
        <p className="mt-1 text-[12px] text-ink-3">
          {blocked
            ? `Uniklife is free — ${label} is switched on per account. Tell us what you need it for and we'll take a look.`
            : "Your allowance resets next month."}
        </p>
      </div>
      {/* Only the blocked case gets an action. "Your allowance resets next
          month" is the entire answer to the other one, and a button under it
          could only have led back to a shop that is closed. */}
      {blocked ? (
        <a href={HELP_HREF} className={btn("primary", "md")}>
          <Sparkles className="size-4" /> Contact support
        </a>
      ) : null}
    </div>
  );
}

/**
 * Gate an action. `amount` lets a caller ask "can I add 5 more?" rather than
 * only "is there anything left?".
 */
export function FeatureGate({
  feature,
  amount = 1,
  children,
  fallback,
  className,
}: {
  feature: string;
  amount?: number;
  children: React.ReactNode;
  /** Render instead of the default upgrade card. */
  fallback?: (info: { reason: "not_in_plan" | "limit_reached"; plan: string }) => React.ReactNode;
  className?: string;
}) {
  const { access, loading, mode } = useEntitlements();
  if (loading) return <>{children}</>;

  const v = access.entitlements[feature];
  const enabled = !!v?.enabled;
  const capped =
    enabled && !isUnlimited(v) && v?.limit != null && v.limit >= 0 && (v.used ?? 0) + amount > v.limit;

  if (enabled && !capped) return <>{children}</>;

  // In warn mode the platform has decided not to block yet — show the action
  // with a nudge rather than a wall, so nobody loses a workflow to a switch
  // that is still being calibrated.
  if (mode === "warn") {
    return (
      <div className={className}>
        <SoftLimitNotice feature={feature} plan={access.planCode} reason={enabled ? "limit_reached" : "not_in_plan"} />
        {children}
      </div>
    );
  }

  const reason = enabled ? "limit_reached" : "not_in_plan";
  if (fallback) return <>{fallback({ reason, plan: access.planCode })}</>;
  return <UpgradeCard feature={feature} plan={access.planCode} reason={reason} className={className} />;
}

function SoftLimitNotice({ feature, plan, reason }: { feature: string; plan: string; reason: string }) {
  return (
    <p className="mb-2 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/5 p-2.5 text-[11px] text-ink-2">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <span>
        {reason === "limit_reached"
          ? `You're past the ${featureLabel(feature)} limit on this account.`
          : `${featureLabel(feature)} isn't enabled on this account.`}{" "}
        We're not blocking it yet —{" "}
        <a href={HELP_HREF} className="font-semibold text-brand">
          let us know
        </a>{" "}
        if you need it.
      </span>
    </p>
  );
}

/** Inline counter. Renders nothing for unlimited or boolean features. */
export function LimitMeter({ feature, className }: { feature: string; className?: string }) {
  const { access, loading } = useEntitlements();
  if (loading) return null;

  const v = access.entitlements[feature];
  if (!v?.enabled || isUnlimited(v) || v.limit == null || v.limit < 0) return null;

  const used = v.used ?? 0;
  const pct = Math.min(100, Math.round((used / Math.max(v.limit, 1)) * 100));
  const out = atLimit(access, feature);

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-card-2">
        <div
          className={cn("h-full rounded-full transition-all", out ? "bg-danger" : pct > 80 ? "bg-warning" : "bg-brand")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={cn("text-[11px] font-semibold", out ? "text-danger" : "text-ink-3")}>
        {describeLimit(access, feature)}
      </span>
    </div>
  );
}

/**
 * For save paths that can only discover the denial from the server. Returns true
 * when the error was a paywall (and it has been reported), so the caller can
 * skip its generic error handling.
 */
export function showDenial(err: unknown): boolean {
  const denial = entitlementDenial(err);
  if (!denial) return false;
  toast(denial.message, "danger");
  return true;
}

/** Non-hook variant for code that already holds an access object. */
export function limitTextFor(access: UserAccess | null, feature: string): string {
  return describeLimit(access, feature);
}
