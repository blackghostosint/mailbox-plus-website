# Serverless API Reference

Technical reference for the six production Netlify Functions in `netlify/functions/`, their shared Zod contracts, middleware behavior, caching, and routing rules.

## Endpoint Summary

| Endpoint        | Live Path                             | Allowed Methods    | Auth / Verification Model                                                      | Rate Limit (per IP) | Handler                                |
| --------------- | ------------------------------------- | ------------------ | ------------------------------------------------------------------------------ | ------------------- | -------------------------------------- |
| Create Checkout | `/.netlify/functions/create-checkout` | `POST`, `OPTIONS`  | Public + `withRecaptcha` (`POST`)                                              | 10 req / 1 min      | `netlify/functions/create-checkout.ts` |
| Verify Session  | `/.netlify/functions/verify-session`  | `GET`, `OPTIONS`   | Public + server-side Stripe session lookup (`cs_test_`/`cs_live_`, paid check) | 10 req / 1 min      | `netlify/functions/verify-session.ts`  |
| Send Email      | `/.netlify/functions/sendEmail`       | `POST`, `OPTIONS`  | Public + `withRecaptcha` (`POST`)                                              | 5 req / 10 min      | `netlify/functions/sendEmail.ts`       |
| CSP Report      | `/.netlify/functions/csp-report`      | `POST`, `OPTIONS`  | Public anonymous browser CSP sink                                              | 10 req / 1 min      | `netlify/functions/csp-report.ts`      |
| Health Check    | `/.netlify/functions/health`          | `GET`, `OPTIONS`\* | Public anonymous uptime probe                                                  | 60 req / 1 min      | `netlify/functions/health.ts`          |
| Google Reviews  | `/api/reviews`                        | `GET`, `OPTIONS`\* | Public read-only endpoint                                                      | 10 req / 1 min      | `netlify/functions/reviews.ts`         |

\* `netlify/functions/health.ts` and `netlify/functions/reviews.ts` do not explicitly reject non-`GET` methods (other than `OPTIONS`, which `withCors` handles with `204`), though `GET` is the intended HTTP method.

---

## Routing Split (`/api/reviews` vs. `/.netlify/functions/*`)

`netlify.toml` declares a `[[redirects]]` rewrite from `/api/*` to `/.netlify/functions/:splat` (`status = 200`), but that rewrite is ineffective on this site. As a result, endpoints follow an explicit split:

- **`/api/reviews` (function-level path override):** `netlify/functions/reviews.ts` exports `export const config = { path: '/api/reviews' }` so the frontend reviews loader (`astro/src/lib/reviews.ts`) can fetch `/api/reviews` directly.
- **`/.netlify/functions/*` (direct function paths):** All other callers invoke Netlify function paths directly:
  - `astro/src/lib/checkout.ts` → `/.netlify/functions/create-checkout`
  - `astro/src/lib/verify-session.ts` → `/.netlify/functions/verify-session`
  - `astro/src/lib/contact-form.ts` → `/.netlify/functions/sendEmail`
  - `netlify.toml` (`Content-Security-Policy` `report-uri` and `Report-To` header) → `https://mailboxplusohio.com/.netlify/functions/csp-report` (`netlify/functions/csp-report.ts` also exports `export const config = { path: '/.netlify/functions/csp-report' }`)
  - `netlify/functions/health.ts` → `/.netlify/functions/health`

---

## Shared Contracts

Request, query, and response schemas are defined with Zod in `astro/src/lib/contracts/index.ts` and re-exported for serverless handlers via `netlify/functions/lib/contracts.ts`.

Valid mailbox tier keys (`MAILBOX_TIER_KEYS`) are defined in `shared/mailboxTiers.ts` and consumed by both `astro/src/lib/contracts/index.ts` and `netlify/functions/lib/fallbacks.ts`.

---

## Shared Middleware

### `withCors` (`netlify/functions/lib/cors.ts`)

Every production function is wrapped in `withCors(handler, options)`.

