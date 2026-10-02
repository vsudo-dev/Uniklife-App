import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/icons", () =>
  Object.fromEntries(["Building2", "GraduationCap", "LayoutDashboard", "Megaphone", "Newspaper", "Settings", "ShieldCheck", "Users", "UsersRound", "Wallet"].map((n) => [n, () => null])),
);

import { GO_KEYS, buildCommands, filterCommands, matchScore, sectionHref } from "@/components/admin/admin-commands";
import { ADMIN_NAV } from "@/components/admin/nav";

const everything = { can: () => true, canSlug: () => true };

describe("admin command list", () => {
  it("every section and every tab is reachable from the palette", () => {
    const hrefs = new Set(buildCommands(everything).map((c) => c.href));
    for (const g of ADMIN_NAV) for (const i of g.items) {
      expect(hrefs.has(sectionHref(i.slug)), i.label).toBe(true);
      for (const t of i.tabs ?? []) expect(hrefs.has(sectionHref(i.slug, t.id)), `${i.label}/${t.label}`).toBe(true);
    }
  });

  it("never offers something the viewer cannot open", () => {
    const cmds = buildCommands({ can: (p) => p === "users.view", canSlug: (s) => s === "people" });
    const labels = cmds.map((c) => c.label);
    expect(labels).toContain("People");
    expect(labels).toContain("People › Members");
    expect(labels).not.toContain("Money");
    expect(labels).not.toContain("People › Staff & roles");
    expect(labels).toContain("Add a member");
  });

  it("go-to keys are unique and point at real sections", () => {
    expect(new Set(GO_KEYS.map((g) => g.key)).size).toBe(GO_KEYS.length);
    const slugs = new Set(ADMIN_NAV.flatMap((g) => g.items.map((i) => i.slug)));
    for (const g of GO_KEYS) expect(slugs.has(g.slug), g.label).toBe(true);
  });
});

describe("palette matching", () => {
  it("prefers prefix and word-start matches", () => {
    expect(matchScore("peo", "People")).toBe(0);
    expect(matchScore("plans", "People › Batches & plans")).toBe(1);
    expect(matchScore("zzz", "People")).toBeNull();
  });
  it("finds by initials and by keywords", () => {
    const cmds = buildCommands(everything);
    expect(filterCommands(cmds, "bp").some((c) => c.label === "People › Batches & plans")).toBe(true);
    expect(filterCommands(cmds, "csv upload").some((c) => c.id === "do:import")).toBe(true);
    expect(filterCommands(cmds, "expired")[0].href).toContain("access=expired");
  });
  it("empty query shows the first entries, not recents", () => {
    const cmds = [...buildCommands(everything), { id: "r", label: "Old", group: "Recent" as const, href: "/x" }];
    expect(filterCommands(cmds, "").some((c) => c.group === "Recent")).toBe(false);
  });
});
