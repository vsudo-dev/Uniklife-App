/* The admin console's "go anywhere" list: what the Ctrl/Cmd+K palette searches, and the
   `g`-then-letter shortcuts. Pure — no React, no icons — so it can be unit tested.

   Permissions are applied by the caller through `can`/`canSlug`: a command the viewer cannot
   use is never listed, the same rule the sidebar follows. */

import { ADMIN_NAV, visibleTabs } from "./nav";

export type Command = {
  id: string;
  label: string;
  /** Where it lives, shown muted after the label ("People", "Learning & Events"). */
  hint?: string;
  group: "Go to" | "Do" | "Recent";
  href: string;
  /** Extra words that should find it ("csv", "approve", "expire"…). */
  keywords?: string;
  /** Shown as a keycap, e.g. "g p". */
  keys?: string;
};

/** `g` then a letter. One place, used by the shell (to listen) and the cheat sheet (to teach). */
export const GO_KEYS: { key: string; slug: string; label: string }[] = [
  { key: "o", slug: "", label: "Overview" },
  { key: "p", slug: "people", label: "People" },
  { key: "c", slug: "community", label: "Community" },
  { key: "b", slug: "business", label: "Business & Directory" },
  { key: "l", slug: "learning", label: "Learning & Events" },
  { key: "n", slug: "content", label: "Content & Engagement" },
  { key: "m", slug: "communications", label: "Communications" },
  { key: "f", slug: "money", label: "Money" },
  { key: "s", slug: "platform", label: "Platform & Settings" },
  { key: "a", slug: "security", label: "Security & Audit" },
];

export const SHORTCUT_HELP: { keys: string; does: string }[] = [
  { keys: "Ctrl/⌘ K", does: "Search anything and jump to it" },
  { keys: "/", does: "Same as Ctrl/⌘ K" },
  { keys: "?", does: "Show this list" },
  { keys: "g then o p c b l n m f s a", does: "Go to Overview, People, Community, Business, Learning, Content, Communications, Money, Settings, Security" },
  { keys: "g then x", does: "Back to the app" },
  { keys: "Esc", does: "Close a window or the palette" },
];

export const sectionHref = (slug: string, tab?: string) => `${slug ? `/admin/${slug}` : "/admin"}${tab ? `?section=${tab}` : ""}`;

type Perms = { can: (perm: string) => boolean; canSlug: (slug: string) => boolean };

/** Every page the viewer may open (each section and each tab they hold) plus the quick actions. */
export function buildCommands({ can, canSlug }: Perms): Command[] {
  const out: Command[] = [];
  const goKey = new Map(GO_KEYS.map((g) => [g.slug, g.key]));

  for (const group of ADMIN_NAV) {
    for (const item of group.items) {
      if (!(canSlug(item.slug) || can("*"))) continue;
      out.push({
        id: `go:${item.slug || "overview"}`,
        label: item.label,
        group: "Go to",
        href: sectionHref(item.slug),
        keys: goKey.has(item.slug) ? `g ${goKey.get(item.slug)}` : undefined,
        keywords: item.tabs?.map((t) => t.label).join(" "),
      });
      for (const tab of visibleTabs(item.slug, can)) {
        out.push({
          id: `go:${item.slug || "overview"}:${tab.id}`,
          label: `${item.label} › ${tab.label}`,
          group: "Go to",
          href: sectionHref(item.slug, tab.id),
        });
      }
    }
  }

  const people = visibleTabs("people", can).map((t) => t.id);
  if (people.includes("members")) {
    const m = "/admin/people?section=members";
    out.push(
      { id: "do:add-member", label: "Add a member", group: "Do", href: `${m}&action=add-member`, keywords: "new create invite user" },
      { id: "do:import", label: "Import members from CSV", group: "Do", href: `${m}&action=import`, keywords: "upload bulk spreadsheet excel" },
      { id: "do:pending", label: "Members waiting for approval", group: "Do", href: `${m}&segment=pending`, keywords: "review approve pending" },
      { id: "do:expired", label: "Members whose LMS access has ended", group: "Do", href: `${m}&access=expired`, keywords: "expired renew validity" },
      { id: "do:soon", label: "LMS access ending in 30 days", group: "Do", href: `${m}&access=soon`, keywords: "expiring renew reminder" },
    );
  }
  if (people.includes("batches")) {
    out.push({ id: "do:add-batch", label: "Add a batch", group: "Do", href: "/admin/people?section=batches&action=add-batch", keywords: "cohort new create months validity" });
  }
  out.push({ id: "do:app", label: "Back to the app", group: "Do", href: "/", keys: "g x", keywords: "exit leave site home" });
  return out;
}

/** Subsequence match with a score; null = no match. Lower is better. Cheap and good enough
    for ~100 entries — no dependency. */
export function matchScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = text.toLowerCase();
  const idx = t.indexOf(q);
  if (idx >= 0) return idx === 0 ? 0 : t[idx - 1] === " " || t[idx - 1] === "›" ? 1 : 2;
  // every word must appear somewhere
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => t.includes(w))) return 3;
  // initials / subsequence ("bp" → "Batches & plans")
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 4 + (t.length - q.length) / 100 : null;
}

export function filterCommands(commands: Command[], query: string, limit = 12): Command[] {
  if (!query.trim()) return commands.filter((c) => c.group !== "Recent").slice(0, limit);
  return commands
    .map((c) => {
      // A match in the label always beats one in the group name or keywords.
      const inLabel = matchScore(query, c.label);
      const inRest = matchScore(query, `${c.label} ${c.hint ?? ""} ${c.keywords ?? ""}`);
      return { c, s: inLabel !== null ? inLabel : inRest !== null ? 10 + inRest : null };
    })
    .filter((x): x is { c: Command; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || (a.c.group === b.c.group ? 0 : a.c.group === "Go to" ? -1 : 1) || a.c.label.length - b.c.label.length)
    .slice(0, limit)
    .map((x) => x.c);
}
