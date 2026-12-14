# Environment Variables

All environment variables are loaded from `.env` at build time via Vite's `import.meta.env` or accessed via `process.env` in serverless functions and Node.js verification scripts.

## Required Variables

| Variable                  | Description                                                      | Example                                               |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| `VITE_R2_PUBLIC_BASE_URL` | Public R2 bucket base URL for images                             | `https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev` |
| `VITE_RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key for contact form (or `RECAPTCHA_SITE_KEY`) | `6Lc...`                                              |

## Client Build & Runtime Context Variables

| Variable                  | Description                                                                               | Default                       |
| ------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------- |
| `RECAPTCHA_SITE_KEY`      | Public reCAPTCHA v3 site key alias accepted alongside `VITE_RECAPTCHA_SITE_KEY`           | (none)                        |
| `VITE_SITE_URL`           | Explicit site base URL override exposed to Vite client (`astro/src/config/siteConfig.ts`) | `https://mailboxplusohio.com` |
| `VITE_NETLIFY_CONTEXT`    | Netlify deployment context passed to Vite client (`production`, `deploy-preview`, etc.)   | `development`                 |
| `VITE_SENTRY_DSN`         | Sentry DSN for error tracking                                                             | (none)                        |
| `VITE_SENTRY_ENVIRONMENT` | Sentry environment tag                                                                    | `production`                  |

## Netlify Function Variables

These are set in the Netlify dashboard (Site settings > Environment variables) for production functions, or in local `.env` when executing functions locally. See [docs/API.md](./API.md) for per-endpoint contracts, middleware behavior, and which endpoints consume each variable:

| Variable                       | Description                                                                                                                     | Default / Fallback                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `NETLIFY_SITE_ID`              | Netlify Site ID for `@netlify/blobs` storage (rate limiting & response caching)                                                 | (none)                                             |
| `NETLIFY_AUTH_TOKEN`           | Netlify Auth Token for `@netlify/blobs` API access                                                                              | (none)                                             |
| `GOOGLE_PLACES_API_KEY`        | Google Places API key for fetching live Google business reviews (`netlify/functions/reviews.ts`)                                | (none)                                             |
| `RECAPTCHA_ENTERPRISE_PROJECT` | Google Cloud project ID for reCAPTCHA Enterprise assessments (`netlify/functions/lib/recaptcha.ts`)                             | Falls back to classic `siteverify` when unset      |
| `RECAPTCHA_ENTERPRISE_KEY_ID`  | reCAPTCHA Enterprise site key ID for server-side assessment requests (`netlify/functions/lib/recaptcha.ts`)                     | Falls back to classic `siteverify` when unset      |
| `RECAPTCHA_SA_JSON_B64`        | Base64-encoded Google Cloud service account JSON for reCAPTCHA Enterprise JWT auth (`netlify/functions/lib/recaptcha.ts`)       | Falls back to classic `siteverify` when unset      |
| `RECAPTCHA_SECRET_KEY`         | reCAPTCHA v3 server-side secret key (used by `netlify/functions/lib/recaptcha.ts` for token verification)                       | None — fails closed (verification returns `false`) |
| `RECAPTCHA_MIN_SCORE`          | Minimum score threshold for reCAPTCHA v3 / Enterprise verification                                                              | `0.5`                                              |
| `RESEND_API_KEY`               | Resend API key for sending contact form emails (`netlify/functions/sendEmail.ts`)                                               | None — fails closed with HTTP 500                  |
| `STRIPE_SECRET_KEY`            | Stripe secret key for mailbox checkout sessions (`netlify/functions/create-checkout.ts`, `netlify/functions/verify-session.ts`) | None — fails closed with HTTP 500                  |
| `CONTACT_EMAIL`                | Destination email for contact form submissions (`netlify/functions/sendEmail.ts` via `getContactEmail()`)                       | `help@mailboxplusohio.com`                         |
| `SITE_URL`                     | Site base URL for CORS origin checks and checkout redirect resolution                                                           | `https://mailboxplusohio.com`                      |

## Netlify Platform Variables

Injected automatically by Netlify during builds, preview deploys, and local `netlify dev` runs:

