# Contributing to Mailbox Plus Website

> **AI agents:** hard rules live in [AGENTS.md](AGENTS.md) — read it before writing any code.

## Getting Started

1. Clone the repository
2. Install `gitleaks` (required prerequisite for Git commits; e.g. `brew install gitleaks`)
3. Run `npm install`
4. Copy `.env.example` to `.env` and fill in required variables
5. Run `npm run verify:doctor` to verify repository environment sanity (including `gitleaks` availability)
6. Run `npm run dev` to start the Astro development server

## Pre-Flight Verification Workflow

Before opening a pull request, contributors must run local pre-flight checks to ensure CI pipelines pass on first attempt (see [docs/SCRIPTS.md](./docs/SCRIPTS.md) for the complete root npm script reference):

1. **Environment Sanity (`npm run verify:doctor`):**
   Confirms repo root resolution, root and `astro` dependencies, node modules, branch hygiene, `gitleaks` executable on `PATH`, and CSP alignment.
2. **Local Content Verification (`npm run verify`):**
   Verifies changed or newly added content against strict frontmatter schemas, internal link formats (mandatory trailing slashes), Ogilvy abstraction jargon gate rules (banning 28 pretentious marketing filler terms per [docs/ARTICLE-WORKFLOW.md#ogilvy-abstraction-jargon-gate](./docs/ARTICLE-WORKFLOW.md#ogilvy-abstraction-jargon-gate)), image CDN availability, heading diversity, and fact-check receipt requirements.
3. **Corpus & Strict Verification Options:**
   - `npm run verify -- --strict`: Runs strict pre-flight checks locally (matching CI PR enforcement).
   - `npm run verify:articles`: Runs verification across all articles in `content/articles/`.
   - `npm run verify:ownership`: Verifies internal author authorization and checks for the mandatory in-house authorship stamp (`authorship: article-writer-bot (in-house)`) when `content/articles/` files are modified.
   - `npm run preflight:article`: Runs the complete local preflight check suite (feeds, receipts, link slashes, and ownership verification) before opening an article pull request.
4. **Serverless Authorization Verification (`npm run check:auth-model`):**
   Verifies that any PR modifying files under `netlify/functions/` contains a valid `## Endpoint Authentication Models` section in the PR description as required by [AGENTS.md Rule 7](AGENTS.md#7-state-the-auth-model-for-every-api-change).
5. **End-to-End (E2E) Browser Testing (`npm run test:e2e`):**
   Executes Playwright tests against a local build to verify interactive workflows (contact forms, mailbox reservations, tracking lookups, live accessibility regions).
   - **Browser Installation:** Run `npx playwright install` to install required browser binaries (Chromium, Firefox, WebKit).
   - **Local Preview Server Requirements:** Playwright automatically launches the preview server (`npm run preview` serving on `http://localhost:4321`). Run `npm run build` prior to running E2E tests so the preview server has up-to-date static build artifacts in `dist/`.
   - **UI Mode Debugging:** Run `npx playwright test --ui` for interactive test debugging and DOM inspection, or `npx playwright test --debug` to step through tests line-by-line.
   - **CI Parity:** Run `npm run test:e2e:ci` to execute the test suite in CI mode matching `.github/workflows/ci.yml`.

## Local Git Hooks & Secret Scanning

This repository uses Husky to manage Git hooks that enforce quality checks and secret scanning automatically during developer workflows.

### Pre-Commit Hook (`.husky/pre-commit`)

On `git commit`, the pre-commit hook executes two checks:

1. **Gitleaks Secret Scanning:**
   - Scans staged files for hardcoded secrets using `gitleaks protect --staged --no-banner --redact`.
   - **Prerequisite:** `gitleaks` is a mandatory prerequisite for creating local Git commits. The pre-commit hook is fail-closed; if `gitleaks` is missing from `PATH`, the commit will fail with exit status 1.
   - **Local Setup:** Install `gitleaks` locally via Homebrew (`brew install gitleaks`) or download a prebuilt binary from [Gitleaks GitHub Releases](https://github.com/gitleaks/gitleaks).
   - **Bypass Flag:** In non-interactive or automated environments without `gitleaks`, set `SKIP_GITLEAKS=1` (e.g. `SKIP_GITLEAKS=1 git commit`) to bypass the local secret scanning check. Secret scanning remains strictly enforced in CI workflows.

2. **Lint-Staged Formatting & Validation:**
   Applies formatting and verification rules to staged files based on the configuration in `package.json`:
   - `*.{ts,tsx,js,jsx}`: Runs `eslint --fix` followed by `prettier --write`.
   - `content/articles/**/*.md`: Runs `tsx scripts/verify/verify.mjs article` followed by `prettier --write`.
   - `{docs,knowledge}/**/*.md`: Runs `tsx scripts/verify/verify.mjs doc` followed by `prettier --write`.
   - `*.{json,css,html}`: Runs `prettier --write`.

### Pre-Push Hook (`.husky/pre-push`)

On `git push`, the pre-push hook runs mandatory pre-flight checks before pushing commits:

1. **Loop Gate (`node scripts/loop-gate.mjs`):**
   Prevents pushing on PRs exceeding maximum review iterations (4+ pushes or 3+ review rounds). Repositories owners can override this using `LOOP_LEDGER_ALLOW="<reason>" git push ...`.
2. **Baseline Quality Verification:**
   Executes `npm run lint`, `npm run format:check`, and `npm run check`. Any check failure halts the push.
3. **Article Preflight Checks:**
   When changes in `content/articles/**/*.md` are detected, executes `npm run preflight:article` and verifies that the working tree remains clean before pushing.

## Accessibility Verification

To maintain WCAG 2.1 AA standards across all pages, contributors must verify accessibility locally when introducing or modifying UI components, layouts, pages, or styling.

### Prerequisites & Requirements

- **Build Dependency:** Local accessibility auditing analyzes static HTML output in `dist/`. You must run `npm run build` prior to running `npm run audit:a11y`.
- **Headless Chrome Requirement:** Running `scripts/audit-a11y.mjs` uses `@axe-core/cli` and requires Chrome installed on the system (managed via `browser-driver-manager`).

### Execution Modes & CLI Flags

- **`npm run audit:a11y`**: Runs sampled accessibility audits across representative route categories.
- **`npm run audit:a11y -- --mode=full`**: Runs full WCAG audits across all site routes.
- **`npm run audit:a11y -- --category=<category>`**: Audits routes within a specific category (e.g. `homepage`, `articles`, `service-pillars`, `service-details`, `guides`, `local-landing`, `utility-legal`, `interactive`).
- **`npm run audit:a11y -- --limit=<N>`**: Limits the maximum number of audited pages.

## Project Structure

```
astro/
├── src/
│   ├── components/          # .astro + React islands (Header, Footer, CTAs, SmartImage)
│   ├── config/              # Site configuration
│   │   ├── services/        # Service definitions (data-driven pages)
│   │   ├── faqs/            # FAQ data per category
│   │   ├── micro-problems/  # Micro-problem page configs
│   │   └── pageMeta.ts      # Page-level SEO metadata
│   ├── pages/               # File-based routes (.astro → URL)
│   ├── layouts/             # BaseLayout, ServiceLayout
│   ├── utils/               # Utility functions (schema, article loader, helpers) + vitest tests
│   ├── data/                # Static JSON data (site structure, links, sitemap)
│   └── styles/              # Global styles + design tokens
├── astro.config.mjs         # Astro config (publicDir: ../public, outDir: ../dist)
├── tailwind.config.mjs      # Tailwind config
└── tsconfig.json            # TypeScript config
content/articles/            # Article markdown (YAML frontmatter)
public/                      # Static assets (served at /)
scripts/                     # Article/sitemap/SEO audit tooling
netlify/functions/           # Serverless functions
tests/e2e/                   # Playwright end-to-end tests
```

## Design System

See [docs/DESIGN_PHASE1_SPEC.md](./docs/DESIGN_PHASE1_SPEC.md) for the design spec, rationale, and full token reference (Appendix A).

### Key Principles

- **Warm/gold aesthetic** — cream paper backgrounds, deep navy anchors, two-tone accents (gold on dark, terracotta on light)
- **Use design tokens** — always use `var(--color-*)` or Tailwind token classes, never hardcoded hex values
- **Use shadow tokens** — `shadow-sm`, `shadow-md`, `shadow-lg`, `shadow-xl` instead of arbitrary values
- **Use border-radius tokens** — `rounded-lg` (26px) for cards, `rounded-xl` (30px) for panels
- **Responsive first** — use `sm:`, `md:`, `lg:` breakpoints consistently
- **Accessibility** — all images must have alt text, interactive elements must have focus indicators

## Code Style & Linting Scope

- TypeScript strict mode is enabled.
- ESLint + Prettier enforce code style across frontend application code (run `npm run lint`).
- **ESLint Exclusion Scope:**
  ESLint excludes non-application and serverless directories (`scripts/`, `netlify/`, `knowledge/`, `archive/`, `coverage/`, `dist/`):
  - `netlify/`: Netlify serverless functions use an independent TypeScript configuration (`netlify/functions/tsconfig.json`) and backend runtime constraints. They are verified via `npm run typecheck` and `npm run audit:functions`.
  - `scripts/`: Node.js build, SEO, and audit scripts use the root TypeScript configuration (`tsconfig.json`). They are validated via `npm run typecheck` and dedicated verification tooling (`npm run check:docs`, `npm run seo:check-routes`, etc.) rather than browser/Astro React ESLint rules.
- Astro components are server-rendered by default; use islands only for interactive behavior.
- Always prefer Tailwind `hover:`/`focus:`/`enabled:` variants over inline `onMouseEnter`/`onMouseLeave`.

### Export Reachability Gate

CI enforces export reachability across `astro/src/` and `netlify/functions/lib/` using the TypeScript AST analyzer in `scripts/lib/export-reachability.ts` and the Vitest suite in `scripts/__tests__/production-import-graph.test.ts`:

- Every named value export and barrel re-export in reachable production modules must have at least one non-test production caller (including Astro frontmatter and inline `<script>` blocks). Imports from `*.test.*`, `*.spec.*`, or `__tests__/` files do not count as production callers.
- Keep internal helpers unexported unless they are consumed by another production module.
- Only add intentional unit-test isolation or state-inspection hooks (such as cache/state reset functions) to `EXPORT_REACHABILITY_ALLOWLIST` in `scripts/__tests__/production-import-graph.test.ts` using `<posixRelPath>#<symbolName>` format.
- Remove allowlist entries as soon as a symbol is deleted or gains a production caller; CI fails via `staleAllowlistEntries` if any allowlist entry becomes stale.

## Images

- Store images in the R2 bucket (`mailbox-plus-images`)
- Use `getServiceImageUrl()` from `astro/src/lib/media.ts` for image paths
- Article featured images should be ~400×225 WebP at 16:9 aspect ratio
- Use `<SmartImage>` component with `priority` on LCP/hero images, lazy otherwise
- `public/logo.svg` is the canonical logo master. Run `npm run images:convert` to regenerate its WebP (`public/logo.webp`) and AVIF (`public/logo.avif`) derivatives for structured data and fallback use.

### Real-Store Photo Processing

All real-store photos referenced in article bodies (`/articles/store-library/`) must be processed using `scripts/process_store_photos.py` (accessible via `npm run store-photos`) and registered in `content/store-photos.json`. Directly uploading unvetted images bypasses privacy checks and manifest registration, which triggers `image:body` pre-flight verification failures.

#### Workflow Commands

1. **`npm run store-photos -- scan`**
   Scans Immich over SSH for assets tagged `Mailbox Plus/Captioned` that fall within the store geofence.
2. **`npm run store-photos -- preview <assetId>`**
   Downloads the full-resolution original photo to `/tmp/immich_<assetId>` for mandatory visual PII verification. Inspect the image to ensure all readable labels, customer names, addresses, tracking numbers, and signatures are absent or fully redacted.
3. **`npm run store-photos -- publish <assetId> --alt "Description" --topics topic1,topic2 [--name custom-name] --pii-checked`**
   Converts the image (WebP 1600px q82, EXIF stripped), uploads it to R2 CDN (`/articles/store-library/{topic}/{name}` in WebP format), verifies HTTP 200 delivery, and appends a manifest entry to `content/store-photos.json`. The `--pii-checked` flag is mandatory as the operator's attestation that the full-resolution privacy check passed.

#### Manifest Synchronization & Non-SSH Contributors

- **Manifest Sync:** Whenever you publish a new store photo, commit the updated `content/store-photos.json` alongside your article changes.
- **Contributors without SSH access:** Running `scan` and `preview` requires SSH access to the Immich server. Contributors without SSH access cannot run Immich commands; they must choose an existing vetted image entry from `content/store-photos.json` or ask the repository owner to process and publish the needed photo.

## Adding a New Static Page

1. Register page metadata (`title`, `description`, optional `schema`, `geoMeta`) in `astro/src/config/pageMeta.ts` using the route path as key (e.g., `'/about-us'`).
2. Create the page component in `astro/src/pages/` wrapped with `<BaseLayout>`. Static pages must not pass inline `title` or `description` props directly to `<BaseLayout>`.
3. `<BaseLayout>` automatically inspects the route path (`Astro.url.pathname`) and supplies `title`, `description`, geo metadata (`geo.region`, `geo.placename`, `geo.position`, `ICBM`), and JSON-LD schema from `astro/src/config/pageMeta.ts`.
4. Run `npm run build` and `npm run seo:check-metadata` to verify that all registered static routes pass metadata registration and rendered HTML output assertions.

## Adding a New Service Page

1. Create or update a service configuration object under `astro/src/config/services/` and register it in `astro/src/config/services.ts` (`services`).
2. Dynamic routing is handled automatically by `astro/src/pages/[...slug].astro` via `resolveDynamicServicePaths()` in `astro/src/utils/slug-routing.ts` — do not create a separate `.astro` page unless a custom static layout is intentionally required.
3. Do **not** add manual service entries to `astro/src/config/pageMeta.ts`: service metadata (`title`, `description`, geo metadata, and schemas) is auto-generated from `services` in `astro/src/config/pageMeta.ts`, and `astro/src/layouts/ServiceLayout.astro` passes `service.pageTitle`, `service.metaDescription`, canonical URL, and structured schemas to `<BaseLayout>`.
4. **Static route overrides & collision protection:** If a service slug intentionally has a dedicated static page file in `astro/src/pages/`, register its normalized slug in `STATIC_SERVICE_SLUGS` in `astro/src/utils/slug-routing.ts`. Otherwise, `resolveDynamicServicePaths()` throws a slug collision error during build to prevent ambiguous routes.
5. Run `npm run build`, `npm run seo:check-routes`, and `npm run seo:check-metadata` to verify route generation and rendered metadata.

## Adding a New Article

1. Create a markdown file in `content/articles/` under its category subfolder with frontmatter
2. Frontmatter must include: `title`, `description`, `slug`, `pubDate`, `category`, `status`
3. Set `status: draft` for preview, `status: published` for live
4. Articles are auto-discovered by `astro/src/utils/articleLoader.ts`
5. Ensure prose uses plain, direct wording without Ogilvy abstraction jargon (see [docs/ARTICLE-WORKFLOW.md#ogilvy-abstraction-jargon-gate](./docs/ARTICLE-WORKFLOW.md#ogilvy-abstraction-jargon-gate))
6. Run `npm run verify` and `npm run audit:articles` to validate content, links, and frontmatter

## Serverless API Authorization Disclosures (AGENTS.md Rule 7)

As defined in [AGENTS.md Rule 7](AGENTS.md#7-state-the-auth-model-for-every-api-change), every pull request that adds or modifies a serverless function or API endpoint under `netlify/functions/` must explicitly document the endpoint's authorization model in the PR description. For existing endpoint paths, Zod schemas, middleware rules, and routing behavior, see [docs/API.md](./docs/API.md).

### PR Description Formatting & Rules

- **PR Template Section:** Use the `## Endpoint Authentication Models` section provided in [.github/pull_request_template.md](.github/pull_request_template.md).
- **Substantive Content Limit:** The `## Endpoint Authentication Models` section must contain at least **120 characters** of substantive explanation (heading + content). Hollow placeholders or bare statements such as "The endpoint exists and validates its input" do not meet the authorization standard and will cause CI pre-flight checks to fail.
- **Required Disclosure Details:** For each endpoint added or changed, specify:
  1. **Caller Eligibility:** Who is authorized to invoke the endpoint (e.g., public unauthenticated visitors, verified sessions, administrative callers).
  2. **Identity & Authorization Mechanism:** How caller identity or authorization is proven (e.g., reCAPTCHA v3 token verification, session cookies, signed request tokens, or public access).
  3. **Rate Limiting & Protection:** Rate limiting rules enforced (e.g., Netlify Blobs sliding window or in-memory fallback limits via [netlify/functions/lib/rate-limiter.ts](netlify/functions/lib/rate-limiter.ts)).

### Local Testing

Contributors can run local pre-flight checks before opening a PR:

```bash
npm run check:auth-model
```

This script validates the PR body against changed files under `netlify/functions/` to catch authorization disclosure gaps before CI runs.

## Commit Convention

- `feat:` — new feature
- `fix:` — bug fix
- `chore:` — maintenance, cleanup
- `docs:` — documentation changes
- `style:` — formatting, no logic changes
- `refactor:` — code restructuring
- `test:` — adding/updating tests
- `a11y:` — accessibility improvements
- `perf:` — performance improvements

## Branch Protection

- All changes must go through pull requests
- CI must pass (build, check, lint, test)
- Branch protection requires 1 approval
- Squash merge only (no merge commits)
- No direct commits to `main` — always use feature branches
- PR must be up-to-date with `main` before merging
