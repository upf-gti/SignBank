# SignBank design overview

SignBank is the online dictionary of Catalan Sign Language (LSC): glosses with sign
videos, phonology, definitions, examples, translations and relations between signs.
Every page and API call requires an account. SigneBML, built by the UPF-GTI team, is
becoming the editing application on top of the same backend.

## Pillars
- One source of dictionary data: the SignBank database.
- Viewers only ever see published content. Editing never changes it directly.
- Phonology uses a managed catalog of codes, not free text.

## Current design
- **Viewer (SignBank frontend):** search with phonology facets, gloss detail. The
  editing UI and gloss requests are being removed in favour of SigneBML.
- **Editor (SigneBML, separate repo, `/ebml/`):** edits glosses, reviews phonology per
  parameter, generates eBML and plays it on a 3D avatar. Access: `ADMIN`, `EDITOR`.
  A review flags a field with an optional suggested catalog value and notes; a gloss
  can be marked accepted. Round 1 of the integration covers read, reviews and eBML;
  drafts and releases come in round 2.
- **Editorial workflow:** one shared draft per gloss (`DRAFT`/`READY`). Admins publish
  a selection as a dictionary release of immutable JSON revisions. See
  `docs/signebml-integration/editorial-workflow.md`.
- **Admin:** user management, phonology catalog, bulk import of fitxa JSON.

## Architecture
- NestJS + Prisma + PostgreSQL backend, Vue 3 + Quasar frontend, Typesense search,
  Dufs file storage, nginx in front. Same-origin cookies for refresh tokens and media.
- eBML converter (Python, owned by UPF-GTI) runs as a stateless internal service called
  only by the backend. It stays in Python and in their repository; SignBank does not
  port it.
- Typesense: a live-synced draft index, and a published index behind an alias that is
  swapped at each release.

## Out of scope
- Two separate databases for editing and production (see decision log).
- Per-user change sets.

## Open questions
- Whether dictionary occurrences and frequency scores are needed.
- Whether "other glosses" (alternative names) are imported as searchable names.
- SigneBML framework: Vue is recommended, pending the other team's agreement.

## Decision log
See `log/`, newest last.
- [SigneBML becomes the editor; changes reach viewers through releases](log/2026-12-18-signebml-editor-and-dictionary-releases.md)
- [API contract for SigneBML](log/2026-12-18-signebml-api-contract.md)
- [SigneBML reviews keep suggested values; integration starts with read, reviews and eBML](log/2026-12-21-signebml-reviews-and-round-one.md)
- [The eBML converter gets fitxa wording from a table generated from its own dataset](log/2026-12-21-ebml-converter-vocabulary.md)
- [The eBML converter stays a separate Python service owned by UPF-GTI](log/2026-12-21-ebml-converter-stays-python.md)
