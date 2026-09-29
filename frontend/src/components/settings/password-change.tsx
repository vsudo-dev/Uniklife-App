"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2, Mail } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { changePasswordWithOtp, sendEmailOtp } from "@/lib/auth-security";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const RESEND_SECONDS = 45; // matches auth-otp's per-identity send throttle

/**
 * Change password, gated by an emailed one-time code.
 *
 * Step 1 sends a code to the account email (purpose "reset"), step 2 takes the
 * 6 digits, step 3 the new password. The code and the password are submitted
 * together to auth-otp `change_password`, which re-checks the code against the
 * signed-in user's own email — so the gate is the server's, not this screen's.
 */
export function PasswordChangeCard({ email }: { email: string }) {
  const [step, setStep] = useState<"idle" | "code" | "password">("idle");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  function reset() {
    setStep("idle");
    setCode("");
    setPw("");
    setPw2("");
    setError(null);
  }

  async function send() {
    if (!email) {
      setError("No email on this account");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await sendEmailOtp(email, "reset");
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    setCooldown(RESEND_SECONDS);
    if (step === "idle") setStep("code");
    toast(`Code sent to ${email}`, "success");
  }

  async function save() {
    if (pw.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (pw !== pw2) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await changePasswordWithOtp(email, code, pw);
    setBusy(false);
    if (err) {
      setError(err);
      // A wrong / expired code has to be re-entered, not the password.
      if (/code|otp|attempt|expired/i.test(err)) setStep("code");
      return;
    }
    reset();
    toast("Password updated", "success");
  }

  return (
    <div className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
          <KeyRound className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold tracking-tight">Change password</p>
          <p className="mt-0.5 text-[11px] text-ink-3">
            {step === "idle"
              ? "We'll email you a 6-digit code to confirm it's you."
              : step === "code"
                ? <>Enter the code sent to <span className="font-semibold text-ink-2 break-all">{email}</span></>
                : "Code verified — choose a new password."}
          </p>
        </div>
        {step === "idle" && (
          <button type="button" disabled={busy} className={btn("soft", "sm")} onClick={() => void send()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />}
            Send code
          </button>
        )}
      </div>

      {step === "code" && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              className="input min-w-0 flex-1 tracking-[0.3em] tabular-nums"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <button
              type="button"
              disabled={code.length !== 6}
              className={cn(btn("primary", "sm"), "disabled:opacity-40")}
              onClick={() => {
                setError(null);
                setStep("password");
              }}
            >
              Continue
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              className="font-semibold text-brand disabled:text-ink-3"
              onClick={() => void send()}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
            <button type="button" className="font-semibold text-ink-3" onClick={reset}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === "password" && (
        <div className="space-y-2">
          <input
            className="input"
            type="password"
            placeholder="New password (8+ characters)"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoComplete="new-password"
          />
          <input
            className="input"
            type="password"
            placeholder="Confirm new password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            autoComplete="new-password"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || pw.length < 8}
              className={cn(btn("primary", "sm"), "disabled:opacity-40")}
              onClick={() => void save()}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              Update password
            </button>
            <button type="button" className={btn("ghost", "sm")} onClick={reset}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-[12px] font-semibold text-danger">{error}</p>}
    </div>
  );
}
