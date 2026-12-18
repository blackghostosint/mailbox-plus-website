## Summary

Fast-track CTR surgery on live GSC evidence. **Metadata-only by design** — title, description, `articleType`, `quickAnswer`, keywords, FAQ additions, author attribution, and `lastModified` only; `pubDate` preserved. Three minimal body touch-ups were required because `--strict` hard-fails the legacy file once it is dirty (all gates apply as for a new article): one vetted store-library photo (`articles/store-library/mailbox-wall/wall-01.webp`, key already in `content/store-photos.json`), one internal article link, and two unverified-figure softenings (details under Fact-Check).

## Diagnosis (90d GSC, 2026-09-19 → 2026-12-17, page-filtered)

283 impressions, **6 clicks**. Head query **"how do snowbirds and people who split time between two states handle their mail year round"** — 72 imp @ pos 7.2, **0 clicks**; variants "how do snowbirds handle mail" (49 @ 8.3) and "how do snowbirds get their mail" (43 @ 7.9) equally unanswered. The old title ("Snowbirds: Stop Losing Mail While You're in Florida") is a slogan that never answers the question — same title-suppression pattern fixed on `virtual-mailbox-vs-real-local-mailbox` (PR #1137). Secondary cluster: "anytime mailbox or stable worth it for snowbirds who split time between two states" (27 imp @ 9.0) — now served by a keyword + a new in-body link to `/articles/anytimemailbox-cost-comparison/`.

Changes:
- title → "How Do Snowbirds Handle Their Mail? The 30-Day Problem and the Fix" (question-shaped, matches the head query)
- description → verdict-shaped with the 30-day/12-month mechanism and the $15 anchor
- `articleType: guide` + `quickAnswer` (76 words; concrete 30 days / 12 months / $15 figures) — AI Overview / snippet citation target
- keywords retargeted to the live query cloud (5, head-query phrasings first)
- 4 FAQs (2 on the head query + USPS hold limit, 1 on carrier packages not being forwarded, 1 local-intent) — all body-grounded or live-USPS-verified
- `author: 'Reviewed by Frank Schwarz, COO'`, `relatedServices` trailing slashes, `lastModified` bumped

## Fact-Check

Receipt: `.factchecks/snowbird-mail-solutions-ohio.factcheck.md` (18 rows, all ✅) + `.factchecks/snowbird-mail-solutions-ohio.sources.json` (22 registered numbers, 5 scope rules). USPS facts pulled LIVE from `usps.com/manage/hold-mail.htm` and `usps.com/manage/forward.htm` on 2026-12-18 (Hold Mail 3–30 days; standard forwarding 12 months; extended forwarding 6/12/18-month increments; temp COA 15 days–1 year; COA lead time 7-10 business days; Marketing Mail not forwarded; piece-by-piece forwarding). Drive distance "1,200 miles" verified against live OSRM routes (Concord Township → Naples 1,228 mi / Fort Myers 1,243 mi).

Two legacy figures failed verification and were fixed rather than registered:
- "adds $20 or $30 a month" (national-forwarding fee total, invented) → softened to "a bill that quietly grows every month"; scope rule added to `sources.json` so it cannot return.
- "waiting two weeks for forwarding to actually start" → replaced with USPS's official "7-10 business days for it to go into effect."

**Copy review: 83/100 PASS** (deepseek/deepseek-v4.1-flash, hard floor 70; ≥82 passes clean). The CLI's advisory borderline rescore (moonshotai/kimi-k2.6) returned 62/100 on its harsher scale — advisory critiques only, above its 60 hard-veto floor; the gate score remains flash 83/100. Review budget closed (2 runs). Score is on the final content of this PR minus the two post-review metadata accuracy fixes (the reviewer's own [2]/[4] "expire mid-trip" corrections, applied verbatim as the reviewer prescribed — no new claims introduced).

## Review Feedback (83/100)

Remaining reviewer objections — all body-prose items; the body is out of scope for this fast-track surgery, so they are carried here for the next full-voice pass rather than patched:

1. Opening's abstract emotional contrast ("It's the difference between a winter that feels like a vacation and a winter spent chasing paperwork by phone") — sensory_grounding. Reviewer's concrete replacement already suggested.
2. "That list is, in one sentence, a private mailbox at a local store." — brochure phrasing / one_person_ear.
3. CTA "Ten minutes, two forms of ID…" — transactional; wants the permission-slip framing ("You don't need to have it all figured out before you walk in.").
4. "Picture the version where it works." — throat-clearing transition; cut and start on the lanai scene directly.

Advisory (kimi-k2.6, 62/100 harsher scale): same body items weighted heavier plus tone notes; nothing new in metadata.

## Business Claims — Rule 3 (owner sign-off required)

- "Mail-only boxes start at $15 a month." [pricing] ✅ approved — backed by `docs/SOURCE_OF_TRUTH.md` §4 / `content/approved-store-claims.json` (Personal tiers $15/$25/$30/$40, month-to-month)
- "package plans ($25 a month) add carrier deliveries, signed for when required" [pricing + signing] ✅ approved — SOT §4 ("Small · +10 Packages $25/mo — all 4 carriers deliver, we sign if required"), "when required" qualifier kept
- "a private mailbox … holds everything for as long as you keep the box" / "month-to-month, no term commitment" [contract terms] ✅ approved — SOT §4 canonical wording
- "Setup takes about ten minutes with USPS Form 1583 and two forms of ID" [service figure] ✅ approved — SOT §4 ("~10 minutes", two valid forms of ID)
- "We notify you within four hours of mail arriving." [service figure, legacy body unchanged] ✅ approved — SOT §4 ("Free 4-hour text + email notifications" on package-receiving tiers)
- "we bundle it up and send it to your Florida address, weekly, bi-weekly, monthly" [service, legacy body unchanged] ✅ approved — SOT §4 ("Mail Forwarding: Offered")
- "7554 Fredle Drive, # your box number, Concord Township, OH 44077" [address] ✅ approved — SOT §1 canonical
- No superlatives, no competitor categorical claims, no packing guidance in the touched copy. USPS figures (30 days / 12 months / 6-12-18 months / 15 days / 7-10 business days) are live-carrier facts, not store claims — receipt rows 1–9.

authorship: article-writer-bot (in-house)
Repairs are handled in-session by Hermes + the owner — never wait for or reassign this PR to external agents (Jules, Codex, bots).