#### Preflight (`OPTIONS`)

Any `OPTIONS` request is intercepted before rate limiting and handler execution and returns `204 No Content` with CORS headers:

- `Access-Control-Allow-Origin`: resolved from `options.allowOrigin`
- `Access-Control-Allow-Methods`: `GET, POST, PATCH, PUT, DELETE, OPTIONS` (default)
- `Access-Control-Allow-Headers`: `Content-Type, Authorization, X-Requested-With` (default)

#### Origin Allowlist (`DEFAULT_ALLOWED_ORIGINS`)

All six functions pass `allowOrigin: DEFAULT_ALLOWED_ORIGINS`. `getDefaultAllowedOrigins()` allows:

- `getSiteUrl()` (`SITE_URL` env var, falling back to `https://mailboxplusohio.com`)
- `https://mailboxplusohio.com`
- `https://mailboxplus.netlify.app`
- `https://mailboxplusohio.netlify.app`
- Deploy previews matching `/^https:\/\/deploy-preview-\d+--mailboxplus(?:ohio)?\.netlify\.app$/`
- **Local development only** (`NETLIFY_DEV=true`/`1` or `NODE_ENV=development` outside non-development `CONTEXT`): loopback origins matching `localhost`, `127.0.0.1`, and `[::1]` on any port. Loopback origins are filtered out in production.

`withCors` reads the request `Origin` header (falling back to `Referer`). If it matches the allowlist, that origin is echoed in `Access-Control-Allow-Origin`; otherwise the header falls back to the first string entry in the allowlist (or `https://mailboxplusohio.com`).

#### Sliding-Window IP Rate Limiting (`netlify/functions/lib/rate-limiter.ts`)

- **Client IP resolution (`getClientIp`):** Checks `x-nf-client-connection-ip` first, then `client-ip`, then the rightmost entry of `x-forwarded-for`, falling back to `'unknown'`.
- **Storage:** Uses Netlify Blobs (`BlobCacheAdapter` in `netlify/functions/lib/cache.ts`, default store `rate-limits`, key `<keyPrefix>_ip_<sanitizedIp>` where default `keyPrefix` is the sanitized request pathname). In local development/test mode, falls back to an in-memory `BoundedMemoryCache` (1,000 entries max).
- **`429 Too Many Requests`:** Returned when the sliding window limit is reached:

  ```json
  { "ok": false, "error": "Too many requests. Please try again later." }
  ```

  Includes `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining: 0`, and `X-RateLimit-Reset` (Unix epoch seconds).

- **Fail-closed `503 Service Unavailable`:** In production, if Netlify Blobs storage fails or rate-limit evaluation throws, `withCors` fails closed and rejects the request with `503`:

  ```json
  { "ok": false, "error": "Service temporarily unavailable. Rate limit storage check failed." }
  ```

  (or `"Service temporarily unavailable. Rate limit check failed."` if an unexpected exception is thrown during evaluation), with a `Retry-After` header (`retryAfterSeconds` or `60`).

#### Standardized JSON Envelopes & Unhandled Errors

- **Success (`jsonResponse`):** Wraps payloads in `{ "ok": true, "data": <T> }` (passing through if already shaped as `{ ok: true, data }`) with `Content-Type: application/json`.
- **Error (`jsonError`):** Returns `{ "ok": false, "error": "<message>" }` with `Content-Type: application/json`.
- **Unhandled handler exception:** Caught by `withCors`, logged via `netlify/functions/lib/logger.ts`, and returned as `500` `{ "ok": false, "error": "Internal server error" }` with CORS headers.

### `withRecaptcha` (`netlify/functions/lib/recaptcha.ts`)

Applied inside `withCors` on state-changing endpoints (`create-checkout` and `sendEmail`).

- **`POST`-only enforcement:** Non-`POST` requests (`GET`, `OPTIONS`, etc.) bypass `withRecaptcha` and pass directly to the wrapped handler.
- **Token extraction order:**
  1. Request headers (checked in order): `x-recaptcha-token`, `recaptcha-token`, `recaptchaToken`
  2. JSON request body fallback (via `request.clone().json()`): `recaptchaToken`, `recaptcha_token`
