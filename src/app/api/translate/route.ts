import { NextResponse } from "next/server";
import { translateWithGoogle } from "@/lib/translate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  text?: string;
  target?: string;
  source?: string;
};

const ALLOWED = new Set([
  "en",
  "te",
  "hi",
  "ta",
  "kn",
  "ml",
  "gu",
  "bn",
  "pa",
  "ur",
  "or",
  "mr",
  "auto",
]);

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const target = (body.target ?? "te").toLowerCase();
  const source = (body.source ?? "auto").toLowerCase();

  if (!text) {
    return NextResponse.json({ error: "text required" }, { status: 400 });
  }
  if (text.length > 8000) {
    return NextResponse.json({ error: "text too long" }, { status: 400 });
  }
  if (!ALLOWED.has(target) || !ALLOWED.has(source)) {
    return NextResponse.json({ error: "unsupported language" }, { status: 400 });
  }
  if (source !== "auto" && source === target) {
    return NextResponse.json({ text, source, target });
  }

  try {
    const translated = await translateWithGoogle(text, target, source);
    return NextResponse.json({
      text: translated || text,
      source,
      target,
    });
  } catch {
    // Never leak the upstream error body / HTTP status / stack to the caller —
    // return a fixed, generic 502. Details stay in server logs only.
    return NextResponse.json({ error: "translate failed" }, { status: 502 });
  }
}
