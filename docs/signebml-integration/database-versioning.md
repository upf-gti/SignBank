# Database: drafts, published revisions and migration

Schema changes needed for the [editorial workflow](editorial-workflow.md) and the
SigneBML integration, and a migration plan that keeps every existing gloss intact.

## Approach

- **One database.** Two databases (editing and production) were rejected. Publishing
  100 glosses would mean copying related rows across databases (glosses, videos,
  phonology, relations, compounds) while keeping ids and foreign keys consistent. There
  would also be two schemas to migrate, and no cheap rollback or history.
- **The current tables become the draft.** `GlossData` and its children (`Definition`,
  `Example`, `GlossTranslation`, `SignVideo`, `VideoData`, `CompoundPart`,
  `RelatedGloss`, `MinimalPair`) stay as they are and are edited in place. Edits never
  copy rows, so **`GlossData.id` is already a stable gloss identity**, and every
  existing link keeps pointing to the right gloss.
- **Published content is an immutable JSON snapshot per gloss** (`GlossRevision`).
  The viewer reads only snapshots. `DictionaryEntry` (one per gloss today) holds the
  pointer to the active revision.

## Target model

Prisma sketch. Names are indicative.

```prisma
enum Role        { ADMIN EDITOR USER }
enum DraftStatus { DRAFT READY }
enum ReleaseAction { PUBLISH ARCHIVE UNARCHIVE ROLLBACK }

model GlossData {
  // existing fields and relations unchanged
  draftStatus        DraftStatus @default(DRAFT)
  draftVersion       Int         @default(0)   // optimistic lock, +1 on every write to the gloss or its children
  draftHash          String?                   // hash of the draft content, updated on every write
  archived           Boolean     @default(false) // desired state; applied by the next release
  lastEditedById     String?
  lastEditedAt       DateTime?
  // new content fields, see "Content fields" below
  revisions          GlossRevision[]
}

model DictionaryEntry {
  // existing: id, glossDataId (unique), status PUBLISHED | ARCHIVED
  publishedRevisionId String?        @unique
  publishedRevision   GlossRevision? @relation(...)
}

model GlossRevision {
  id            String   @id @default(uuid())
  glossDataId   String
  version       Int                      // 1, 2, 3… per gloss
  schemaVersion Int                      // version of the snapshot format
  content       Json                     // JSONB
  contentHash   String
  releaseId     String
  createdAt     DateTime @default(now())
  @@unique([glossDataId, version])
}

model DictionaryRelease {
  id            String   @id @default(uuid())
  version       Int      @unique
  notes         String?
  publishedAt   DateTime @default(now())
  publishedById String
  changes       ReleaseChange[]
}

model ReleaseChange {               // what each release did, needed to roll a whole release back
  id             String        @id @default(uuid())
  releaseId      String
  glossDataId    String
  action         ReleaseAction
  fromRevisionId String?
  toRevisionId   String?
}

model GlossPresence {              // "Ana is editing"; rows older than 2 minutes are ignored
  glossDataId String
  userId      String
  since       DateTime @default(now())
  heartbeatAt DateTime
  @@id([glossDataId, userId])
}

model PhonologyReview {             // SigneBML flagged field; internal, never published. Built.
  id           String               @id @default(uuid())
  videoDataId  String
  field        PhonologyReviewField // one of the 13 phonology fields
  suggestionId String?              // suggested PhonologyValue of the field's dimension
  notes        String               @default("")
  updatedById  String?              // SET NULL when the user is deleted
  updatedAt    DateTime             @updatedAt
  @@unique([videoDataId, field])
}
// Also built: GlossData.reviewAccepted, reviewAcceptedById, reviewAcceptedAt.
```

