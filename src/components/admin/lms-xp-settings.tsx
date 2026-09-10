"use client";

import { useEffect, useState } from "react";
import { Flame, Loader2 } from "lucide-react";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import {
  DEFAULT_LMS_XP,
  fetchLmsXpConfig,
  saveLmsXpConfig,
  type LmsXpConfig,
} from "@/lib/lms-xp";
import { Panel } from "./widgets";

const FIELDS: { key: keyof LmsXpConfig; label: string; hint: string }[] = [
  { key: "lesson25", label: "25% of a lesson", hint: "First quarter watched or read" },
  { key: "lesson50", label: "50% of a lesson", hint: "Halfway through a lesson" },
  { key: "lesson75", label: "75% of a lesson", hint: "Nearly finished a lesson" },
  { key: "lessonComplete", label: "Lesson complete", hint: "Finished a lesson (100%)" },
  { key: "chapter50", label: "50% of a chapter", hint: "Half the lessons in a chapter done" },
  { key: "courseComplete", label: "Course complete", hint: "Every lesson in the course done" },
];

export function LmsXpSettings() {
  const [cfg, setCfg] = useState<LmsXpConfig>(DEFAULT_LMS_XP);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchLmsXpConfig().then((next) => {
      if (alive) {
        setCfg(next);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  async function onSave() {
    setSaving(true);
    const res = await saveLmsXpConfig(cfg);
    setSaving(false);
    if (res.error) toast(res.error, "danger");
    else toast("XP rewards published", "success");
  }

  return (
    <Panel
      title="XP rewards"
      sub="How many XP a learner earns. Changes apply to new claims — already awarded XP stays."
    >
      {loading ? (
        <div className="flex justify-center py-10 text-ink-3">
          <Loader2 className="size-6 animate-spin text-learn" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS.map((f) => (
              <label key={f.key} className="block rounded-xl border border-line/80 bg-card-2/40 p-3">
                <span className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                  <Flame className="size-3.5 text-gold" />
                  {f.label}
                </span>
                <span className="mt-0.5 block text-[11px] text-ink-3">{f.hint}</span>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  className="input mt-2 w-full tabular-nums"
                  value={cfg[f.key]}
                  onChange={(e) =>
                    setCfg((c) => ({
                      ...c,
                      [f.key]: Math.max(0, Math.min(10000, Number(e.target.value) || 0)),
                    }))
                  }
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="button" className={btn("primary", "sm")} disabled={saving} onClick={() => void onSave()}>
              {saving ? "Saving…" : "Save XP rewards"}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
