"use client";

/**
 * Renders a parsed assistant answer.
 *
 * Answers arrive as Markdown, so they get typography: headings that look like
 * headings, tables that look like tables, code in a monospaced block. The
 * previous screen flattened everything into bullets, which is how a table
 * ended up on screen as a row of pipes.
 *
 * Tables scroll inside their own container — a wide table must never make the
 * conversation column scroll sideways.
 */

import { parseMarkdown, type Inline, type MdBlock } from "@/lib/markdown";
import { cn } from "@/lib/utils";

function Spans({ spans }: { spans: Inline[] }) {
  return (
    <>
      {spans.map((s, i) => {
        if (s.t === "bold") return <strong key={i} className="font-bold text-ink">{s.v}</strong>;
        if (s.t === "italic") return <em key={i}>{s.v}</em>;
        if (s.t === "code") {
          return (
            <code
              key={i}
              className="rounded-md bg-card-2 px-1 py-0.5 font-mono text-[0.85em] text-ink"
            >
              {s.v}
            </code>
          );
        }
        if (s.t === "link") {
          return (
            <a
              key={i}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-brand underline-offset-2 hover:underline"
            >
              {s.v}
            </a>
          );
        }
        return <span key={i}>{s.v}</span>;
      })}
    </>
  );
}

function Block({ b }: { b: MdBlock }) {
  switch (b.kind) {
    case "heading": {
      const size =
        b.level === 1
          ? "text-[17px] font-black"
          : b.level === 2
            ? "text-[15px] font-bold"
            : "text-[13.5px] font-bold";
      return (
        <p className={cn("mt-4 mb-1 tracking-tight text-ink first:mt-0", size)}>
          <Spans spans={b.spans} />
        </p>
      );
    }
    case "paragraph":
      return (
        <p className="text-[14px] leading-relaxed text-ink">
          <Spans spans={b.spans} />
        </p>
      );
    case "list":
      return b.ordered ? (
        <ol className="ml-1 space-y-1">
          {b.items.map((it, i) => (
            <li key={i} className="flex gap-2 text-[14px] leading-relaxed text-ink">
              <span className="mt-px shrink-0 font-bold tabular-nums text-ai">{i + 1}.</span>
              <span className="min-w-0">
                <Spans spans={it} />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <ul className="ml-1 space-y-1">
          {b.items.map((it, i) => (
            <li key={i} className="flex gap-2 text-[14px] leading-relaxed text-ink">
              <span className="mt-[0.6em] size-1 shrink-0 rounded-full bg-ai" />
              <span className="min-w-0">
                <Spans spans={it} />
              </span>
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div className="-mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[18rem] border-collapse text-[13px]">
            <thead>
              <tr>
                {b.head.map((c, i) => (
                  <th
                    key={i}
                    className="border-b border-line px-2 py-1.5 text-left font-bold text-ink-2"
                  >
                    <Spans spans={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, r) => (
                <tr key={r} className="align-top">
                  {row.map((c, i) => (
                    <td key={i} className="border-b border-line/60 px-2 py-1.5 text-ink">
                      <Spans spans={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "code":
      return (
        <pre className="overflow-x-auto rounded-xl bg-card-2 p-3 text-[12.5px] leading-relaxed">
          <code className="font-mono text-ink">{b.text}</code>
        </pre>
      );
    case "quote":
      return (
        <blockquote className="border-l-2 border-ai/40 pl-3 text-[14px] leading-relaxed text-ink-2 italic">
          <Spans spans={b.spans} />
        </blockquote>
      );
    case "rule":
      return <hr className="border-line" />;
    default:
      return null;
  }
}

export function MarkdownView({ text, className }: { text: string; className?: string }) {
  const blocks = parseMarkdown(text);
  return (
    <div className={cn("space-y-2", className)}>
      {blocks.map((b, i) => (
        <Block key={i} b={b} />
      ))}
    </div>
  );
}
