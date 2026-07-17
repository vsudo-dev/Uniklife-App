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

  return (
    <AuthCard
      title="Welcome back"
      sub="Sign in to continue to your Unikbiz workspace."
    >
      <div className="space-y-3.5">
        {cfg && (
          <div className="flex flex-wrap gap-1.5">
            {cfg.emailPassword && (
              <ModeChip active={mode === "password"} onClick={() => switchMode("password")}>
                Password
              </ModeChip>
            )}
            {cfg.emailOtp && (
              <ModeChip active={mode === "email-otp"} onClick={() => switchMode("email-otp")}>
                Email OTP
              </ModeChip>
            )}
            {(cfg.phoneOtp || cfg.whatsappOtp) && (
              <ModeChip active={mode === "phone-otp"} onClick={() => switchMode("phone-otp")}>
                Mobile OTP
              </ModeChip>
            )}
          </div>
        )}

        {mode === "password" && (
          <>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
                <Mail className="size-3.5 text-ink-3" /> Email
              </span>
              <input
                value={id}
                onChange={(e) => setId(e.target.value)}
                autoFocus
                autoComplete="username"
                inputMode="email"
                placeholder="you@company.in"
                className="input input-auth w-full"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
                <Lock className="size-3.5 text-ink-3" /> Password
              </span>
              <div className="relative">
                <input
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void submitPassword()}
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="input input-auth w-full pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="icon-btn-sm absolute top-1/2 right-1.5 size-8 -translate-y-1/2"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </label>
            <div className="flex items-center justify-between text-[12px]">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-ink-2">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={() => setRemember((v) => !v)}
                  className="size-3.5 rounded accent-brand"
                />
                Remember me
              </label>
              <Link href="/forgot" className="font-semibold text-brand hover:underline">
                Forgot password?
              </Link>
            </div>
            <button
              type="button"
              onClick={() => void submitPassword()}
              disabled={loading}
              className={btn("primary", "lg", "w-full")}
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Signing in…
                </>
              ) : (
                "Sign in"
              )}
            </button>
          </>
        )}

        {(mode === "email-otp" || mode === "phone-otp") && (
          <>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
                {mode === "email-otp" ? (
                  <Mail className="size-3.5 text-ink-3" />
                ) : (
                  <Smartphone className="size-3.5 text-ink-3" />
                )}
                {mode === "email-otp" ? "Email" : "Mobile number"}
              </span>
              <input
                value={id}
                onChange={(e) => setId(e.target.value)}
                autoFocus
                placeholder={mode === "email-otp" ? "you@company.in" : "+91 98xxxxxxx"}
                className="input input-auth w-full"
              />
            </label>
            {mode === "phone-otp" && cfg && (
              <div className="flex gap-1.5">
                {cfg.phoneOtp && (
                  <button
                    type="button"
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-semibold transition",
                      phoneChannel === "sms"
                        ? "bg-brand text-white"
                        : "bg-card-2 text-ink-2 hover:text-ink",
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
                      "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition",
                      phoneChannel === "whatsapp"
                        ? "bg-community text-white"
                        : "bg-card-2 text-ink-2 hover:text-ink",
                    )}
                    onClick={() => setPhoneChannel("whatsapp")}
                  >
                    <MessageCircle className="size-3" /> WhatsApp
                  </button>
                )}
              </div>
            )}
            {otpSent && (
              <label className="block">
                <span className="mb-1.5 text-[12px] font-medium text-ink-2">OTP code</span>
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void verifyOtp()}
                  inputMode="numeric"
                  placeholder="6-digit code"
                  className="input input-auth w-full"
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => void (otpSent ? verifyOtp() : sendOtp())}
              disabled={loading}
              className={btn("primary", "lg", "w-full")}
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : otpSent ? (
                "Verify & sign in"
              ) : (
                "Send OTP"
              )}
            </button>
            {otpSent && (
              <button
                type="button"
                className="w-full text-center text-[12px] font-medium text-ink-3 hover:text-brand"
                onClick={() => {
                  setOtpSent(false);
                  setOtp("");
                }}
              >
                Use a different {mode === "email-otp" ? "email" : "number"}
              </button>
            )}
          </>
        )}

        {cfg?.googleOAuth && (
          <>
            <div className="flex items-center gap-3 py-0.5">
              <span className="h-px flex-1 bg-line" />
              <span className="text-[11px] font-medium text-ink-3">or</span>
              <span className="h-px flex-1 bg-line" />
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void google()}
              className={btn("outline", "md", "w-full")}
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
            className={btn("ghost", "sm", "w-full")}
          >
            <Fingerprint className="size-4" /> Passkeys available after enrollment
          </button>
        )}

        <p className="pt-1 text-center text-[13px] text-ink-3">
          New to Unikbiz?{" "}
          <Link href="/signup" className="font-semibold text-brand hover:underline">
            Create account
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}

function ModeChip({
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
      onClick={onClick}
      className={cn(
        "rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
        active
          ? "bg-brand text-white"
          : "bg-card-2 text-ink-2 hover:bg-card-2/90 hover:text-ink",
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
