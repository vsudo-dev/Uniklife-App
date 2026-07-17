"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, Mail, WandSparkles } from "lucide-react";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { AuthCard } from "./auth-card";
import { OtpRow } from "./otp-input";

type Stage = "email" | "otp" | "reset" | "done";

export function ForgotCard() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("email");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");

  function send() {
    if (!email.includes("@")) {
      toast("Enter the email on your account", "info");
      return;
    }
    setStage("otp");
    toast("Recovery code sent — check email & SMS", "success");
  }
  function reset() {
    if (pw.length < 8 || pw !== pw2) {
      toast(pw.length < 8 ? "Password needs 8+ characters" : "Passwords don't match", "info");
      return;
    }
    setStage("done");
    toast("Password updated — all other sessions signed out", "success");
  }

  if (stage === "done") {
    return (
      <AuthCard title="Password reset ✓" sub="Your account is secure again. Sign in with your new password.">
        <div className="flex justify-center py-4"><CheckCircle2 className="animate-pop size-14 text-success" /></div>
        <button onClick={() => router.push("/login")} className={btn("primary", "md", "w-full")}>Back to sign in</button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={stage === "email" ? "Forgot password?" : stage === "otp" ? "Check your inbox" : "Set a new password"}
      sub={
        stage === "email"
          ? "No stress — we'll get you back into your business in under a minute."
          : stage === "otp"
            ? `We sent a 6-digit recovery code to ${email}.`
            : "Make it strong — 8+ characters with a number."
      }
    >
      {stage === "email" && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3"><Mail className="size-3.5" /> Account email</span>
            <input value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} autoFocus type="email" placeholder="venu@unikventures.in" className="input w-full" />
          </label>
          <button onClick={send} className={btn("primary", "md", "w-full")}>Send recovery code</button>
          <button onClick={() => { toast("Magic link sent — tap it on any device", "success"); }} className={btn("soft", "md", "w-full")}>
            <WandSparkles className="size-4" /> Email me a magic link
          </button>
          <p className="pt-1 text-center text-[12px] text-ink-3">
            Remembered it? <Link href="/login" className="font-semibold text-brand">Sign in</Link>
          </p>
        </div>
      )}

      {stage === "otp" && (
        <div className="space-y-4">
          <OtpRow onComplete={() => setStage("reset")} />
          <button onClick={() => setStage("email")} className={btn("ghost", "sm", "w-full")}>Use a different email</button>
        </div>
      )}

      {stage === "reset" && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3"><KeyRound className="size-3.5" /> New password</span>
            <input value={pw} onChange={(e) => setPw(e.target.value)} autoFocus type="password" placeholder="••••••••" className="input w-full" />
          </label>
          <input value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={(e) => e.key === "Enter" && reset()} type="password" placeholder="Confirm new password" className="input w-full" />
          <button onClick={reset} className={btn("primary", "md", "w-full")}>Reset password</button>
        </div>
      )}
    </AuthCard>
  );
}
