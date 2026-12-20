#!/usr/bin/env bash
# preflight-article — run BEFORE opening/submitting an article PR.
# Wraps every gate that has actually failed on our article PRs, so the same
# error never costs a CI round-trip again. Usage: npm run preflight:article -- [branch]
set -uo pipefail
FAIL=0

LOG_FILE=$(mktemp)
trap 'rm -f "$LOG_FILE"' EXIT INT TERM

echo "== article preflight =="

# 1. LLM feeds generation check (generated at build/CI time; never required in PR diffs)
LLMS_CLEAN=1
if ! git diff --quiet HEAD -- public/llms.txt public/llms-full.txt 2>/dev/null; then
  LLMS_CLEAN=0
fi
if ! npm run prebuild >"$LOG_FILE" 2>&1; then
  echo "❌ feeds: prebuild failed"
  cat "$LOG_FILE"
  FAIL=1
else
  if [ "$LLMS_CLEAN" = "1" ]; then
    git checkout -- public/llms.txt public/llms-full.txt 2>/dev/null || true
  fi
  echo "✅ feeds: prebuild generation verified"
fi

# 2. copy review: DECOUPLED FROM PRE-PUSH.
# audit:copy evaluates copy via an external LLM with variable latency and stochastic scoring.
# Pre-push hooks must be fast and deterministic. Run copy evaluation during drafting via:
#   npm run audit:copy -- <file>
# or
#   npx tsx scripts/verify/verify.mjs review <file>

# 3. Target resolution & merge-base calculation per changed article (receipts in .factchecks/)
# Accepts optional $1 target branch (default: main).
# Uses multi-tier merge-base check with auto-fetch against target before falling back.
TARGET="${1:-main}"

CANDIDATES=()
if [[ "$TARGET" == origin/* ]]; then
  BRANCH_NAME="${TARGET#origin/}"
  CANDIDATES=("$TARGET" "$BRANCH_NAME" "@{u}")
else
  CANDIDATES=("origin/$TARGET" "$TARGET" "@{u}")
fi

BASE_SHA=""
for ref in "${CANDIDATES[@]}"; do
  if BASE_SHA=$(git merge-base HEAD "$ref" 2>/dev/null) && [ -n "$BASE_SHA" ]; then
    break
  fi
done

if [ -z "$BASE_SHA" ]; then
  FETCH_TARGET="$TARGET"
  if [[ "$TARGET" == origin/* ]]; then
    FETCH_TARGET="${TARGET#origin/}"
  fi
  git fetch origin "$FETCH_TARGET" --depth=100 >/dev/null 2>&1 || true

  for ref in "${CANDIDATES[@]}"; do
    if BASE_SHA=$(git merge-base HEAD "$ref" 2>/dev/null) && [ -n "$BASE_SHA" ]; then
      break
    fi
  done
fi

if [ -z "$BASE_SHA" ]; then
  if git rev-parse HEAD~1 >/dev/null 2>&1; then
    BASE_SHA=$(git rev-parse HEAD~1)
  else
    BASE_SHA=$(git rev-parse HEAD 2>/dev/null || echo "")
  fi
fi

get_changed_articles() {
  if [ -n "$BASE_SHA" ]; then
    git diff --name-only --diff-filter=d "$BASE_SHA" -- 'content/articles/*.md' 'content/articles/**/*.md' 2>/dev/null
  fi
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    status="${line:0:2}"
    if [[ "$status" =~ D ]]; then
      continue
    fi
    file="${line:3}"
    if [[ "$file" == *" -> "* ]]; then
      file="${file#* -> }"
    fi
    file="${file#\"}"
    file="${file%\"}"
    echo "$file"
  done < <(git status --porcelain -- 'content/articles/*.md' 'content/articles/**/*.md' 2>/dev/null)
  git ls-files --others --exclude-standard -- 'content/articles/*.md' 'content/articles/**/*.md' 2>/dev/null
}

mapfile -t ARTICLES < <(get_changed_articles | sort -u)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

for f in "${ARTICLES[@]}"; do
  [ -z "$f" ] && continue
  [ ! -f "$f" ] && continue
  mapfile -t _META < <(node "${SCRIPT_DIR}/verify/lib/artifact-paths.mjs" --article "$f" --root "$PWD" --drafts "${ARTICLE_DRAFTS_DIR:-.factchecks}" --field lines)
  base="${_META[0]:-$(basename "$f" .md)}"
  fc_path="${_META[1]:-}"
  if [ -z "$fc_path" ]; then
    echo "❌ factcheck: no receipt for $base (.factchecks/${base}.factcheck.md)"
    FAIL=1
  else
    echo "✅ factcheck: $base"
  fi
  # 3b. dedupe: drafts/ copy is a leftover that breaks claims-gate resolution (#663) or leaves stale rates
  for stale_draft in \
    "content/drafts/${base}.factcheck.md" \
    "content/drafts/${base}.sources.json" \
    "content/drafts/${base}.md"; do
    if [ -f "$stale_draft" ]; then
      echo "❌ factcheck: stale draft/receipt leftover ${stale_draft} — delete it before pushing (canonical: .factchecks/)"
      FAIL=1
    fi
  done
  # 3c. verdict column sanity (#664 — claims gate needs ✅/⚠️/owner-verified in the
  # VERDICT column of each receipt table row; a marker in any other column fails CI)
  node "${SCRIPT_DIR}/preflight-verify-verdicts.mjs" "${fc_path:-.factchecks/${base}.factcheck.md}" || FAIL=1
  # 3d. strict offline verification parity gate (includes store photo manifest validation).
  # Reuses verify.mjs in strict offline mode so local preflight maintains 1:1 parity with CI.
  VERIFY_LOG=$(mktemp)
  if ! node --import tsx scripts/verify/verify.mjs article "$f" --strict --offline >"$VERIFY_LOG" 2>&1; then
    echo "❌ verification: strict offline check failed for $f"
    cat "$VERIFY_LOG"
    FAIL=1
  else
    IMG_STATUS=$(grep 'image:body' "$VERIFY_LOG" || echo "image:body OK")
    echo "✅ verification & store photo manifest: $f (${IMG_STATUS})"
  fi
  rm -f "$VERIFY_LOG"
  # 3e. canonical Source of Truth mechanical lint (docs/SOURCE_OF_TRUTH.md)
  if ! node "${SCRIPT_DIR}/verify/check-source-of-truth.mjs" --files "$f" >"$LOG_FILE" 2>&1; then
    echo "❌ source-of-truth: $f violated canonical store facts/rules"
    cat "$LOG_FILE"
    FAIL=1
  else
    echo "✅ source-of-truth: $f"
  fi
done

# 4. trailing slashes on internal links (rule 1, CI enforces — check early)
if ! npm run seo:check-href-slash >"$LOG_FILE" 2>&1; then
  echo "❌ seo: internal link missing trailing slash"
  cat "$LOG_FILE"
  FAIL=1
else
  echo "✅ seo: href slashes OK"
fi

# 5. article ownership gate & authorship stamp (internal-only rule, CI enforces)
if [ ${#ARTICLES[@]} -gt 0 ] && [ -n "${ARTICLES[0]}" ]; then
  if ! npm run verify:ownership >"$LOG_FILE" 2>&1; then
    echo "❌ ownership: article ownership check failed"
    cat "$LOG_FILE"
    FAIL=1
  else
    echo "✅ ownership: article ownership verified"
  fi
fi

exit $FAIL
