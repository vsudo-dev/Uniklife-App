/**
 * 1) Strip ALL auto-injected useTheme/useStyles lines
 * 2) Re-inject once at the top of every PascalCase component function
 *    that references styles. or s.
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

function findMatchingBrace(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function process(file) {
  let src = fs.readFileSync(file, "utf8");
  if (!src.includes("createThemedStyles") || !src.includes("useStyles")) return false;

  const orig = src;

  // Strip all inject lines (various indent levels)
  src = src.replace(/^[ \t]*const \{ colors \} = useTheme\(\);\r?\n/gm, "");
  src = src.replace(/^[ \t]*const styles = useStyles\(\);\r?\n/gm, "");
  src = src.replace(/^[ \t]*const s = useStyles\(\);\r?\n/gm, "");

  const usesS = /\bs\.[a-zA-Z_]/.test(src);
  const usesStyles = /\bstyles\.[a-zA-Z_]/.test(src);

  // Find PascalCase function components
  const re = /(?:export\s+default\s+)?(?:export\s+)?function\s+([A-Z][A-Za-z0-9_]*)/g;
  let m;
  const inserts = [];

  while ((m = re.exec(src))) {
    const name = m[1];
    // skip useStyles itself
    if (name === "UseStyles") continue;

    let i = m.index + m[0].length;
    while (i < src.length && src[i] !== "(") i++;
    if (src[i] !== "(") continue;
    let pd = 0;
    for (; i < src.length; i++) {
      if (src[i] === "(") pd++;
      else if (src[i] === ")") {
        pd--;
        if (pd === 0) {
          i++;
          break;
        }
      }
    }
    while (i < src.length && src[i] !== "{") i++;
    if (src[i] !== "{") continue;
    const bodyOpen = i;
    const bodyClose = findMatchingBrace(src, bodyOpen);
    if (bodyClose < 0) continue;
    const body = src.slice(bodyOpen + 1, bodyClose);

    const needS = usesS && /\bs\.[a-zA-Z_]/.test(body);
    const needStyles = usesStyles && /\bstyles\.[a-zA-Z_]/.test(body);
    if (!needS && !needStyles) continue;

    let inject = "\n";
    if (needStyles || needS) {
      inject += "  const { colors } = useTheme();\n";
    }
    if (needStyles) inject += "  const styles = useStyles();\n";
    if (needS) inject += "  const s = useStyles();\n";

    inserts.push({ at: bodyOpen + 1, inject });
  }

  inserts.sort((a, b) => b.at - a.at);
  for (const { at, inject } of inserts) {
    src = src.slice(0, at) + inject + src.slice(at);
  }

  // Ensure imports
  if (!src.includes('from "@/providers/theme-provider"')) {
    src = `import { useTheme } from "@/providers/theme-provider";\n` + src;
  }
  if (!src.includes('from "@/lib/themed-styles"')) {
    src = `import { createThemedStyles } from "@/lib/themed-styles";\n` + src;
  }

  if (src !== orig) {
    fs.writeFileSync(file, src);
    return true;
  }
  return false;
}

let n = 0;
for (const f of walk(root)) {
  if (process(f)) {
    console.log("cleaned", path.relative(root, f));
    n++;
  }
}
console.log("done", n);
