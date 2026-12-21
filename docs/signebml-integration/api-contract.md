# API contract for SigneBML

The SignBank backend API that SigneBML uses: the target after the integration. Each
endpoint is marked as **existing** (works today), **changed** (exists, but its access,
body or behaviour changes) or **new**. The machine-readable version is
[openapi.yaml](openapi.yaml). Both files describe the same contract; when they
disagree, fix the one that is wrong.

The workflow behind these endpoints is in [editorial-workflow.md](editorial-workflow.md)
and the data model in [database-versioning.md](database-versioning.md).

## Conventions

- **Base URL.** `/api` on the same origin as SigneBML (`https://<domain>/api`). nginx
  strips the prefix, so the backend routes have none. Paths below omit `/api`.
- **Format.** JSON in and out, except video upload (`multipart/form-data`). Ids are
  UUIDs. Dates are ISO 8601 in UTC.
- **Unknown fields.** Clients ignore response fields they do not know. Unknown request
  fields are stripped by the backend.
- **Compatibility.** There is no `/v1` prefix. Adding fields or endpoints is not a
  breaking change. Removing or renaming anything is agreed between both teams first.
- **Phonology values** are catalog codes (`CONF_5`, `EMPTY`), never labels. Labels in
  three languages come from `GET /phonology-values`.

### Errors

NestJS default shape:

```json
{ "statusCode": 400, "message": ["gloss must be a string"], "error": "Bad Request" }
```

