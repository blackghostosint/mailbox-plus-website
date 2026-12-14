# mailboxplus-verify

One-command deterministic pre-flight for site content. Agent-friendly: JSON
output, exit codes, rules compiled in. Based on the pstack verification-CLI
pattern (lauren/@poteto).

## Usage

Run via npm scripts (which invoke `tsx scripts/verify/verify.mjs` in `package.json`, while `scripts/preflight-article.sh` invokes `node --import tsx`) or directly with `npx tsx`:

    npm run verify [-- --strict] [--offline]
      Differential inspection targeting only newly added or modified markdown articles.

    npm run verify:doctor
      Environment sanity: repo root, deps, gray-matter, branch hygiene.

    npm run test:verify
      Runs unit test suite for verification scripts & shared gate utilities (scripts/verify/__tests__/).

    npm run verify:articles [-- --strict] [--offline]
      Batch verification across all articles in content/articles/.

    npm run verify:ownership
      Verifies article ownership (internal-only rule) and in-house authorship stamp on PRs touching content/articles/.

    npm run check:docs
      Runs documentation link, path-reference, and security-doc verification across repository docs.

    npx tsx scripts/verify/verify.mjs changed [--json] [--strict] [--offline]
      Differential inspection targeting only newly added or modified markdown articles (default subcommand when omitted).

    npx tsx scripts/verify/verify.mjs article <path.md> [--json] [--strict]
      Full article pre-flight:
        - required frontmatter (title, description, slug, category, intentKey,
          pubDate, image, imageAlt, keywords, relatedServices, author)
        - description length (target 150-160)
        - title rules (no pipes '|', no 'Mailbox Plus' brand suffix)
        - slug kebab-case, pubDate valid
        - intentKey uniqueness across all articles in content/articles/
        - internal links >= 2 (gate in --strict; advisory otherwise — legacy tolerance)
        - trailing slashes on all internal links (CI-enforced rule)
        - internal link targets exist in valid routes (catches 404 targets)
        - relatedServices canonical form & target route existence
        - featured image + descriptive imageAlt (R2 path shape)
        - image:exists — HEAD against the R2 CDN; strict-fails on non-200 (skip with --offline)
        - gates:factcheck — requires .factchecks/<slug>.factcheck.md (>200 bytes) under --strict.
          Receipt lookup order (`getFactcheckCandidates` in `scripts/verify/lib/artifact-paths.mjs`):
          1. `.factchecks/<slug>.factcheck.md` (and `.factchecks/<slug>.factcheck`)
          2. `<articleDir>/<slug>.factcheck.md` (same directory as the article)
          3. `content/drafts/<slug>.factcheck.md` (legacy fallback)
          (`ARTICLE_DRAFTS_DIR` overrides `.factchecks/` as an escape hatch only; CI does not set it.)
        - Astro layout hygiene (no body H1 '# Title', no duplicate featured image embed)
        - banned software terms (PostalMate, Stamps.com, Endicia)
        - word count 400-5300 (workflow target 1200-4000)
        - heading variation: no-retired-headings + heading-diversity (see below)
        - robots status check

    npx tsx scripts/verify/verify.mjs articles [--json] [--strict]
      Batch verification across all articles in content/articles/.

    npx tsx scripts/verify/verify.mjs docs [--json]
      Validates markdown links and path references across repository docs (delegates to check-doc-links.mjs) and checks docs/SECURITY.md.

    npx tsx scripts/verify/verify.mjs doc <path...> [--json]
      Validates one or more specific markdown documentation files (also wired into lint-staged for docs/ and knowledge/).

    npx tsx scripts/verify/verify.mjs review <path.md> [--provider <p>] [--model <m>] [--min-score 80]
      Grades draft against the 5-point adversarial Direct Response copy rubric:
        1. Sensory & Physical Grounding (20 pts)
        2. One-Person Ear & Intimacy (20 pts)
        3. Identity & Status Stakes (20 pts)
        4. Villain Legitimacy & Mechanism (20 pts)
        5. Fluff Density (20 pts)
      Fails closed (exit 1) if overall score is below 80/100.

    npx tsx scripts/verify/verify.mjs build
      Runs npm run build, reports page-count delta (catches "build passes but page didn't generate").

    npx tsx scripts/verify/verify.mjs sitemap <path-or-slug>
      Confirms URL is in dist/sitemap-0.xml (article slugs auto-resolve to their /articles/<slug>/ route form).

    npx tsx scripts/verify/verify.mjs headings [--json]
      Heading-variation report across the whole corpus: article count, H2 count,
      how many H2s are still retired template strings, how many articles are
      legacy-boilerplate, and the 10 most-reused headings.

    npx tsx scripts/verify/verify.mjs seo-gates
      Shells to the CI's own gates (seo:check-href-slash, seo:check-canonical, seo:check-jsonld, seo:check-routes)
      as one pass/fail command.

    Exit codes: 0 pass, 1 failures, 2 usage error.

## Policy: corpus reality vs checklist aspiration

Rules enforced here are calibrated against the live corpus (172 articles) and
the CI gates. Where the checklist skill aspires to a standard the existing
corpus doesn't meet (min 2 links, legacy H1s, non-canonical relatedServices slashes),
the CLI flags advisory by default in standard mode and gates hard with --strict.
New articles MUST be run with --strict in the PR flow.

