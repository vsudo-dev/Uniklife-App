"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, MessageCircle, Phone, Smartphone } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { AuthCard } from "./auth-card";
import { OtpRow } from "./otp-input";

export function OtpCard() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [left, setLeft] = useState(24);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!sent || left <= 0) return;
    const id = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [sent, left]);

  function send() {
    if (phone.replace(/\D/g, "").length < 10) {
      toast("Enter a valid 10-digit mobile number", "info");
      return;
    }
    setSent(true);
    setLeft(24);
    toast("OTP sent via SMS & WhatsApp", "success");
  }

  function verify() {
    setDone(true);
    window.setTimeout(() => router.push("/home"), 900);
  }

  if (done) {
    return (
      <AuthCard title="Verified ✓" sub="Taking you to your workspace…">
        <div className="flex justify-center py-6">
          <CheckCircle2 className="animate-pop size-16 text-success" />
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={sent ? "Enter the code" : "Login with OTP"}
      sub={sent ? `We sent a 6-digit code to +91 ${phone} — it auto-fills on this device.` : "No password needed — we'll text you a one-time code."}
    >
      {!sent ? (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3"><Smartphone className="size-3.5" /> Mobile number</span>
            <div className="flex gap-2">
              <span className="input flex w-16 items-center justify-center font-semibold">+91</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && send()}
                autoFocus
                inputMode="tel"
                placeholder="98765 43210"
                className="input flex-1"
              />
            </div>
          </label>
          <button onClick={send} className={btn("primary", "md", "w-full")}>Send OTP</button>
          <div className="flex justify-center gap-3 text-[11px] text-ink-3">
            <span className="inline-flex items-center gap-1"><MessageCircle className="size-3" /> SMS + WhatsApp</span>
            <span className="inline-flex items-center gap-1"><Phone className="size-3" /> Voice call backup</span>
          </div>
          <p className="pt-1 text-center text-[12px] text-ink-3">
            Prefer a password? <Link href="/login" className="font-semibold text-brand">Sign in</Link>
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <OtpRow onComplete={verify} />
          <div className="flex items-center justify-between text-[12px]">
            <button onClick={() => setSent(false)} className="font-semibold text-ink-3 transition hover:text-ink">Change number</button>
            {left > 0 ? (
              <span className="text-ink-3">Resend in 0:{String(left).padStart(2, "0")}</span>
            ) : (
              <button onClick={() => { setLeft(24); toast("OTP re-sent", "success"); }} className="font-semibold text-brand">Resend OTP</button>
            )}
          </div>
          <p className="text-center text-[11px] text-ink-3">Tip: paste the whole code — the boxes fill themselves.</p>
        </div>
      )}
    </AuthCard>
  );
}
