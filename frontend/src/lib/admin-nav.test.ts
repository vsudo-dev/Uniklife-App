import { describe, expect, it, vi } from "vitest";

// Icons are JSX components the nav only references; the permission check does not need them.
vi.mock("@/components/ui/icons", () =>
  Object.fromEntries(["Building2", "GraduationCap", "LayoutDashboard", "Megaphone", "Newspaper", "Settings", "ShieldCheck", "Users", "UsersRound", "Wallet"].map((n) => [n, () => null])),
);

import { ADMIN_NAV } from "@/components/admin/nav";
import { SLUG_TAB_PERMISSIONS } from "./platform-rbac";

describe("admin navigation vs permissions", () => {
  it("every tab in the nav has its own permission entry (a missing one fails closed and hides the tab from everyone but a super-admin)", () => {
    const missing: string[] = [];
    for (const group of ADMIN_NAV) {
      for (const item of group.items) {
        for (const tab of item.tabs ?? []) {
          if (!SLUG_TAB_PERMISSIONS[item.slug]?.[tab.id]) missing.push(`${item.slug || "overview"}/${tab.id}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("no permission entry points at a tab that does not exist", () => {
    const real = new Set(ADMIN_NAV.flatMap((g) => g.items.flatMap((i) => (i.tabs ?? []).map((t) => `${i.slug}/${t.id}`))));
    const orphans = Object.entries(SLUG_TAB_PERMISSIONS).flatMap(([slug, tabs]) => Object.keys(tabs).map((t) => `${slug}/${t}`)).filter((k) => !real.has(k));
    expect(orphans).toEqual([]);
  });
});
