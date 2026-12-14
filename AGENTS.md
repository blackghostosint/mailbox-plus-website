# Agent Rules

Hard rules for AI coding agents (Jules, Codex, etc.) working in this repository. These are non-negotiable; violations block merge.

## 1. Trailing slashes are mandatory

Every internal link, canonical URL, and route reference uses a trailing slash:

- ✅ `/services/`, `/contact-us/`
- ❌ `/services`, `/contact-us`

Netlify redirect/canonical rules depend on this, and dropping slashes creates duplicate URLs that hurt SEO. CI enforces it via `npm run seo:check-href-slash` — do not weaken that script to make a PR pass.

## 2. Strict owner-only supply-chain and protected files

CI hard-blocks non-owner pull requests that modify protected supply-chain files via `scripts/verify/check-supply-chain-actor.mjs`:

- **Strict owner-only (`STRICT_OWNER_ONLY`)**: `package.json`, `package-lock.json`, `astro/package.json`, `astro/package-lock.json`, and `netlify.toml`. **Every** non-owner author — including authorized bots — is blocked with no disclosure or sign-off exception. If a task requires changing dependencies or `netlify.toml`, stop and escalate to the repo owner instead of opening a failing PR.
- **Protected paths (`PROTECTED`)**: `.github/workflows/`, `scripts/verify/`, `.gitleaks.toml` (and any other `.gitleaks`-prefixed config files), plus the strict owner-only files above. External agents are blocked from modifying these paths; only the repo owner (or an authorized bot where permitted — note `.gitleaks.toml` may not broaden allowlists or wildcards, and other `.gitleaks`-prefixed files are strictly owner-only) may edit them.

## 3. Never invent business facts

Prices, service claims, guarantees, SLAs, response times, contact emails, phone numbers, and legal statements must come from the owner or existing site copy. If the task requires a fact that isn't in the repo, ask — do not guess. Public promises (e.g., "we respond within X days") require explicit owner approval.

## 4. Secret hygiene

Server-side secrets (Netlify functions) must never use `VITE_`-prefixed env var names — Vite inlines those into client bundles. Client-exposed values use `VITE_`; everything else does not. See `docs/ENVIRONMENT.md`.

Local secret scanning with `gitleaks` is enforced via a fail-closed pre-commit hook (`.husky/pre-commit`). Developers and AI agents must have `gitleaks` installed on `PATH` for Git commits to pass locally. If `gitleaks` is missing in non-interactive/automated environments, set `SKIP_GITLEAKS=1` (e.g. `SKIP_GITLEAKS=1 git commit`) to bypass the local pre-commit check while preserving CI secret scanning enforcement.

## 5. CI green before requesting review

All active CI workflow checks — `build-and-test`, `e2e` (`chromium` and `firefox`), `secret-scanning`, `codeql-analysis`, `lighthouse`, and `accessibility-audit` (plus any workflow added to the repo) — must pass before you request review (note `accessibility-audit` runs on `main` pushes and weekly schedules alongside the sampled `npm run audit:a11y` gate inside `build-and-test`). If a check fails, fix the root cause — do not skip, weaken, or delete the check.

## 6. Scope discipline

Fix what the task asks for. If you find an unrelated problem, open a separate issue or PR body note instead of expanding the diff. Large unrequested refactors will be rejected.

## Design system

The visual system is token-driven — see `docs/DESIGN_PHASE1_SPEC.md` (Appendix A holds the token tables). Do not change color tokens or typography without owner approval; brand colors are a business decision.

## Articles

**Content/articles are owner-side. External agents (Jules, third-party bots) must not create, edit, or fix article PRs** — PRs authored by external agents that touch `content/articles/` are rejected on sight and the underlying task considered misrouted. Article writing, fixing, and verification are handled in-house by the owner-side agent (Hermes) + owner, who are the ONLY agents authorized for `content/articles/` and `.factchecks/`.

