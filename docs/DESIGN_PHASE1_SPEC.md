# Mailbox Plus Website Redesign — Phase 1 Spec (Homepage Slice + Global Foundation)

> **For Hermes:** Tasks 0–6 are implemented and merged on `main` (PRs #975, #977, #978, #979, #984, #985, #986); Task 7 (final audit + docs) remains. Execute remaining work via subagent-driven-development one task at a time, PSI-gated.

**Goal:** Step the site from "fine, not memorable" to a modern, interactive, professional experience — homepage as the proof slice — without breaking the SEO machine (PSI mobile ≥90, LCP, CLS, crawlability).

**Status:** ACTIVE — approved by Frank 2026-11-10. Single source of truth for design. Supersedes and replaces the June 2026 design vision / design system docs, removed in Task 0.

**Date:** 2026-11-10

---

## 1. Non-Negotiable Constraints

1. **PSI gate:** Lighthouse CI must pass on every PR. Mobile PSI ≥ 90 (currently 98 — a drop below 90 fails; 90–97 requires a comment justifying it). LCP ≤ 2.5s, CLS ≤ 0.05, TBT ≤ 200ms on the redesigned pages.
2. **Static content first:** All copy, headings, links, and structure are server-rendered in the Astro markup. If the motion layer disappears, the page is still complete, indexable, and fast. Animations start from a _visible_ state in markup; JS applies the hidden initial state before first paint.
3. **Animate only `transform` and `opacity`.** Never top/width/height/margin. Lint-enforced where practical.
4. **`prefers-reduced-motion` kill switch** on every animation, verified per PR.
5. **Motion JS budget:** ≤ 75KB gzipped total for the animation layer (GSAP + ScrollTrigger only). No Three.js in Phase 1.
6. **SEO invariants:** URLs, slugs, canonicals, trailing slashes, meta, schema, internal links, and content text do not change in Phase 1. This is a presentation-layer rewrite. Verified by diffing rendered HTML text content pre/post.
7. **Fact rules:** No new claims, stats, or copy invented. Existing copy may be reordered/re-weighted, not rewritten (fact-check gate applies to any wording change).

## 2. Scope

### Tier 1 (this phase)

- Global foundation: tokens, typography, header, footer, shared component micro-interactions
- Homepage full rebuild (bespoke hero + scroll choreography)
- View Transitions (site-wide, router-level)

### Explicitly out of scope (Phase 2+)

- Service/carrier landing page bespoke redesigns (next ~8 pages)
- Article/support page template upgrades beyond inherited foundation
- Three.js/WebGL accent (revisit after Phase 1 PSI data)
- Any URL/content/schema changes

## 3. Design Direction

Grounded in Frank's standing brand rules: navy-gradient heroes (no hero photos of buildings, no yellow in hero), gold `#F4C542` used sparingly and only on interactive states, light `#f7d46a` accent, two-tone CTAs, bold/sassy local voice.

### 3.1 The hero rebuild (the 80/20)

Current problems: flat centered navy void, generic H1, buried hook, CTA clipped at fold, no trust signals.

- **Layout:** asymmetric two-column. Left: eyebrow (`CONCORD TOWNSHIP, OH — PACK & SHIP HUB`), H1 = **"Four carriers. One counter. No runaround."**, supporting line = current "Shipping shouldn't cost you an hour…" copy, dual CTAs (primary: "Drop Off a Return" / secondary: "Rent a Mailbox"), review badge (★ Google rating — pull real number, don't invent), carrier logos strip (UPS/FedEx/USPS/DHL monochrome).
- **Right:** interactive visual — a **new SVG "counter scene"** built from scratch during Task 5 (inline markup, ~5–15KB, packages/label/scanner-beam motifs, brand-voice details, Al Packa cameo optional). GSAP choreography; static fallback with JS off; `aria-hidden`; never the LCP element. **Fallback rule:** if the scene threatens the PSI gate or motion budget during Task 5, ship the no-visual asymmetric hero (typography + badge + carrier logos) instead and revisit the scene in Phase 2. Photography is NOT an option for the hero (brand rule: navy-gradient heroes, no images).
- **Review badge:** reuse the existing live-updated review section (`astro/src/components/ReviewSection.astro`) backed by `astro/src/data/reviews.json` — render the badge in the hero using that same source. No new review component; single source of truth stays as-is.
- **Navy gradient stays**, with subtle depth (animated gradient shift, grain texture) instead of flat fill.
- **CTA fully above the fold at 1440×900 and 390×844.**

### 3.2 Motion language (site-wide)

- **Micro:** button press/expand states, card lifts, underline sweeps on nav/footer links, staggered fades on grids. CSS-first; GSAP only where timing chains need it.
- **Scroll:** IntersectionObserver-driven reveals (`once: true`), translate+fade, ~24px travel, 500–700ms, custom ease curve defined as a token (`--ease-out-quart` family).
- **Page transitions:** Astro `<ClientRouter />` View Transitions — morph on header, fade/slide on content. No scroll-jacking anywhere.
- **Hero sequence:** staggered entrance on load (eyebrow → H1 → sub → CTAs → visual), ≤ 1.2s total, never gating LCP.
- **Homepage scroll narrative:** 3–4 sections with pinned/parallax-lite choreography max — trust section, services trio, locations/hours. Pinned sections limited to one.

### 3.3 Typography

- Display: one personality face for headlines (candidates: Fraunces, Cabinet Grotesk, Bricolage Grotesque — decide in build with rendered samples; variable font, `font-display: swap`, subset to used weights).
- Body: keep DM Sans (already loaded) for body/UI.
- Type scale: fluid `clamp()` based, defined as tokens.

### 3.4 Palette fixes

- Fix rust-on-navy contrast failure (WCAG AA minimum on all text).
- Remove the yellow "Amazon Returns" nav link from header navigation (unlinked in PR #987; `/amazon-counter/` page retained).
- Gold `#F4C542` reserved for CTA hover/focus and primary button only.

## 4. Implementation Tasks (sequential, PSI-gated)

> Each task = one branch + one PR + one review. PSI/Playwright/Vitest gates run in CI before merge.

### Worker runtime discipline (added after the Task 3 timeout postmortem)

These rules exist to keep worker sessions short and cheap. They apply to every task:

1. **Do not poll CI.** Push the branch, run local gates, request review, and end the session. The orchestrator monitors CI between runs and comments findings on the card. Waiting on CI inside a worker session burns model spend at full rate for wall-clock waiting.
2. **CI failure triage — read logs, don't guess:** if CI fails, fetch the failed job log once (`gh run view --log-failed`). Classify: (a) infra flake (DNS resolution, apt fetch, runner OOM, no test output) → do NOT change code; note it on the card and end the session; the orchestrator re-runs. (b) real test failure (✘ markers with assertions) → fix code and push. One log-fetch per failure, no iterative log-spelunking.
3. **Session budget assumption: 2h hard cap.** Structure work so the PR is pushable before the cap: local gates first, CI-dependent steps last. If the cap hits mid-task, the next run re-derives context at full cost — treat the cap as a wall, not a target.
4. **Merge authorization:** workers never merge. Branch protection on `main` requires 1 approving review. When all gates are green, request review and end.

### Task 0 — Remove superseded design docs ✅ **COMPLETED 2026-11-11 (PR #975, squash-merged at `adc05beb`)**

- Deleted: docs/DESIGN_VISION.md, docs/DESIGN_SYSTEM.md, docs/sales-page-sb7-rewrite.md, research/COMPETITOR_ANALYSIS_MAILBOX_PLUS.md. Kept: decisions/ legacy-migration learnings doc.
- Spec promoted to `docs/DESIGN_PHASE1_SPEC.md` as the new design source of truth (old token tables preserved in Appendix A).
- References updated in `AGENTS.md`, README, CONTRIBUTING, and `scripts/check-design-tokens.ts` (repointed to this spec).
- Verified: CI full matrix green on head commit (build-and-test ×2, Playwright E2E ×3, Lighthouse ×2, CodeQL ×2, Gitleaks); token-sync and verify-docs gates pass locally.
- Note: the token CI gate parses this spec's Appendix A — keep Appendix A token tables in sync with `astro/src/styles/global.css`.

### Task 1 — Design tokens + fonts ✅ **COMPLETED 2026-11-11 (PR #977, squash-merged at `970a4543`)**

- Files: `astro/src/styles/global.css` (existing token file), font loading in the global head.
- Add: ease curve tokens, fluid type scale, contrast-corrected palette values, motion duration tokens.
- Verify: `npm run build` passes; fonts subset; no FOUC (`font-display: swap` + size-adjust fallbacks); tokens-only diff, no visual change yet.

### Task 2 — Header/nav/footer foundation ✅ **COMPLETED 2026-11-11 (PR #978, squash-merged at `fd29a68c`)**

- Files: `astro/src/components/` header/footer components (locate exact names during build), utility bar.
- Changes: nav regroup (Track Package → header quick-action; Pickup Hours → utility bar; Amazon Returns unlinked from header nav in PR #987 while retaining `/amazon-counter/`), Get Directions button, gold reserved for interactive states.
- Verify: all 72 pages render with new chrome; Playwright nav tests pass; mobile menu works; PSI unchanged.

### Task 3 — Shared component micro-interactions ✅ **COMPLETED 2026-11-11 (PR #979, squash-merged at `cbeeaac4`)**

- Buttons, cards, links: CSS-only states per §3.2. One small shared JS module for scroll reveals (planned: astro/src/scripts/motion.ts), lazy-loaded, ~3KB.
- Verify: `prefers-reduced-motion` disables all; zero-CLS (Playwright CLS assertion); motion budget check.

### Task 4 — View Transitions ✅ **COMPLETED 2026-11-11 (PR #984, squash-merged at `c3f357d3`)**

- Add Astro `<ClientRouter />`; define transition presets; verify form pages and the track-package flow don't break.
- Verify: Playwright E2E suite green; nav still fires GA4 pageviews (critical — confirm events on SPA-style navigation or re-enable reporting on `astro:page-load`).

### Task 5 — Homepage hero rebuild ✅ **COMPLETED 2026-11-11 (PR #985, squash-merged at `4a0e1b0c`)**

- Files: homepage `.astro` + new hero component + static SVG scene.
- LCP element: static, no JS gate, no entrance animation on the LCP node itself.
- Verify: PSI mobile ≥90 on homepage; hero visible without JS; contrast audit passes; CTA at fold on both breakpoints.

### Task 6 — Homepage scroll narrative ✅ **COMPLETED 2026-11-12 (PR #986, squash-merged at `4b6805f8`)**

- 3–4 sections per §3.2; one pinned section max; all reveals `once: true`.
- Verify: PSI mobile ≥90; CLS ≤ 0.05; reduced-motion = fully static readable page; HTML text-content diff shows zero content change.

### Task 7 — Final audit + docs

- Full Lighthouse run on 10 representative pages; aXe accessibility pass; motion budget report; update README/AGENTS.md pointers to the new spec.

## 5. Validation Summary

| Check             | Tool                                         | Gate                   |
| ----------------- | -------------------------------------------- | ---------------------- |
| Mobile PSI        | Lighthouse CI                                | ≥90, fail <90          |
| CLS / LCP / TBT   | Lighthouse CI                                | ≤0.05 / ≤2.5s / ≤200ms |
| Content unchanged | rendered-text diff script                    | zero text deltas       |
| SEO invariants    | existing scripts + redirect/canonical checks | pass                   |
| Reduced motion    | Playwright emulation                         | animations disabled    |
| No-JS usability   | JS disabled snapshot                         | full content visible   |
| Accessibility     | aXe / Playwright                             | no new violations      |

## 6. Risks & Tradeoffs

- **GA4/Meta Pixel vs View Transitions:** SPA-style navigation can silently drop analytics events. Mitigation: re-bind on `astro:page-load`, verify with tag debugger before merge. This is the #1 silent-failure risk in the phase.
- **Font swap can shift PSI:** mitigated with subsetting + fallback metrics tuning; if PSI regresses, ship system-font stack and revisit.
- **PSI 98 → 90 headroom:** we're spending 8 points of margin. Homepage-only bespoke keeps the blast radius contained; article pages inherit almost nothing heavy.
- **Doc removal:** deleting the old design docs is irreversible via git history only; that's acceptable — they're superseded, and the June 2026 vision doc never shipped.

## 7. Open Questions for Frank

1. ~~Real Google review count/rating to display~~ — **Resolved:** the site already has a live-updated review badge (`astro/src/components/ReviewSection.astro` + `astro/src/data/reviews.json`); the hero reuses that same source, no new data.
2. ~~Hero visual~~ — **Resolved:** build the new SVG counter scene in Task 5, with the no-visual asymmetric hero as the documented fallback if PSI/budget fights it (see §3.1).
3. ~~Display font~~ — **Resolved:** Familjen Grotesk (google/fonts, SIL OFL 1.1, variable) for display/headlines; DM Sans stays for body/UI. Sub-set to used weights, `font-display: swap` + tuned fallbacks. (Switched by Frank during Task 1 from the originally chosen Fontshare face, whose ITF Free Font License forbids distribution via a public repository.)
4. ~~Doc-removal list~~ — **Confirmed by Frank:** delete the four superseded design/sales/competitor docs listed in Task 0; keep the decisions/ legacy-migration learnings doc. This spec (promoted into docs/ at Task 0) becomes the single design source of truth.

## 8. Cost/Time Estimate (from prior conversation)

- ~$300–500 Nous subscription burn total for the full phased redesign; Phase 1 alone ≈ $100–150.
- Phase 1: 1–2 weeks of agent sessions + Frank review time on 2–3 PR checkpoints.
- Flip condition: if Task 5 (hero) takes more than ~1 week of sessions, the "awwwards" ambition on remaining pages comes down a tier.

---

## Appendix A — Design Token Reference (verbatim, extracted from the superseded design-system doc removed in Task 0)

> This appendix is parsed by `scripts/check-design-tokens.ts` (CI gate). Token tables here must stay in sync with `astro/src/styles/global.css`. Do not edit tokens without owner approval — brand colors are a business decision.

# Mailbox Plus Design System — Warm/Gold Aesthetic

**Date:** June 24, 2026
**Status:** Current — supersedes all previous design system documents

## Overview

The Mailbox Plus brand is defined by a **warm, premium, boutique feel** — cream paper backgrounds, deep navy anchors, and a two-tone accent system that pairs gold against dark sections with deep terracotta against light sections. The aesthetic is approachable but elevated: think independent bookstore, boutique hotel, or a well-appointed local shop — not corporate, not cold, not brassy.

**Design philosophy:** Warmth is the carrier. The cream backgrounds do most of the work. Accents are deliberate and restrained.

---

## Color System

### Primary Brand — Deep Navy (Anchors)

Dark, grounded, trustworthy. Used for navigation, section headers, and as the canvas for gold CTAs.

| Token                    | Value     | Usage                                              |
| ------------------------ | --------- | -------------------------------------------------- |
| `--color-primary-light`  | `#3871a8` | Lighter primary accent, subtle hover borders       |
| `--color-primary`        | `#285a8e` | Nav background, brand anchor, dark section headers |
| `--color-primary-dark`   | `#1f3f63` | Hover/active states on dark elements               |
| `--color-primary-deeper` | `#1a3554` | Gradient middle stop                               |
| `--color-primary-deep`   | `#162c45` | Gradient end stop, deepest navy                    |

### Two-Tone Accent System

The key design decision: **one accent does not fit all backgrounds.** Gold pops on navy but is invisible on cream. Terracotta reads clearly on cream but fades on navy. Rather than compromise on a single color, the system uses two purpose-built accents.

**Gold** — for dark navy backgrounds (heroes, CTA bands, dark sections)

| Token                       | Value                            | WCAG on deep navy     | Usage                                                             |
| --------------------------- | -------------------------------- | --------------------- | ----------------------------------------------------------------- |
| `--color-accent-gold`       | `#f7c82a`                        | 8.95:1 ✅ AA          | Filled CTAs on dark, gold badges, decorative accents against navy |
| `--color-accent-gold-light` | `#f7d46a`                        | —                     | Hover glow, lighter gold highlights on dark                       |
| `--color-accent-gold-dark`  | `#d4a820`                        | —                     | Dark gold gradient stop                                           |
| `--color-accent-gold-text`  | `#8a6d1a`                        | 4.90:1 on white ✅ AA | Gold-family text on white/cream (only gold safe as text on light) |
| `--color-accent`            | `var(--color-accent-gold)`       | —                     | Accent alias pointing to gold                                     |
| `--color-accent-light`      | `var(--color-accent-gold-light)` | —                     | Light accent alias pointing to light gold                         |

> **In practical terms:** The gold is your "hero action" button. It lives on navy backgrounds — hero sections, "Get Started" bands, pricing tiers. It should never appear as text on a cream or white background (1.36:1 — invisible).

**Deep Terracotta** — for warm paper/cream backgrounds (content areas, service cards, light sections)

| Token                       | Value     | WCAG on warm paper | Usage                                                           |
| --------------------------- | --------- | ------------------ | --------------------------------------------------------------- |
| `--color-accent-warm`       | `#984b2e` | 4.76:1 ✅ AA       | Filled CTAs on light, links, active states, warm accent borders |
| `--color-accent-warm-light` | `#b8734d` | 3.25:1 AA (lg)     | Hover states, softer accent on light                            |
| `--color-accent-warm-dark`  | `#8b4a30` | —                  | Dark terracotta gradient stop                                   |

**Contrast-corrected accents** (added in Phase 1 Task 1, spec §3.4 — additive; no existing token value changed). The terracotta family fails on navy (`#984b2e` = 1.15:1 on `--color-primary`, 2.28:1 on `--color-primary-deep`) and `--color-accent-gold-text` drops below AA on the warm-paper tints (3.74:1 on `--color-bg-warm-tint`). These tokens are the AA-safe replacements for those pairings; callers migrate in later tasks.

| Token                               | Value     | WCAG                                                             | Usage                                                     |
| ----------------------------------- | --------- | ---------------------------------------------------------------- | --------------------------------------------------------- |
| `--color-accent-warm-on-dark`       | `#f2cbb2` | 4.74:1 on `--color-primary`, 9.43:1 on `--color-primary-deep`    | Terracotta-family text/links on navy (fixes rust-on-navy) |
| `--color-accent-gold-text-on-paper` | `#735a13` | 5.63:1 on `--color-bg-primary`, 5.00:1 on `--color-bg-warm-tint` | Gold-family text on any warm-paper background             |

### Brand & Carrier Colors

| Token                                   | Value                                             | Usage                                   |
| --------------------------------------- | ------------------------------------------------- | --------------------------------------- |
| `--color-brand-facebook-rgb`            | `11 95 204`                                       | Facebook social brand color (RGB tuple) |
| `--color-brand-facebook`                | `rgb(var(--color-brand-facebook-rgb))`            | Facebook social brand button background |
| `--color-brand-linkedin-rgb`            | `10 102 194`                                      | LinkedIn social brand color (RGB tuple) |
| `--color-brand-linkedin`                | `rgb(var(--color-brand-linkedin-rgb))`            | LinkedIn social brand button background |
| `--color-brand-nextdoor-rgb`            | `21 115 71`                                       | Nextdoor social brand color (RGB tuple) |
| `--color-brand-nextdoor`                | `rgb(var(--color-brand-nextdoor-rgb))`            | Nextdoor social brand button background |
| `--color-carrier-fedex-rgb`             | `77 20 140`                                       | FedEx carrier brand color (RGB tuple)   |
| `--color-carrier-fedex`                 | `rgb(var(--color-carrier-fedex-rgb))`             | FedEx carrier brand color               |
| `--color-carrier-happyreturns-rgb`      | `0 163 224`                                       | Happy Returns carrier brand color (RGB) |
| `--color-carrier-happyreturns`          | `rgb(var(--color-carrier-happyreturns-rgb))`      | Happy Returns carrier brand color       |
| `--color-carrier-happyreturns-dark-rgb` | `0 100 140`                                       | Happy Returns dark carrier color (RGB)  |
| `--color-carrier-happyreturns-dark`     | `rgb(var(--color-carrier-happyreturns-dark-rgb))` | Happy Returns dark carrier text color   |
| `--color-carrier-ups-rgb`               | `255 181 0`                                       | UPS carrier brand color (RGB tuple)     |
| `--color-carrier-ups`                   | `rgb(var(--color-carrier-ups-rgb))`               | UPS carrier brand color                 |
| `--color-carrier-ups-dark-rgb`          | `122 86 0`                                        | UPS dark carrier color (RGB tuple)      |
| `--color-carrier-ups-dark`              | `rgb(var(--color-carrier-ups-dark-rgb))`          | UPS dark carrier text color             |
| `--color-carrier-dhl-rgb`               | `0 51 153`                                        | DHL carrier brand color (RGB tuple)     |
| `--color-carrier-dhl`                   | `rgb(var(--color-carrier-dhl-rgb))`               | DHL carrier brand color                 |

> **In practical terms:** The terracotta is your everyday action color. It lives on the cream backgrounds — "Learn More" on a service card, "Drop Off a Return" button, "See All Services" links. It reads as warm, premium, and intentional.

### Backgrounds — Warm Paper

The foundation of the look. These substitute for the corporate whites and grays.

| Token                  | Value     | Usage                                |
| ---------------------- | --------- | ------------------------------------ |
| `--color-bg-primary`   | `#f2ede4` | Main page background                 |
| `--color-bg-secondary` | `#ebe4d8` | Card backgrounds, section alternates |
| `--color-bg-warm-tint` | `#e6e0d6` | Tinted sections, slight depth        |

**Removed tokens** (no longer used):

- `--color-bg-blue-tint` — replaced by warm tints
- `--color-bg-cyan-tint` — replaced by warm tints

### Text — Charcoal Navy + Warm Slate

All text colors retain WCAG AA against all background variants.

| Token                    | Value     | Usage                       | Contrast on warm paper |
| ------------------------ | --------- | --------------------------- | ---------------------- |
| `--color-text-primary`   | `#1f2933` | Headings, body text         | 14.2:1 ✅              |
| `--color-text-secondary` | `#4a5568` | Subheadings, secondary text | 7.1:1 ✅               |
| `--color-text-muted`     | `#545e6f` | Muted labels, captions      | 5.6:1 ✅               |

### Surface / Borders — Gentle Warm Gray

| Token                   | Value     | Usage                                                        |
| ----------------------- | --------- | ------------------------------------------------------------ |
| `--color-border`        | `#e6e0d6` | Default borders, dividers, section separators                |
| `--color-border-strong` | `#d4c9b8` | Emphasized borders, input fields, focus rings, card outlines |

**Removed tokens:**

- `--color-border-blue` — replaced by warm border variants

### Overlay & Base Tokens

| Token                  | Value     | Usage                     |
| ---------------------- | --------- | ------------------------- |
| `--color-overlay`      | `#1f2933` | Dark overlay base         |
| `--color-overlay-blue` | `#285a8e` | Primary navy overlay base |
| `--color-shadow`       | `#1f2933` | Base shadow color         |

### Gradient Stops — Deep Navy (Heroes, CTA Bands) & Social

| Token                        | Value                                                    | Usage                             |
| ---------------------------- | -------------------------------------------------------- | --------------------------------- |
| `--color-gradient-start`     | `#285a8e`                                                | Hero and CTA gradient start stop  |
| `--color-gradient-mid`       | `#1f3f63`                                                | Hero and CTA gradient middle stop |
| `--color-gradient-end`       | `#162c45`                                                | Hero and CTA gradient end stop    |
| `--color-gradient-instagram` | `linear-gradient(135deg, #833ab4, #fd1d1d 50%, #fcaf45)` | Instagram brand gradient          |

Standard gradient: `bg-gradient-to-br from-[var(--color-gradient-start)] via-[var(--color-gradient-mid)] to-[var(--color-gradient-end)]`

---

## Shadows & Depth

| Token         | Value                                | Usage                       |
| ------------- | ------------------------------------ | --------------------------- |
| `--shadow-sm` | `0 10px 30px rgba(31, 41, 51, 0.04)` | Subtle card elevation       |
| `--shadow-md` | `0 10px 30px rgba(31, 41, 51, 0.08)` | Interactive elements, hover |
| `--shadow-lg` | `0 18px 45px rgba(31, 41, 51, 0.1)`  | Panels, modals              |
| `--shadow-xl` | `0 26px 65px rgba(31, 41, 51, 0.25)` | CTA sections, hero overlays |

Shadows use dark charcoal (`#1f2933`) at low opacity — warm and soft, not harsh black.

## Surface Tints

Used for glass/overlay effects with `backdrop-blur`.

| Token              | Value                      | Usage                |
| ------------------ | -------------------------- | -------------------- |
| `--surface-subtle` | `rgba(255, 255, 255, 0.5)` | Light glass overlay  |
| `--surface-medium` | `rgba(255, 255, 255, 0.6)` | Medium glass overlay |
| `--surface-strong` | `rgba(255, 255, 255, 0.7)` | Strong glass cards   |
| `--surface-heavy`  | `rgba(255, 255, 255, 0.8)` | Heavy glass panels   |

## Border Radius Scale

| Token           | Value    | Usage                             |
| --------------- | -------- | --------------------------------- |
| `--radius-sm`   | `12px`   | Small elements, tags, badges      |
| `--radius-md`   | `20px`   | Inputs, small cards               |
| `--radius-lg`   | `26px`   | Standard cards (most common)      |
| `--radius-xl`   | `30px`   | Large panels, CTA sections        |
| `--radius-2xl`  | `40px`   | Section wrappers, hero containers |
| `--radius-full` | `9999px` | Pills, circular elements          |

## Typography

### Font Stack

| Role     | Font                      | Fallback                             | Weight Scale         |
| -------- | ------------------------- | ------------------------------------ | -------------------- |
| Body     | **DM Sans**               | system-ui, -apple-system, sans-serif | 400, 500, 600, 700   |
| Headings | **DM Sans** (same family) | system-ui, -apple-system, sans-serif | 600, 700 (font-bold) |

**Rationale:** DM Sans gives a warm, clean, slightly rounded feel that pairs naturally with the cream backgrounds and gold accents. It has excellent readability at small sizes and a premium feel at display sizes. Using a single family (DM Sans for both body and headings) simplifies the typographic system and reduces HTTP requests.

**Previous fonts replaced:**

- Poppins (headings) → DM Sans
- Open Sans (body) → DM Sans

**Phase 1 update (Task 1):** Familjen Grotesk ([google/fonts](https://github.com/google/fonts/tree/main/ofl/familjengrotesk), SIL Open Font License 1.1, no Reserved Font Name) is loaded as the display/headline face per §7 Q3; DM Sans stays for body/UI. Task 1 only registers the `@font-face` and tokens — no element uses the display face yet, so browsers do not download it and rendering is unchanged. Self-hosted at `public/fonts/familjen-grotesk-variable.woff2` (16.5KB), built from upstream `FamiljenGrotesk[wght].ttf` (google/fonts commit `a60a77e1`): the `wght` axis (upstream 400–700) is subset to the headline range 600–700 and the glyph set to Latin (Google Fonts `latin` range + U+2190–2193 arrows) with `pyftsubset`. The OFL text ships alongside it as `public/fonts/LICENSE.txt`. No preload until a task puts it above the fold.

| Token            | Value                                                                    | Usage                                  |
| ---------------- | ------------------------------------------------------------------------ | -------------------------------------- |
| `--font-body`    | `'DM Sans', 'DM Sans Fallback', system-ui, -apple-system, sans-serif`    | Body/UI text (matches Tailwind sans)   |
| `--font-display` | `'Familjen Grotesk', 'Familjen Grotesk Fallback', system-ui, sans-serif` | Display/headlines (applied in Task 2+) |

### Size Scale (Tailwind defaults, no custom overrides)

```
text-xs → text-sm → text-base → text-lg → text-xl → text-2xl → text-3xl → text-4xl → text-5xl
```

### Fluid Type Scale (Phase 1 Task 1)

`clamp()` steps interpolating linearly from a 360px to a 1440px viewport. Step 0 floor is 20px (audience 40+ minimum body size). Not yet applied to any element — Tailwind `text-*` utilities remain the active scale until later tasks migrate headings.

| Token           | Value                                            | Range (360→1440px) | Usage                      |
| --------------- | ------------------------------------------------ | ------------------ | -------------------------- |
| `--text-step-0` | `clamp(1.25rem, 1.2083rem + 0.1852vw, 1.375rem)` | 20 → 22px          | Body copy, lead paragraphs |
| `--text-step-1` | `clamp(1.5rem, 1.4167rem + 0.3704vw, 1.75rem)`   | 24 → 28px          | H4 / card titles           |
| `--text-step-2` | `clamp(1.75rem, 1.5833rem + 0.7407vw, 2.25rem)`  | 28 → 36px          | H3                         |
| `--text-step-3` | `clamp(2.125rem, 1.8333rem + 1.2963vw, 3rem)`    | 34 → 48px          | H2 / section headings      |
| `--text-step-4` | `clamp(2.5rem, 2.0833rem + 1.8519vw, 3.75rem)`   | 40 → 60px          | H1 (interior pages)        |
| `--text-step-5` | `clamp(3rem, 2.5rem + 2.2222vw, 4.5rem)`         | 48 → 72px          | Homepage hero H1 (Task 5)  |

### CLS Mitigation

DM Sans is self-hosted as a variable font in `public/fonts/dmsans-regular.woff2`. A fallback `@font-face` in `astro/src/styles/global.css` prevents layout shift:

```css
@font-face {
  font-family: 'DM Sans Fallback';
  src: local('system-ui');
  size-adjust: 96%;
  ascent-override: 90%;
  descent-override: 25%;
  line-gap-override: 0%;
}
```

Familjen Grotesk gets the same treatment, metric-matched against Arial / Liberation Sans Bold (metric-compatible) at headline weights 600/700. Vertical overrides come from the font's own metrics (hhea ascent 1230 / descent 270 / line gap 0 at UPM 1200) divided by `size-adjust`; `size-adjust` was calibrated in Chromium by measuring rendered width of all 2,074 unique H1/H2 strings on the site in Familjen Grotesk vs. the fallback (median width error 0.75% at 600 / 0.93% at 700 at 48px, 0.74–1.73% at 100px, p90 ≤ 3.1%, vs. 9.99% / 8.92% median for unadjusted Arial Bold; vertical box height matches exactly at `line-height: normal`):

```css
@font-face {
  font-family: 'Familjen Grotesk Fallback';
  src: local('Arial Bold'), local('Arial-BoldMT'), local('Liberation Sans Bold'), local('Arial');
  font-weight: 100 900;
  size-adjust: 92%;
  ascent-override: 111.41%;
  descent-override: 24.46%;
  line-gap-override: 0%;
}
```

---

## Motion Tokens (Phase 1 Task 1)

Per §3.2. Animate only `transform`/`opacity`; every consumer must sit behind the existing `prefers-reduced-motion: reduce` kill switch in `astro/src/styles/global.css`. First consumers (Task 3): the shared motion layer at the end of `astro/src/styles/global.css` (`.motion-press` button press/expand, `.motion-lift` card lift, `.motion-underline` link sweep, `[data-reveal]` / `[data-reveal-stagger]` scroll reveals) and `astro/src/scripts/motion.ts` (IntersectionObserver, once, lazy chunk loaded by `astro/src/scripts/motion-loader.ts` only when a page has reveal targets; article pages opt out via `BaseLayout motion="calm"`).

| Token                      | Value                            | Usage                                               |
| -------------------------- | -------------------------------- | --------------------------------------------------- |
| `--ease-out-quart`         | `cubic-bezier(0.25, 1, 0.5, 1)`  | Default ease for reveals, card lifts, button states |
| `--ease-out-expo`          | `cubic-bezier(0.16, 1, 0.3, 1)`  | Hero entrance, emphatic arrivals                    |
| `--ease-in-out-quart`      | `cubic-bezier(0.76, 0, 0.24, 1)` | View-transition crossfades, symmetric moves         |
| `--duration-instant`       | `100ms`                          | Press/active feedback                               |
| `--duration-fast`          | `200ms`                          | Hover, focus, underline sweeps                      |
| `--duration-base`          | `300ms`                          | Card lifts, menus, small UI transitions             |
| `--duration-slow`          | `500ms`                          | Lower bound for scroll reveals                      |
| `--duration-reveal`        | `600ms`                          | Default scroll reveal (§3.2: 500–700ms)             |
| `--duration-hero-max`      | `1200ms`                         | Ceiling for the full hero entrance sequence         |
| `--motion-distance-reveal` | `24px`                           | Translate distance for scroll reveals (§3.2: ~24px) |

---

## CTA Button Styles

**Two-tone system — background determines accent:**

| Button Location   | Background                     | Text                       | Accent Used |
| ----------------- | ------------------------------ | -------------------------- | ----------- |
| On navy/dark      | `var(--color-accent-gold)`     | `#162c45` (deep navy text) | Gold        |
| On warm paper     | `var(--color-accent-warm)`     | `#ffffff` (white text)     | Terracotta  |
| On navy (outline) | Transparent, gold border       | Gold                       | Gold        |
| On warm (outline) | Transparent, terracotta border | Terracotta                 | Terracotta  |

### Primary CTA copy conventions

- Always action-oriented: `→ Get Started`, `→ See Your Options`, `→ Get Your Address`
- Include commitment clarity where applicable: `— No Term Commitment` (month-to-month, cancel anytime)
- Arrow prefix (`→`) signals forward motion

---

## Border System

Cards, input fields, form containers, stat boxes, and section blocks get **1px `--color-border-strong`** (`#d4c9b8`) for definition against the warm paper background.

Dividers, section separators, and subtle rules use the lighter `--color-border` (`#e6e0d6`).

**Why:** Cream-on-cream needs a visible border to define interactive elements. `#d4c9b8` provides clear hit areas without harshness.

---

## SB7 Integration (StoryBrand Avatars)

Every page serves a specific hero segment (SB7 Face). The design system supports each face through intentional CTA placement, content hierarchy, and emotional tone.

### Page-to-Face Mapping

| Page                         | Primary Face                                     | Secondary Face | Rationale                                                        |
| ---------------------------- | ------------------------------------------------ | -------------- | ---------------------------------------------------------------- |
| Home                         | All (A–E, R1–R2, S1–S2)                          | —              | Front door — orients all visitors before directing to their path |
| Mailbox Rental               | **A** (Online Seller)                            | B, E           | Core differentiated product — seller privacy is the hero story   |
| Pack & Ship pages            | **S2** (Rate Shopper), **S1** (Valuable Shipper) | —              | Searcher intent — they want to ship something now                |
| Returns pages                | **R1** (Multi-Carrier), **R2** (Errand-Runner)   | —              | Searcher intent — they're already holding a return label         |
| Notary / Printing / Document | **B** (Small Business)                           | —              | Business customers needing supporting services                   |
| Contact Us                   | **B** (Small Business)                           | All            | Walk-in visitors and business inquiries                          |
| About Us                     | **All**                                          | —              | Brand trust — speaks to every segment                            |
| Tracking                     | **S2**, **R1**                                   | —              | Transactional — they just want to know where their package is    |

### Design Choices by SB7 Position

The two-tone accent system maps naturally to the SB7 story arc:

| SB7 Position            | Design Treatment                                         | Accent                | Why                                                          |
| ----------------------- | -------------------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| **Character / Problem** | Navy hero with emotional headline, gold CTA              | Gold on dark          | Creates stakes, grabs attention, feels urgent                |
| **Guide (Empathy)**     | Warm paper section with warm-toned body copy             | None (text-secondary) | Warmth and approachability — no hard sell                    |
| **Guide (Authority)**   | Navy band or tinted card with stats/badges               | Gold highlights       | Trust signals pop against dark background                    |
| **Plan**                | Warm paper cards with clear numbered steps               | Terracotta CTAs       | Clean, actionable, no pressure                               |
| **CTA (Direct)**        | Gold filled button on navy or terracotta filled on cream | Per background        | The action moment — accent matches the canvas                |
| **CTA (Transitional)**  | Ghost/outline button                                     | Same accent as direct | Lower commitment, same visual language                       |
| **Stakes**              | Navy section with loss-aversion copy, gold CTAs          | Gold on dark          | Heightened emotion, urgency without panic                    |
| **Success**             | Warm paper or light section with aspirational imagery    | Terracotta            | Warm resolution, comfortable, the transformation is complete |

### Face-Tailored CTA Copy

The CTA language shifts per face while using the same visual button styles:

| Face                            | Direct CTA Example                                  | Transitional CTA Example             |
| ------------------------------- | --------------------------------------------------- | ------------------------------------ |
| **A** (Online Seller)           | → Get Your Lake County Address — No Term Commitment | Stop by and see your mailbox options |
| **B** (Small Business)          | → Get Your Business Address                         | See how it works for your business   |
| **C** (RVer)                    | → Keep Your Ohio Address While You Travel           | Learn about our traveler plans       |
| **D** (Mover)                   | → One Address That Moves With You                   | Stop by and see your options         |
| **E** (Privacy Seller)          | → Protect Your Home Address Today                   | See how the address pipeline works   |
| **S1** (Valuable Shipper)       | → Get a Quote for Your Package                      | See our packing options              |
| **S2** (Rate Shopper)           | → Compare Carrier Rates                             | Drop off at our counter              |
| **R1** (Multi-Carrier Returner) | → Drop Off Your Return                              | See our return desk hours            |

### Depth Layer Alignment

The warm/gold design system intentionally supports SB7 depth layers through visual hierarchy:

- **Layer 3 (Story Gap):** Navy hero with a question or provocative statement — the dark background says "pay attention"
- **Layer 5 (Loss Aversion):** Stakes section in navy — visual weight communicates seriousness
- **Layer 7 (Aspirational Identity):** Warm paper success section — the cream background says "you've arrived"
- **Layer 15 (Scaffolding Hidden):** Framework labels (Villain, Guide, Plan, etc.) are internal tools only — never appear in rendered copy. The design carries the story weight visually.

---

## Usage Examples

### Hero section with gold CTA

```tsx
<section className="bg-gradient-to-br from-[var(--color-gradient-start)] via-[var(--color-gradient-mid)] to-[var(--color-gradient-end)] min-h-[80vh]">
  <h1 className="text-white font-bold text-4xl lg:text-5xl max-w-2xl">
    Your home address is on every package you ship.
  </h1>
  <button className="bg-[var(--color-accent-gold)] text-[var(--color-primary-deep)] font-semibold px-8 py-4 rounded-lg">
    → Get Your Address — No Term Commitment
  </button>
  <a className="text-[var(--color-accent-gold)] underline underline-offset-4">See your options →</a>
</section>
```

### Service card on warm paper with terracotta CTA

```tsx
<div className="bg-[var(--color-bg-secondary)] rounded-lg p-6 border border-[var(--color-border-strong)]">
  <h2 className="text-[var(--color-text-primary)] font-semibold">Ship a Package</h2>
  <p className="text-[var(--color-text-secondary)]">UPS, FedEx, USPS, DHL — we compare rates.</p>
  <button className="bg-[var(--color-accent-warm)] text-white font-semibold px-6 py-3 rounded-md">
    → Get Started
  </button>
</div>
```

### Form input

```tsx
<input
  className="w-full px-4 py-3 rounded-md border-2 border-[var(--color-border-strong)] bg-[var(--color-bg-secondary)] font-sans text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-3 focus:ring-[var(--color-border-strong)]/25"
  type="text"
  placeholder="Your name"
/>
```

---

## Token Cleanup Checklist

These CSS tokens exist in `astro/src/styles/global.css` but are remnants of the old blue design system. They are currently aliased to warm equivalents for backward compatibility:

| Token                          | Current state                       | Status                             |
| ------------------------------ | ----------------------------------- | ---------------------------------- |
| `--color-bg-blue-tint`         | Aliased to `--color-bg-warm-tint`   | Migrate callers, then remove alias |
| `--color-bg-cyan-tint`         | Aliased to `--color-bg-warm-tint`   | Migrate callers, then remove alias |
| `--color-border-blue`          | Aliased to `--color-border-strong`  | Migrate callers, then remove alias |
| Poppins + Open Sans font files | Replaced with DM Sans variable font | ✅ Done (PR #177)                  |

## Document Inventory

The following docs are superseded by this document and have been archived out of the repo (preserved in git history):

- docs/decisions/legacy-migration-learnings.md — mapped design migration strategy
- docs/plans/design-tokens.md (archived) — mapped the old blue system
- docs/plans/phase-5-design-system.md (archived) — implementation plan for the old system
- archive/ (archived) — pre-redesign planning documents
- STRATEGIC_ROADMAP.md (archived) — aspirational plan, not current direction
- AUDIT_REPORT_2026-05-30.md (archived) — month-old audit, out of date
- PERFORMANCE_STRATEGY_DRAFT.md (archived) — draft status, not current