- **Verification modes (`verifyRecaptchaToken`):**
  - Requires `RECAPTCHA_SECRET_KEY` to be present in the environment (returns `false` immediately if missing).
  - **reCAPTCHA Enterprise (preferred):** Used when `RECAPTCHA_ENTERPRISE_PROJECT`, `RECAPTCHA_ENTERPRISE_KEY_ID`, and `RECAPTCHA_SA_JSON_B64` (base64-encoded Google service account JSON with `client_email` and `private_key`) are all configured and valid. Mints a self-signed RS256 JWT exchanged at `https://oauth2.googleapis.com/token` (access token cached in `BoundedMemoryCache`) and posts to `https://recaptchaenterprise.googleapis.com/v1/projects/<project>/assessments`. Checks `tokenProperties.valid` and `riskAnalysis.score >= RECAPTCHA_MIN_SCORE`.
  - **Classic `siteverify` fallback:** When Enterprise env vars are absent or invalid, posts `secret`, `response`, and optional `remoteip` to `https://www.google.com/recaptcha/api/siteverify` (3s timeout, up to 2 retries). Checks `data.success` and `data.score >= RECAPTCHA_MIN_SCORE`.
  - **Score threshold:** `RECAPTCHA_MIN_SCORE` defaults to `0.5` (`DEFAULT_RECAPTCHA_MIN_SCORE` in `netlify/functions/lib/fallbacks.ts`).
- **Failure response:** Returns `400 Bad Request`:

  ```json
  { "ok": false, "error": "reCAPTCHA verification failed" }
  ```

---

## Endpoints

### 1. Create Checkout Session

- **Live path:** `/.netlify/functions/create-checkout`
- **Handler:** `netlify/functions/create-checkout.ts`
- **Frontend caller:** `astro/src/lib/checkout.ts`
- **Allowed methods:** `POST` (`OPTIONS` handled by `withCors`; other methods return `405`)
- **Auth & anti-abuse:** Public caller verified via `withRecaptcha`; rate-limited to **10 requests / 1 minute** per IP (`rate-limits` store).

#### Request

- **Headers:** `Content-Type: application/json`, plus reCAPTCHA token header (`X-Recaptcha-Token` / `x-recaptcha-token`, `recaptcha-token`, or `recaptchaToken`) or body field.
- **Body (`CreateCheckoutRequestSchema`):**

  | Field            | Type             | Required | Constraints                                                                                                                                          |
  | ---------------- | ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `tier`           | `string`         | Yes      | Must be one of `MAILBOX_TIER_KEYS`: `small_mail_only`, `small_packages10`, `large_mail_only`, `large_packages10`, `business_small`, `business_large` |
  | `recaptchaToken` | `string \| null` | No\*     | Optional in schema; required by `withRecaptcha` unless supplied via header or `recaptcha_token`                                                      |

Creates a Stripe subscription Checkout Session containing the resolved tier's monthly Price (by `lookupKey` in `shared/mailboxTiers.ts`) plus the one-time key deposit Price (`pmb_fee_key_deposit`), with required billing address, phone collection, Terms of Service consent, and an `sms_consent` custom field for tiers where `hasSms` is `true`. Redirects to `${siteUrl}/thank-you/?session_id={CHECKOUT_SESSION_ID}` on success and `${siteUrl}${tierConfig.cancelUrl}` on cancel.

#### Response (`CreateCheckoutSuccessSchema`)

- **`200 OK`:**

  ```json
  {
    "ok": true,
    "data": {
      "url": "https://checkout.stripe.com/..."
    }
  }
  ```

  `data.url` is validated by `isValidCheckoutUrl()` (`astro/src/lib/contracts/index.ts`): must be `https://checkout.stripe.com` or `https://pay.stripe.com` in production (loopback HTTP/HTTPS allowed only in local dev/test).

