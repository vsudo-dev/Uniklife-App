"use client";

/**
 * The one control that removes monthly billing from every front end.
 *
 * Per-plan monthly_enabled already existed, but hiding monthly meant editing every
 * plan and re-enabling it meant remembering which ones had been off to begin with —
 * a setting pretending to be data. This is the setting.
 *
 * It MASKS rather than overwrites. Switching off hides monthly everywhere; switching
 * back on restores whatever each plan had, because the per-plan flags are never
 * touched. That is why the copy says "hidden everywhere" rather than "disabled":
 * a plan can still be configured for monthly while nobody is shown it.
 *
 * The rule itself lives in public_plans(), which returns monthly_enabled already
 * ANDed with this value — so the web app, the mobile app and anything added later
 * cannot disagree about it, and none of them has to remember to check.
 */
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Loader2 } from "@/components/ui/icons";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export function MonthlyVisibilitySwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", "billing")
      .maybeSingle();
    if (e) {
      setError(e.message);
      // Default to the shipped state rather than leaving the control blank.
      setOn(false);
      return;
    }
    const v = (data?.value ?? {}) as { monthly_visible?: unknown };
    setOn(v.monthly_visible === true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle() {
    if (!supabase || on === null || saving) return;
    const next = !on;
    setSaving(true);
    // Optimistic: the switch should move under the finger, not after a round trip.
    setOn(next);
    const { error: e } = await supabase
      .from("system_settings")
      .upsert(
        { key: "billing", value: { monthly_visible: next } },
        { onConflict: "key" },
      );
    setSaving(false);
    if (e) {
      // Put it back — a switch that stays where you left it while the save failed
      // is how someone believes monthly is hidden when it is not.
      setOn(!next);
      setError(e.message);
      return;
    }
    setError(null);
  }

  const loading = on === null;

  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
          <CalendarClock className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold">Monthly billing on the front end</p>
          <p className="mt-0.5 text-[12px] text-ink-3">
            {on
              ? "Customers can choose monthly or yearly, on any plan that allows monthly."
              : "Yearly only. Monthly is hidden on the web and in the app, and each plan keeps its own setting for when you turn this back on."}
          </p>
          {error && (
            <p className="mt-1 text-[11px] text-danger">Could not save: {error}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={loading || saving}
          role="switch"
          aria-checked={!!on}
          aria-label="Show monthly billing on the front end"
          className={cn(
            "relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50",
            on ? "bg-brand" : "bg-line-strong",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 grid size-5 place-items-center rounded-full bg-white shadow transition-all",
              on ? "left-[22px]" : "left-0.5",
            )}
          >
            {(loading || saving) && (
              <Loader2 className="size-3 animate-spin text-ink-3" />
            )}
          </span>
        </button>
      </div>
    </div>
  );
}