| Variable           | Description                                                                                                                               | Default / Fallback                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `CONTEXT`          | Netlify deployment context (`production`, `deploy-preview`, `branch-deploy`) in health checks (`netlify/functions/health.ts`) and builds  | `unknown`                                 |
| `DEPLOY_PRIME_URL` | Netlify deploy-preview / branch-deploy URL read in `astro/src/config/siteConfig.ts` when `CONTEXT` is `deploy-preview` or `branch-deploy` | `URL`, then `https://mailboxplusohio.com` |
| `URL`              | Netlify primary site URL fallback read in `astro/src/config/siteConfig.ts` during preview/branch deploys                                  | `https://mailboxplusohio.com`             |
| `NETLIFY_DEV`      | Set to `true` or `1` by `netlify dev` to indicate local development mode in `netlify/functions/lib/fallbacks.ts`                          | `false` (unset)                           |

### reCAPTCHA Site Key vs. Secret Keys

- **`VITE_RECAPTCHA_SITE_KEY` / `RECAPTCHA_SITE_KEY` (Public Site Key):** Loaded by front-end pages (`astro/src/pages/contact-us.astro`, `astro/src/pages/accessibility.astro`) to render the Google reCAPTCHA v3 client token generator. Safe for client bundles.
- **`RECAPTCHA_ENTERPRISE_PROJECT`, `RECAPTCHA_ENTERPRISE_KEY_ID`, `RECAPTCHA_SA_JSON_B64` (Server Enterprise Secrets):** Kept strictly on the server/Netlify function runtime to verify tokens via the Google Cloud reCAPTCHA Enterprise assessments API. When all three are configured, Enterprise verification is preferred; otherwise verification falls back to classic `siteverify`. **Never** prefix with `VITE_` or expose to the client.
- **`RECAPTCHA_SECRET_KEY` (Server Secret Key):** Kept strictly on the server/Netlify function runtime to verify user reCAPTCHA tokens against Google's verification endpoint. **Never** prefix with `VITE_` or expose to the client.

## Tooling & Pre-Flight Verification Variables

Used by local and CI scripts (`scripts/verify/verify.mjs`, `scripts/audit-a11y.mjs`, `scripts/review-article-copy.ts`):

| Variable                 | Description                                                                | Default                                               |
| ------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------- |
| `GEMINI_API_KEY`         | Gemini API key for knowledge retrieval test suite and embedding generation | (none)                                                |
| `GEMINI_TIMEOUT_SECONDS` | Gemini API request timeout in seconds                                      | `90`                                                  |
| `OPENROUTER_API_KEY`     | OpenRouter API key for LLM direct-response copy review checks              | (none)                                                |
| `MODEL_API_KEY`          | Model API key override for LLM article copy review checks                  | (none)                                                |
| `AUDIT_BASE_URL`         | Target base URL for accessibility audits in `scripts/audit-a11y.mjs`       | `http://localhost:4173`                               |
| `BASE_URL`               | Alternative base URL fallback for accessibility audits                     | `http://localhost:4173`                               |
| `DIST_DIR`               | Compiled distribution output directory path override                       | `dist`                                                |
| `R2_PUBLIC_BASE`         | CDN base URL override for checking image asset availability                | `https://pub-21518ce3034449a3a7b5a0b89551f710.r2.dev` |
| `ARTICLE_DRAFTS_DIR`     | Escape-hatch override for the fact-check receipt directory                 | `.factchecks` (same locally and in CI)                |
| `HEADING_OVERLAP_MAX`    | Maximum allowable heading-variation overlap ratio for articles             | `0.6`                                                 |

### Gemini API Key Configuration

- **Server Secret:** `GEMINI_API_KEY` is used strictly by server/build-time scripts (such as `npm run test:retrieval` and `npm run build:embeddings`). It must not use the `VITE_` prefix to prevent Vite from inlining secrets into client JavaScript bundles.

## Setting Up Local Development

1. Copy `.env.example` to `.env`
2. Fill in the required variables
3. Run `npm run verify:doctor` to confirm environment sanity
4. Run `npm run dev`

## Production Deployment

All `VITE_` variables are injected at build time. Set them in:

- Netlify dashboard: Site settings > Environment variables
- Or in `.env` file (not committed to git)

Netlify function variables are set separately in the Netlify dashboard.
