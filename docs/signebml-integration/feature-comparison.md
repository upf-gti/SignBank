# Feature comparison: SignBank and SigneBML

SigneBML will become the editing application for the SignBank dictionary, using the
SignBank backend API. This document lists what SignBank already supports that SigneBML
does not yet have, what SigneBML has that SignBank lacks, and how their data maps.

"Priority" is a first proposal, to be confirmed by both teams:

- **Must**: needed before editors can stop using the old flow.
- **Should**: needed soon after.
- **Later**: useful, not blocking.
- **Confirm**: unclear whether it is needed at all.

## 1. In SignBank, missing in SigneBML

SigneBML currently shows a read-only gloss card, edits per-parameter review flags and
plays eBML on an avatar. Every editing feature below already exists in the SignBank
backend API. SigneBML needs the UI for it.

### Gloss content

| Feature | SignBank today | Priority |
|---|---|---|
| Edit gloss name | `PATCH /gloss-data/:id/gloss` | Must |
| **Translations** as an editable list (Catalan, Spanish, English, other) | `GlossTranslation`, `/translations` | Must |
| **Several definitions**, each with lexical category, translations and an optional video | `Definition`, `/definitions` | Must |
| **Examples** with video and translations | `Example`, `/examples`, `/example-translations` | Must |
| **Compound glosses**: ordered parts, each linked to another gloss or carrying its own phonology and video | `CompoundPart`, `PUT /gloss-data/:id/compound` | Must |
| **Relations between glosses** (8 types: synonym, antonym, variant, regional variant, hypernym, hyponym, homonym, associated concept) | `RelatedGloss`, `/gloss-data/:id/relations` | Must |
| **Minimal pairs** with the distinguishing feature, editable (SigneBML only displays them) | `MinimalPair`, `/gloss-data/:id/minimal-pairs` | Must |
| Iconicity | `GlossData.iconicity` | Should |
| Archive / unarchive a gloss | `/gloss-data/:id/archive` | Should |
| Create a new gloss | Today via gloss requests. Will become a direct draft creation endpoint. | Must |

### Phonology

| Feature | SignBank today | Priority |
|---|---|---|
| **Structured phonology**: one catalog value per field instead of free text | `VideoData` → `PhonologyValue` | Must |
| **Dominant and non-dominant hand** values for configuration and articulator relation | Separate fields | Must |
| Phonology per compound part | `CompoundPart.inlinePhonology` | Must |
| Phonology catalog management (values, aliases, labels in 3 languages) | `/phonology-values`, admin page | Later (can stay in SignBank) |

### Media

| Feature | SignBank today | Priority |
|---|---|---|
| **Self-hosted videos** behind login, instead of Google Drive iframes | `/lscassets`, `sb_media` cookie, `/videos/drive/:id` proxy | Must |
| Video upload | `POST /videos/upload` | Should |
| Several camera angles of the same sign, with order | `Video.angle`, `priority` | Should |
| **Several different sign videos per gloss**, each with its own phonology | `SignVideo[]` | Confirm (probably unused) |

### Search and navigation

| Feature | SignBank today | Priority |
|---|---|---|
| **Server-side search** with phonology facets and pagination (SigneBML loads 4,264 records into the browser) | `GET /search` (Typesense) | Must |
| Filter options from the catalog instead of hard-coded lists (`PARAMETER_FILTER_VALUES`) | `GET /phonology-values` | Must |
| Navigate to related, compound-part and minimal-pair glosses | Gloss detail links | Should |

### Platform

| Feature | SignBank today | Priority |
|---|---|---|
| **Login and roles** | `/auth/*`, `ADMIN`/`EDITOR`/`USER` | Must |
| User management | `/users`, admin page | Later (can stay in SignBank) |
| Bulk import of fitxa JSON files | `/bulk-import`, admin page | Later (can stay in SignBank) |
| Interface in Catalan, Spanish and English | i18n (ca-ES, es-ES, en-US) | Confirm |

### New, needed by the editorial workflow

Both applications lack these. SignBank builds the API and SigneBML the UI. See
[editorial-workflow.md](editorial-workflow.md).

| Feature | Priority |
|---|---|
| Draft status per gloss (`DRAFT` / `READY`) | Must |
| Published / Draft / Differences view of a gloss | Must |
| Release screen for admins (pending changes, select, publish) | Must |
| "Edited by X" notice and save-conflict handling | Must |
| Revision history per gloss | Should |
| Discard draft changes | Should |

