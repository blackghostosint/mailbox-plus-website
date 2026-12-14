# Performance Decisions Log

A running log of notable performance decisions made during development, covering what was tried, what was learned, and why the current approach was chosen.

---

## Current Stack — Astro 7 SSG & GSAP Motion Budget

The production site runs on **Astro 7** (`astro` `^7.4.12`) with **GSAP** (`gsap` `^3.15.1`, declared in `astro/package.json`) and zero client-side SPA router bundle.

- **Static content first:** All copy, headings, links, and page structure are server-rendered as static HTML by Astro. Animations start from a visible state in markup so pages remain complete, indexable, and fast if JS is disabled or delayed.
- **Motion JS budget & CSS-first micro-interactions:** Micro-interactions (button press, card lift, underline sweeps) stay CSS-only in `astro/src/styles/global.css`. Scroll reveals use a lightweight IntersectionObserver module (`astro/src/scripts/motion.ts`, lazy-loaded via `astro/src/scripts/motion-loader.ts` only on pages with reveal targets). Complex choreography uses GSAP + ScrollTrigger within the ≤ 75KB gzipped animation-layer budget (no Three.js in Phase 1).
- **Compositor-only animation & reduced motion:** Animate only `transform` and `opacity` (never layout properties like `top`, `width`, `height`, or `margin`), and gate every animation behind the `prefers-reduced-motion` kill switch enforced per PR (`npm run check:reduced-motion`).
- **Lighthouse CI / PSI gates (per `docs/DESIGN_PHASE1_SPEC.md` §1):** Mobile PSI ≥ 90, LCP ≤ 2.5s, CLS ≤ 0.05, TBT ≤ 200ms on every PR.

---

## Historical Archive — Retired Vite / React SPA

> **Archive note:** The entries below document decisions from the retired Vite + React Router + `framer-motion` SPA (removed after the Astro SSG migration in PR #191 / #283). They are preserved for historical context only and do not describe the current Astro 7 architecture.

### 2025-05-30 — Granular Vendor Chunk Splitting _(Archived — Vite SPA)_

**Learning:** Default Vite chunking often creates a single massive vendor bundle. Splitting manually into `vendor-core` (React, Router, etc.) and specialized chunks (motion, markdown, security) significantly reduces the initial JS payload. However, using `splitVendorChunkPlugin()` alongside complex `manualChunks` can cause circular dependency warnings and inconsistent chunking.

**Action:** Always define a custom `manualChunks` strategy for production apps and remove `splitVendorChunkPlugin()` when doing so to ensure precise control over bundle distribution.

### 2025-05-30 — Deferring Global Layout Dependencies _(Archived — Vite SPA)_

**Learning:** Components used in the global layout (like Header or Layout) are part of the critical rendering path for every page. Including heavy libraries in these components forces them into the main bundle. Replacing animations with CSS and lazy-loading non-critical UI elements (like modals) ensures the initial payload remains small.

**Action:** Use CSS transitions for header/menu animations instead of JS libraries. Lazy-load global modals and their associated third-party libraries.

### 2026-06-11 — Critical Path Animation Library Removal _(Archived — Vite SPA)_

**Learning:** Using `framer-motion` for simple entry or rotation animations on a landing page (Home) adds ~129KB of JavaScript to the critical rendering path, even if the library is lazy-loaded elsewhere. Replacing these with pure CSS `@keyframes` and standard React state management achieves the same visual result with zero additional JS overhead for the animation itself.

**Action:** Prioritize CSS animations for critical "above the fold" interactions. Only use animation libraries like `framer-motion` for complex, interactive, or multi-stage animations that are non-critical to the initial page load.
