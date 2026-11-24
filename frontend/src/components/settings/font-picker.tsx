"use client";

import { useEffect, useState } from "react";
import { Check, Type } from "@/components/ui/icons";
import { applyFont, getFont, FONT_OPTIONS, type FontId } from "@/lib/font";
import { cn } from "@/lib/utils";

/** Settings → Preferences → Font style. Mirrors the language-card pattern
    in LanguageScreen; each option previews in its own font so the pick is
    visible before it's applied. */
export function FontPicker() {
  const [font, setFont] = useState<FontId>("geist");

  useEffect(() => {
    setFont(getFont());
  }, []);

  return (
    <div className="card space-y-3 p-4">
      <p className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
        <Type className="size-4 text-brand" /> Font style
      </p>
      <div className="grid grid-cols-3 gap-2">
        {FONT_OPTIONS.map((f) => {
          const on = font === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                applyFont(f.id);
                setFont(f.id);
              }}
              className={cn(
                "rounded-[12px] border px-3 py-2.5 text-left transition",
                on
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-line bg-card-2/50 hover:border-line-strong",
              )}
            >
              <span className="block text-[13px] font-semibold" style={{ fontFamily: f.fontFamily }}>
                {f.label}
              </span>
              <span
                className="block text-[10px] font-medium text-ink-3"
                style={{ fontFamily: f.fontFamily }}
              >
                Aa Bb Cc
              </span>
              {on && <Check className="mt-1 size-3.5" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
