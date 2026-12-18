# API contract for SigneBML

- Date: 2026-12-18
- Status: accepted
- Area: architecture

## Context
SigneBML moves from its own JSON files to the SignBank API. Both teams need one
agreed contract before either side builds against it.

## Decision
- The contract lives in `docs/signebml-integration/api-contract.md` (guide) and
  `openapi.yaml` (OpenAPI 3.1). Each operation is marked existing, changed or new.
- Existing edit endpoints keep their paths. They gain `EDITOR` access and optimistic
  locking. Only `POST /example-translations/{exampleId}` moves, to
  `POST /examples/{exampleId}/translations`, because its path clashed with
  `PUT /example-translations/{id}`.
- Optimistic locking uses `ETag` / `If-Match` with the gloss `draftVersion`. A stale
  write gets 409 with the current version and last editor. A missing `If-Match` gets 428.
- The presence heartbeat (`PUT /glosses/{id}/presence`, every 20 s) also returns the
  draft version, so it doubles as the change poll. Several editors can be present at
  once (`GlossPresence` table).
- `GET /glosses/{id}` always returns the published revision. Drafts, diffs and history
  have their own endpoints for `EDITOR` and `ADMIN`.
- Publishing sends the draft version the admin reviewed for each gloss. Changes made
  after the review make the whole release fail with 409.
- Hand-corrected eBML is stored per `VideoData`, the unit the converter works on.
- The converter takes the fitxa field names it already uses, with values translated
  from catalog codes through their Global SignBank aliases.

## Rejected alternatives
- Renaming every edit route under `/glosses/{id}/...`: cleaner, but it rewrites working
  controllers and tests for little gain.
- A version field in each request body: it mixes locking into every DTO, and some
  writes (DELETE) have no body.
- 412 Precondition Failed for stale writes: correct for `If-Match`, but 409 with a body
  is what the editorial workflow already describes and clients handle it the same way.

## Consequences
- Every gloss write path must go through one helper that checks and bumps the version.
- The SignBank frontend loses `/gloss-requests`, the archive endpoints and
  `GET /gloss-data/{id}`, together with its editing UI.
