/**
 * Robust inject: after every `function Name(...) {` (multiline params OK),
 * if body uses styles./s. without defining useStyles, inject hooks.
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

function processFile(file) {
  let src = fs.readFileSync(file, "utf8");
  if (!src.includes("createThemedStyles") || !src.includes("useStyles")) return false;

  const usesS = /\bs\.[a-zA-Z_]/.test(src);
  const usesStyles = /\bstyles\.[a-zA-Z_]/.test(src);
  const varName = usesS && !usesStyles ? "s" : "styles";
  // If both, prefer whichever appears more
  if (usesS && usesStyles) {
    const sc = (src.match(/\bs\./g) || []).length;
    const st = (src.match(/\bstyles\./g) || []).length;
    // still use both passes
  }

  let changed = false;

  for (const vn of usesS && usesStyles ? ["s", "styles"] : [varName]) {
    // Find function keyword starts
    const re = /(?:export\s+default\s+)?(?:export\s+)?function\s+[A-Za-z0-9_]+/g;
    let m;
    const inserts = []; // { index, text }
    while ((m = re.exec(src))) {
      const start = m.index;
      // Find opening { of body: after params )
      let i = start + m[0].length;
      // skip whitespace and params
      while (i < src.length && src[i] !== "(") i++;
      if (src[i] !== "(") continue;
      // match parens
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
      // skip return type
      while (i < src.length && /\s|:|<|>|\[|\]|,|\w/.test(src[i]) && src[i] !== "{") i++;
      if (src[i] !== "{") continue;
      const bodyOpen = i;
      const bodyClose = findMatchingBrace(src, bodyOpen);
      if (bodyClose < 0) continue;
      const body = src.slice(bodyOpen + 1, bodyClose);

      if (!new RegExp(`\\b${vn}\\.`).test(body)) continue;
      if (body.includes(`const ${vn} = useStyles()`)) continue;
      if (m[0].includes("useStyles")) continue;

      // insert after {\n
      const insertAt = bodyOpen + 1;
      let inject = `\n  const { colors } = useTheme();\n  const ${vn} = useStyles();`;
      // if colors already there
      if (body.includes("const { colors } = useTheme()")) {
        inject = `\n  const ${vn} = useStyles();`;
      }
      inserts.push({ insertAt, inject, start });
    }

    // Apply inserts from end so indices stay valid
    inserts.sort((a, b) => b.insertAt - a.insertAt);
    for (const { insertAt, inject } of inserts) {
      src = src.slice(0, insertAt) + inject + src.slice(insertAt);
      changed = true;
    }
  }

  // Dedupe consecutive injects
  src = src.replace(
    /(  const \{ colors \} = useTheme\(\);\n){2,}/g,
    "  const { colors } = useTheme();\n",
  );
  src = src.replace(
    /(  const (?:s|styles) = useStyles\(\);\n){2,}/g,
    "$1",
  );
  src = src.replace(
    /(  const \{ colors \} = useTheme\(\);\n  const (s|styles) = useStyles\(\);\n){2,}/g,
    "$1",
  );

  // Ensure useTheme import
  if (changed && !src.includes("useTheme")) {
    src =
      `import { useTheme } from "@/providers/theme-provider";\n` + src;
  }

  if (changed) fs.writeFileSync(file, src);
  return changed;
}

let n = 0;
for (const f of walk(root)) {
  if (processFile(f)) {
    console.log("fixed", path.relative(root, f));
    n++;
  }
}
console.log("updated", n, "files");
