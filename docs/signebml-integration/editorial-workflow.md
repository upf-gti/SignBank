# Editorial workflow

How editors change the dictionary and how those changes reach the public SignBank
viewer. The data model behind it is in [database-versioning.md](database-versioning.md).

## Roles

| Role | SignBank viewer | SigneBML editor | Publish releases | Manage users |
|---|---|---|---|---|
| `USER` | Yes (published content only) | No | No | No |
| `EDITOR` | Yes | Yes | No | No |
| `ADMIN` | Yes | Yes | Yes | Yes |

Only admins publish for now. Letting editors publish later is a permission change only.

## Principles

1. **Editing never changes what viewers see.** Viewers only read published revisions.
2. **One shared draft per gloss.** Everyone edits the same draft. There are no
   personal copies or change sets, so there is nothing to merge.
3. **Everything visible goes through a release.** That includes creating, editing,
   archiving and un-archiving a gloss.
4. **Published revisions are immutable.** They are history, and rolling back means
   pointing to an older one.

## Lifecycle of a gloss

```
           edit                      mark ready                 admin publishes
published ─────► draft (DRAFT) ──────────────► draft (READY) ──────────────────► new published revision
                      ▲                              │
                      └────────── any edit ──────────┘   (back to DRAFT)
```

- A gloss **has pending changes** when its draft differs from its published revision
  (content hash comparison). New glosses have no published revision yet.
- Editors mark a gloss `READY` when they are done.
- **Any edit to a `READY` gloss sets it back to `DRAFT`.** A gloss is never published
  half-changed while marked as finished.
- **Discard changes** resets the draft to the published content.

## Releases

The admin opens the release screen:

1. It lists every gloss with pending changes: gloss, status (`DRAFT`/`READY`), last
   editor and date, and a link to its diff.
2. `READY` glosses are preselected, `DRAFT` glosses are not. The admin adjusts the
   selection and can filter by status, editor or date.
3. **Link check.** It warns when a selected gloss links (relation, minimal pair,
   compound part) to a gloss that is neither published nor in the selection.
4. The admin adds release notes and publishes. In one transaction, each selected
   draft is frozen as a new revision, the published pointers move, and the published
   search index is rebuilt and swapped in.

**Rollback.** One gloss can be reverted to an earlier revision, and a whole release by
moving each of its glosses back to the revision it replaced. A rollback is itself
recorded as a release.

## Links between glosses

Relations, minimal pairs and compound parts point to the gloss **identity**, never to a
specific revision. They are resolved when read:

- The viewer resolves a link to the target's **current published revision**. When the
  target is republished, every gloss linking to it shows the new name and video
  without being republished itself.
- The editor resolves links against drafts.
- A target that was never published shows as plain text without a link in the viewer.
  An archived target is hidden.
- **Reverse relations** (B shows "synonym of A" when A declares it) are computed when
  read from published data, so they never need to be kept in sync by hand.

## Viewing the published version while editing

The gloss editor offers three views:

- **Published**: the active revision, read-only. This is "the original".
- **Draft**: the editable version.
- **Differences**: a field-by-field comparison of the two.

It also offers **History**: the list of published revisions with date, publisher and
release, each viewable.

## Concurrent editing

Two people may open the same gloss. Three mechanisms together keep work from being
lost silently.

1. **Presence notice (soft lock).** Opening a gloss for editing registers
   "Ana is editing", refreshed by a heartbeat every 20 s and expiring after 2 minutes
   without one. Other editors see a banner. It informs and does not block: a forgotten
   tab must never lock a gloss.
2. **Change notice.** While a gloss is open, the editor polls its draft version every
   ~20 s (a single lightweight request). If someone else saved, it shows
   "This gloss was changed by Ana. Reload or Compare". Polling is enough for a small
   team, and SignBank has no WebSocket infrastructure today. Server-sent events can
   replace it later without changing the API. While editing, the presence heartbeat
   returns the same version, so it is still one request.
3. **Optimistic locking (the guarantee).** Every write includes the draft version the
   client loaded. If the draft changed in between, the backend answers
   `409 Conflict` with the current version. The editor then shows the user's unsaved
   values next to the server's, so they can re-apply what they need. The last writer
   never overwrites someone else's change without seeing it.

## What changes in the SignBank viewer

- All editing UI is removed: gloss requests, the request review page and the edit
  forms on the gloss page.
- It reads only published revisions and the published search index.
- Admin pages (users, phonology catalog, bulk import) stay until SigneBML covers them.
