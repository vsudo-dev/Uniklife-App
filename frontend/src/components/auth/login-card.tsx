"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Eye,
  ArrowRight,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  ShieldCheck,
  Smartphone,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { useSignupOpen } from "@/lib/signup-gate";
import { toast } from "@/lib/store";
import { signIn } from "@/lib/supabase/auth";
import {
  DEFAULT_AUTH_CONFIG,
  loadPlatformAuthConfig,
  sendEmailOtp,
  sendPhoneOtp,
  signInWithGoogle,
  verifyEmailOtp,
  verifyPhoneOtp,
  type PlatformAuthConfig,
} from "@/lib/auth-security";
import {
  attemptsWarning,
  checkLoginThrottle,
  formatWait,
  lockMessage,
  recordLoginAttempt,
} from "@/lib/auth-throttle";
import { supabase } from "@/lib/supabase/client";
import { authReturnUrl } from "@/lib/site";
import { cn } from "@/lib/utils";
import { GoogleMark } from "./google-mark";
import { AuthCard } from "./auth-card";
import { OtpRow } from "./otp-input";

const REMEMBER_KEY = "ub-login-email";

function safeNext(raw: string | null): string {
  if (!raw) return "/";
  let path = raw;
  try {
    path = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  // Same-origin paths only. Browsers read `/\evil.com` as `//evil.com`, so a
  // backslash (or a control character) anywhere means an off-site redirect.
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\u0000-\u001f]/.test(path)) return "/";
  if (path.startsWith("/login") || path.startsWith("/signup")) return "/";
  return path;
}

type Mode = "password" | "email-otp" | "phone-otp";

function digitsOnly(v: string) {
  return v.replace(/\D/g, "");
}

