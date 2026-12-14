# Mailbox Plus Website

The official website for Mailbox Plus — a community-focused pack & ship retail store in Concord Township, Ohio.

**Live site:** [mailboxplusohio.com](https://mailboxplusohio.com)

## Tech Stack

| Layer     | Technology                                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------- |
| Framework | Astro 7 (SSG) + React islands                                                                                    |
| Language  | TypeScript (strict)                                                                                              |
| Styling   | Tailwind CSS 3 + CSS custom properties (design tokens)                                                           |
| Testing   | Vitest (5-project root suite: `unit`, `unit-dom`, `retrieval`, `seo`, `a11y`), Playwright (E2E, in `tests/e2e/`) |
| CI/CD     | GitHub Actions → Netlify                                                                                         |
| Analytics | Google Analytics 4, Meta Pixel                                                                                   |

## Project Layout

The **Astro app is the entire site** — there is no legacy frontend.

```
astro/                     # The Astro application (build: cd astro && npm run build)
  src/pages/               # .astro pages (routes)
  src/components/          # .astro + React islands
  src/config/              # Service configs, micro-problems, FAQs
  src/data/                # internalLinks.json, siteStructure.json
  src/utils/               # Shared utilities (+ vitest unit tests)
content/articles/          # Article markdown (YAML frontmatter)
public/                    # Static assets (Astro publicDir)
scripts/                   # Article/SEO audit tooling
netlify/functions/         # Serverless functions
tests/e2e/                 # Playwright end-to-end tests
```

## Quick Start

```bash
npm install
cp .env.example .env    # Fill in required variables
npm run verify:doctor   # Run environment and setup sanity checks
npx playwright install  # Install Playwright browser binaries
npm run dev             # Astro dev server
npm run verify          # Verify local article/content changes before opening PR
npm run build           # Production build (cd astro && npm run build) - required before running a11y audits
npm run audit:a11y      # Run local axe-core accessibility audit (requires dist/ build output from npm run build)
npm test                # 5-project root Vitest suite (unit, unit-dom, retrieval, seo, a11y)
npm run test:e2e        # Playwright E2E tests (launches preview server serving dist/)
npm run check           # Astro type check (astro check)
npm run lint            # ESLint
npm run audit:quality   # Run repo-wide formatting, doc, token, article, SEO, and function quality gates
```

See [docs/SCRIPTS.md](docs/SCRIPTS.md) for the complete categorized reference of all root npm scripts.

## Architecture

### Data-Driven Pages

Service pages are defined as configuration objects in `astro/src/config/services/`. Each service specifies its slug, SEO metadata, hero content, features, and FAQs. This allows adding new services without creating new page components.

### Routing

Astro file-based routing — every `.astro` file in `astro/src/pages/` is a route. Dynamic routes use `astro/src/pages/[...slug].astro`.

### Design System

CSS custom properties defined in `astro/src/styles/` power the entire visual system. See [docs/DESIGN_PHASE1_SPEC.md](docs/DESIGN_PHASE1_SPEC.md) (Appendix A) for the full token reference.

### Environment Variables

See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for all required and optional environment variables.

### Serverless API

See [docs/API.md](docs/API.md) for the Netlify Functions endpoint reference, shared Zod contracts, middleware rules, and routing split.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## License

Private — Mailbox Plus of Ohio, LLC
