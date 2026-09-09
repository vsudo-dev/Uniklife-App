"use client";

import {
  CalendarPlus,
  ClipboardList,
  Image as ImageIcon,
  Trophy,
  Vote,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";

import { openComposer, type CreateType, useStore } from "@/lib/store";

const ACTIONS: { label: string; icon: typeof ImageIcon; cls: string; type: CreateType }[] = [
  { label: "Media", icon: ImageIcon, cls: "text-brand", type: "update" },
  { label: "Requirement", icon: ClipboardList, cls: "text-market", type: "requirement" },
  { label: "Achievement", icon: Trophy, cls: "text-gold", type: "achievement" },
  { label: "Poll", icon: Vote, cls: "text-analytics", type: "poll" },
  { label: "Event", icon: CalendarPlus, cls: "text-events", type: "event" },
];

export function Composer() {
  const authUser = useStore((s) => s.authUser);
  const userProfile = useStore((s) => s.userProfile);
  const name = (userProfile.name || authUser?.name || "").trim() || "You";

  return (
    <div className="card p-3.5 sm:p-4">
      <div className="flex items-center gap-3">
        <Avatar name={name} src={userProfile.avatarUrl || undefined} size={42} />
        <button
          type="button"
          onClick={() => openComposer("update")}
          className="input flex-1 cursor-text text-left text-ink-3 hover:border-brand/25"
        >
          Share a business update, photo, video or win…
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-1 border-t border-line pt-2.5">
        {ACTIONS.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              onClick={() => openComposer(a.type)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 text-xs font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink sm:flex-none sm:justify-start sm:px-2.5"
            >
              <Icon className={`size-4 shrink-0 ${a.cls}`} strokeWidth={2} />
              <span className="hidden sm:inline">{a.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