Writing or editing anything in `content/articles/`? Follow `docs/ARTICLE-WORKFLOW.md` — style standard, structure, and the hard gates (fact-check receipt in `.factchecks/`, calibrated 5-dimension copy review recorded in the PR body as "Copy review score: NN out of 100 PASS" (or NN/100 in PR prose) enforced locally by `scripts/verify/check-article-paperwork.mjs` at sanity floor ≥50 and against the active judge's calibrated `hard_floor` by the pipeline/watcher, plus strict verification). All apply before you open the PR. Repeated article-PR failures are tracked in `docs/ARTICLE-ERROR-LOG.md` and become mechanical preflight checks — run `npm run preflight:article` before opening any article PR.

## 7. State the auth model for every API change

Every PR that adds or modifies a Netlify function (or any API endpoint) must state the endpoint's auth model in the PR body: who is allowed to call it and how identity is proven (token, session, signed request, etc.). "The endpoint exists and validates its input" is not an auth model. A PR that adds or modifies an endpoint without this section is rejected on sight. Existence checks, field whitelists, and ID-format constraints do not count as authorization.

## 8. Netlify functions are TypeScript only

Every file in `netlify/functions/` must use the `.ts` extension. Plain `.js` functions are not bundled by Netlify's build — their relative imports (e.g. `netlify/functions/lib/recaptcha.ts`) fail at runtime with `Runtime.ImportModuleError`, returning 502 to users while CI stays green (CI does not exercise deployed function bundles). This broke the contact form in production on 2026-09-16; do not reintroduce it. When creating a function, write it as `.ts` from the start — never `.js`.

## 9. Bots: rebase and check merge state before opening a PR

Before opening any PR, agents must:

1. Fetch and rebase onto the current `main` — never open a PR from a stale branch. If your task touches files another merged PR deleted (e.g. a function removed while you worked), re-run against current main and adjust before opening.
2. Confirm the branch is not editing files that no longer exist on `main`.
3. Supply-chain and scope: do not modify strict owner-only dependency/config files (rule 2) and keep the diff scoped to the task (rule 6) — no broad refactors bundled in.
4. One concern per PR: split validation / codegen / type-sharing / docs work into separate PRs.

PRs opened from stale branches or bundling unrequested refactors will be rejected on sight.

## 10. Label mutations use the REST API

`gh pr edit --add-label` / `--remove-label` is broken repo-wide (GitHub's GraphQL `projectCards` deprecation errors before the label operation runs). Never use it. Set or clear labels with the REST issues API:

```
gh api -X POST   repos/$REPO/issues/<n>/labels  -f 'labels[]=status: green'
gh api -X DELETE repos/$REPO/issues/<n>/labels/status%3A%20red
```

Status labels (`status: green` / `status: wait-ci` / `status: red` / `status: hold`) are maintained automatically by the owner-side watcher every 15 minutes — if a label looks stale, it will correct itself within one cycle. Do not fight the automation.

## 11. Local accessibility verification for UI pull requests

Any pull request that modifies UI components (`astro/src/components/`), layouts (`astro/src/layouts/`), pages (`astro/src/pages/`), or styling must undergo local accessibility verification before requesting code review. Agents must:

1. Build the static site to populate `dist/`: `npm run build`
2. Execute the local axe-core accessibility audit: `npm run audit:a11y` (or `npm run audit:a11y -- --mode=full` for site-wide layout changes)
3. Resolve all WCAG 2.1 AA violations before opening or updating a pull request.

## 12. Export reachability and allowlist hygiene

CI runs a TypeScript AST export reachability gate (`scripts/lib/export-reachability.ts`, enforced by `scripts/__tests__/production-import-graph.test.ts`) across reachable production modules in `astro/src/` and `netlify/functions/lib/`:

- Keep helper functions and constants unexported unless they are imported by non-test production code. Test-only imports do not count as production callers.
- If a test-only isolation or reset hook must be exported, register it in `EXPORT_REACHABILITY_ALLOWLIST` in `scripts/__tests__/production-import-graph.test.ts` (`<posixRelPath>#<symbolName>`).
- Never leave stale entries in `EXPORT_REACHABILITY_ALLOWLIST` — CI fails via `staleAllowlistEntries` if an allowlisted symbol is removed or gains a production caller.
