/**
 * Converts module-level StyleSheet.create({...colors...}) files to
 * createThemedStyles so dark mode rebuilds styles.
 *
 * Usage: node mobile/scripts/patch-theme-styles.mjs
 */
import fs from "fs";
import path from "path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

const targets = [
  "app/(tabs)/home.tsx",
  "app/(tabs)/explore.tsx",
  "app/(tabs)/messages.tsx",
  "app/(tabs)/profile.tsx",
  "components/post-card.tsx",
  "components/post-poll.tsx",
  "components/post-media.tsx",
  "components/auth-field.tsx",
  "components/report-sheet.tsx",
  "components/personalize-sheet.tsx",
  "app/settings.tsx", // already done
];

function patchFile(rel) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    console.log("skip missing", rel);
    return;
  }
  let src = fs.readFileSync(file, "utf8");
  if (src.includes("createThemedStyles") && src.includes("useStyles()")) {
    console.log("ok", rel);
    return;
  }

  // Ensure imports
  if (!src.includes('from "@/lib/themed-styles"')) {
    if (src.includes('from "@/lib/theme"')) {
      src = src.replace(
        /import\s*\{([^}]*)\}\s*from\s*"@\/lib\/theme";/,
        (m, inner) => {
          const hasColors = inner.includes("colors");
          const nextInner = hasColors ? inner : `${inner}, colors`;
          return `import {${nextInner}} from "@/lib/theme";\nimport { createThemedStyles } from "@/lib/themed-styles";\nimport { useTheme } from "@/providers/theme-provider";`;
        },
      );
    } else {
      src =
        `import { createThemedStyles } from "@/lib/themed-styles";\nimport { useTheme } from "@/providers/theme-provider";\n` +
        src;
    }
  }

  if (!src.includes("useTheme")) {
    src = src.replace(
      'from "@/lib/themed-styles";',
      'from "@/lib/themed-styles";\nimport { useTheme } from "@/providers/theme-provider";',
    );
  }

  // Convert StyleSheet.create( / const styles = StyleSheet.create(
  // Only the main styles/s block at the bottom typically
  const patterns = [
    [/const styles = StyleSheet\.create\(\{/g, "const useStyles = createThemedStyles((colors) => ({"],
    [/const s = StyleSheet\.create\(\{/g, "const useStyles = createThemedStyles((colors) => ({"],
  ];
  let converted = false;
  for (const [re, rep] of patterns) {
    if (re.test(src)) {
      src = src.replace(re, rep);
      converted = true;
    }
  }

  if (converted) {
    // Close last `});` of file-level styles as `}));`
    // Find matching close: last occurrence of `});` that closes StyleSheet
    const idx = src.lastIndexOf("});");
    if (idx !== -1) {
      src = src.slice(0, idx) + "}));" + src.slice(idx + 3);
    }
  }

  // Inject useStyles into default export function and named functions that use styles
  // For each `export default function Name` and `export function Name` and `function Name`
  // that references styles. or s. — inject hooks after opening brace if missing

  function injectHooks(fnSrc) {
    if (fnSrc.includes("useStyles()")) return fnSrc;
    // After first {
    return fnSrc.replace(/\{\n/, "{\n  const { colors } = useTheme();\n  const styles = useStyles();\n");
  }

  // Only inject into top-level function components that use styles/s
  const fnRe =
    /((?:export\s+default\s+)?(?:export\s+)?function\s+[A-Za-z0-9_]+\s*\([^)]*\)\s*(?::\s*[^{]+)?\{)/g;
  src = src.replace(fnRe, (open) => {
    // Look ahead ~200 chars for styles. usage in body - handled later
    return open;
  });

  // Simpler: for default export only + common helper names
  const injectTargets = [
    /export default function \w+[^{]*\{/,
    /export function PostCard[^{]*\{/,
    /export function AuthField[^{]*\{/,
    /export function PostPoll[^{]*\{/,
    /export function PostMediaCarousel[^{]*\{/,
    /export function ReportSheet[^{]*\{/,
    /export function PersonalizeSheet[^{]*\{/,
    /function ComposerAction[^{]*\{/,
    /function Shortcut[^{]*\{/,
    /function EventChip[^{]*\{/,
    /function Featured[^{]*\{/,
    /function Continue[^{]*\{/,
    /function CourseCard[^{]*\{/,
    /function Empty[^{]*\{/,
    /function Section[^{]*\{/,
    /function OverviewPanel[^{]*\{/,
    /function BusinessPanel[^{]*\{/,
    /function PostsPanel[^{]*\{/,
    /function ProductsPanel[^{]*\{/,
    /function EmptyPanel[^{]*\{/,
    /function ContactRow[^{]*\{/,
    /function MiniMetric[^{]*\{/,
    /function MetricTile[^{]*\{/,
    /function InfoRow[^{]*\{/,
    /function EditProfileModal[^{]*\{/,
    /function Field[^{]*\{/,
    /function Chip[^{]*\{/,
    /function StatTile[^{]*\{/,
    /function Stat[^{]*\{/,
  ];

  for (const re of injectTargets) {
    src = src.replace(re, (m) => {
      // Don't double-inject
      return m;
    });
  }

  // Manual inject after each matching function open if next lines don't have useStyles
  src = src.replace(
    /(export default function \w+[\s\S]*?\{)\n(?!  const \{ colors \} = useTheme)/,
    "$1\n  const { colors } = useTheme();\n  const styles = useStyles();\n",
  );

  // If file uses `s.` instead of `styles.`, alias
  if (src.includes("useStyles = createThemedStyles") && /\bs\./.test(src) && !/\bstyles\./.test(src.split("createThemedStyles")[0] || "")) {
    // Keep as styles from hook but file uses s. — inject `const s = useStyles()`
    src = src.replace(/const styles = useStyles\(\);/g, "const s = useStyles();");
    src = src.replace(
      /const \{ colors \} = useTheme\(\);\n  const styles = useStyles\(\);/g,
      "const { colors } = useTheme();\n  const s = useStyles();",
    );
    // Fix inject that used styles for s-files
    src = src.replace(
      /const \{ colors \} = useTheme\(\);\n  const styles = useStyles\(\);/g,
      "const { colors } = useTheme();\n  const s = useStyles();",
    );
  }

  // For files using s. StyleSheet, inject const s = useStyles
  if (src.includes("createThemedStyles((colors) => ({")) {
    // Replace first default function inject if still styles for s-based file
    const usesS = /style=\{s\.|styles=\{s\.|\[s\.| s\./.test(src);
    const usesStyles = /style=\{styles\.|styles\./.test(src);
    if (usesS && !src.includes("const s = useStyles()")) {
      src = src.replace(
        /export default function \w+[^{]*\{\n  const \{ colors \} = useTheme\(\);\n  const styles = useStyles\(\);/,
        (m) => m.replace("const styles = useStyles()", "const s = useStyles()"),
      );
      // If no inject yet
      if (!src.includes("const s = useStyles()") && !src.includes("const styles = useStyles()")) {
        src = src.replace(
          /(export default function \w+[^{]*\{)\n/,
          "$1\n  const { colors } = useTheme();\n  const s = useStyles();\n",
        );
      }
    }
    if (usesStyles && !src.includes("const styles = useStyles()")) {
      src = src.replace(
        /(export default function \w+[^{]*\{)\n(?!  const \{ colors \})/,
        "$1\n  const { colors } = useTheme();\n  const styles = useStyles();\n",
      );
    }
  }

  fs.writeFileSync(file, src);
  console.log("patched", rel);
}

// Simpler reliable patches per file type
function patchSimple(rel, styleName = "styles") {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) return console.log("missing", rel);
  let src = fs.readFileSync(file, "utf8");
  if (src.includes("createThemedStyles")) {
    console.log("skip", rel);
    return;
  }

  if (!src.includes("@/lib/themed-styles")) {
    if (src.includes('from "@/lib/theme"')) {
      src = src.replace(
        /import ([^;]+) from "@\/lib\/theme";/,
        `import $1 from "@/lib/theme";\nimport { createThemedStyles } from "@/lib/themed-styles";\nimport { useTheme } from "@/providers/theme-provider";`,
      );
    } else {
      src =
        `import { colors } from "@/lib/theme";\nimport { createThemedStyles } from "@/lib/themed-styles";\nimport { useTheme } from "@/providers/theme-provider";\n` +
        src;
    }
  }

  const decl =
    styleName === "styles"
      ? "const styles = StyleSheet.create({"
      : "const s = StyleSheet.create({";
  const repl =
    styleName === "styles"
      ? "const useStyles = createThemedStyles((colors) => ({"
      : "const useStyles = createThemedStyles((colors) => ({";

  if (!src.includes(decl)) {
    console.log("no decl", rel, decl);
    return;
  }
  src = src.replace(decl, repl);
  const idx = src.lastIndexOf("});");
  if (idx !== -1) src = src.slice(0, idx) + "}));" + src.slice(idx + 3);

  // Inject into all function components roughly
  src = src.replace(
    /(function [A-Z][A-Za-z0-9_]*\s*\([^)]*\)\s*(?::\s*[^{]+)?\{)\n/g,
    (m, open) => {
      if (m.includes("useStyles")) return m;
      const varName = styleName === "styles" ? "styles" : "s";
      return `${open}\n  const { colors } = useTheme();\n  const ${varName} = useStyles();\n`;
    },
  );
  // default export function
  src = src.replace(
    /(export default function [A-Za-z0-9_]*\s*\([^)]*\)\s*(?::\s*[^{]+)?\{)\n/g,
    (m, open) => {
      if (src.indexOf("useStyles()") < src.indexOf(open) + 200 && src.slice(src.indexOf(open), src.indexOf(open) + 120).includes("useStyles")) {
        return m;
      }
      // check if already injected by previous replace
      return m;
    },
  );

  // Dedupe double inject
  src = src.replace(
    /(const \{ colors \} = useTheme\(\);\n  const (?:styles|s) = useStyles\(\);\n){2,}/g,
    "$1",
  );

  fs.writeFileSync(file, src);
  console.log("done", rel);
}

const files = [
  ["app/(tabs)/home.tsx", "styles"],
  ["app/(tabs)/explore.tsx", "s"],
  ["app/(tabs)/messages.tsx", "s"],
  ["app/(tabs)/profile.tsx", "s"],
  ["components/post-card.tsx", "styles"],
  ["components/post-poll.tsx", "styles"],
  ["components/auth-field.tsx", "styles"],
  ["components/report-sheet.tsx", "styles"],
  ["components/personalize-sheet.tsx", "styles"],
  ["app/events/index.tsx", "s"],
  ["app/event/[slug].tsx", "s"],
  ["app/learning/index.tsx", "s"],
  ["app/profile/[key].tsx", "s"],
  ["app/search.tsx", "s"],
  ["app/notifications.tsx", "s"],
  ["app/chat/[id].tsx", "s"],
  ["app/[feature].tsx", "s"],
  ["app/communities/index.tsx", "s"],
  ["app/directory/index.tsx", "s"],
  ["app/course/[slug].tsx", "s"],
  ["app/business/[slug].tsx", "s"],
  ["app/community/[slug].tsx", "s"],
  ["app/(tabs)/create.tsx", "styles"],
  ["app/(auth)/login.tsx", "s"],
  ["app/(auth)/signup.tsx", "s"],
  ["app/index.tsx", "styles"],
];

for (const [f, n] of files) patchSimple(f, n);
