# SigneBML becomes the editor; changes reach viewers through releases

- Date: 2026-12-18
- Status: accepted
- Area: architecture

## Context
The UPF-GTI team built SigneBML (eBML editor and avatar viewer) on its own copy of the
fitxa data. Both teams agreed to merge: one dictionary database, their app for
editing, ours for viewing, and edits published in batches instead of going live.

## Decision
- SignBank's backend and database are the only data source. SigneBML (separate repo,
  served under `/ebml/` on the same origin) uses our API and login. Their converter
  becomes an internal stateless service behind `GET /api/glosses/:id/ebml`.
- Roles: `ADMIN` (users, edit, publish), `EDITOR` (edit), `USER` (view only). The
  SignBank frontend drops all editing UI and the gloss-request workflow.
- One shared draft per gloss: the current normalized tables, edited in place, with
  status `DRAFT`/`READY`. Published content is an immutable JSON `GlossRevision`, and
  `DictionaryEntry` points to the active one. The viewer reads only revisions.
- Admins publish a selection of changed glosses as a `DictionaryRelease`. Archiving is
  a change like any other. Rollback moves the pointers back.
- Links between glosses point to `GlossData.id` and are resolved when read, so
  republishing a target never breaks the glosses that link to it.
- Concurrent edits: presence notice, change polling and optimistic locking
  (`draftVersion`, `409 Conflict`).

## Rejected alternatives
- Two databases (editing and production): copying related rows between databases,
  two schemas to migrate, no cheap rollback or history.
- Copying the normalized rows on every edit: every child table would need versioning
  and every query a filter for the active copy.
- Per-user change sets with merge or locks: they add little for a small team. A shared
  draft with a release selection screen covers the need.
- Porting the Python converter to TypeScript: the other team owns and tunes it.

## Consequences
- Details: `docs/signebml-integration/` (workflow, database migration, feature gaps,
  known issues, frontend framework, import comparison).
- The bulk import must create drafts, not published entries.
- Video files can only be deleted when no draft or revision references them.
- The fitxa fields agreed but never implemented (categories, valency, key signs, …)
  must exist before SigneBML switches to our API.
