"use client";

import { useEffect, useState } from "react";
import { AtSign, Check, Loader2, X } from "lucide-react";
import {
  checkBusinessSlugAvailable,
  checkProfileHandleAvailable,
  normalizeUsername,
  validateUsername,
} from "@/lib/usernames";
import { cn } from "@/lib/utils";

type Kind = "profile" | "business";

type Props = {
  kind: Kind;
  value: string;
  onChange: (normalized: string) => void;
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
 * Editable @username / public business slug with live validation + availability.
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

    if (normalizeUsername(value) === local.value && value) {
      setStatus("ok");
      setMessage("Looks good");
      onValidityChange?.(true);
      return;
    }

    let cancelled = false;
    setStatus("checking");
    setMessage("Checking availability…");
    const t = window.setTimeout(() => {
      void (async () => {
        const res =
          kind === "profile"
            ? await checkProfileHandleAvailable(local.value, excludeId)
            : await checkBusinessSlugAvailable(local.value, excludeId);
        if (cancelled) return;
        if (res.available) {
          setStatus("ok");
          setMessage("Available");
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
  }, [draft, kind, excludeId, value]);

  const title = label || (kind === "profile" ? "Username" : "Business username");
  const sub =
    hint ||
    (kind === "profile"
      ? "Public profile link: unikbiz.com/profile/you"
      : "Public URL: unikbiz.com/business/your-name");

  return (
    <div className={cn("space-y-1.5", className)}>
      {auth ? (
        <span className="ub-ob-label">
          <AtSign className="size-3.5 shrink-0 opacity-70" strokeWidth={2} />
          <span>{title}</span>
        </span>
      ) : (
        <label className="block text-[13px] font-semibold text-ink-2">{title}</label>
      )}
      <div
        className={cn(
          auth ? "ub-auth-username" : "flex items-center gap-1.5 rounded-xl border bg-card px-3 transition",
          !auth && status === "error" && "border-danger/40",
          !auth && status === "ok" && "border-success/40",
          !auth && (status === "checking" || status === "idle") && "border-line",
          auth && status === "error" && "ub-auth-username--err",
          auth && status === "ok" && "ub-auth-username--ok",
        )}
      >
        <AtSign className="size-4 shrink-0 text-ink-3" />
        <input
          value={draft}
          disabled={disabled}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={kind === "profile" ? "your-business-name" : "your-business"}
          onChange={(e) => {
            const next = e.target.value.replace(/\s+/g, "-").toLowerCase();
            setDraft(next);
            const n = normalizeUsername(next);
            if (n) onChange(n);
          }}
          onBlur={() => {
            const n = normalizeUsername(draft);
            if (n) {
              setDraft(n);
              onChange(n);
            }
          }}
          className={
            auth
              ? undefined
              : "min-w-0 flex-1 border-0 bg-transparent py-2.5 text-[14px] font-medium outline-none placeholder:font-normal placeholder:text-ink-3"
          }
        />
        <span className="shrink-0">
          {status === "checking" && <Loader2 className="size-4 animate-spin text-ink-3" />}
          {status === "ok" && <Check className="size-4 text-success" />}
          {status === "error" && <X className="size-4 text-danger" />}
        </span>
      </div>
      <p
        className={cn(
          "text-[12px] leading-snug",
          status === "error" ? "text-danger" : status === "ok" ? "text-success" : "text-ink-3",
        )}
      >
        {message || sub}
      </p>
    </div>
  );
}