function formatPhoneDisplay(raw: string) {
  const d = digitsOnly(raw).slice(0, 10);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)} ${d.slice(5)}`;
}

function isEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export function LoginCard() {
  const router = useRouter();
  const signupOpen = useSignupOpen();
  const searchParams = useSearchParams();
  const nextPath = safeNext(searchParams.get("next"));
  /* Set once sign-in has succeeded. The progress overlay then stays up and
     turns into a "Welcome back" state until the next page takes over — it used
     to drop the moment the password was accepted, flashing the form back on
     screen while the app was still loading, which read as a stutter. */
  const [signedIn, setSignedIn] = useState(false);

  // Warm the destination while the member is still typing, so the hand-over
  // after "Sign in" is a swap rather than a cold load.
  useEffect(() => {
    router.prefetch(nextPath);
  }, [router, nextPath]);

  function finishSignIn() {
    setSignedIn(true);
    // Long enough for the check to land, short enough not to feel like a wait.
    window.setTimeout(() => router.push(nextPath), 420);
  }
  const formId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  const [config, setConfig] = useState<PlatformAuthConfig | null>(null);
  const [mode, setMode] = useState<Mode>("password");
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpKey, setOtpKey] = useState(0);
  const [phoneChannel, setPhoneChannel] = useState<"sms" | "whatsapp">("sms");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ id?: string; pw?: string; otp?: string; form?: string }>(
    {},
  );
  const [resendLeft, setResendLeft] = useState(0);
  const [touched, setTouched] = useState(false);
  /** Seconds left on a sign-in lockout; 0 when sign-in is open. */
  const [lockLeft, setLockLeft] = useState(0);
  /** "2 attempts left…" shown as the budget runs down, before any lock. */
  const [attemptsNote, setAttemptsNote] = useState<string | null>(null);

  useEffect(() => {
    /**
     * Load the enabled sign-in methods — and never let this strand the page.
     *
     * The method tabs render on `config`, and until it arrives the card shows
     * three grey placeholder blocks. That was a plain .then() with no .catch()
     * and no deadline, so anything that stopped the promise from settling left
     * those blocks on screen permanently, with no email field, no error, and no
     * way to sign in.
     *
     * That is not hypothetical: while the Auth service was down, supabase-js
     * could not resolve a session to attach to the request, and the config query
     * never came back. The outage was Supabase's; the dead-end screen was ours.
     *
     * Now a rejection or a slow network both fall back to DEFAULT_AUTH_CONFIG,
     * which offers every method. Showing a method that turns out to be disabled
     * costs the user one clear error; showing none costs them the product.
     */
    let done = false;
    const settle = (c: PlatformAuthConfig) => {
      if (done) return;
      done = true;
      setConfig(c);
      if (!c.emailPassword && c.emailOtp) setMode("email-otp");
      else if (!c.emailPassword && (c.phoneOtp || c.whatsappOtp)) setMode("phone-otp");
      if (!c.phoneOtp && c.whatsappOtp) setPhoneChannel("whatsapp");
      else if (c.phoneOtp) setPhoneChannel("sms");
    };

    // 6s is well past a normal round trip and well short of giving up on the app.
    const deadline = window.setTimeout(() => settle({ ...DEFAULT_AUTH_CONFIG }), 6000);
    void loadPlatformAuthConfig()
      .then(settle)
      .catch(() => settle({ ...DEFAULT_AUTH_CONFIG }))
      .finally(() => window.clearTimeout(deadline));
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        setId(saved);
        setRemember(true);
      }
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    if (searchParams.get("signed_out") === "remote") {
      toast("You were signed out from another device. Sign in again to continue.", "info");
    }
    const err = searchParams.get("error");
    const desc = searchParams.get("error_description");
    if (err || desc) {
      const decoded = desc ? decodeURIComponent(desc.replace(/\+/g, " ")) : err || "";
      if (
        decoded.includes("Google sign-up is disabled") ||
        decoded.includes("saving new user") ||
        decoded.includes("Account not found") ||
        decoded.includes("oauth_unregistered") ||
        decoded.includes("Only existing account holders")
      ) {
        const msg = "No account found with this Google email. Please sign up to create your account first.";
        setErrors({ form: msg });
        toast(msg, "danger");
      } else {
        toast(decoded || "Authentication failed", "danger");
      }
    }

    if (!supabase) return;
    const sb = supabase;
    sb.auth.getSession().then(async ({ data }) => {
      if (data.session) {
        const isOAuth = data.session.user?.app_metadata?.provider === "google";
        if (isOAuth) {
          try {
            const { data: chk } = await sb.rpc("verify_and_guard_google_session");
            if (chk && (chk as { ok?: boolean }).ok === false) {
              await sb.auth.signOut();
              const msg = "No account found with this Google email. Please sign up to create your account first.";
              setErrors({ form: msg });
              toast(msg, "danger");
              return;
            }
          } catch {
            /* ignore network error if rpc unavailable */
          }
        }
        router.replace(nextPath);
      }
    });
  }, [router, nextPath, searchParams]);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = window.setTimeout(() => setResendLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendLeft]);

  // Lockout countdown. The server decides when sign-in reopens; this only keeps
  // the banner honest while the user waits, and re-enables the button at zero.
  useEffect(() => {
    if (lockLeft <= 0) return;
    const t = window.setTimeout(() => {
      setLockLeft((s) => {
        const next = s - 1;
        if (next <= 0) setErrors((e) => ({ ...e, form: undefined }));
        return next;
      });
    }, 1000);
    return () => window.clearTimeout(t);
  }, [lockLeft]);

  function clearErrors() {
    setErrors({});
  }

  function persistRememberedEmail(email: string) {
    try {
      if (remember && email.includes("@")) localStorage.setItem(REMEMBER_KEY, email);
      else localStorage.removeItem(REMEMBER_KEY);
    } catch {
      /* private mode */
    }
  }

  /** Put the card into its locked state and start the visible countdown. */
  function applyLock(retryAfter: number) {
    setLockLeft(Math.max(1, retryAfter));
    setAttemptsNote(null);
    const msg = lockMessage(retryAfter);
    setErrors({ form: msg });
    toast(msg, "danger");
  }

  async function submitPassword() {
    setTouched(true);
    const next: typeof errors = {};
    if (!id.trim()) next.id = "Email is required";
    else if (!isEmail(id)) next.id = "Enter a valid email";
    if (!pw) next.pw = "Password is required";
    if (next.id || next.pw) {
      setErrors(next);
      return;
    }

    const email = id.trim();
    setLoading(true);
    clearErrors();

    // Ask before spending an attempt, so a locked account never reaches Supabase
    // and the wait is not restarted by hammering the button.
    const pre = await checkLoginThrottle(email);
    if (pre.locked) {
      setLoading(false);
      applyLock(pre.retryAfter);
      return;
    }

    const error = await signIn(email, pw);

    if (error) {
      const after = await recordLoginAttempt(email, false);
      setLoading(false);
      if (after.locked) {
        applyLock(after.retryAfter);
        return;
      }
      // Same wording whether the address exists or not — the attempt counter is
      // the only thing that changes, and it does so for unknown emails too.
      const msg = error.includes("Invalid") ? "Invalid email or password" : error;
      setErrors({ form: msg });
      setAttemptsNote(attemptsWarning(after.attemptsLeft));
      toast(msg, "danger");
      return;
    }

    // Clear the account's failure history — best effort, never blocks sign-in.
    void recordLoginAttempt(email, true);
    setLockLeft(0);
    setAttemptsNote(null);
    persistRememberedEmail(email);
    finishSignIn();
  }

  async function sendOtp() {
    setTouched(true);
    const next: typeof errors = {};
    if (mode === "email-otp") {
      if (!id.trim()) next.id = "Email is required";
      else if (!isEmail(id)) next.id = "Enter a valid email";
    } else {
      if (digitsOnly(id).length < 10) next.id = "Enter a 10-digit mobile number";
    }
    if (next.id) {
      setErrors(next);
      return;
    }
    setLoading(true);
    clearErrors();
    const payload = mode === "phone-otp" ? `+91${digitsOnly(id)}` : id.trim();
    const err =
      mode === "email-otp"
        ? await sendEmailOtp(payload)
        : await sendPhoneOtp(payload, phoneChannel);
    setLoading(false);
    if (err) {
      setErrors({ form: err });
      toast(err, "danger");
      return;
    }
    if (mode === "email-otp") persistRememberedEmail(id.trim());
    setOtpSent(true);
    setOtp("");
    setOtpKey((k) => k + 1);
    setResendLeft(30);
    toast(
      mode === "email-otp"
        ? "Code sent to your email"
        : phoneChannel === "whatsapp"
          ? "Code sent on WhatsApp"
          : "Code sent by SMS",
      "success",
    );
  }

  async function verifyOtp(code?: string) {
    setTouched(true);
    const value = (code ?? otp).trim();
    if (value.length < 6) {
      setErrors({ otp: "Enter the 6-digit code" });
      return;
    }
    setLoading(true);
    clearErrors();
    const payload = mode === "phone-otp" ? `+91${digitsOnly(id)}` : id.trim();
    const err =
      mode === "email-otp"
        ? await verifyEmailOtp(payload, value)
        : await verifyPhoneOtp(payload, value);
    if (err) {
      setLoading(false);
      setErrors({ otp: err, form: err });
      toast(err, "danger");
      return;
    }
    if (mode === "email-otp") persistRememberedEmail(id.trim());
    finishSignIn();
  }

  async function google() {
    if (!config?.googleOAuth) {
      toast("Google sign-in is disabled by admin", "info");
      return;
    }
    setLoading(true);
    const err = await signInWithGoogle(authReturnUrl(nextPath));
    setLoading(false);
    if (err) toast(err, "danger");
  }

  function switchMode(next: Mode) {
    setMode(next);
    setOtpSent(false);
    setOtp("");
    setErrors({});
    setResendLeft(0);
    setTouched(false);
    if (next === "phone-otp") {
      setId((prev) => (prev.includes("@") ? "" : prev));
      return;
    }
    if (!id.includes("@")) {
      try {
        const saved = localStorage.getItem(REMEMBER_KEY);
        setId(saved || "");
      } catch {
        setId("");
      }
    }
  }

  function resetOtpIdentity() {
    setOtpSent(false);
    setOtp("");
    setErrors({});
    setResendLeft(0);
    window.setTimeout(() => {
      if (mode === "phone-otp") phoneRef.current?.focus();
      else emailRef.current?.focus();
    }, 0);
  }

  const cfg = config;
  const modeCount =
    (cfg?.emailPassword ? 1 : 0) +
    (cfg?.emailOtp ? 1 : 0) +
    (cfg?.phoneOtp || cfg?.whatsappOtp ? 1 : 0);
  const phoneHasDualChannel = !!(cfg?.phoneOtp && cfg?.whatsappOtp);
  const phoneChannelLabel = phoneChannel === "whatsapp" ? "WhatsApp" : "SMS";

  const copy = useMemo(() => {
    if (otpSent) {
      return {
        eyebrow: "Verify",
        title: "Enter your code",
        sub:
          mode === "phone-otp"
            ? `We sent a 6-digit code to ${identityLine(mode, id)} via ${phoneChannelLabel}.`
            : `We sent a 6-digit code to ${identityLine(mode, id)}.`,
      };
    }
    if (mode === "email-otp") {
      return {
        eyebrow: "Sign in",
        title: "Email code",
        sub: "No password needed — we'll email a one-time code.",
      };
    }
    if (mode === "phone-otp") {
      return {
        eyebrow: "Sign in",
        title: "Phone code",
        sub: "No password needed — we'll text a one-time code.",
      };
    }
    return {
      eyebrow: "Sign in",
      title: (
        <>
          Welcome back to <span className="ub-auth-accent">Uniklife</span>
        </>
      ),
      sub: "Sign in to continue your learning journey.",
    };
  }, [mode, otpSent, id, phoneChannelLabel]);

  function otpSendLabel(): string {
    if (mode === "email-otp") return "Send code";
    if (phoneHasDualChannel) {
      return phoneChannel === "whatsapp" ? "Send WhatsApp code" : "Send SMS code";
    }
    return "Send code";
  }

  return (
    <AuthCard title={copy.title} sub={copy.sub} eyebrow={copy.eyebrow}>
      <form
        id={formId}
        className="ub-login relative"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "password") void submitPassword();
          else if (otpSent) void verifyOtp();
          else void sendOtp();
        }}
        noValidate
      >
        <div className="ub-login-fields">
          {/* Method tabs — only when config offers more than one path */}
          {cfg && modeCount > 1 && !otpSent && (
            <div
              className={cn(
                "ub-login-seg",
                modeCount === 2 && "ub-login-seg--2",
                modeCount >= 3 && "ub-login-seg--3",
              )}
              role="tablist"
              aria-label="Sign-in method"
            >
              {cfg.emailPassword && (
                <ModeSeg
                  active={mode === "password"}
                  onClick={() => switchMode("password")}
                  icon={Lock}
                  label="Password"
                />
              )}
              {cfg.emailOtp && (
                <ModeSeg
                  active={mode === "email-otp"}
                  onClick={() => switchMode("email-otp")}
                  icon={Mail}
                  label="Email"
                />
              )}
              {(cfg.phoneOtp || cfg.whatsappOtp) && (
                <ModeSeg
                  active={mode === "phone-otp"}
                  onClick={() => switchMode("phone-otp")}
                  icon={Smartphone}
                  label="Phone"
                />
              )}
            </div>
          )}

          {!cfg && (
            <div className="ub-login-skel" aria-hidden>
              <span />
              <span />
              <span />
            </div>
          )}

          {lockLeft > 0 ? (
            <div role="alert" className="ub-login-lock">
              <ShieldCheck className="size-4 shrink-0" aria-hidden />
              <div>
                <p className="ub-login-lock-title">Sign-in paused</p>
                <p className="ub-login-lock-sub">
                  Too many failed attempts. Try again in{" "}
                  <strong className="tabular-nums">{formatWait(lockLeft)}</strong>, or use an
                  email code instead.
                </p>
              </div>
            </div>
          ) : errors.form ? (
            <div role="alert" className="ub-login-alert">
              {errors.form}
            </div>
          ) : null}

          {lockLeft <= 0 && attemptsNote ? (
            <p role="status" className="ub-login-attempts">
              {attemptsNote}
            </p>
          ) : null}

          {/* Password path */}
          {mode === "password" && (
            <div className="ub-login-stack">
              <Field
                id={`${formId}-email`}
                label="Email"
                error={touched ? errors.id : undefined}
              >
                <div className={cn("ub-login-field", errors.id && "ub-login-field--err")}>
                  <Mail className="ub-login-ico" strokeWidth={2} aria-hidden />
                  <input
                    id={`${formId}-email`}
                    ref={emailRef}
                    value={id}
                    onChange={(e) => {
                      setId(e.target.value);
                      if (errors.id || errors.form) clearErrors();
                    }}
                    autoComplete="username"
                    inputMode="email"
                    enterKeyHint="next"
                    type="email"
                    name="email"
                    placeholder="you@company.in"
                    className="ub-login-input"
                    aria-invalid={!!errors.id}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        pwRef.current?.focus();
                      }
                    }}
                  />
                </div>
              </Field>

              <Field
                id={`${formId}-password`}
                label="Password"
                error={touched ? errors.pw : undefined}
              >
                <div className={cn("ub-login-field", errors.pw && "ub-login-field--err")}>
                  <Lock className="ub-login-ico" strokeWidth={2} aria-hidden />
                  <input
                    id={`${formId}-password`}
                    ref={pwRef}
                    value={pw}
                    onChange={(e) => {
                      setPw(e.target.value);
                      if (errors.pw || errors.form) clearErrors();
                    }}
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="go"
                    name="password"
                    placeholder="Your password"
                    className="ub-login-input ub-login-input--eye"
                    aria-invalid={!!errors.pw}
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    aria-label={show ? "Hide password" : "Show password"}
                    className="ub-login-eye"
                    tabIndex={-1}
                  >
                    {show ? <EyeOff className="size-4" strokeWidth={2} /> : <Eye className="size-4" strokeWidth={2} />}
                  </button>
                </div>
              </Field>

              <div className="ub-login-meta">
                <label className="ub-login-remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={() => setRemember((v) => !v)}
                    className="ub-login-check"
                    aria-label="Remember email"
                  />
                  Remember email
                </label>
                <Link href="/forgot" className="ub-login-forgot">
                  Forgot?
                </Link>
              </div>
            </div>
          )}

          {/* OTP paths */}
          {(mode === "email-otp" || mode === "phone-otp") && (
            <div className="ub-login-stack">
              {!otpSent ? (
                <>
                  {mode === "email-otp" ? (
                    <Field
                      id={`${formId}-email-otp`}
                      label="Email"
                      error={touched ? errors.id : undefined}
                    >
                      <div className={cn("ub-login-field", errors.id && "ub-login-field--err")}>
                        <Mail className="ub-login-ico" strokeWidth={2} aria-hidden />
                        <input
                          id={`${formId}-email-otp`}
                          ref={emailRef}
                          value={id}
                          onChange={(e) => {
                            setId(e.target.value);
                            if (errors.id || errors.form) clearErrors();
                          }}
                          autoComplete="email"
                          inputMode="email"
                          enterKeyHint="send"
                          type="email"
                          name="email"
                          placeholder="you@company.in"
                          className="ub-login-input"
                          aria-invalid={!!errors.id}
                        />
                      </div>
                    </Field>
                  ) : (
                    <Field
                      id={`${formId}-phone`}
                      label="Mobile number"
                      error={touched ? errors.id : undefined}
                    >
                      <div
                        className={cn(
                          "ub-login-field ub-login-field--phone",
                          errors.id && "ub-login-field--err",
                        )}
                      >
                        <span className="ub-login-dial">+91</span>
                        <span className="ub-login-sep" aria-hidden />
                        <input
                          id={`${formId}-phone`}
                          ref={phoneRef}
                          value={formatPhoneDisplay(id)}
                          onChange={(e) => {
                            setId(digitsOnly(e.target.value).slice(0, 10));
                            if (errors.id || errors.form) clearErrors();
                          }}
                          autoComplete="tel-national"
                          inputMode="numeric"
                          enterKeyHint="send"
                          name="phone"
                          placeholder="98765 43210"
                          className="ub-login-input"
                          maxLength={11}
                          aria-invalid={!!errors.id}
                        />
                      </div>
                    </Field>
                  )}

                  {mode === "phone-otp" && phoneHasDualChannel && (
                    <div
                      className="ub-login-channel"
                      role="group"
                      aria-label="How should we send the code?"
                    >
                      <ChannelBtn
                        active={phoneChannel === "sms"}
                        onClick={() => setPhoneChannel("sms")}
                        icon={Smartphone}
                        label="SMS"
                      />
                      <ChannelBtn
                        active={phoneChannel === "whatsapp"}
                        onClick={() => setPhoneChannel("whatsapp")}
                        icon={MessageCircle}
                        label="WhatsApp"
                        accent="wa"
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="ub-login-otp-head">
                    <KeyRound className="size-4 text-brand" strokeWidth={2.2} />
                    <div>
                      <p className="ub-login-otp-title">6-digit code</p>
                      <p className="ub-login-otp-sub">
                        {identityLine(mode, id)}
                        {mode === "phone-otp" ? ` · ${phoneChannelLabel}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className={cn("ub-login-otp", errors.otp && "ub-login-otp--err")}>
                    <OtpRow
                      key={otpKey}
                      onComplete={(code) => {
                        setOtp(code);
                        void verifyOtp(code);
                      }}
                      invalid={!!errors.otp}
                    />
                  </div>
                  {errors.otp ? (
                    <p className="ub-login-field-err" role="alert">
                      {errors.otp}
                    </p>
                  ) : null}

                  <div className="ub-login-otp-bar">
                    <button type="button" className="ub-login-textbtn" onClick={resetOtpIdentity}>
                      Change {mode === "email-otp" ? "email" : "number"}
                    </button>
                    {resendLeft > 0 ? (
                      <span className="ub-login-resend-wait">
                        Resend 0:{String(resendLeft).padStart(2, "0")}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={loading}
                        className="ub-login-textbtn ub-login-textbtn--brand"
                        onClick={() => void sendOtp()}
                      >
                        Resend code
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="ub-login-actions">
          {mode === "password" && (
            <button
              type="submit"
              disabled={loading || lockLeft > 0}
              className={cn(btn("primary", "lg", "w-full"), "ub-login-cta")}
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Signing in…
                </>
              ) : lockLeft > 0 ? (
                <span className="tabular-nums">Try again in {formatWait(lockLeft)}</span>
              ) : (
                <>
                  Sign in <ArrowRight className="ub-cta-arrow size-4" aria-hidden />
                </>
              )}
            </button>
          )}

          {(mode === "email-otp" || mode === "phone-otp") && (
            <button
              type="submit"
              disabled={loading}
              className={cn(btn("primary", "lg", "w-full"), "ub-login-cta")}
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {otpSent ? " Verifying…" : " Sending…"}
                </>
              ) : otpSent ? (
                "Verify & sign in"
              ) : (
                otpSendLabel()
              )}
            </button>
          )}

          {cfg?.googleOAuth && !otpSent && (
            <>
              <div className="ub-login-or" aria-hidden>
                <i />
                <span>or</span>
                <i />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void google()}
                className={cn(btn("outline", "md", "w-full"), "ub-login-google")}
              >
                <GoogleMark />
                Sign in with Google
              </button>
              <p className="text-center text-[11px] text-ink-4 mt-1.5 mb-1">
                For accounts registered with Google
              </p>
            </>
          )}

          {/* Only shown once we know registration is open. While the switch is
              off this said "New to Uniklife? Create account" and sent people to
              a form that could only fail at the last step — the server has
              refused self-registration since 0229, but nothing here asked. */}
          {signupOpen === true && (
            <p className="ub-login-signup">
              New to Uniklife?{" "}
              <Link href="/signup" className="ub-login-signup-link">
                Create account
              </Link>
            </p>
          )}
          {/* Two lines of prose explaining the invite policy, plus a decorative
              "Encrypted · Your learning community" badge, used to sit under the
              Google button. Between them and the sub-heading the panel had more
              explanatory text than form. The policy still has to be stated —
              someone who cannot get in needs to know why — so it stays, in one
              line. The trust badge claimed nothing the padlock in the address
              bar does not, and is gone. */}
          {signupOpen === false && (
            <p className="ub-login-signup">
              Invite only — sign in with the email you were added with.
            </p>
          )}
        </div>
        {loading || signedIn ? <LoginProgress mode={mode} otpSent={otpSent} done={signedIn} /> : null}
      </form>
    </AuthCard>
  );
}