## 2. In SigneBML, missing in SignBank

| Feature | Plan | Priority |
|---|---|---|
| **eBML generation** | `GET /api/glosses/:id/ebml`, proxied to the converter | Must |
| **3D avatar playback** | Stays in SigneBML (`performs` module) | Must |
| **Stored hand-corrected eBML** (today edits are lost) | New field, versioned with the gloss | Must |
| **Per-parameter review** (flag + suggested value + notes, and "accepted" per gloss) | New `PhonologyReview` model, `GlossData.reviewAccepted` and endpoints. The existing `glosa_reviews.json` is migrated. | Must |
| Filter glosses with pending reviews | New search field | Should |
| **Semantic field / categories** | Agreed in the fitxa import meeting, not implemented yet | Should |
| **Key signs of the definition** (`signes_claus`) | Agreed, not implemented yet | Should |
| **Corpus forms** (`corpus_forms`) | Agreed, not implemented yet | Should |
| **Valency** | Agreed, not implemented yet | Should |
| **Named entity, simultaneous and abbreviated morphology** | Agreed, not implemented yet | Should |
| **Other glosses** (alternative names, e.g. `ABELLA-0e` / `VESPA-0e`), searchable | New field | Should |
| **Internal notes** per gloss (`observations`, `annotation_*`) | New field (today only `editComment` from the import) | Should |
| **Dictionary occurrences and frequency scores** (`dict_*`, `score_*`) | Skipped in the fitxa import | Confirm |
| Loanword / related language, `lema_id` | Skipped (11–12 fitxas) | Confirm |

Until the "agreed, not implemented" fields exist in SignBank, switching SigneBML to the
SignBank API would remove them from its gloss card. They should land before the switch.

## 3. Field mapping

SigneBML fields come from the fitxa DOCX parser as free text. SignBank stores catalog
codes. The SignBank catalog keeps the Catalan labels and the Global SignBank names as
aliases (for example `CONF_5` has aliases `1d` and `1_curved`), so the translation
table the converter needs can be generated from `GET /phonology-values`.

| SigneBML field | SignBank field |
|---|---|
| `gloss_id` | `GlossData.gloss` (`externalId` holds the fitxa file id) |
| `trad_en`, `trad_es` | `GlossTranslation` (language `ENGLISH`, `SPANISH`) |
| `concept_definition`, `lexical_category` | `Definition` (+ `lexicalCategory` per definition) |
| `hands_number` | `VideoData.handedness` |
| `config_id` | `dominantConfiguration`, `nonDominantConfiguration` |
| `config_change` | `configurationChanges` |
| `articulators_relation` | `dominantRelationBetweenArticulators`, `nonDominantRelationBetweenArticulators` |
| `location` | `location` |
| `relative_orientation_movement` | `movementRelatedOrientation` |
| `palm_orientation` | `orientationRelatedToLocation` |
| `orientation_change` | `orientationChange` |
| `contact_type` | `contactType` |
| `movement` | `movementType` |
| `movement_direction` | `movementDirection` |
| `movement_repetition` | `repeatedMovement` (boolean) |
| `vocalization`, `non_manual` | `vocalization`, `nonManualComponent` |
| `morphology_sequential` and `2n COMP: …` values | `CompoundPart[]` with per-part phonology |
| `minimal_pairs` | `MinimalPair` |
| `iconic_image` | `GlossData.iconicity` |
| `links.gloss_id.url` (Drive video) | `SignVideo` → `Video.url` |
| `review` | New `PhonologyReview` |

## 4. Removed from SigneBML and the converter

These pieces are replaced by the SignBank backend and should be deleted:

- Google Drive access (OAuth, `credentials/`, `FOLDER_ID`) and `gsb_parser.py`.
  The SignBank bulk import already parses the fitxas.
- `lsc_signbank_data.json` and `glosa_reviews.json`, after the reviews are migrated.
- `GSB2eBMLconverter.py` (old converter, no longer imported).
- Endpoints `/api/signs`, `/api/signs/search`, `/glossa/{id}`, `/signs/tables`,
  `/api/glossa_review_state`.
- Client-side filtering and paging of the full dataset.
- `fallbackSignbankToBML` in the frontend (it shows invented eBML when the API fails).
