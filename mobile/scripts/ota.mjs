#!/usr/bin/env node
/**
 * `npm run ota -- "what changed"` — publish a JS-only update over the air.
 *
 * The old one-line script (`eas update --channel production --message`) broke
 * twice on Windows: newer eas-cli refuses to run non-interactively without
 * `--environment`, and npm re-split the message into separate words, so eas got
 * stray arguments and published NOTHING while exiting quietly. This wrapper
 * joins every word back into one message, defaults to the last commit subject
 * when none is given, passes the flags eas-cli needs, and fails loudly unless
 * eas reports an update group.
 */
import { execSync, spawnSync } from "node:child_process";

let message = process.argv.slice(2).join(" ").trim();
if (!message) {
  try {
    message = execSync("git log -1 --format=%s", { encoding: "utf8" }).trim();
  } catch {
    /* not a git checkout */
  }
}
if (!message) {
  console.error('Usage: npm run ota -- "what changed"');
  process.exit(1);
}

// cmd.exe quoting: one double-quoted argument, inner quotes swapped out.
const quoted = `"${message.replace(/"/g, "'")}"`;
const cmd = [
  "npx eas-cli update",
  "--channel production",
  "--environment production",
  "--non-interactive",
  `--message ${quoted}`,
].join(" ");

console.log(`Publishing OTA: ${message}`);
const run = spawnSync(cmd, { shell: true, encoding: "utf8", stdio: ["inherit", "pipe", "pipe"] });
process.stdout.write(run.stdout ?? "");
process.stderr.write(run.stderr ?? "");

const group = /Update group ID\s+([0-9a-f-]{36})/i.exec(`${run.stdout}${run.stderr}`);
if (run.status !== 0 || !group) {
  console.error("\nOTA NOT published — see the output above.");
  process.exit(1);
}
console.log(`\nOTA published: update group ${group[1]}`);
