"use client";

/**
 * Bold / Italic / lists / # for a post textarea.
 *
 * Posts are stored as plain text with light Markdown, which the feed renders
 * through lib/markdown.ts once a post is opened (and flattens for the clamped
 * preview). These buttons write that Markdown for the author, so nobody has to
 * know that `**` means bold. The edit itself is lib/text-format.ts, shared
 * with the Expo composer.
 *
 * `FormatTextarea` is the drop-in: a textarea with the toolbar above it and
 * Ctrl/Cmd+B and Ctrl/Cmd+I bound.
 */

import { forwardRef, useImperativeHandle, useRef, type RefObject, type TextareaHTMLAttributes } from "react";
import { Bold, Hash, Italic, List, ListOrdered } from "lucide-react";
import { applyFormat, type FormatAction } from "@/lib/text-format";
import { cn } from "@/lib/utils";

const ACTIONS: { action: FormatAction; label: string; icon: typeof Bold; key?: string }[] = [
  { action: "bold", label: "Bold", icon: Bold, key: "Ctrl+B" },
  { action: "italic", label: "Italic", icon: Italic, key: "Ctrl+I" },
  { action: "bullet", label: "Bulleted list", icon: List },
  { action: "numbered", label: "Numbered list", icon: ListOrdered },
  { action: "hashtag", label: "Hashtag", icon: Hash },
];

/** Apply one action to the textarea's current selection, then restore focus and selection. */
function run(el: HTMLTextAreaElement | null, value: string, setValue: (v: string) => void, action: FormatAction) {
  if (!el) return;
  const r = applyFormat(value, el.selectionStart ?? value.length, el.selectionEnd ?? value.length, action);
  setValue(r.value);
  // After React has written the new value into the element.
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(r.start, r.end);
  });
}

export function FormatToolbar({
  textareaRef,
  value,
  setValue,
  className,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  setValue: (v: string) => void;
  className?: string;
}) {
  return (
    <div role="toolbar" aria-label="Text formatting" className={cn("flex items-center gap-0.5", className)}>
      {ACTIONS.map(({ action, label, icon: Icon, key }) => (
        <button
          key={action}
          type="button"
          title={key ? `${label} (${key})` : label}
          aria-label={label}
          // Keep the textarea's selection: a mousedown on a button would blur it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => run(textareaRef.current, value, setValue, action)}
          className="grid size-8 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-card-2 hover:text-ink"
        >
          <Icon className="size-4" strokeWidth={2.25} />
        </button>
      ))}
    </div>
  );
}

type FormatTextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value"> & {
  value: string;
  setValue: (v: string) => void;
  toolbarClassName?: string;
};

export const FormatTextarea = forwardRef<HTMLTextAreaElement, FormatTextareaProps>(function FormatTextarea(
  { value, setValue, toolbarClassName, onKeyDown, ...rest },
  forwarded,
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwarded, () => ref.current as HTMLTextAreaElement);
  return (
    <div>
      <FormatToolbar textareaRef={ref} value={value} setValue={setValue} className={cn("mb-1", toolbarClassName)} />
      <textarea
        {...rest}
        ref={ref}
        value={value}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
          const k = e.key.toLowerCase();
          if (k === "b" || k === "i") {
            e.preventDefault();
            run(e.currentTarget, value, setValue, k === "b" ? "bold" : "italic");
          }
        }}
      />
    </div>
  );
});
