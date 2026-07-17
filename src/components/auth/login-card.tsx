"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Smartphone,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { signIn } from "@/lib/supabase/auth";
import {
  loadPlatformAuthConfig,
  sendEmailOtp,
  sendPhoneOtp,
  signInWithGoogle,
  verifyEmailOtp,
  verifyPhoneOtp,
  type PlatformAuthConfig,
} from "@/lib/auth-security";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { AuthCard } from "./auth-card";

function safeNext(raw: string | null): string {
  if (!raw) return "/home";
  let path = raw;
  try {
    path = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  if (!path.startsWith("/") || path.startsWith("//")) return "/home";
  if (path.startsWith("/login") || path.startsWith("/signup")) return "/home";
  return path;
}

type Mode = "password" | "email-otp" | "phone-otp";

export function LoginCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNext(searchParams.get("next"));
  const [config, setConfig] = useState<PlatformAuthConfig | null>(null);
  const [mode, setMode] = useState<Mode>("password");
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [phoneChannel, setPhoneChannel] = useState<"sms" | "whatsapp">("sms");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void loadPlatformAuthConfig().then((c) => {
      setConfig(c);
      if (!c.emailPassword && c.emailOtp) setMode("email-otp");
      else if (!c.emailPassword && (c.phoneOtp || c.whatsappOtp)) setMode("phone-otp");
    });
  }, []);

  useEffect(() => {
    supabase?.auth.getSession().then(({ data }) => {
      if (data.session) router.replace(nextPath);
    });
  }, [router, nextPath]);

  async function submitPassword() {
    if (!id.trim() || !pw) {
      toast("Enter your email and password", "info");
      return;
    }
    setLoading(true);
    const error = await signIn(id.trim(), pw);
    setLoading(false);
    if (error) {
      toast(error.includes("Invalid") ? "Invalid email or password" : error, "danger");
      return;
    }
    toast("Welcome back 👋", "success");
    router.push(nextPath);
  }

  async function sendOtp() {
    if (!id.trim()) {
      toast(mode === "email-otp" ? "Enter your email" : "Enter your mobile number", "info");
      return;
    }
    setLoading(true);
    const err =
      mode === "email-otp"
        ? await sendEmailOtp(id.trim())
        : await sendPhoneOtp(id.trim(), phoneChannel);
    setLoading(false);
    if (err) {
      toast(err, "danger");
      return;
    }
    setOtpSent(true);
    toast("OTP sent", "success");
  }

  async function verifyOtp() {
    if (!otp.trim()) {
      toast("Enter the OTP", "info");
      return;
    }
    setLoading(true);
    const err =
      mode === "email-otp"
        ? await verifyEmailOtp(id.trim(), otp)
        : await verifyPhoneOtp(id.trim(), otp);
    setLoading(false);
    if (err) {
      toast(err, "danger");
      return;
    }
    toast("Welcome back 👋", "success");
    router.push(nextPath);
  }

  async function google() {
    if (!config?.googleOAuth) {
      toast("Google sign-in is disabled by admin", "info");
      return;
    }
    setLoading(true);
    const err = await signInWithGoogle(`${window.location.origin}${nextPath}`);
    setLoading(false);
    if (err) toast(err, "danger");
  }

  const cfg = config;

  function switchMode(next: Mode) {
    setMode(next);
    setOtpSent(false);
    setOtp("");
  }

  const modeCount =
    (cfg?.emailPassword ? 1 : 0) +
    (cfg?.emailOtp ? 1 : 0) +
    (cfg?.phoneOtp || cfg?.whatsappOtp ? 1 : 0);

  return (
    <AuthCard
      title="Welcome back"
      sub="Sign in to your workspace — network, deals and messages in one place."
      eyebrow="Sign in"
    >
      <div className="ub-login-body flex h-full min-h-0 flex-col">
        {/* Fields grow; CTA stays at bottom on phone */}
        <div className="ub-login-fields min-h-0 flex-1 space-y-4">
          {/* Segmented control — full-width on phone (iOS / Framer pattern) */}
          {cfg && modeCount > 1 && (
            <div
              className={cn(
                "ub-login-seg grid gap-1 rounded-[14px] border border-line/80 bg-card-2/80 p-1",
                modeCount === 2 && "grid-cols-2",
                modeCount >= 3 && "grid-cols-3",
              )}
              role="tablist"
              aria-label="Sign-in method"
            >
              {cfg.emailPassword && (
                <ModeSeg
                  active={mode === "password"}
                  onClick={() => switchMode("password")}
                >
                  Password
                </ModeSeg>
              )}
              {cfg.emailOtp && (
                <ModeSeg
                  active={mode === "email-otp"}
                  onClick={() => switchMode("email-otp")}
                >
                  Email OTP
                </ModeSeg>
              )}
              {(cfg.phoneOtp || cfg.whatsappOtp) && (
                <ModeSeg
                  active={mode === "phone-otp"}
                  onClick={() => switchMode("phone-otp")}
                >
                  Mobile
                </ModeSeg>
              )}
            </div>
          )}

          {mode === "password" && (
            <div className="space-y-3.5">
              <label className="ub-login-field block">
                <span className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-ink-2">
                  <Mail className="size-3.5 text-ink-3" strokeWidth={2} /> Email
                </span>
                <input
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  autoFocus
                  autoComplete="username"
                  inputMode="email"
                  enterKeyHint="next"
                  placeholder="you@company.in"
                  className="input input-auth ub-login-input w-full"
                />
              </label>
              <label className="ub-login-field block">
                <span className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-ink-2">
                  <Lock className="size-3.5 text-ink-3" strokeWidth={2} /> Password
                </span>
                <div className="relative">
                  <input
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void submitPassword()}
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="go"
                    placeholder="Your password"
                    className="input input-auth ub-login-input w-full pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    aria-label={show ? "Hide password" : "Show password"}
                    className="icon-btn-sm absolute top-1/2 right-1.5 size-10 -translate-y-1/2 touch-manipulation"
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </label>
              <div className="flex items-center justify-between gap-3 text-[12.5px]">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-medium text-ink-2 touch-manipulation">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={() => setRemember((v) => !v)}
                    className="size-4 rounded accent-brand"
                  />
                  Remember me
                </label>
                <Link
                  href="/forgot"
                  className="min-h-11 py-3 font-bold text-brand touch-manipulation hover:underline"
                >
                  Forgot?
                </Link>
              </div>
            </div>
          )}

          {(mode === "email-otp" || mode === "phone-otp") && (
            <div className="space-y-3.5">
              <label className="ub-login-field block">
                <span className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-ink-2">
                  {mode === "email-otp" ? (
                    <Mail className="size-3.5 text-ink-3" strokeWidth={2} />
                  ) : (
                    <Smartphone className="size-3.5 text-ink-3" strokeWidth={2} />
                  )}
                  {mode === "email-otp" ? "Email" : "Mobile number"}
                </span>
                <input
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  autoFocus
                  enterKeyHint="next"
                  placeholder={mode === "email-otp" ? "you@company.in" : "+91 98xxxxxxx"}
                  className="input input-auth ub-login-input w-full"
                />
              </label>
              {mode === "phone-otp" && cfg && (
                <div className="flex gap-2">
                  {cfg.phoneOtp && (
                    <button
                      type="button"
                      className={cn(
                        "min-h-10 flex-1 rounded-xl px-3 text-[12px] font-bold transition touch-manipulation",
                        phoneChannel === "sms"
                          ? "bg-brand text-white shadow-soft"
                          : "bg-card-2 text-ink-2 ring-1 ring-line",
                      )}
                      onClick={() => setPhoneChannel("sms")}
                    >
                      SMS
                    </button>
                  )}
                  {cfg.whatsappOtp && (
                    <button
                      type="button"
                      className={cn(
                        "inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-[12px] font-bold transition touch-manipulation",
                        phoneChannel === "whatsapp"
                          ? "bg-community text-white shadow-soft"
                          : "bg-card-2 text-ink-2 ring-1 ring-line",
                      )}
                      onClick={() => setPhoneChannel("whatsapp")}
                    >
                      <MessageCircle className="size-3.5" /> WhatsApp
                    </button>
                  )}
                </div>
              )}
              {otpSent && (
                <label className="ub-login-field block">
                  <span className="mb-1.5 text-[12px] font-semibold text-ink-2">OTP code</span>
                  <input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void verifyOtp()}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    enterKeyHint="go"
                    placeholder="6-digit code"
                    className="input input-auth ub-login-input w-full tracking-[0.2em]"
                  />
                </label>
              )}
              {otpSent && (
                <button
                  type="button"
                  className="w-full py-2 text-center text-[12.5px] font-semibold text-ink-3 touch-manipulation hover:text-brand"
                  onClick={() => {
                    setOtpSent(false);
                    setOtp("");
                  }}
                >
                  Use a different {mode === "email-otp" ? "email" : "number"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Primary actions — sticky foot on phone / PWA */}
        <div className="ub-login-actions mt-5 space-y-3 shrink-0 pt-1 lg:mt-6">
          {mode === "password" && (
            <button
              type="button"
              onClick={() => void submitPassword()}
              disabled={loading}
              className={cn(btn("primary", "lg", "w-full"), "ub-login-cta min-h-12 touch-manipulation")}
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Signing in…
                </>
              ) : (
                "Sign in"
              )}
            </button>
          )}

          {(mode === "email-otp" || mode === "phone-otp") && (
            <button
              type="button"
              onClick={() => void (otpSent ? verifyOtp() : sendOtp())}
              disabled={loading}
              className={cn(btn("primary", "lg", "w-full"), "ub-login-cta min-h-12 touch-manipulation")}
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : otpSent ? (
                "Verify & sign in"
              ) : (
                "Send OTP"
              )}
            </button>
          )}

          {cfg?.googleOAuth && (
            <>
              <div className="flex items-center gap-3 py-0.5">
                <span className="h-px flex-1 bg-line" />
                <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                  or
                </span>
                <span className="h-px flex-1 bg-line" />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void google()}
                className={cn(btn("outline", "md", "w-full"), "min-h-12 touch-manipulation")}
              >
                <GoogleMark />
                Continue with Google
              </button>
            </>
          )}

          {cfg?.passkeysEnabled && (
            <button
              type="button"
              onClick={() =>
                toast("Use a passkey after signing in once from Settings → Security", "info")
              }
              className={cn(btn("ghost", "sm", "w-full"), "min-h-10 touch-manipulation")}
            >
              <Fingerprint className="size-4" /> Passkeys after enrollment
            </button>
          )}

          <p className="pt-1 text-center text-[13px] text-ink-3">
            New to Unikbiz?{" "}
            <Link
              href="/signup"
              className="font-bold text-brand touch-manipulation hover:underline"
            >
              Create account
            </Link>
          </p>
        </div>
      </div>
    </AuthCard>
  );
}

