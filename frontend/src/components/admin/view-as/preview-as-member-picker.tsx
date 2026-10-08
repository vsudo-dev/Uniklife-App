"use client";

/* Course editor: "Preview as member…" — pick a member and open the same Login-as screen,
   filtered to this course with its lessons. Uses the SAVED course rules (the server decides),
   so unsaved changes in the editor are not reflected until saved. */

import { useEffect, useState } from "react";
import { Eye, Search } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { searchProfiles, type ProfileHit } from "@/lib/community-ops";
import { VIEW_AS_PERMISSION } from "@/lib/view-as";
import { useStaffAccess } from "../staff-access";
import { ViewAsScreen } from "./view-as-screen";

export function PreviewAsMemberPicker({ courseId, dirty }: { courseId: string; dirty?: boolean }) {
  const { can } = useStaffAccess();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProfileHit[]>([]);
  const [member, setMember] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      void searchProfiles(q, 8).then(setHits);
    }, 250);
    return () => window.clearTimeout(t);
  }, [q, open]);

  if (!courseId || !can(VIEW_AS_PERMISSION)) return null;

  return (
    <div className="rounded-xl border border-dashed border-line p-2.5">
      {!open ? (
        <button type="button" className={btn("soft", "sm")} onClick={() => setOpen(true)}>
          <Eye className="size-3.5" /> Preview as member…
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Search className="size-3.5 text-ink-3" />
            <input
              autoFocus
              className="input h-8 flex-1 text-[13px]"
              placeholder="Search a member by name, email or company"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button type="button" className={btn("ghost", "sm")} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          {dirty && (
            <p className="text-[11px] text-warning">Save first — the preview uses the saved access rules.</p>
          )}
          {hits.length > 0 && (
            <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {hits.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[12.5px] hover:bg-card-2"
                    onClick={() => setMember(h.id)}
                  >
                    <Avatar name={h.name} src={h.avatarUrl} size={24} />
                    <span className="min-w-0 flex-1 truncate">
                      <b>{h.name}</b>
                      {h.email ? <span className="text-ink-3"> · {h.email}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {member && <ViewAsScreen userId={member} courseId={courseId} onClose={() => setMember(null)} />}
    </div>
  );
}