#### Status Codes

| Status | Condition                                                                         |
| ------ | --------------------------------------------------------------------------------- |
| `200`  | Checkout session created                                                          |
| `204`  | `OPTIONS` CORS preflight                                                          |
| `400`  | Failed `withRecaptcha` check, or invalid `tier`                                   |
| `405`  | Non-`POST` method                                                                 |
| `429`  | Rate limit exceeded                                                               |
| `500`  | Missing `STRIPE_SECRET_KEY`, missing Stripe Price lookup key, or Stripe API error |
| `503`  | Rate-limit Blobs storage failure (fail-closed)                                    |

#### Cache Headers

None set by handler (default `withCors` headers only).

#### Environment Variables

`STRIPE_SECRET_KEY`, `SITE_URL`, `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_MIN_SCORE`, `RECAPTCHA_ENTERPRISE_PROJECT`, `RECAPTCHA_ENTERPRISE_KEY_ID`, `RECAPTCHA_SA_JSON_B64`, `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`.

---

### 2. Verify Checkout Session

- **Live path:** `/.netlify/functions/verify-session`
- **Handler:** `netlify/functions/verify-session.ts`
- **Frontend caller:** `astro/src/lib/verify-session.ts`
- **Allowed methods:** `GET` (`OPTIONS` handled by `withCors`; other methods return `405`)
- **Auth & anti-abuse:** Public read-only endpoint; treats `session_id` as untrusted, validates Stripe ID format, verifies `payment_status === 'paid'` or `status === 'complete'` server-side with Stripe, and returns only non-PII analytics fields (never email, address, or phone). Rate-limited to **10 requests / 1 minute** per IP.

#### Request

- **Query Parameters (`VerifySessionQuerySchema`):**

  | Parameter    | Type     | Required | Constraints                                   |
  | ------------ | -------- | -------- | --------------------------------------------- |
  | `session_id` | `string` | Yes      | Must match `/^cs_(test\|live)_[A-Za-z0-9]+$/` |

#### Response (`VerifySessionSuccessSchema`)

- **`200 OK`:**

  ```json
  {
    "ok": true,
    "data": {
      "tier": "small_packages10",
      "product": "Small · +10 Packages",
      "amount": 30,
      "currency": "USD"
    }
  }
  ```

  | Field      | Type             | Notes                                                                                      |
  | ---------- | ---------------- | ------------------------------------------------------------------------------------------ |
  | `tier`     | `string \| null` | From `session.metadata.tier`, or `null` if empty                                           |
  | `product`  | `string`         | From `session.metadata.product`, falling back to tier `label`/`name` or `'Mailbox Rental'` |
  | `amount`   | `number`         | `session.amount_total / 100`, falling back to tier `monthlyPrice` or `0`                   |
  | `currency` | `string`         | Uppercase currency code, falling back to `'USD'`                                           |

#### Status Codes

| Status | Condition                                                                   |
| ------ | --------------------------------------------------------------------------- |
| `200`  | Session verified as paid/complete                                           |
| `204`  | `OPTIONS` CORS preflight                                                    |
| `400`  | Missing or invalid `session_id` format                                      |
| `402`  | Session exists but is neither `paid` nor `complete`                         |
| `404`  | Unknown/invalid session or Stripe retrieval error (no error details leaked) |
| `405`  | Non-`GET` method                                                            |
| `429`  | Rate limit exceeded                                                         |
| `500`  | Missing `STRIPE_SECRET_KEY`                                                 |
| `503`  | Rate-limit Blobs storage failure (fail-closed)                              |

#### Cache Headers

`Cache-Control: no-store` on all handler responses (`200`, `400`, `402`, `404`, `405`, `500`).

#### Environment Variables

`STRIPE_SECRET_KEY`, `SITE_URL`, `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`.

---

### 3. Send Contact / Accessibility Email

