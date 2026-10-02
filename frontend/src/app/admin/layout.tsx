import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminGate } from "@/components/admin/admin-gate";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/toaster";

export const metadata: Metadata = {
  title: "Admin",
  description: "Platform operations console",
};

/* Admin lives OUTSIDE the (app) route group, so it gets its own shell —
   no consumer sidebar, right rail or bottom nav. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <StoreHydrator />
      <AdminGate>
        <Suspense fallback={null}>
          <AdminShell>{children}</AdminShell>
        </Suspense>
      </AdminGate>
      <Toaster />
      <ConfirmHost />
    </>
  );
}