Hand-corrected eBML: `VideoData.ebml Json?`, part of the draft and of the snapshot.
It lives on `VideoData` because the converter works per phonology record and compound
parts have their own ([api-contract.md](api-contract.md#ebml)).

### Content fields

The fitxa import requirements decided to store these (§2.1). The scraper JSON already
carries them, and SigneBML displays them ([import-comparison.md](import-comparison.md)):

| Field | Storage |
|---|---|
| Semantic categories | `Category { name unique }` + `GlossDataCategory` (many-to-many) |
| Valency | `GlossData.valency String?` |
| Key signs | `KeySignGroup { glossDataId, position, glosses String[], comment String? }` |
| Corpus forms | `GlossData.corpusForms String[]` |
| Named entity | `GlossData.namedEntity String?` |
| Simultaneous morphology | `SimultaneousMorpheme { glossDataId, position, gloss, type, meaning }` |
| Abbreviated morphology | `AbbreviatedMorpheme { glossDataId, position, gloss, type, role }` |
| Other glosses (alternative names) | `GlossData.alternativeGlosses String[]`, indexed for search |
| Internal notes | `GlossData.internalNotes String?` (replaces the use of `editComment`) |

## Snapshot content

- **One serializer** builds the snapshot. It produces the same shape the viewer
  needs, the current `GET /glosses/:id` response, minus internal data (reviews,
  internal notes, draft fields).
- **`schemaVersion`** is stored in each revision. When the snapshot format changes, the
  reader handles older versions. Old revisions are never rewritten.
- **Links** (relations, minimal pairs, compound parts) store the target `glossDataId`,
  plus the target name at publish time as a fallback. They are resolved when read,
  against the target's current published revision.
- **Phonology** stores catalog codes and the labels at publish time. The viewer shows
  the current catalog label for the code, and falls back to the stored label if the
  value was deleted. Catalog edits are global and immediate; they are not part of
  releases.
- **Hash.** SHA-256 of the canonical JSON (sorted keys), excluding timestamps and child
  row ids. The bulk import recreates child rows, which changes their ids without
  changing the content, so ids must not count as changes.
- **Size.** Roughly 5–10 KB per gloss, so 20–45 MB for the full dictionary. Only changed
  glosses get new revisions, so growth follows the amount of editing.

## Reads and search

- Viewer endpoints (`USER`): `DictionaryEntry` with status `PUBLISHED` →
  `publishedRevision.content`, plus a batch query that resolves link targets to their
  published names.
- Editor endpoints (`EDITOR`, `ADMIN`): the current normalized tables, as today.
- Typesense:
  - `glosses_draft` keeps today's live sync from `typesense.subscriber`.
  - `glosses_v<N>` is built from revisions at publish time and exposed through the
    alias `glosses_published`, which switches atomically.

## Writes and concurrency

- Every write endpoint that touches a gloss or one of its children takes the
  `draftVersion` the client loaded in the `If-Match` header
  ([api-contract.md](api-contract.md#optimistic-locking)).
- A single helper in the same transaction checks the version, increments it,
  recomputes `draftHash`, sets `lastEditedBy/At`, and resets `draftStatus` to `DRAFT`.
  A mismatch answers `409 Conflict`.
- Endpoints keyed by child ids (definitions, examples, translations, sign videos)
  already resolve their `glossDataId` in `GlossAccessService`, so they can share it.
- **Video files.** Deleting a video only unlinks it from the draft. A cleanup job
  deletes files that no draft row and no revision references. Today
  `VideosService.deleteVideo` removes the file immediately (see
  [known-issues.md](known-issues.md) R4).

## Migration plan

The pattern is expand, backfill, switch, contract. Each step is deployed and verified
on its own.

### 0. Rehearsal

- Take a `pg_dump` of production and restore it into a staging database.
- Run steps 1–3 there and compare counts and sample glosses before and after. Repeat
  until clean.
- Take a fresh backup right before running the steps in production.

### 1. Expand (Prisma migration, additive only)

New enums, tables and nullable or defaulted columns, and the `EDITOR` role. No
existing column changes, and the running code ignores the new ones. Rollback is
reverting the code.

### 2. Backfill (idempotent script with `--dry-run`)

1. Create release v1, "Baseline".
2. For each `DictionaryEntry` (`PUBLISHED` and `ARCHIVED`):
   - Serialize the current gloss into `GlossRevision` version 1.
   - Set `publishedRevisionId`.
   - Set `draftHash` to the same hash, so no gloss starts with pending changes.
3. `GlossData` without a `DictionaryEntry` (open gloss requests) are listed in the
   dry-run report. Proposed handling:
   - `NOT_COMPLETED` and `WAITING_FOR_APPROVAL` stay as unpublished drafts.
   - `DENIED` ones are exported and deleted.
4. Migrate `glosa_reviews.json` into `PhonologyReview`:
   - Accept both the flat and the nested `{"review": …}` shapes
     ([known-issues.md](known-issues.md) C3).
   - Map each `suggestion` (a Global SignBank name) to a catalog code through the
     `aliases`, and `accepted` to `GlossData.reviewAccepted`. Unmapped suggestions keep
     the flag and go into the notes, never guessed.
   - Match cards by card id where possible. Matching by gloss name is ambiguous for 8
     names, so unmatched entries are reported, never guessed.
5. Verify:
   - Every `PUBLISHED` entry has a revision.
   - For a sample, the snapshot equals the current `GET /glosses/:id` output.
   - Row counts of all existing tables are unchanged.

The script can be undone by deleting the rows it created, which are tagged with the
baseline release.

### 3. Switch (code deploy)

- Viewer endpoints read revisions. Editing endpoints require `EDITOR`/`ADMIN` and
  version checks. The release endpoints go live.
- Build the first published Typesense collection and point the alias at it.
- **Bulk import writes drafts only.** It currently creates `DictionaryEntry` as
  `PUBLISHED` directly. Imported glosses then go through a release. Overwriting a
  gloss that has pending edits must warn.
- The SignBank frontend drops its editing UI.

### 4. Contract (after a stable period, irreversible)

- Export `GlossRequest` data to a JSON archive.
- Drop:
  - `GlossRequest`, `RequestStatus` and the request relations on `User`.
  - `DictionaryEntry.glossRequestId`.
  - The unused flags `isCreatedFromRequest`, `isCreatedFromEdit` and `currentVersion`
    on `GlossData` and `DictionaryEntry`.
  - `EditStatus`.
- Move `editComment` into `internalNotes`.

Only this step loses data, so it runs last and only after a fresh backup.

## Order relative to the full fitxa import

SignBank does not hold all fitxas yet. There are two options:

- **Run the full import before step 2**, so the baseline release is the complete
  dictionary.
- **Run it after step 3**, as drafts followed by a "Full import" release, so the import
  can be reviewed before it goes public.

The second is safer, but it needs the import changes of step 3 first.