- **Live path:** `/.netlify/functions/sendEmail`
- **Handler:** `netlify/functions/sendEmail.ts`
- **Frontend caller:** `astro/src/lib/contact-form.ts`
- **Allowed methods:** `POST` (`OPTIONS` handled by `withCors`; other methods return `405`)
- **Auth & anti-abuse:** Public contact form submission verified via `withRecaptcha`; rate-limited to **5 requests / 10 minutes** per IP in dedicated Blobs store `sendEmail-rate-limits` (`keyPrefix: 'sendEmail'`).

#### Request

- **Headers:** `Content-Type: application/json`, plus optional reCAPTCHA token header (frontend currently sends `recaptchaToken` in the JSON body).
- **Body (`SendEmailRequestSchema`):**

  | Field                 | Type             | Required | Constraints                                                                                     |
  | --------------------- | ---------------- | -------- | ----------------------------------------------------------------------------------------------- |
  | `email`               | `string`         | Yes      | Non-empty valid email address (used as `replyTo`)                                               |
  | `name`                | `string \| null` | No       | Optional; subject falls back to `'Customer'` with CR/LF stripped                                |
  | `phone`               | `string \| null` | No       | Optional                                                                                        |
  | `service`             | `string \| null` | No       | Optional                                                                                        |
  | `plan`                | `string \| null` | No       | Optional                                                                                        |
  | `message`             | `string \| null` | No       | Optional; falls back to `barrier_description` if empty                                          |
  | `barrier_description` | `string \| null` | No       | Optional (used by accessibility barrier form)                                                   |
  | `url`                 | `string \| null` | No       | Optional (page URL / location)                                                                  |
  | `preferred_contact`   | `string \| null` | No       | Optional                                                                                        |
  | `recaptchaToken`      | `string \| null` | No\*     | Optional in schema; required by `withRecaptcha` unless supplied via header or `recaptcha_token` |

All fields interpolated into the HTML email body are escaped via `shared/escapeHtml.ts` (`escapeHtml`). Emails are sent via Resend from `Mailbox Plus <no-reply@mailboxplusohio.com>` to `help@mailboxplusohio.com`.

#### Response (`SendEmailSuccessSchema`)

- **`200 OK`:**

  ```json
  {
    "ok": true,
    "data": {
      "success": true
    }
  }
  ```

#### Status Codes

| Status | Condition                                                                                                             |
| ------ | --------------------------------------------------------------------------------------------------------------------- |
| `200`  | Email queued/sent via Resend                                                                                          |
| `204`  | `OPTIONS` CORS preflight                                                                                              |
| `400`  | Failed `withRecaptcha` check, invalid `email` (`"Invalid email address"`), invalid string field, or malformed payload |
| `405`  | Non-`POST` method                                                                                                     |
| `429`  | Rate limit exceeded (5 req / 10 min)                                                                                  |
| `500`  | Missing `RESEND_API_KEY` or Resend API error (`"Failed to send message"`)                                             |
| `503`  | Rate-limit Blobs storage failure (fail-closed)                                                                        |

#### Cache Headers

None set by handler (default `withCors` headers only).

#### Environment Variables

`RESEND_API_KEY`, `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_MIN_SCORE`, `RECAPTCHA_ENTERPRISE_PROJECT`, `RECAPTCHA_ENTERPRISE_KEY_ID`, `RECAPTCHA_SA_JSON_B64`, `SITE_URL`, `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`.

---

### 4. CSP Violation Report Collector

- **Live path:** `/.netlify/functions/csp-report` (also declared via `export const config = { path: '/.netlify/functions/csp-report' }`)
- **Handler:** `netlify/functions/csp-report.ts`
- **Caller:** Browser CSP `report-uri` and `Report-To` directives configured in `netlify.toml`
- **Allowed methods:** `POST` (`OPTIONS` handled by `withCors`; other methods return `405`)
- **Auth & anti-abuse:** Public anonymous browser sink (no token or session); rate-limited to **10 requests / 1 minute** per IP. Violations are logged via `netlify/functions/lib/logger.ts` with automatic URL/parameter redaction.

