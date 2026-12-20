# Root npm Scripts Reference

Categorized reference for all 53 user-invocable root scripts defined in `package.json`. Run any script with `npm run <script>` (or `npm test` for `test`).

> **Automatic npm lifecycle hooks (excluded from the tables below):** `prebuild`, `postbuild`, `pretest:e2e`, `pretest:e2e:ci`, and `prepare` run automatically around their corresponding npm commands and are not meant to be invoked directly.

## Development & Build

| Script             | Description                                                                               |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `dev`              | Start the Astro development server (`cd astro && npm run dev`).                           |
| `build`            | Run the production Astro static build (automatically invokes `prebuild` and `postbuild`). |
| `preview`          | Launch the local Astro preview server serving `dist/`.                                    |
| `verify:build-env` | Validate required build environment variables via `scripts/verify-build-env.mjs`.         |

## Testing & Coverage

| Script           | Description                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| `test`           | Run the 5-project root Vitest suite (`unit`, `unit-dom`, `retrieval`, `seo`, `a11y`) once (`vitest run`). |
| `test:coverage`  | Run the root Vitest suite with V8 code coverage reporting and threshold enforcement.                      |
| `test:watch`     | Run Vitest in interactive watch mode.                                                                     |
| `test:verify`    | Run unit tests for verification scripts (`scripts/verify/__tests__`) under the `unit` project.            |
| `test:retrieval` | Run the knowledge-base retrieval Vitest project (`knowledge/`).                                           |
| `test:e2e`       | Run Playwright end-to-end tests against the built site (triggers `pretest:e2e` build first).              |
| `test:e2e:ci`    | Run Playwright end-to-end tests in CI mode (triggers `pretest:e2e:ci` build first).                       |

## Linting, Formatting & Type Checking

| Script         | Description                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `check`        | Run Astro diagnostics and type checks (`cd astro && npm run check`).                                     |
| `typecheck`    | Run Astro check plus `tsc --noEmit` for both `netlify/functions/tsconfig.json` and root `tsconfig.json`. |
| `lint`         | Run ESLint across the repository (`eslint .`).                                                           |
| `format`       | Format repository files in place with Prettier (`prettier --write .`).                                   |
| `format:check` | Verify Prettier formatting without modifying files (`prettier --check .`).                               |

## Quality & Content Verification

| Script                        | Description                                                                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audit:quality`               | Run the combined local/CI quality gate (formatting, verification tests, KB, tokens, font CDN, reduced motion, articles, llms feeds, docs, doc links, SEO redirects/links, functions, and micro-problems). |
| `verify`                      | Run differential pre-flight verification for changed content (`tsx scripts/verify/verify.mjs changed`).                                                                                                   |
| `verify:doctor`               | Run repository environment and setup sanity checks (`gitleaks`, dependencies, branch hygiene, CSP alignment).                                                                                             |
| `verify:articles`             | Run content verification across all articles in `content/articles/`.                                                                                                                                      |
| `verify:ownership`            | Verify in-house authorship requirements for modified `content/articles/` files locally.                                                                                                                   |
| `audit:articles`              | Validate article corpus schemas, metadata, and invariants via `scripts/validate-articles.ts`.                                                                                                             |
| `audit:copy`                  | Run the article copy review script (`scripts/review-article-copy.ts`).                                                                                                                                    |
| `audit:micro-problems`        | Dry-run audit of micro-problem service configurations (`scripts/audit-micro-problems.cjs --dry-run`).                                                                                                     |
| `audit:micro-problems:report` | Generate the full micro-problem audit report (`scripts/audit-micro-problems.cjs`).                                                                                                                        |
| `check:docs`                  | Validate repository markdown documentation rules and links via `scripts/verify/verify.mjs`.                                                                                                               |
| `verify:doc-links`            | Check all markdown links and backtick file path references via `scripts/verify/check-doc-links.mjs`.                                                                                                      |
| `check:llms`                  | Verify `public/llms.txt` and `public/llms-full.txt` are up to date without rewriting them.                                                                                                                |
| `check:kb`                    | Validate knowledge base entries via `scripts/validate-kb.ts`.                                                                                                                                             |
| `check:tokens`                | Audit CSS design token compliance via `scripts/check-design-tokens.ts`.                                                                                                                                   |
| `check:font-cdn`              | Verify font CDN usage and self-hosting rules via `scripts/check-font-cdn.ts`.                                                                                                                             |
| `check:reduced-motion`        | Verify `prefers-reduced-motion` safeguards via `scripts/check-reduced-motion.ts`.                                                                                                                         |
| `check:public-data`           | Detect unreferenced legacy data files under `public/` via `scripts/check-public-data-refs.sh`.                                                                                                            |

## SEO & Metadata Checks

| Script                 | Description                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `seo:check-redirects`  | Validate Netlify redirect rules via `scripts/seo/check-redirects.mjs`.                  |
| `seo:check-routes`     | Verify generated route registry consistency via `scripts/seo/check-route-registry.mjs`. |
| `seo:check-links`      | Audit internal link strategy rules via `scripts/seo/check-internal-link-strategy.mjs`.  |
| `seo:check-jsonld`     | Run the `seo` Vitest suite verifying absolute URLs in JSON-LD structured data.          |
| `seo:check-canonical`  | Run the `seo` Vitest suite enforcing canonical URL trailing slashes.                    |
| `seo:check-href-slash` | Run the `seo` Vitest suite enforcing trailing slashes on internal links.                |
| `seo:check-metadata`   | Run the `seo` Vitest suite verifying page SEO titles, descriptions, and metadata.       |

## Accessibility & Security Audits

| Script                 | Description                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `audit:a11y`           | Run the local axe-core WCAG 2.1 AA accessibility audit against `dist/` (`scripts/audit-a11y.mjs`).           |
| `audit:functions`      | Run the dependency security audit gate for `netlify/functions/` (`scripts/verify/audit-functions-gate.mjs`). |
| `check:auth-model`     | Verify `## Endpoint Authentication Models` disclosures when `netlify/functions/` files change.               |
| `check:inline-scripts` | Verify zero executable inline scripts exist in built `dist/` HTML (`scripts/check-inline-scripts.mjs`).      |

## Knowledge Base, Vault & Media Tooling

| Script             | Description                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `build:embeddings` | Build or refresh knowledge-base embedding vectors via `scripts/build-embeddings.ts`.          |
| `vault:extract`    | Extract live Astro configuration facts via `astro/src/scripts/vault-extract.test.ts`.         |
| `vault:generate`   | Generate Obsidian vault files from extracted data via `scripts/vault-sync/vault-generate.py`. |
| `vault:sync`       | Run the full vault synchronization pipeline via `scripts/vault-sync/sync.sh`.                 |
| `store-photos`     | Scan, preview, and publish vetted store photos via `scripts/process_store_photos.py`.         |
| `images:convert`   | Convert `public/logo.svg` into WebP and AVIF derivatives via `scripts/convert-images.mjs`.    |

## PR & Workflow Helpers

| Script              | Description                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `preflight:article` | Run the complete local preflight suite before opening an article pull request (`scripts/preflight-article.sh`). |
| `preflight:pr-body` | Validate PR body gates locally via `scripts/verify/preflight-pr-body.mjs`.                                      |
| `preflight:truth`   | Run Runa-parity semantic truth and Rule-3 audit on changed articles via `scripts/verify/preflight-truth.mjs`.   |
| `pr:article`        | Open a standardized article pull request via `scripts/open-article-pr.mjs`.                                     |
