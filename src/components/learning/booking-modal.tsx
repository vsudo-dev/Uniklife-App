"use client";

import { useState } from "react";
import { Check, Video } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const DAYS = ["Today", "Tomorrow", "Thu", "Fri", "Sat"];
const SLOTS = ["10:00 AM", "11:30 AM", "2:00 PM", "4:30 PM", "6:00 PM"];

export function BookingModal({
  open,
  onClose,
  mentor,
  title = "Book a mentorship session",
  sub,
}: {
  open: boolean;
  onClose: () => void;
  mentor: string;
  title?: string;
  sub?: string;
}) {
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<number | null>(null);

  function confirm() {
    if (slot === null) return;
    toast(`Booked with ${mentor} · ${DAYS[day]}, ${SLOTS[slot]}`, "success");
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      sub={sub ?? `1:1 video call with ${mentor}`}
      footer={
        <button onClick={confirm} disabled={slot === null} className={btn("learn", "md", "w-full disabled:opacity-40")}>
          <Check className="size-4" /> Confirm booking
        </button>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-2">Choose a day</p>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <button
                key={d}
                onClick={() => setDay(i)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-[13px] font-semibold transition",
                  day === i ? "border-learn bg-learn/10 text-learn" : "border-line hover:bg-card-2",
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-2">Available slots</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SLOTS.map((s, i) => (
              <button
                key={s}
                onClick={() => setSlot(i)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-[13px] font-semibold transition",
                  slot === i ? "border-learn bg-learn/10 text-learn" : "border-line hover:bg-card-2",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-card-2 p-3 text-xs text-ink-3">
          <Video className="size-4 shrink-0" /> A video link and calendar invite are shared the moment you confirm.
        </div>
      </div>
    </Modal>
  );
}