#### Request

- **Body (`CspReportRequestSchema`):** Strictly validated union accepting any of four CSP report formats:
  1. **Reporting API batch:** non-empty array of `ModernCspReportItemSchema` (`{ type?, age?, url?, user_agent?, userAgent?, body: CspReportBodySchema }`, `.strict()`)
  2. **Single Reporting API item:** `ModernCspReportItemSchema` (`.strict()`)
  3. **Legacy `report-uri` wrapper:** `{ "csp-report": CspReportBodySchema }` (`.strict()`)
  4. **Bare report body:** `CspReportBodySchema` (`.strict()`)

  `CspReportBodySchema` accepts standard kebab-case and camelCase CSP fields (`document-uri`/`documentUri`/`documentURL`, `violated-directive`/`violatedDirective`, `blocked-uri`/`blockedUri`/`blockedURL`, `source-file`/`sourceFile`, `line-number`/`lineNumber`, `column-number`/`columnNumber`, `effective-directive`/`effectiveDirective`, `original-policy`/`originalPolicy`, `disposition`, `referrer`, `status-code`/`statusCode`, `sample`, `script-sample`/`scriptSample`) and requires at least one defined field. Unknown keys are rejected.

#### Response

- **`204 No Content`:** Empty response body with CORS headers.

#### Status Codes

| Status | Condition                                                            |
| ------ | -------------------------------------------------------------------- |
| `204`  | Valid CSP report(s) accepted and logged, or `OPTIONS` CORS preflight |
| `400`  | Invalid JSON or schema validation failure (`"Bad Request"`)          |
| `405`  | Non-`POST` method                                                    |
| `429`  | Rate limit exceeded                                                  |
| `503`  | Rate-limit Blobs storage failure (fail-closed)                       |

#### Cache Headers

None set by handler (default `withCors` headers only).

#### Environment Variables

`SITE_URL`, `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`.

---

### 5. Health Check

- **Live path:** `/.netlify/functions/health`
- **Handler:** `netlify/functions/health.ts`
- **Allowed methods:** `GET` (`OPTIONS` handled by `withCors`; handler does not enforce method restriction on other verbs)
- **Auth & anti-abuse:** Public anonymous uptime monitoring probe; rate-limited to **60 requests / 1 minute** per IP.

#### Request

No request body or query parameters.

#### Response (`HealthSuccessSchema`)

- **`200 OK`:**

  ```json
  {
    "ok": true,
    "data": {
      "status": "healthy",
      "timestamp": "2026-12-14T11:27:00.000Z",
      "environment": "production",
      "checks": {
        "server": "ok"
      },
      "responseTime": 1
    }
  }
  ```

  `data.environment` is resolved by `getEnvironmentContext()` (`Netlify.env.get('CONTEXT')` → `process.env.CONTEXT` → `'unknown'`).

#### Status Codes

| Status | Condition                                      |
| ------ | ---------------------------------------------- |
| `200`  | Service healthy                                |
| `204`  | `OPTIONS` CORS preflight                       |
| `429`  | Rate limit exceeded (60 req / 1 min)           |
| `500`  | Unhandled server error                         |
| `503`  | Rate-limit Blobs storage failure (fail-closed) |

#### Cache & Custom Headers

- `Cache-Control: no-cache, no-store, must-revalidate`
- `X-Health-Check: true`

#### Environment Variables

`CONTEXT`, `SITE_URL`, `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`.

---

### 6. Google Reviews

- **Live path:** `/api/reviews` (overridden via `export const config = { path: '/api/reviews' }`)
- **Handler:** `netlify/functions/reviews.ts`
- **Frontend caller:** `astro/src/lib/reviews.ts`
- **Allowed methods:** `GET` (`OPTIONS` handled by `withCors`; handler does not enforce method restriction on other verbs)
- **Auth & anti-abuse:** Public read-only endpoint; rate-limited to **10 requests / 1 minute** per IP.

#### Request

