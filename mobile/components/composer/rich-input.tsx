/**
 * WYSIWYG body input for the post composer.
 *
 * A plain RN TextInput whose content is given as nested <Text> children (the
 * pattern mention/rich-text inputs use on both platforms) instead of `value`,
 * so bold text is drawn bold and the `**` never appears. No native module.
 *
 * The parent still owns the post as Markdown (`value` / `onChangeValue`): this
 * component converts on the way in (draft restore, edit load) and on every
 * change on the way out — see lib/rich-compose.ts. Drafts, the char counter
 * and submit therefore keep reading the stored format unchanged.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, type StyleProp, type TextStyle } from "react-native";
import { FONT } from "@/lib/design";
import {
  BOLD,
  ITALIC,
  applyTextChange,
  fromMarkdown,
  insertHashtag,
  lineKindAt,
  runs,
  styleAt,
  toMarkdown,
  toggleInline,
  toggleList,
  type Pending,
  type RichDoc,
} from "@/lib/rich-compose";
import type { FormatAction } from "@/lib/text-format";

export type RichInputHandle = {
  apply: (action: FormatAction) => void;
  focus: () => void;
};

type Props = {
  value: string;
  onChangeValue: (markdown: string) => void;
  /** Formats active at the caret, for lighting the toolbar. */
  onActiveChange?: (active: Set<FormatAction>) => void;
  placeholder?: string;
  placeholderTextColor?: string;
  style?: StyleProp<TextStyle>;
  maxLength?: number;
  autoFocus?: boolean;
};

export const RichInput = forwardRef<RichInputHandle, Props>(function RichInput(
  { value, onChangeValue, onActiveChange, placeholder, placeholderTextColor, style, maxLength, autoFocus },
  ref,
) {
  const inputRef = useRef<TextInput>(null);
  const [doc, setDoc] = useState<RichDoc>(() => fromMarkdown(value));
  const docRef = useRef(doc);
  const lastEmitted = useRef(value);
  const sel = useRef({ start: 0, end: 0 });
  const pending = useRef<Pending>(null);

  const report = useCallback(
    (d: RichDoc) => {
      if (!onActiveChange) return;
      const { start, end } = sel.current;
      const st = styleAt(d, start, end, pending.current);
      const on = new Set<FormatAction>();
      if (st & BOLD) on.add("bold");
      if (st & ITALIC) on.add("italic");
      const lk = lineKindAt(d, Math.min(start, end));
      if (lk) on.add(lk);
      onActiveChange(on);
    },
    [onActiveChange],
  );

  const commit = useCallback(
    (d: RichDoc) => {
      docRef.current = d;
      setDoc(d);
      const md = toMarkdown(d);
      lastEmitted.current = md;
      onChangeValue(md);
      report(d);
    },
    [onChangeValue, report],
  );

  // Outside changes (draft restore, edit load, clear after posting).
  useEffect(() => {
    if (value === lastEmitted.current) return;
    const d = fromMarkdown(value);
    lastEmitted.current = value;
    docRef.current = d;
    pending.current = null;
    setDoc(d);
    report(d);
  }, [value, report]);

  const moveCaret = (start: number, end = start) => {
    sel.current = { start, end };
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelection(start, end);
    });
  };

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    apply: (action) => {
      const d = docRef.current;
      const { start, end } = sel.current;
      if (action === "bold" || action === "italic") {
        const flag = action === "bold" ? BOLD : ITALIC;
        if (start === end) {
          // No selection: arm the style for what is typed next.
          const cur = styleAt(d, start, end, pending.current);
          pending.current = { pos: start, style: cur & flag ? 0 : flag };
          report(d);
          inputRef.current?.focus();
          return;
        }
        commit(toggleInline(d, start, end, flag));
        moveCaret(start, end);
        return;
      }
      if (action === "hashtag") {
        const r = insertHashtag(d, start, end);
        pending.current = null;
        commit(r.doc);
        moveCaret(r.caret);
        return;
      }
      const r = toggleList(d, start, end, action === "numbered");
      pending.current = null;
      commit(r.doc);
      moveCaret(r.start, r.end);
    },
  }));

  const base = StyleSheet.flatten(style) ?? {};

  return (
    <TextInput
      ref={inputRef}
      multiline
      onChangeText={(next) => {
        const r = applyTextChange(docRef.current, next, pending.current);
        // A pending style is consumed by the first insertion at its caret.
        if (pending.current && next.length > docRef.current.text.length) pending.current = null;
        commit(r.doc);
        if (r.caret != null) moveCaret(r.caret);
      }}
      onSelectionChange={(e) => {
        const s = e.nativeEvent.selection;
        sel.current = s;
        const pd = pending.current;
        // Keep an armed style while the caret sits on it, or one step past it
        // (Android may report the post-typing caret before onChangeText).
        if (pd && !(s.start === s.end && (s.start === pd.pos || s.start === pd.pos + 1))) {
          pending.current = null;
        }
        report(docRef.current);
      }}
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor}
      style={style}
      textAlignVertical="top"
      maxLength={maxLength}
      autoFocus={autoFocus}
    >
      {runs(doc).map((r, i) => (
        <Text
          key={i}
          style={
            r.style & BOLD
              ? { fontFamily: FONT.bold, color: base.color }
              : r.style & ITALIC
                ? { fontStyle: "italic", color: base.color }
                : undefined
          }
        >
          {r.text}
        </Text>
      ))}
    </TextInput>
  );
});
