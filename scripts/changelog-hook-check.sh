#!/bin/sh
#
# Checks for the pre-commit changelog gate.
#
#   sh scripts/changelog-hook-check.sh
#
# ── WHY THIS EXISTS ────────────────────────────────────────────────────────
# `.githooks/pre-commit` shipped with two holes, both found by review rather
# than by anything running:
#
#   1. `--diff-filter=ACMR` excludes D, so a commit that only DELETED code
#      matched nothing and went through unrecorded.
#   2. With git's default rename detection, `--name-only` prints only the
#      DESTINATION of a rename — so `git mv src/lib/x.ts docs/x.ts` reported
#      just `docs/x.ts`, matched no code path, and moved code out of the tree
#      silently.
#
# Both were invisible from the outside: the hook did not error, it approved.
# That is the failure mode a guard has, and the reason it needs its own test —
# a gate that silently stops gating looks exactly like a gate that is working.
#
# Everything runs in a throwaway repo under the system temp dir. Earlier
# attempts tested against the real repository and used `git reset --hard` to
# clean up, which twice destroyed the hook being tested and once rewound past a
# real commit. Never test a commit hook on the repo you care about.

set -e

HOOK=$(cd "$(dirname "$0")/.." && pwd)/.githooks/pre-commit
[ -f "$HOOK" ] || { echo "no hook at $HOOK"; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"

git init -q .
git config user.email check@local
git config user.name check
git config core.hooksPath .githooks
mkdir -p frontend/src docs .githooks
cp "$HOOK" .githooks/pre-commit
chmod +x .githooks/pre-commit

printf 'export const a=1;\nexport const b=2;\nexport const c=3;\n' > frontend/src/thing.ts
echo "# log" > CHANGELOG.md
echo "# readme" > README.md
echo "keep" > docs/.keep
git add -A
git commit -q --no-verify -m base
git tag base

fail=0
pass=0

# A case is only meaningful if its setup worked and something reached the
# index — an empty commit also exits non-zero, and reading that as "blocked"
# is how a green run can mean nothing.
check() {
  name=$1; want=$2; setup=$3
  git reset -q --hard base && git clean -qfd
  if ! eval "$setup" >/dev/null 2>&1; then
    printf '  ✗ %-34s setup failed\n' "$name"; fail=$((fail + 1)); return
  fi
  if [ -z "$(git diff --cached --name-only)" ]; then
    printf '  ✗ %-34s nothing staged\n' "$name"; fail=$((fail + 1)); return
  fi
  out=$(git commit -m t 2>&1) || true
  if echo "$out" | grep -q 'CHANGELOG.md is not staged'; then
    got=BLOCK
  elif git log -1 --format=%s | grep -qx t; then
    got=PASS
  else
    printf '  ✗ %-34s unexpected: %s\n' "$name" "$(echo "$out" | head -1)"
    fail=$((fail + 1)); return
  fi
  if [ "$got" = "$want" ]; then
    pass=$((pass + 1))
  else
    printf '  ✗ %-34s want %s, got %s\n' "$name" "$want" "$got"; fail=$((fail + 1))
  fi
}

# Hole 2: the rename that moved code out of the watched tree.
check "code moved out of src/"      BLOCK "git mv frontend/src/thing.ts docs/thing.ts"
check "code moved out of src/ + log" PASS "git mv frontend/src/thing.ts docs/thing.ts && echo a >> CHANGELOG.md && git add CHANGELOG.md"
check "code moved into src/"        BLOCK "echo z > docs/n.ts && git add -A && git commit -q --no-verify -m x && git mv docs/n.ts frontend/src/n.ts"

# Hole 1: deletion.
check "code deleted"                BLOCK "git rm -q frontend/src/thing.ts"
check "code deleted + log"          PASS  "git rm -q frontend/src/thing.ts && echo a >> CHANGELOG.md && git add CHANGELOG.md"

# The ordinary cases, so a fix for the holes cannot break them.
check "code modified"               BLOCK "echo m >> frontend/src/thing.ts && git add -A"
check "code modified + log"         PASS  "echo m >> frontend/src/thing.ts && echo a >> CHANGELOG.md && git add -A"
check "code added"                  BLOCK "echo n > frontend/src/new.ts && git add -A"
check "renamed within src/"         BLOCK "git mv frontend/src/thing.ts frontend/src/other.ts"
check "renamed within src/ + log"   PASS  "git mv frontend/src/thing.ts frontend/src/other.ts && echo a >> CHANGELOG.md && git add CHANGELOG.md"

# And the cases that must never be blocked, or the gate becomes something
# people route around with --no-verify out of habit.
check "docs only"                   PASS  "echo d >> README.md && git add -A"
check "changelog alone"             PASS  "echo a >> CHANGELOG.md && git add -A"
check "docs moved within docs/"     PASS  "git mv README.md docs/README.md"

if [ "$fail" -gt 0 ]; then
  echo
  echo "changelog-hook: $fail failed, $pass passed"
  exit 1
fi
echo "changelog-hook: $pass checks passed"