function LoginProgress({ mode, otpSent, done }: { mode: Mode; otpSent: boolean; done: boolean }) {
  const label = done
    ? "Welcome back"
    : mode === "password" ? "Signing you in" : otpSent ? "Verifying your code" : "Sending your secure code";
  return (
    <div className={cn("ub-login-progress", done && "is-done")} role="status" aria-live="polite">
      <div className="ub-login-progress-mark">
        {done ? (
          <svg className="ub-login-progress-check" viewBox="0 0 24 24" aria-hidden>
            <path d="M5 12.5l4.2 4.2L19 7" />
          </svg>
        ) : (
          <LogoMark />
        )}
      </div>
      <div className="ub-login-progress-copy">
        <p key={label}>{label}</p>
        <span>{done ? "Opening your workspace…" : "Securing your workspace…"}</span>
      </div>
      <div className="ub-login-progress-track" aria-hidden><i /></div>
    </div>
  );
}

function LogoMark() {
  return <span className="ub-login-progress-u" aria-hidden>U</span>;
}

function identityLine(mode: Mode, id: string) {
  if (mode === "phone-otp") return `+91 ${formatPhoneDisplay(id) || "••••• •••••"}`;
  return id.trim() || "your email";
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="ub-login-group">
      <label htmlFor={id} className="ub-login-label">
        {label}
      </label>
      {children}
      {error ? (
        <p className="ub-login-field-err" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ModeSeg({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn("ub-login-seg-btn", active && "is-on")}
    >
      <Icon className="size-3.5 shrink-0" strokeWidth={2.25} />
      <span>{label}</span>
    </button>
  );
}

function ChannelBtn({
  active,
  onClick,
  icon: Icon,
  label,
  accent = "brand",
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  accent?: "brand" | "wa";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "ub-login-channel-btn",
        active && (accent === "wa" ? "is-wa" : "is-on"),
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  );
}
