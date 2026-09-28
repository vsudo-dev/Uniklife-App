"use client";

import { useSurfaces } from "@/lib/surfaces";
import { useEffect, useState } from "react";
import { Loader2, Pencil } from "@/components/ui/icons";
import { Field, Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { editPost, type FeedPost, type Visibility } from "@/lib/store";
import { cn } from "@/lib/utils";

const VIS_OPTIONS: { id: Visibility; label: string }[] = [
  { id: "public", label: "Public" },
  { id: "connections", label: "Connections" },
  { id: "followers", label: "Followers" },
  { id: "communities", label: "Communities" },
];

/** Edit own post — text, visibility, and requirement fields when relevant. */
export function EditPostModal({
  open,
  onClose,
  post,
}: {
  open: boolean;
  onClose: () => void;
  post: FeedPost;
}) {
  const [text, setText] = useState(post.text || "");
  const [visibility, setVisibility] = useState<Visibility>(post.visibility ?? "public");
  const { communities: communitiesOn } = useSurfaces();
  const [qty, setQty] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("General");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText(post.text || "");
    setVisibility(post.visibility ?? "public");
    if (post.attachment?.type === "rfq") {
      setQty(post.attachment.qty === "—" ? "" : post.attachment.qty || "");
      setBudget(post.attachment.budget === "—" ? "" : post.attachment.budget || "");
      setCity(post.attachment.city || "");
      setCategory(post.attachment.category || "General");
    }
    setSaving(false);
  }, [open, post]);

  const isRfq = post.kind === "requirement";
  const canSave =
    text.trim().length > 0 ||
    post.attachment?.type === "media" ||
    post.kind === "poll";

  async function save() {
    if (saving || !canSave) return;
    setSaving(true);
    const ok = await editPost(post.id, {
      text,
      visibility,
      ...(isRfq
        ? {
            qty: qty.trim() || "—",
            budget: budget.trim() || "—",
            city: city.trim(),
            category: category.trim() || "General",
          }
        : {}),
    });
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit post"
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={btn("outline", "md")} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !canSave}
            className={btn("primary", "md")}
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : (
              <>
                <Pencil className="size-3.5" /> Save
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        <Field label={post.kind === "poll" ? "Poll question" : "Post text"}>
          <textarea
            className="input min-h-[8.5rem] resize-y text-[15px] leading-relaxed"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What’s on your mind?"
            autoFocus
            maxLength={5000}
          />
          <p className="mt-1 text-right text-[10px] tabular-nums text-ink-3">
            {text.length.toLocaleString()} / 5,000
          </p>
        </Field>

        {isRfq && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Category">
              <input
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="General"
              />
            </Field>
            <Field label="Quantity">
              <input
                className="input"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="e.g. 5,000 m / month"
              />
            </Field>
            <Field label="Budget">
              <input
                className="input"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. ₹11–12L"
              />
            </Field>
            <Field label="Deliver to">
              <input
                className="input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
              />
            </Field>
          </div>
        )}

        <Field label="Who can see this">
          <div className="flex flex-wrap gap-1.5">
            {/* Communities audience only while the section is on (or the post
                already uses it, so its current setting stays visible). */}
            {VIS_OPTIONS.filter(
              (v) => v.id !== "communities" || communitiesOn || visibility === "communities",
            ).map((v) => {
              const active = visibility === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVisibility(v.id)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
                    active
                      ? "bg-brand text-white"
                      : "bg-card-2 text-ink-2 hover:text-ink",
                  )}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        </Field>
      </div>
    </Modal>
  );
}