No request body or query parameters.

#### Blobs Caching & Stale-Fallback Behavior

Because `Netlify-CDN-Cache-Control` edge caching was observed not to hit on this function, Netlify Blobs is the authoritative cache layer:

- **Store & key:** `BlobCacheAdapter` on store `reviews-cache`, key `gmb-reviews`.
- **TTL:** 6 hours (`BLOB_TTL_MS = 6 * 60 * 60 * 1000`), bounding upstream Google Places API (New) Place Details calls (`shared/placesReviews.ts`, 3s timeout, up to 2 retries) to at most ~4 calls/day.
- **Resolution flow (`data.source`):**
  1. **`'cache'` (`200`):** If `gmb-reviews` exists in Blobs and `Date.now() - Date.parse(fetchedAt) < 6h`, serves the cached payload immediately without calling Google Places.
  2. **`'live'` (`200`):** If missing or expired, fetches fresh data from Google Places API using `GOOGLE_PLACES_API_KEY`, writes it to `reviews-cache`/`gmb-reviews`, and returns it with `source: 'live'`.
  3. **`'stale'` (`200`):** If the Google Places fetch fails (network error, missing key, timeout) and any prior cached payload exists in Blobs, serves the stale cached payload with `source: 'stale'` instead of failing.
  4. **No cache fallback (`502`):** If the Google Places fetch fails and no cached payload exists in Blobs, returns `502 Bad Gateway` (`{ "ok": false, "error": "Reviews temporarily unavailable" }`).
- **Static build fallback:** If `/api/reviews` is unreachable or returns an error on the client, `astro/src/lib/reviews.ts` keeps the static build-time snapshot from `astro/src/data/reviews.json` rendered in the page.

#### Response (`ReviewsSuccessSchema`)

- **`200 OK`:**

  ```json
  {
    "ok": true,
    "data": {
      "rating": 4.9,
      "userRatingCount": 120,
      "reviews": [
        {
          "author": "Jane Doe",
          "authorUri": "https://www.google.com/maps/contrib/...",
          "rating": 5,
          "text": "Fast and friendly service.",
          "relativeTime": "2 weeks ago",
          "publishTime": "2026-11-30T15:00:00Z"
        }
      ],
      "fetchedAt": "2026-12-14T11:00:00.000Z",
      "source": "cache"
    }
  }
  ```

  `reviews[].authorUri` (when present and non-empty) must start with `http://` or `https://`. `data.source` is one of `'live' | 'cache' | 'stale'`.

#### Status Codes

| Status | Condition                                                                                                  |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| `200`  | Reviews served (`source`: `'cache'`, `'live'`, or `'stale'`)                                               |
| `204`  | `OPTIONS` CORS preflight                                                                                   |
| `429`  | Rate limit exceeded                                                                                        |
| `502`  | Upstream Google Places fetch failed and no cached Blobs entry exists (`"Reviews temporarily unavailable"`) |
| `503`  | Rate-limit Blobs storage failure (fail-closed)                                                             |

#### Cache Headers

On all `200` responses:

- `Cache-Control: public, max-age=0, must-revalidate`
- `Netlify-CDN-Cache-Control: public, max-age=3600, stale-while-revalidate=86400` (best-effort edge hint; correctness relies on Blobs)

#### Environment Variables

`GOOGLE_PLACES_API_KEY`, `SITE_URL`, `NETLIFY_SITE_ID`, `NETLIFY_AUTH_TOKEN`.

---

## Related Documentation

- [docs/SECURITY.md](./SECURITY.md) — Security posture, CSP monitoring, secret rotation, and Rule 7 PR disclosure policy
- [docs/ENVIRONMENT.md](./ENVIRONMENT.md) — Environment variable inventory and secret hygiene
- [CONTRIBUTING.md](../CONTRIBUTING.md) — Development workflow and serverless PR authorization disclosures
- [AGENTS.md](../AGENTS.md) — Repository guardrails (Rules 2, 3, 4, 7, and 8)
