"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, Loader2, Mail } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { sendEmailOtp, updateAccountPassword, verifyEmailOtp } from "@/lib/auth-security";
import { AuthCard } from "./auth-card";
import { OtpRow } from "./otp-input";

type Stage = "email" | "otp" | "reset" | "done";

function isEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export function ForgotCard() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("email");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpKey, setOtpKey] = useState(0);
  const [resendLeft, setResendLeft] = useState(0);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = window.setTimeout(() => setResendLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendLeft]);

  async function send(isResend = false) {
    if (!isEmail(email)) {
      setError("Enter the email on your account");
      return;
    }
    setLoading(true);
    setError(null);
    // "reset", not "login": recovery may only reach an address that already
    // has an account. The server refuses the send otherwise, so a stranger
    // cannot walk in through this screen.
    const err = await sendEmailOtp(email.trim(), "reset");
    setLoading(false);
    if (err) {
      setError(err);
      toast(err, "danger");
      return;
    }
    setStage("otp");
    setOtpKey((k) => k + 1);
    setResendLeft(30);
    toast(isResend ? "New code sent" : "Recovery code sent — check your email", "success");
  }

  async function verify(code: string) {
    setLoading(true);
    setError(null);
    const err = await verifyEmailOtp(email.trim(), code, "reset");
    setLoading(false);
    if (err) {
      setError(err);
      setOtpKey((k) => k + 1);
      toast(err, "danger");
      return;
    }
    // Verified — a session is now active, so we can set a new password.
    setStage("reset");
  }

  async function reset() {
    if (pw.length < 8) {
      setError("Password needs 8+ characters");
      return;
    }
    if (pw !== pw2) {
      setError("Passwords don't match");
      return;
    }
    setLoading(true);
    setError(null);
    const err = await updateAccountPassword(pw);
    setLoading(false);
    if (err) {
      setError(err);
      toast(err, "danger");
      return;
    }
    setStage("done");
    toast("Password updated — you're signed in", "success");
  }

  if (stage === "done") {
    return (
      <AuthCard title="Password reset ✓" sub="Your account is secure again. You're already signed in on this device.">
        <div className="flex justify-center py-4"><CheckCircle2 className="animate-pop size-14 text-success" /></div>
        <button onClick={() => router.push("/home")} className={btn("primary", "md", "w-full")}>Go to your workspace</button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={stage === "email" ? "Forgot password?" : stage === "otp" ? "Check your inbox" : "Set a new password"}
      sub={
        stage === "email"
          ? "No stress — we'll email a recovery code to get you back into your business."
          : stage === "otp"
            ? `We sent a 6-digit recovery code to ${email}.`
            : "Make it strong — 8+ characters with a number."
      }
    >
      {error ? <div role="alert" className="ub-login-alert mb-3">{error}</div> : null}

      {stage === "email" && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3"><Mail className="size-3.5" /> Account email</span>
            <input
              value={email}
              onChange={(e) => { setEmail(e.target.value); if (error) setError(null); }}
              onKeyDown={(e) => e.key === "Enter" && !loading && void send()}
              autoFocus
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@company.in"
              className="input w-full"
            />
          </label>
          <button onClick={() => void send()} disabled={loading} className={btn("primary", "md", "w-full")}>
            {loading ? <><Loader2 className="size-4 animate-spin" /> Sending…</> : "Send recovery code"}
          </button>
          <p className="pt-1 text-center text-[12px] text-ink-3">
            Remembered it? <Link href="/login" className="font-semibold text-brand">Sign in</Link>
          </p>
        </div>
      )}

      {stage === "otp" && (
        <div className="space-y-4">
          <OtpRow key={otpKey} onComplete={(code) => void verify(code)} invalid={!!error} />
          {loading ? (
            <p className="flex items-center justify-center gap-2 text-[12px] text-ink-3"><Loader2 className="size-3.5 animate-spin" /> Verifying…</p>
          ) : (
            <div className="flex items-center justify-between text-[12px]">
              <button onClick={() => { setStage("email"); setError(null); }} className="font-semibold text-ink-3 hover:text-ink">Use a different email</button>
              {resendLeft > 0 ? (
                <span className="text-ink-3">Resend 0:{String(resendLeft).padStart(2, "0")}</span>
              ) : (
                <button onClick={() => void send(true)} className="font-semibold text-brand">Resend code</button>
              )}
            </div>
          )}
        </div>
      )}

      {stage === "reset" && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3"><KeyRound className="size-3.5" /> New password</span>
            <input value={pw} onChange={(e) => { setPw(e.target.value); if (error) setError(null); }} autoFocus type="password" autoComplete="new-password" placeholder="••••••••" className="input w-full" />
          </label>
          <input value={pw2} onChange={(e) => { setPw2(e.target.value); if (error) setError(null); }} onKeyDown={(e) => e.key === "Enter" && !loading && void reset()} type="password" autoComplete="new-password" placeholder="Confirm new password" className="input w-full" />
          <button onClick={() => void reset()} disabled={loading} className={btn("primary", "md", "w-full")}>
            {loading ? <><Loader2 className="size-4 animate-spin" /> Updating…</> : "Reset password"}
          </button>
        </div>
      )}
    </AuthCard>
  );
}
