"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { BOOTSTRAP_OWNER_EMAIL } from "@/lib/platform-rbac";
import { StaffAccessProvider, useStaffAccess } from "./staff-access";

/** @deprecated Prefer permission checks via useStaffAccess / has_platform_permission. */
export const PLATFORM_ADMINS = [BOOTSTRAP_OWNER_EMAIL];

/** Bootstrap owner email only — ongoing access is DB staff RBAC. */
export function isPlatformAdminEmail(email?: string | null): boolean {
  return !!email && email.toLowerCase() === BOOTSTRAP_OWNER_EMAIL;
}

function GateInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { ready, ok, can } = useStaffAccess();
  const [devOpen, setDevOpen] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setDevOpen(true);
      return;
    }
    setDevOpen(false);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (ok && can("admin.access")) return;
    if (devOpen) return;
    // Bootstrap owner with tables not yet applied: still allow (StaffAccess may be empty)
    let active = true;
    void (async () => {
      if (!supabase) return;
      const { data } = await supabase.auth.getUser();
      const email = data.user?.email?.toLowerCase();
      if (email === BOOTSTRAP_OWNER_EMAIL && !ok) {
        // Migration may not be applied — allow owner so they can operate
        return;
      }
      if (active && !(ok && can("admin.access"))) {
        router.replace("/login");
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, ok, can, router, devOpen]);

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">
        Checking staff access…
      </div>
    );
  }

  const allowed = devOpen || (ok && can("admin.access"));
  // While migration is pending, bootstrap owner is allowed through StaffAccessProvider
  // which calls claim_platform_owner_bootstrap; if that fails, still allow owner email.
  if (!allowed) {
    // Final sync check for bootstrap owner without staff row yet
    return <BootstrapOwnerFallback>{children}</BootstrapOwnerFallback>;
  }

  return <>{children}</>;
}

function BootstrapOwnerFallback({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"check" | "ok" | "no">("check");

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!supabase) {
        if (active) setState("ok");
        return;
      }
      const { data } = await supabase.auth.getUser();
      const email = data.user?.email?.toLowerCase();
      if (email === BOOTSTRAP_OWNER_EMAIL) {
        if (active) setState("ok");
        return;
      }
      if (active) {
        setState("no");
        router.replace("/login");
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  if (state === "check") {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">
        Checking staff access…
      </div>
    );
  }
  if (state === "no") return null;
  return <>{children}</>;
}

/** Gates the admin console to platform staff with admin.access. */
export function AdminGate({ children }: { children: React.ReactNode }) {
  return (
    <StaffAccessProvider>
      <GateInner>{children}</GateInner>
    </StaffAccessProvider>
  );
}
