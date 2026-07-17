"use client";

import { useState } from "react";
import { Bookmark, Flag, Share2 } from "lucide-react";
import { btn } from "@/components/ui/button";
import { ShareSheet } from "@/components/feed/share-sheet";
import { ReportModal } from "@/components/actions/report-modal";
import { toggleEntityBookmark, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { UniversalEntity } from "@/lib/entities";

/* Universal actions available on every entity — Share, Bookmark, Report. */
export function EntityActions({ entity }: { entity: UniversalEntity }) {
  const key = `${entity.type}:${entity.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[key]);
  const [share, setShare] = useState(false);
  const [report, setReport] = useState(false);

  return (
    <div className="flex gap-2">
      <button onClick={() => setShare(true)} className={btn("soft", "sm")}>
        <Share2 className="size-3.5" /> Share
      </button>
      <button onClick={() => toggleEntityBookmark(key)} className={btn(bookmarked ? "primary" : "soft", "sm")}>
        <Bookmark className={cn("size-3.5", bookmarked && "fill-current")} />
        {bookmarked ? "Saved" : "Save"}
      </button>
      <button onClick={() => setReport(true)} aria-label="Report" className={btn("soft", "sm")}>
        <Flag className="size-3.5" />
      </button>

      <ShareSheet open={share} onClose={() => setShare(false)} title={entity.title} seed={entity.id} />
      <ReportModal open={report} onClose={() => setReport(false)} subject={entity.title} />
    </div>
  );
}
