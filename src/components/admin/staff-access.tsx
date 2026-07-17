"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  canAccessAdminSlug,
  fetchMyStaffAccess,
  hasPermission,
  type PlatformRole,
  type StaffAccess,
  type StaffMember,
} from "@/lib/platform-rbac";
import { recordStaffLoginSession, registerCurrentDevice } from "@/lib/platform-staff-ops";

type Ctx = {
  ready: boolean;
  ok: boolean;
  staff: StaffMember | null;
  role: PlatformRole | null;
  permissions: Set<string>;
  error?: string;
  can: (perm: string) => boolean;
  canSlug: (slug: string) => boolean;
  refresh: () => Promise<void>;
};

const StaffAccessContext = createContext<Ctx | null>(null);

export function StaffAccessProvider({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<StaffAccess>({
    ok: false,
    loading: true,
    staff: null,
    role: null,
    permissions: new Set(),
  });
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const next = await fetchMyStaffAccess();
    setAccess(next);
    setReady(true);
    if (next.ok && next.staff?.id) {
      void recordStaffLoginSession();
      void registerCurrentDevice(next.staff.id);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      ok: access.ok,
      staff: access.staff,
      role: access.role,
      permissions: access.permissions,
      error: access.error,
      can: (perm: string) => hasPermission(access.permissions, perm),
      canSlug: (slug: string) => canAccessAdminSlug(slug, access.permissions),
      refresh,
    }),
    [access, ready, refresh],
  );

  return <StaffAccessContext.Provider value={value}>{children}</StaffAccessContext.Provider>;
}

export function useStaffAccess(): Ctx {
  const ctx = useContext(StaffAccessContext);
  if (!ctx) {
    return {
      ready: false,
      ok: false,
      staff: null,
      role: null,
      permissions: new Set(),
      can: () => false,
      canSlug: () => false,
      refresh: async () => {},
    };
  }
  return ctx;
}