/** Full-width segment tab (mobile-first). */
function ModeSeg({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "min-h-10 rounded-[10px] px-2 text-[12px] font-bold tracking-tight transition touch-manipulation",
        "focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
        active
          ? "bg-card text-ink shadow-soft ring-1 ring-black/[0.04] dark:ring-white/[0.08]"
          : "text-ink-3 hover:text-ink-2",
      )}
    >
      {children}
    </button>
  );
}

function GoogleMark() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.9 2.2 2.8 6.3 2.8 11.4S6.9 20.6 12 20.6c6.9 0 8.5-4.8 8.5-7.3 0-.5 0-.9-.1-1.3H12z"
      />
      <path
        fill="#34A853"
        d="M3.9 7.5 7.1 9.9C8 7.7 9.8 6.2 12 6.2c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 8.4 2.2 5.3 4.3 3.9 7.5z"
      />
      <path
        fill="#4A90E2"
        d="M12 20.6c2.5 0 4.6-.8 6.1-2.2l-2.9-2.3c-.8.6-1.9 1-3.2 1-2.5 0-4.6-1.7-5.4-4l-3.2 2.5c1.4 3.1 4.5 5 8.6 5z"
      />
      <path
        fill="#FBBC05"
        d="M6.6 13.1c-.2-.6-.3-1.2-.3-1.7s.1-1.2.3-1.7L3.4 7.2C2.7 8.5 2.3 9.9 2.3 11.4s.4 2.9 1.1 4.2l3.2-2.5z"
      />
    </svg>
  );
}