`message` is a string, or an array of strings for validation errors. The draft
conflict response adds fields (see [Optimistic locking](#optimistic-locking)).

| Status | Meaning |
|---|---|
| 400 | Invalid body or query |
| 401 | Missing or expired access token. Refresh and retry once. |
| 403 | Role not allowed |
| 404 | Not found, or not visible to this role |
| 409 | Draft changed since it was loaded, or a uniqueness rule failed |
| 428 | Draft write without `If-Match` |
| 429 | Rate limit (login, refresh) |
| 502 | eBML converter failed or is unreachable |
| 503 | Search is unavailable |

## Authentication

1. `POST /auth/login` with `{ email, password }` returns
   `{ access_token, user: { id, username, email, role } }` and sets two cookies:
   `sb_refresh` (HttpOnly, path `/api/auth`) and `sb_media` (lets the browser load
   `/lscassets/...` videos).
2. Send `Authorization: Bearer <access_token>` on every other request. Keep the token in
   memory, never in `localStorage`.
3. The access token lives 15 minutes. On a 401, call `POST /auth/refresh` with no
   body (the cookie is sent automatically) and retry the request once. Refresh also
   renews both cookies. If refresh fails, go to the login screen.
4. On page load, call `POST /auth/refresh` to restore the session.
5. `POST /auth/logout` ends the session and clears both cookies.

SigneBML only lets in `ADMIN` and `EDITOR`. A `USER` who logs in is sent to the
SignBank viewer.

## Roles

| Role | Reads | Writes |
|---|---|---|
| `USER` | Published glosses, published search, catalog | None |
| `EDITOR` | Also drafts, diffs, history, draft search, reviews, eBML | Drafts, reviews, hand-corrected eBML, video upload |
| `ADMIN` | Everything | Also releases, users, catalog, bulk import |

## Optimistic locking

Every gloss has a `draftVersion` that grows by one on each write to the gloss or to any
of its children (definitions, examples, translations, sign videos, compound parts,
relations, minimal pairs, hand-corrected eBML, draft status).

- `GET /glosses/{id}/draft` returns it in the body (`draft.version`) and in the
  `ETag` header (`"17"`).
- Every draft write sends `If-Match: "17"`. Endpoints keyed by a child id
  (`PUT /examples/{id}`) still lock the whole gloss the child belongs to.
- A successful write returns the new version in `ETag`. The client stores it and sends
  it on the next write. Writes to one gloss are therefore sent one after another, never
  in parallel.
- If the gloss changed in between, the write is rejected with **409** and nothing is
  saved:

  ```json
  {
    "statusCode": 409,
    "error": "Conflict",
    "message": "This gloss was changed by someone else",
    "code": "DRAFT_CONFLICT",
    "currentVersion": 18,
    "lastEditedBy": { "id": "…", "username": "ana" },
    "lastEditedAt": "2026-12-18T10:42:07Z"
  }
  ```

  The editor then loads the current draft and shows the user's unsaved values next to
  the server's, so they can apply them again.
- A write without `If-Match` gets **428**.

Phonology reviews do not take part: they are internal notes per field, saved one field at
a time, and the last save wins.

## Presence and change notices

- `PUT /glosses/{id}/presence` every 20 s while the edit view is open. It marks the user
  as editing for 2 minutes and returns the gloss status (below).
- `DELETE /glosses/{id}/presence` when the edit view closes. A tab that closes without
  calling it simply expires.
- `GET /glosses/{id}/draft/status` every 20 s while a gloss is only being viewed.

Both return:

```json
{
  "version": 18,
  "status": "DRAFT",
  "lastEditedBy": { "id": "…", "username": "ana" },
  "lastEditedAt": "2026-12-18T10:42:07Z",
  "editors": [{ "id": "…", "username": "ana", "since": "2026-12-18T10:30:00Z" }]
}
```

When `version` is higher than the one the client loaded and the client did not make
that change, it shows "This gloss was changed by ana: Reload / Compare". `editors`
excludes the caller. The heartbeat doubles as the change poll, so an open editor sends
one request every 20 s.

## Endpoints

### Auth

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `POST /auth/login` | Public | Existing | Rate limited |
| `POST /auth/refresh` | Cookie | Existing | 60 per minute per IP |
| `POST /auth/logout` | Public | Existing | |
| `GET /auth/verify` | Any role | Existing | `{ valid, user: { id, email, role } }` |
| `GET /auth/profile` | Any role | Existing | |

### Catalog

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `GET /phonology-values` | Any role | Existing | `?dimension=`, `?includeInactive=`, `?withUsage=`. Includes `aliases`, which hold the Global SignBank names. |
| `POST`, `PATCH`, `DELETE /phonology-values/...` | `ADMIN` | Existing | Catalog edits are global and immediate, not part of releases |

### Search

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `GET /search` | Any role | Changed | New `index` parameter: `published` (default) or `draft` (`EDITOR`, `ADMIN`). Draft results add `draftStatus`, `hasPendingChanges`, `archived`, `reviewState` (`none`, `flagged` or `accepted`), `reviewedFields` and `reviewAccepted`, which can be filtered and faceted. |

Parameters: `query` (use `*` for all), `page`, `limit` (max 100), `filter_by`
(`field:='VALUE'` clauses joined by ` && `), `facet_by` (comma-separated fields). The
response is `{ hits, page, found, facet_counts }` from Typesense, with the gloss data in
`hits[].document`.

**Round 1.** There is one index, of published glosses, and no `index` parameter. Its
documents already carry `reviewState` (`accepted` when the gloss is accepted, else
`flagged` when any field of its own phonology is flagged, else `none`), `reviewedFields`
(the flagged field names) and `reviewAccepted`. Only `EDITOR` and `ADMIN` see them and may
filter or facet on them, for example `filter_by=reviewState:='flagged'` and
`facet_by=reviewedFields`. A `USER` gets documents without them and a 403 when filtering
or faceting on them. Saving or clearing a review, or accepting a gloss, reindexes the
gloss.

### Reading a gloss

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `GET /glosses/{id}` | Any role | Changed | Always the **published** revision. 404 if never published or archived. |
| `GET /glosses/{id}/draft` | `EDITOR`, `ADMIN` | New | Current draft, plus `draft` metadata and phonology reviews. Sends `ETag`. |
| `GET /glosses/{id}/draft/status` | `EDITOR`, `ADMIN` | New | Lightweight poll, see above |
| `GET /glosses/{id}/diff` | `EDITOR`, `ADMIN` | New | Field-by-field differences between draft and published |
| `GET /glosses/{id}/revisions` | `EDITOR`, `ADMIN` | New | Published revisions: version, date, publisher, release |
| `GET /glosses/{id}/revisions/{version}` | `EDITOR`, `ADMIN` | New | One revision's full content |

The published and draft bodies have the same shape, so one gloss card renders both.
The draft adds:

```json
"draft": {
  "version": 18,
  "status": "DRAFT",
  "hasPendingChanges": true,
  "isPublished": true,
  "archived": false,
  "lastEditedBy": { "id": "…", "username": "ana" },
  "lastEditedAt": "2026-12-18T10:42:07Z",
  "editors": []
}
```

Each `videoData` in the draft also carries `reviews` (one entry per flagged field) and
`ebml` (the hand-corrected eBML, or `null`). The gloss carries `review`, whether it was
accepted (see [Phonology reviews](#phonology-reviews)).

Reviews sit on the gloss's own phonology records: its sign videos and its inline
compound parts. A compound part linked to another gloss carries none; its reviews belong
to that gloss.

**Round 1.** `GET /glosses/{id}/draft` is built without drafts: it returns the current
tables in the `GET /glosses/{id}` shape plus `review` and `reviews`, with no `draft`
metadata, `ETag` or `ebml`. `GET /glosses/{id}` never includes review state.

**Links.** Relations, minimal pairs and compound parts carry the target gloss `id` and
its current name and video. In a published body they point to the target's published
revision. A target that was never published has `id: null` and only the stored name.

`GET /glosses/{id}/diff` returns a list of changes:

```json
{
  "isPublished": true,
  "changes": [
    { "path": "glossTranslations", "kind": "added", "after": { "language": "SPANISH", "translation": "casa" } },
    { "path": "glossVideos[0].videoData.location", "kind": "changed", "before": "FOREHEAD", "after": "CHIN" }
  ]
}
```

List items are matched by id, so reordering does not show up as a remove plus an add.

### Creating and managing a draft

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `POST /glosses` | `EDITOR`, `ADMIN` | New | `{ gloss, externalId? }`. Creates an unpublished draft. Replaces gloss requests. |
| `PATCH /glosses/{id}/draft` | `EDITOR`, `ADMIN` | New | `{ status?: "DRAFT" \| "READY", archived?: boolean }`. `If-Match`. Archiving is applied by the next release. |
| `POST /glosses/{id}/draft/discard` | `EDITOR`, `ADMIN` | New | Resets the draft to the published revision. `If-Match`. |
| `DELETE /glosses/{id}` | `EDITOR`, `ADMIN` | New | Only for glosses that were never published. `If-Match`. |

Any content write sets `status` back to `DRAFT`. `PATCH /glosses/{id}/draft` with only
`status` does not.

### Editing draft content

All writes require `EDITOR` or `ADMIN` and `If-Match`, and return the new `ETag`. Unless
noted, the body and response are the same as today; see [openapi.yaml](openapi.yaml).

| Method and path | Status | Notes |
|---|---|---|
| `PATCH /gloss-data/{id}/gloss` | Changed | Rename. Access and `If-Match`. |
| `PATCH /gloss-data/{id}` | New | `iconicity`, `valency`, `namedEntity`, `corpusForms`, `alternativeGlosses`, `internalNotes`, `categories` (names). Only the fields sent change. |
| `PUT /gloss-data/{id}/key-signs` | New | Replaces the list of key sign groups |
| `PUT /gloss-data/{id}/morphology` | New | Replaces simultaneous and abbreviated morphemes |
| `PUT /gloss-data/{id}/compound` | Changed | Access and `If-Match` |
| `POST /translations/gloss/{glossDataId}` | Changed | Access and `If-Match` |
| `PUT`, `DELETE /translations/{id}` | Changed | Access and `If-Match` |
| `POST /definitions/gloss/{glossDataId}` | Changed | Access and `If-Match` |
| `PUT`, `DELETE /definitions/gloss/{glossDataId}/{definitionId}` | Changed | Access and `If-Match` |
| `DELETE /definitions/gloss/{glossDataId}/{definitionId}/video` | Changed | Unlinks the video. The file stays until no draft or revision uses it. |
| `POST /definitions/{definitionId}/translations` | Changed | Access and `If-Match` |
| `PUT`, `DELETE /definitions/{definitionId}/translations/{translationId}` | Changed | Access and `If-Match` |
| `POST /examples/gloss/{glossDataId}` | Changed | Access and `If-Match` |
| `PUT`, `DELETE /examples/{id}` | Changed | Access and `If-Match` |
| `DELETE /examples/{id}/video` | Changed | Unlinks the video, as for definitions |
| `POST /examples/{exampleId}/translations` | Changed | Moved from `POST /example-translations/{exampleId}`, whose path clashed with `PUT /example-translations/{id}`. Access and `If-Match`. |
| `PUT`, `DELETE /example-translations/{id}` | Changed | Access and `If-Match` |
| `POST /sign-videos` | Changed | Access and `If-Match`. Body loses `videoDataId`, `minimalPairs` and `videos[].id`, which are ignored today. |
| `PUT /sign-videos/{id}` | Changed | Same body changes |
| `DELETE /sign-videos/{id}` | Changed | Access and `If-Match` |
| `POST /gloss-data/{glossDataId}/sign-videos/reorder` | Changed | Access and `If-Match` |
| `POST /gloss-data/sign-videos/{signVideoId}/videos/reorder` | Changed | Access and `If-Match` (camera angles) |
| `POST /gloss-data/{id}/relations` | Changed | Access and `If-Match`. The target may be an unpublished draft; the release link check warns about it. |
| `PATCH`, `DELETE /gloss-data/relations/{relationId}` | Changed | Access and `If-Match` |
| `POST /gloss-data/{id}/minimal-pairs` | Changed | Access and `If-Match` |
| `PATCH`, `DELETE /gloss-data/minimal-pairs/{pairId}` | Changed | Access and `If-Match` |
| `PUT /video-data/{videoDataId}/ebml` | New | `{ ebml: [...] }` saves hand-corrected eBML; `{ ebml: null }` goes back to the generated one |

Removed: the two `PATCH .../priority` endpoints (the reorder endpoints cover them),
`PATCH /gloss-data/{id}/archive` and `/unarchive` (replaced by
`PATCH /glosses/{id}/draft`), `GET /gloss-data/{id}` (replaced by
`GET /glosses/{id}/draft`), every `/gloss-requests` endpoint, and
`DELETE /videos/{path}` for editors (files are deleted by a cleanup job).

### Phonology reviews

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `PUT /video-data/{videoDataId}/reviews/{field}` | `EDITOR`, `ADMIN` | Existing | `{ suggestion: "<catalog code>" \| null, notes? }` flags the field and returns the saved review. `suggestion` is required (`null` for none); `notes` up to 5000 characters. `field` is one of the 13 phonology fields, otherwise 400. The suggestion must be an active value of that field's dimension, otherwise 400. 404 if the phonology record does not exist. No `If-Match`, no draft version change. |
| `DELETE /video-data/{videoDataId}/reviews/{field}` | `EDITOR`, `ADMIN` | Existing | Unflags the field. 204, also when it was not flagged. |
| `PUT /glosses/{id}/review-accepted` | `EDITOR`, `ADMIN` | Existing | `{ accepted }`. Marks the whole gloss as checked and returns `{ accepted, acceptedBy, acceptedAt }`. Field reviews are kept either way. 404 if the gloss does not exist. |

A review is what SigneBML already does: a reviewer flags a field and may suggest the value
it should have, with notes. The suggestions feed the `suggested` eBML variant, so the
avatar can play the gloss as it would be with them applied. A flagged field without a
suggestion only carries notes.

Reviews are read through `GET /glosses/{id}/draft`: `reviews` on each `videoData` (only
flagged fields) and `review: { accepted, acceptedBy, acceptedAt }` on the gloss. They
are never published.

The bulk import recreates a gloss's phonology records when it overwrites the gloss. It
moves each review to the record at the same position: sign video in priority order, or
compound part position. Reviews whose position no longer exists are dropped and counted
in the import result as `reviewsDropped`.

### eBML

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `GET /glosses/{id}/ebml` | `EDITOR`, `ADMIN` | Existing | `?variant=original` (default) or `suggested`. Round 2 adds `?source=draft` (default) or `published`. |

Response:

```json
{
  "segments": [
    {
      "videoDataId": "…",
      "label": "CASA",
      "generated": { "type": "sign", "gloss": "CASA", "behaviours": [ { "type": "gesture", "…": "…" } ] },
      "warnings": ["location: no converter wording for code CHEEK_LEFT"]
    }
  ]
}
```

- A simple gloss has one segment per sign video. A compound gloss has one segment per
  compound part, in order. A part linked to another gloss uses that gloss's first sign
  video. A part with no phonology has `videoDataId: null`, `generated: null` and a
  warning.
- `suggested` replaces each reviewed field that has a suggested value before converting,
  so the avatar plays the gloss as the reviewers propose it.
- `generated` is the converter's output for the segment, as the avatar plays it.
- `warnings` list catalog codes the converter has no wording for. They are sent empty,
  never guessed.
- 502 when the converter fails, is unreachable or is not configured, with its message.
  The editor shows the error and does not invent eBML.
- Round 2 adds `stored`, the hand-corrected version. The avatar will play
  `stored ?? generated`.

The hand-corrected eBML is stored per `VideoData` (the phonology record), because that
is the unit the converter works on and compound parts have their own.

### Media

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `POST /videos/upload` | `EDITOR`, `ADMIN` | Changed | `multipart/form-data`: `video` (MP4, WebM or OGG, max 20 MB) and `type` (`gloss`, `example` or `definition`). Returns `{ url }` to put in a sign video, example or definition. |
| `GET /lscassets/...` | `sb_media` cookie | Existing | Video files. Served by nginx, not the API. Use the `url` as given. |
| `GET /videos/drive/{fileId}` | Public | Existing | Proxy for videos still on Google Drive |

### Releases

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `GET /releases/pending` | `ADMIN` | New | Every gloss with pending changes |
| `POST /releases/check` | `ADMIN` | New | `{ glossIds }`. Link check for a selection. |
| `POST /releases` | `ADMIN` | New | Publishes a selection |
| `GET /releases` | `EDITOR`, `ADMIN` | New | Release list, newest first |
| `GET /releases/{version}` | `EDITOR`, `ADMIN` | New | One release and its changes |
| `POST /releases/{version}/rollback` | `ADMIN` | New | Reverts a whole release as a new release |
| `POST /glosses/{id}/revisions/{version}/restore` | `ADMIN` | New | Republishes an older revision of one gloss as a new release |

`GET /releases/pending` returns:

```json
[
  {
    "glossId": "…",
    "gloss": "CASA",
    "change": "UPDATE",
    "status": "READY",
    "version": 18,
    "lastEditedBy": { "id": "…", "username": "ana" },
    "lastEditedAt": "2026-12-18T10:42:07Z"
  }
]
```

`change` is `CREATE`, `UPDATE`, `ARCHIVE` or `UNARCHIVE`.

`POST /releases/check` returns the links that would break:

```json
{
  "warnings": [
    { "glossId": "…", "gloss": "CASA", "link": "relation", "targetId": "…", "target": "LLAR", "reason": "TARGET_NOT_PUBLISHED" }
  ]
}
```

`POST /releases` publishes:

```json
{ "notes": "December corrections", "items": [ { "glossId": "…", "version": 18 } ] }
```

- `version` is the draft version the admin reviewed. If a gloss changed after that,
  nothing is published and the answer is 409 with the glosses that changed. The admin
  reloads the list and checks them again.
- Link-check warnings do not block publishing.
- The response is the new release: `{ version, notes, publishedAt, publishedBy, changes }`.
  It is published atomically: the database and the published search index switch
  together.

### Users

| Method and path | Access | Status | Notes |
|---|---|---|---|
| `GET /users`, `POST /users` | `ADMIN` | Existing | |
| `PUT /users/{id}/role` | `ADMIN` | Changed | Accepts `EDITOR` |
| `PATCH /users/{id}/active`, `PUT /users/{id}/password`, `DELETE /users/{id}` | `ADMIN` | Existing | |

User management can stay in the SignBank admin pages until SigneBML needs it.

## Converter contract (internal)

SignBank calls the converter. Browsers never do. The converter only listens on the
internal Docker network.

`POST {EBML_CONVERTER_URL}/convert`, for example `http://gsb2ebml-api:8000/convert`

```json
{
  "glossId": "…",
  "segments": [
    {
      "videoDataId": "…",
      "gloss": "POLÍTICA",
      "hands_number": "2a",
      "config_id": "0e (Baby_beak) / A (E)",
      "config_change": "",
      "articulators_relation": "Damunt / Sota",
      "location": "Mà no-dominant: darrere",
      "relative_orientation_movement": "",
      "palm_orientation": "AO: palm-down",
      "orientation_change": "",
      "contact_type": "Doble",
      "movement": "Arc",
      "movement_direction": "Contralateral > Ipsilateral",
      "movement_repetition": true,
      "vocalization": "",
      "non_manual": ""
    }
  ]
}
```

- Field names are the ones the converter already uses
  ([feature-comparison.md §3](feature-comparison.md#3-field-mapping)), so its algorithm
  does not change.
- `gloss` is the name the converter writes into the eBML: the gloss, or the compound
  part.
- SignBank translates each catalog code into the fitxa text the converter matches,
  accents and case included, with `backend/src/ebml/converter-vocabulary.json`. The
  table is generated from the converter's own dataset by
  `backend/scripts/generate-converter-vocabulary.js`: each code gets the most common
  spelling of the fitxa values that resolve to it. Neither catalog labels nor aliases
  work, because aliases are normalized (`brac`) and labels are worded differently
  (`Espai neutral` against `Espai neutre`).
- Two-hand values are joined with ` / `, as in the fitxas. `EMPTY` is sent as an empty
  string, which is how most fitxas leave a field; the converter treats `No` differently
  in some fields. A code with no wording is sent empty and reported in `warnings`.
- `movement_repetition` is a boolean.
- Response: `{ "segments": [ { "videoDataId": "…", "bml": { … }, "warnings": [] } ] }`,
  one segment per request segment, in the same order.
- `422` when a segment cannot be converted, with `detail` explaining why. SignBank
  passes it on as 502.
- `GET /health` returns 200 when the converter is ready.
- No authentication: the network is the boundary. No CORS.

## Not in this contract

- Real-time updates (server-sent events). Polling is enough for now. Events can be
  added later without changing these endpoints.
- Bulk import and Typesense admin endpoints. They stay in the SignBank admin pages.
- Dictionary occurrences and frequency scores, until both teams decide whether they are
  needed.
