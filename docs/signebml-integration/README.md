# SigneBML integration

SigneBML is the eBML editor and 3D-avatar viewer built by the UPF-GTI team
([SigneBML](https://github.com/upf-gti/SigneBML) frontend and
[GSB2eBMLconverterAPI](https://github.com/upf-gti/GSB2eBMLconverterAPI) converter).
This folder describes how it merges with SignBank: SignBank's backend becomes the
single source of data, SigneBML becomes the editing application, and the SignBank
frontend becomes a read-only dictionary viewer.

## Documents

| Document | Audience | Content |
|---|---|---|
| [feature-comparison.md](feature-comparison.md) | Both teams | What each application has that the other lacks; what SigneBML must build |
| [editorial-workflow.md](editorial-workflow.md) | Both teams | Roles, drafts, releases, concurrent editing, viewing the published version |
| [database-versioning.md](database-versioning.md) | SignBank | Schema changes and the migration plan that keeps current data intact |
| [import-comparison.md](import-comparison.md) | SignBank | Their DOCX parser vs our fitxa import: what we miss, what to fix |
| [known-issues.md](known-issues.md) | Both teams | Bugs and weak points found in the SigneBML and converter code |
| [frontend-framework.md](frontend-framework.md) | Both teams | Whether SigneBML should move from vanilla JS to Vue or React |
| [api-contract.md](api-contract.md) | Both teams | The API SigneBML uses: auth, locking, presence, endpoints, converter contract |
| [openapi.yaml](openapi.yaml) | Both teams | The same contract in OpenAPI 3.1, for tooling and generated clients |

A security review is planned after the two applications are merged.

## Target architecture

```
Browser ──► https://<domain>/ebml/      SigneBML (static files, same origin)
        └─► https://<domain>/api/...    SignBank backend (NestJS): auth, data, releases
                     └─► http://ebml-converter:8000/convert   internal Docker network only
```

- **One origin.** SigneBML is served under `/ebml/` by the same nginx as SignBank.
  The refresh cookie (`sb_refresh`, `SameSite=Strict`, path `/api/auth`) and the
  media cookie (`sb_media`, which protects `/lscassets` videos) then work without
  CORS or cookie changes. A separate domain would need `SameSite=None`, credentialed
  CORS and a different way to authorise video playback.
- **Login.** SigneBML calls `POST /api/auth/login`, keeps the access token in memory,
  renews it with `POST /api/auth/refresh` and reads the role from `GET /api/auth/verify`.
  Only `ADMIN` and `EDITOR` may use it.
- **Converter as an internal service.** The Python converter keeps its algorithm and
  ownership but loses its data layer. It exposes a stateless `POST /convert` that takes
  SignBank phonology codes and returns eBML. SignBank exposes
  `GET /api/glosses/:id/ebml`, which loads the gloss, builds the payload and calls the
  converter. The converter is never reachable from the internet.
- **Repositories stay separate.** Each team keeps its repository. The SigneBML and
  converter repositories publish Docker images that SignBank's compose files reference.
  Git submodules are an option only if a build step needs the sources.
- **CSP.** The `/ebml/` location needs its own Content-Security-Policy: SigneBML loads
  three.js, lexgui, Font Awesome and avatar files from CDNs and
  `resources.gti.upf.edu`. Bundling those locally would allow the strict SignBank policy.

## Decisions taken so far

- SignBank's database is the only source of dictionary data. The converter's Google
  Drive download, DOCX parser and JSON files are removed.
- Roles: `ADMIN` (users, editing, publishing), `EDITOR` (editing), `USER`
  (read-only viewer). Only `ADMIN` publishes for now.
- Edits go to a shared draft; admins publish selected glosses as a dictionary release.
  See [editorial-workflow.md](editorial-workflow.md).
- Editing UI is removed from the SignBank frontend; the gloss-request workflow goes away.
- Their JSON data files (`lsc_signbank_data.json`, `glosa_reviews.json`) leave their
  repository once the reviews have been migrated.

## Open questions

- Which editing forms SigneBML builds first (see the priorities in
  [feature-comparison.md](feature-comparison.md)).
- Whether dictionary occurrences and frequency scores (`dict_*`, `score_*`) are needed.
  SignBank skipped them during the fitxa import; SigneBML displays them.
- Whether a gloss ever needs several different sign videos (not angles) in the editor.
