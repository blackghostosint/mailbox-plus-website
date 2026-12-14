# Mailbox Plus Knowledge Base — Authoritative Spec

This file defines the ONLY allowed structure for the Mailbox Plus website chatbot knowledge base.

The AI must:

- Create files exactly as specified
- Not invent fields
- Not remove required fields
- Not populate business facts unless explicitly instructed

The chatbot is retrieval-only.

Rule:
No non-FAQ content (micro-problems, services, policies) may be added until all FAQ categories are fully ingested and retrieval tests pass.

---

## Schema Contract (`scripts/validate-kb.ts`)

All seven Zod schemas below use `z.strictObject(...)`, so any unknown or extra properties are rejected during validation (`npm run check:kb`).

### 1. `SourceSchema`

Defines a source citation on a knowledge base entry:

- `type`: `string` (required, non-empty)
- `url`: `string` (required, valid URL)
- `lastVerified`: `string` (required, non-empty date string)

### 2. `ConfidenceSchema`

Defines per-entry similarity configuration:

- `minimumSimilarity`: `number` (required, `0` to `1` inclusive)
- `requiresExactMatch`: `boolean` (required)

### 3. `ConstraintsSchema`

Defines behavioral guardrails for an entry:

- `requiresHuman`: `boolean` (required)
- `disallowedFollowups`: `string[]` (required)

### 4. `EscalationSchema`

Defines escalation metadata for an entry:

- `enabled`: `boolean` (required)
- `message`: `string` (required)

### 5. `KBEntrySchema`

Defines a single entry in [`knowledge/kb.entries.json`](./kb.entries.json):

- `id`: `string` (required, non-empty, unique across all entries)
- `intent`: `string` (required, non-empty)
- `title`: `string` (required, non-empty)
- `questionVariants`: `string[]` (required, at least 1 non-empty string)
- `answer`: `string` (required, non-empty)
- `confidence`: `ConfidenceSchema` (required)
- `sources`: `SourceSchema[]` (required)
- `constraints`: `ConstraintsSchema` (required)
- `escalation`: `EscalationSchema` (required)
- `tags`: `string[]` (required)
- `searchText`: `string` (required, non-empty)

### 6. `KBSchema`

Defines the root structure of [`knowledge/kb.entries.json`](./kb.entries.json):

- `entries`: `KBEntrySchema[]` (required, at least 1 entry; duplicate `id` values are rejected)

### 7. `KBMetaSchema`

Defines the root structure of [`knowledge/kb.meta.json`](./kb.meta.json):

- `site`: `string` (required, non-empty, must not contain `PLACEHOLDER`)
- `lastBuiltAt`: `string` (required, non-empty valid ISO 8601 date string, must not contain `PLACEHOLDER`)
- `contentVersion`: `string` (required, non-empty, must not contain `PLACEHOLDER`)
- `embeddingModel`: `string` (required, non-empty, must not contain `PLACEHOLDER`, must match `EMBEDDING_MODEL` in [`knowledge/retrieval-core.ts`](./retrieval-core.ts))
- `allowedIntents`: `string[]` (required, at least 1 non-empty string)
- `fallbackResponse`: `string` (required, non-empty, must not contain `PLACEHOLDER`, must match `FALLBACK_RESPONSE` in [`knowledge/retrieval-core.ts`](./retrieval-core.ts))

---

## Validation

Run `npm run check:kb` (invoked automatically by `npm run audit:quality`) to validate:

1. [`knowledge/kb.entries.json`](./kb.entries.json) against `KBSchema` and unique entry IDs
2. [`knowledge/kb.meta.json`](./kb.meta.json) against `KBMetaSchema` and runtime constants
3. [`knowledge/embeddings.json`](./embeddings.json) model metadata, vector dimensions, and corpus key coverage
4. Synchronization between the knowledge specifications, retrieval constants, test counts, Zod schemas, and canonical store hours in [`docs/SOURCE_OF_TRUTH.md`](../docs/SOURCE_OF_TRUTH.md)
