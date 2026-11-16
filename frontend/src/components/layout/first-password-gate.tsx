"use client";

/* ---------------------------------------------------------------------------
   First-password gate, web.

   Staff-created members (bulk Excel/CSV import, or a single "Add member")
   arrive with `profiles.must_set_password = true` and no password they know —
   they get in with an email OTP. Until they choose one, the app is replaced by
   a set-password screen, the same pattern as the device-limit gate. The Expo
   app has the same gate (mobile/components/first-password-gate.tsx). See
   migration 0229.

   - Sets the password with auth.updateUser, THEN clears the flag through the
     self-only definer RPC `mark_password_set()`. Clearing first would let a
     failed password write drop the member into the app with no credential.
   - If the password saved but the flag write failed, "Continue" retries only
     the flag.
   - A failed read of the flag fails open; the next sign-in checks again.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { friendlyError } from "@/lib/friendly-error";

export function FirstPasswordGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [mustSet, setMustSet] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    const take = (u: { id: string; email?: string } | null | undefined) =>
      setUser((prev) => (prev?.id === u?.id ? prev : u ? { id: u.id, email: u.email ?? "" } : null));
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (alive) take(data.session?.user);
      })
      .catch(() => {});
    const { data } = supabase.auth.onAuthStateChange((_e, session) => take(session?.user));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setMustSet(false);
    if (!user || !supabase) return;
    let alive = true;
    void supabase
      .from("profiles")
      .select("must_set_password")
      .eq("id", user.id)
      .maybeSingle()
      .then(
        ({ data }) => {
          if (alive) setMustSet(data?.must_set_password === true);
        },
        () => {
          /* fail open */
        },
      );
    return () => {
      alive = false;
    };
  }, [user]);

  if (user && mustSet) return <SetFirstPassword email={user.email} onDone={() => setMustSet(false)} />;
  return <>{children}</>;
}

function SetFirstPassword({ email, onDone }: { email: string; onDone: () => void }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  // True once auth accepted the password; from then on only the flag is retried.
  const [saved, setSaved] = useState(false);

  const clearFlag = useCallback(async () => {
    const { error } = await supabase!.rpc("mark_password_set");
    if (error) {
      toast("Password saved, but we couldn't finish — click Continue", "danger");
      return;
    }
    toast("Password set — use it next time you sign in", "success");
    onDone();
  }, [onDone]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !supabase) return;
    if (saved) {
      setBusy(true);
      await clearFlag();
      setBusy(false);
      return;
    }
    if (password.length < 8) return toast("Password needs 8+ characters", "info");
    if (password !== confirm) return toast("Passwords don't match", "info");

    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      // Members sent a temporary password must pick a different one.
      return toast(
        /same|different/i.test(error.message)
          ? "Choose a password different from the one you were sent"
          : `Could not save your password. ${friendlyError(error)}`,
        "danger",
      );
    }
    setSaved(true);
    await clearFlag();
    setBusy(false);
  };

  const signOut = async () => {
    setBusy(true);
    await signOutUser("local");
    router.replace("/login");
  };

  const field = "w-full rounded-[12px] border border-line bg-card px-3.5 py-2.5 text-sm outline-none focus:border-brand";

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10 text-ink">
      <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm space-y-5">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-black">Set your password</h1>
          <p className="text-sm text-ink-3">
            Welcome to Uniklife! Your account{email ? ` (${email})` : ""} was created for you. Choose a
            password to finish — you can still sign in with an email code any time.
          </p>
        </div>
        {saved ? null : (
          <div className="space-y-3">
            <input
              type="password"
              autoComplete="new-password"
              placeholder="New password (8+ characters)"
              className={field}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Confirm password"
              className={field}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
        )}
        <button type="submit" disabled={busy} className={cn(btn("primary"), "w-full")}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {saved ? "Continue" : "Save password"}
        </button>
        <button
          type="button"
          disabled={busy}
          className={cn(btn("ghost", "sm"), "mx-auto flex")}
          onClick={() => void signOut()}
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
