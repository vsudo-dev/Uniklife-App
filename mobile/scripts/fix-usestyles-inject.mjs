/**
 * Inject `const s = useStyles()` / `const styles = useStyles()` into every
 * function that references those names but does not define them.
 */
import fs from "fs";
import path from "path";

const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "..",
);

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === "scripts") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(ent.name)) out.push(p);
  }
  return out;
}

function inject(src, varName) {
  if (!src.includes("createThemedStyles") || !src.includes("useStyles")) return src;

  // Match function declarations (incl. export default)
  const re =
    /((?:export\s+default\s+)?(?:export\s+)?function\s+[A-Za-z0-9_]+\s*\([^)]*\)\s*(?::\s*[^{\n]+)?\{)\n/g;

  return src.replace(re, (full, open, offset) => {
    // Find function body end roughly: next function or end
    // Look at next 8000 chars for usage of varName
    const slice = src.slice(offset, offset + 12000);
    const bodyStart = full.length;
    // Don't inject into useStyles factory itself
    if (open.includes("useStyles") || open.includes("createThemedStyles")) return full;

    // Check if this function body uses varName. before next top-level function
    const after = src.slice(offset + full.length);
    // End at next export function / function Name at column 0
    const nextFn = after.search(/\n(?:export\s+default\s+)?(?:export\s+)?function\s+[A-Za-z]/);
    const body = nextFn === -1 ? after : after.slice(0, nextFn);

    const uses = new RegExp(`\\b${varName}\\.`).test(body);
    if (!uses) return full;

    // Already has inject?
    if (
      body.startsWith(`  const ${varName} = useStyles()`) ||
      body.startsWith(`  const { colors } = useTheme()`) ||
      body.includes(`const ${varName} = useStyles()`)
    ) {
      // Has colors/theme but maybe wrong var
      if (!body.includes(`const ${varName} = useStyles()`)) {
        // has styles but needs s or vice versa
        if (body.includes("const styles = useStyles()") && varName === "s") {
          // replace styles with s for this function only - skip
        }
        if (!body.includes(`const ${varName} = useStyles()`)) {
          return `${open}\n  const { colors } = useTheme();\n  const ${varName} = useStyles();\n`;
        }
      }
      return full;
    }

    // Hooks must be first - inject
    return `${open}\n  const { colors } = useTheme();\n  const ${varName} = useStyles();\n`;
  });
}

function dedupe(src) {
  return src
    .replace(
      /(  const \{ colors \} = useTheme\(\);\n  const (?:s|styles) = useStyles\(\);\n){2,}/g,
      "$1",
    )
    .replace(
      /  const \{ colors \} = useTheme\(\);\n  const \{ colors \} = useTheme\(\);\n/g,
      "  const { colors } = useTheme();\n",
    );
}

const files = walk(root).filter((f) => {
  const t = fs.readFileSync(f, "utf8");
  return t.includes("createThemedStyles");
});

for (const f of files) {
  let src = fs.readFileSync(f, "utf8");
  const usesS = /\bs\.[a-zA-Z]/.test(src);
  const usesStyles = /\bstyles\.[a-zA-Z]/.test(src);
  if (usesS) src = inject(src, "s");
  if (usesStyles) src = inject(src, "styles");
  src = dedupe(src);
  fs.writeFileSync(f, src);
  console.log("fixed", path.relative(root, f));
}