## Heading variation gate

The batch rewrite prompts used to hardcode literal H2 strings, so 58% of every
H2 on the site was one of 8 boilerplate headings (`Bring It In` alone appears
129 times). Structure is frozen — the 9 SB7 slots never change — but the surface
text must vary, so headings are verified across articles via `npx tsx scripts/verify/verify.mjs headings` and evaluated during preflight checks.

Two checks enforce it:

- `content:no-retired-headings` — a new or changed article may not reuse 3+ of the
  retired template strings. Advisory in standard mode.
- `content:heading-diversity` — max H2-set overlap against any other article, limit
  60% (override with `HEADING_OVERLAP_MAX`). Advisory in standard mode.

Both hard-fail only in `--strict` **and** only for articles added or modified vs
`origin/main`, so the 100-article legacy backlog doesn't drown the signal and
`articles --strict` stays green over the existing corpus. Legacy subjects
(≥60% retired headings) are skipped as subjects but still count in the baseline —
so copying the old template into a new article still fails.

## Wiring

- Pre-PR (manual or agent): `npx tsx scripts/verify/verify.mjs article <path> --strict`
- Batch sweep: `npx tsx scripts/verify/verify.mjs articles`
- Full CI pre-flight:
  1. `npx tsx scripts/verify/verify.mjs doctor`
  2. `npx tsx scripts/verify/verify.mjs article <path> --strict`
  3. `npx tsx scripts/verify/verify.mjs build`
  4. `npx tsx scripts/verify/verify.mjs sitemap <slug>`
  5. `npx tsx scripts/verify/verify.mjs seo-gates`

## PR & Audit Verification Gates

Verification gate scripts in `scripts/verify/`:

- `audit-astro-gate.mjs` — Dependency security audit gate for Astro packages with scoped allowlist.
- `audit-functions-gate.mjs` — Dependency security audit gate for Netlify Functions packages.
- `audit-root-gate.mjs` — Root production dependency security audit gate with scoped allowlist (`AUDIT_ALLOW`).
- `check-article-ownership.mjs` — Enforces internal-only ownership rule for `content/articles/` and verifies the required in-house authorship stamp (`authorship: article-writer-bot (in-house)`). Run via `npm run verify:ownership` or as part of `npm run preflight:article`.
- `check-article-paperwork.mjs` — Enforces article PR paperwork (fact-check receipt reference and passing copy review score) on PRs modifying `content/articles/`.
- `check-auth-model.mjs` — Enforces AGENTS.md rule 7 ("Endpoint Authentication Models" section in PR body when `netlify/functions/` are modified).
- `check-doc-links.mjs` — Validates file path references and markdown links in repository documentation (`npm run verify:doc-links`, also used by `verify.mjs docs` / `doc`).
- `check-owner-claims.mjs` — Enforces AGENTS.md rule 3 by scanning changed articles for owner-verified business claims and requiring a status-marked "Business Claims" ledger in the PR body.
- `check-source-of-truth.mjs` — Data-driven preflight lint loading forbidden store-fact rules from `content/facts.json` (`--files` or `--all`).
- `check-supply-chain-actor.mjs` — Policy gate enforcing repo-owner authorship on PRs touching protected supply-chain paths (`.github/workflows/`, `scripts/verify/`, `.gitleaks*`, and strict owner-only manifests/config).
- `claims-gate.js` — Layer A deterministic claim-verification gate cross-checking article claims against fact-check receipts and `content/facts.json`.
- `preflight-pr-body.mjs` — Local preflight runner (`npm run preflight:pr-body`) executing the deterministic PR body gates (`check-auth-model`, `check-owner-claims`, `check-article-ownership`, `check-article-paperwork`) before pushing.
- `scorer-ruler.mjs` — Calibration drift alarm for the copy reviewer that re-scores anchor articles defined in `scripts/verify/scorer-ruler.json`.
- `source-constraint-gate.mjs` — Layer A+ deterministic source-reconciliation gate checking word-form numbers, scope rules, and `.factchecks/<slug>.sources.json` constraints.

Shared utilities:

- `pr-utils.mjs` — Handles event extraction, PR body reading, author resolution, and changed file parsing.
- `audit-utils.mjs` — Handles npm audit payload parsing, severity filtering, and allowlist evaluation.

Shared helper modules in `scripts/verify/lib/`:

- `scripts/verify/lib/artifact-paths.mjs` — Canonical candidate path resolution for `.factchecks/` receipts (`getFactcheckCandidates`, `resolveFactcheckPath`) and `.factchecks/<slug>.sources.json` constraint files (`resolveSourcesPath`).
- `scripts/verify/lib/facts-rules.mjs` — Shared `content/facts.json` rule compiler, frontmatter stripping, and context-guarded violation scanner used by `check-source-of-truth.mjs` and `claims-gate.js`.
- `scripts/verify/lib/receipt-parser.mjs` — Shared Markdown fact-check receipt table parser and verdict validator used by `scripts/preflight-verify-verdicts.mjs` and `claims-gate.js`.

## Coverage contract

The CLI's checks map 1:1 to the mechanical items in the `mailbox-plus-page-checklist`
and `article-writing-workflow` skills. When skills change, the CLI changes in the
same PR. Judgment items (SB7, fact-check against official carrier sources, visual design,
blind predictions in the vault ledger) intentionally stay in their respective review flows.
