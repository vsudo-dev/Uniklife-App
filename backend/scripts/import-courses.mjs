#!/usr/bin/env node
/**
 * Import courses from another platform.
 *
 *   node --env-file=frontend/.env.local backend/scripts/import-courses.mjs <manifest.json> [--commit]
 *
 * Reads a platform-agnostic manifest (see docs/COURSE_MIGRATION_PLAN.md and
 * scripts/course-manifest.example.json) and writes courses → course_modules →
 * lessons.
 *
 * WHY IT WORKS THE WAY IT DOES
 *
 * Dry run by default. Every run prints exactly what it would write and what is
 * missing; nothing reaches the database until you pass --commit. An import you
 * cannot preview is one you find out about from learners.
 *
 * Everything lands as `status = 'draft'`. Publishing is a separate, deliberate
 * act per course, so a half-checked import can never appear in front of anyone.
 *
 * Idempotent on `source_id`. Re-running updates the same rows instead of
 * creating a second copy, which matters because the first run of a real import
 * is never the last one. The mapping lives in `course_import_map` (migration
 * 0148) rather than in a local file, so a re-run from a different machine —
 * or by a different person — still resolves to the same courses.
 *
 * Videos are LINKED, not hosted. A lesson whose manifest entry carries a URL
 * gets it, with the provider inferred the same way the course editor infers it.
 * A lesson without one is imported anyway, with an empty content_url, and
 * listed in the report as waiting for a link. That list is the checklist for
 * finishing the import in the admin UI.
 */

const [, , manifestPath, ...flags] = process.argv;
const COMMIT = flags.includes("--commit");

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!manifestPath) {
  console.error("usage: node --env-file=frontend/.env.local backend/scripts/import-courses.mjs <manifest.json> [--commit]");
  process.exit(2);
}
if (!URL_BASE || !SERVICE_KEY) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (use --env-file=frontend/.env.local)");
  process.exit(2);
}

const fs = await import("node:fs/promises");

/* ---- REST helpers ------------------------------------------------------- */

