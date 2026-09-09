"use client";

import { useEffect, useState } from "react";
import { AtSign, Check, Loader2, X } from "@/components/ui/icons";
import {
  checkUsernameAvailable,
  normalizeUsername,
  validateUsername,
  type UsernameKind,
} from "@/lib/usernames";
import { cn } from "@/lib/utils";

type Props = {
  kind: UsernameKind;
  value: string;
  onChange: (normalized: string) => void;
  /** Existing profile user id or business id to exclude from uniqueness */
  excludeId?: string | null;
  label?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
  /** Auth signup styling — matches ub-auth-input geometry/type */
  variant?: "default" | "auth";
  onValidityChange?: (ok: boolean) => void;
};

/**
 * Editable global @username (profiles) or business public slug.
 * Same namespace — one string cannot be both a person and a business.
 */
export function UsernameField({
  kind,
  value,
  onChange,
  excludeId,
  label,
  hint,
  disabled,
  className,
  variant = "default",
  onValidityChange,
}: Props) {
  const [draft, setDraft] = useState(value || "");
  const [status, setStatus] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const auth = variant === "auth";

  useEffect(() => {
    setDraft(value || "");
  }, [value]);

  useEffect(() => {
    const normalized = normalizeUsername(draft);
    const local = validateUsername(normalized || draft);
    if (!normalized) {
      setStatus("error");
      setMessage("Username is required");
      onValidityChange?.(false);
      return;
    }
    if (!local.ok) {
      setStatus("error");
      setMessage(local.error);
      onValidityChange?.(false);
      return;
    }

    let cancelled = false;
    setStatus("checking");
    setMessage("Checking availability…");
    const t = window.setTimeout(() => {
      void (async () => {
        const res = await checkUsernameAvailable(local.value, {
          kind,
          excludeProfileId: kind === "profile" ? excludeId : null,
          excludeBusinessId: kind === "business" ? excludeId : null,
        });
        if (cancelled) return;
        if (res.available) {
          setStatus("ok");
          setMessage("Available worldwide");
          onValidityChange?.(true);
          if (res.normalized !== draft) {
            setDraft(res.normalized);
            onChange(res.normalized);
          }
        } else {
          setStatus("error");
          setMessage(res.error || "Not available");
          onValidityChange?.(false);
        }
      })();
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, kind, excludeId]);

  const title = label || (kind === "profile" ? "Username" : "Business username");
  const sub =
    hint ||
    (kind === "profile"
      ? "Unique on Uniklife — same name can’t be used by a business"
      : "Unique on Uniklife — same name can’t be used by a person");

  return (
    <div className={cn("space-y-1.5", className)}>
      {auth ? (
        <span className="ub-ob-label">
          <AtSign className="size-3.5 shrink-0 opacity-70" strokeWidth={2} />
          {title}
        </span>
      ) : (
        <label className="block text-[12px] font-bold text-ink">
          {title}
          <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{sub}</span>
        </label>
      )}

      <div className="relative">
        <span
          className={cn(
            "pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-2",
            auth ? "text-[14px]" : "text-[13px]",
          )}
        >
          @
        </span>
        <input
          type="text"
          autoComplete="username"
          spellCheck={false}
          disabled={disabled}
          value={draft}
          onChange={(e) => {
            const next = e.target.value.replace(/\s+/g, "").toLowerCase();
            setDraft(next);
            onChange(normalizeUsername(next) || next);
          }}
          onBlur={() => {
            const n = normalizeUsername(draft);
            if (n && n !== draft) {
              setDraft(n);
              onChange(n);
            }
          }}
          placeholder={kind === "profile" ? "yourname" : "your-business"}
          className={cn(
            /* `!` on the left pad: globals' `.input` sets padding-left:0.875rem
               and wins over the utility, so the value rendered under the "@". */
            auth ? "ub-auth-input pl-8! pr-10" : "input pl-8! pr-10!",
            status === "ok" && "border-success/40",
            status === "error" && "border-danger/40",
          )}
          aria-invalid={status === "error"}
          aria-describedby="ub-username-status"
        />
        <span className="absolute top-1/2 right-3 -translate-y-1/2">
          {status === "checking" && <Loader2 className="size-4 animate-spin text-ink-3" />}
          {status === "ok" && <Check className="size-4 text-success" />}
          {status === "error" && <X className="size-4 text-danger" />}
        </span>
      </div>

      <p
        id="ub-username-status"
        className={cn(
          "text-[11px] font-medium",
          status === "ok" && "text-success",
          status === "error" && "text-danger",
          (status === "idle" || status === "checking") && "text-ink-3",
        )}
      >
        {message || (auth ? sub : null)}
      </p>
    </div>
  );
}