async function rest(path, { method = "GET", body, prefer } = {}) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      authorization: `Bearer ${SERVICE_KEY}`,
      "content-type": "application/json",
      ...(prefer ? { prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

const insert = (table, rows) =>
  rest(table, { method: "POST", body: rows, prefer: "return=representation" });

/* ---- Field mapping ------------------------------------------------------ */

/**
 * The six values `lesson_type` accepts. A source platform's own vocabulary is
 * mapped onto these; anything unrecognised becomes an `article` and keeps its
 * original name in `meta`, so the content survives and the mismatch is visible
 * rather than silently dropped.
 */
const LESSON_TYPES = new Set([
  "video",
  "article",
  "quiz",
  "worksheet",
  "assignment",
  "certificate",
]);

const TYPE_ALIASES = {
  lecture: "video",
  lesson: "video",
  media: "video",
  text: "article",
  page: "article",
  reading: "article",
  post: "article",
  test: "quiz",
  exam: "quiz",
  survey: "quiz",
  download: "worksheet",
  resource: "worksheet",
  file: "worksheet",
  pdf: "worksheet",
  homework: "assignment",
  project: "assignment",
};

function mapLessonType(raw) {
  const v = String(raw || "video").trim().toLowerCase();
  if (LESSON_TYPES.has(v)) return { type: v, note: null };
  const alias = TYPE_ALIASES[v];
  if (alias) return { type: alias, note: null };
  return { type: "article", note: `source type: ${raw}` };
}

/**
 * Same rules as `detectVideoProvider` in src/lib/lms.ts.
 *
 * Deliberately duplicated rather than imported: that module is TypeScript in
 * the Next app and pulls the browser Supabase client with it, which a Node
 * script has no business loading. The rules are four lines and stable; if they
 * change, they change in both.
 */
function detectProvider(url) {
  if (!url) return null;
  const u = url.toLowerCase();
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  if (u.includes("vimeo.com")) return "vimeo";
  if (u.includes("drive.google.com")) return "gdrive";
  if (u.endsWith(".mp4") || u.endsWith(".m3u8")) return "mp4";
  return "url";
}

function slugify(title, taken) {
  const base =
    String(title || "course")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "course";
  // A collision gets a suffix. Never reuse a slug: courses.slug is unique, and
  // silently adopting an existing course is how an import overwrites something
  // that was already there.
  let slug = base;
  let n = 2;
  while (taken.has(slug)) slug = `${base}-${n++}`;
  taken.add(slug);
  return slug;
}

/* ---- Run ---------------------------------------------------------------- */

const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
const courses = Array.isArray(manifest) ? manifest : manifest.courses || [];
if (!courses.length) {
  console.error("manifest contains no courses");
  process.exit(1);
}

console.log(`${COMMIT ? "IMPORT" : "DRY RUN"} — ${courses.length} course(s) from ${manifestPath}\n`);

// Existing slugs, so generated ones cannot collide with what is already live.
const existing = await rest("courses?select=slug");
const takenSlugs = new Set(existing.map((c) => c.slug));

// Existing source mappings, so a re-run updates instead of duplicating.
let sourceMap = new Map();
try {
  const rows = await rest("course_import_map?select=source_id,course_id");
  sourceMap = new Map(rows.map((r) => [r.source_id, r.course_id]));
} catch {
  console.log("note: course_import_map not found — apply migration 0148 before --commit\n");
}

const report = { created: 0, updated: 0, modules: 0, lessons: 0, needLink: [], typeNotes: [] };

for (const c of courses) {
  const sourceId = String(c.source_id ?? c.id ?? c.slug ?? c.title);
  const existingId = sourceMap.get(sourceId);
  const slug = existingId ? null : slugify(c.slug || c.title, takenSlugs);

  const modules = c.modules || [];
  const lessonCount = modules.reduce((n, m) => n + (m.lessons || []).length, 0);

  console.log(`${existingId ? "update" : "create"}  ${c.title}`);
  console.log(`         ${modules.length} module(s), ${lessonCount} lesson(s)${slug ? `, slug: ${slug}` : ""}`);

  const courseRow = {
    title: c.title,
    ...(slug ? { slug } : {}),
    mentor_name: c.instructor || c.mentor_name || null,
    description: c.description || null,
    duration: c.duration || null,
    level: c.level || null,
    price: Number(c.price) || 0,
    currency: c.currency || "INR",
    is_free: c.price ? Number(c.price) === 0 : true,
    cover_url: c.cover_url || null,
    category: c.category || null,
    // Never published by the importer. See the header.
    status: "draft",
  };

  if (!COMMIT) {
    for (const m of modules) {
      for (const l of m.lessons || []) {
        const { type, note } = mapLessonType(l.type);
        if (note) report.typeNotes.push(`${c.title} → ${l.title}: ${note}`);
        if (type === "video" && !l.video_url) report.needLink.push(`${c.title} → ${m.title} → ${l.title}`);
      }
    }
    report.modules += modules.length;
    report.lessons += lessonCount;
    existingId ? report.updated++ : report.created++;
    continue;
  }

  /* ---- Write ---- */
  let courseId = existingId;
  if (courseId) {
    await rest(`courses?id=eq.${courseId}`, { method: "PATCH", body: courseRow });
    // Replace the tree wholesale: modules cascade to lessons, so this is the
    // only way a re-run reflects a restructured source without leaving orphans.
    await rest(`course_modules?course_id=eq.${courseId}`, { method: "DELETE" });
    report.updated++;
  } else {
    const [row] = await insert("courses", [courseRow]);
    courseId = row.id;
    await insert("course_import_map", [{ source_id: sourceId, course_id: courseId }]);
    report.created++;
  }

  for (const [mi, m] of modules.entries()) {
    const [mod] = await insert("course_modules", [
      { course_id: courseId, title: m.title || `Module ${mi + 1}`, position: mi },
    ]);
    report.modules++;

    const lessonRows = (m.lessons || []).map((l, li) => {
      const { type, note } = mapLessonType(l.type);
      if (note) report.typeNotes.push(`${c.title} → ${l.title}: ${note}`);
      const url = l.video_url || l.content_url || null;
      if (type === "video" && !url) report.needLink.push(`${c.title} → ${m.title} → ${l.title}`);
      return {
        module_id: mod.id,
        title: l.title || `Lesson ${li + 1}`,
        type,
        content_url: url,
        video_provider: type === "video" ? detectProvider(url) : null,
        meta: [l.duration, note].filter(Boolean).join(" · ") || null,
        position: li,
      };
    });
    if (lessonRows.length) {
      await insert("lessons", lessonRows);
      report.lessons += lessonRows.length;
    }
  }
}

/* ---- Report ------------------------------------------------------------- */

console.log("\n──────────────────────────────────────────");
console.log(`courses   ${report.created} created, ${report.updated} updated`);
console.log(`modules   ${report.modules}`);
console.log(`lessons   ${report.lessons}`);

if (report.typeNotes.length) {
  console.log(`\nlesson types that did not map (imported as article, original kept in meta): ${report.typeNotes.length}`);
  for (const n of report.typeNotes.slice(0, 15)) console.log(`  ${n}`);
  if (report.typeNotes.length > 15) console.log(`  … and ${report.typeNotes.length - 15} more`);
}

if (report.needLink.length) {
  console.log(`\nVIDEO LESSONS WAITING FOR A LINK: ${report.needLink.length}`);
  console.log("Add these in Admin → Learning → the course → lesson → Content URL.");
  console.log("No course should be published until its list here is empty.\n");
  for (const n of report.needLink) console.log(`  ${n}`);
}

console.log(
  COMMIT
    ? "\nImported as DRAFTS. Nothing is visible to learners until each course is published."
    : "\nDry run — nothing written. Re-run with --commit to apply.",
);
