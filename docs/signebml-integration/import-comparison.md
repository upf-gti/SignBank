# Fitxa import: SignBank vs the SigneBML parser

Both projects read the same source, the LSC fitxa DOCX cards. They read it in
different ways:

- **SignBank** imports JSON (schema v2) produced by a separate scraper, through
  `backend/src/bulk-import` (`fitxa-mapper.ts`, `fitxa.types.ts`). The mapper
  normalises phonology against the catalog.
- **SigneBML** (`GSB2eBMLconverterAPI/gsb_parser.py`) parses the DOCX tables directly
  and keeps every value as free text, plus the hyperlinks found in each cell.

This review checks whether their parser handles anything the SignBank import misses.
Their parsed dataset (`lsc_signbank_data.json`, 4,264 cards) was used as evidence.

## Summary

The SignBank import model is sound and better structured on the hard parts:
per-hand phonology, compound components with their own phonology, and relations by
type. Nothing in their parser requires redesigning it. The comparison found
**three things to fix or check** and **several fields the SignBank JSON already
carries but the importer drops**.

## To fix or check

### 1. Glosses are matched by name, and some names repeat

The import identifies a gloss by its name (`glossKey(fitxa.gloss)`). In their dataset,
8 gloss names appear on two different cards:

| Gloss name | Cards |
|---|---|
| DIVENDRES-8 | `1177_02 DIVENDRES-8.docx`, `3154_03 DIVENDRES-B.docx` |
| CARRONYER | `4006_02 CARRONYER-5d_CARRONYAIRE-5d.docx`, `2627_01 CARRONYER_CARRONYAIRE.docx` |
| BAIX | `0008_02 BAIX_NEN_PETIT-Signbank.docx`, `4211_01 BAIX_BAIXA-CASTELLERS.docx` |
| OBRA | `0612_01 OBRA_FER-OBRES.docx`, `1883_01 OBRA_OBRES.docx` |
| Z | `3594_01 Lletra-Z_ZETA.docx`, `3612_01 Lletra-Z_ZETA.docx` |
| AVELLANA | `1884_01 AVELLANA_AMETLLA-2d_AMETLLA-2d.docx`, `3019_01 AVELLANER.docx` |
| AIGÜERA | `2996_02 AIGÜERA-C.docx`, `2995_01 AIGÜERA.docx` |
| HOQUEI-GEL | `2747_03 HOQUEI-GEL-B.docx`, `2746_02 HOQUEI-GEL.docx` |

Several look like copy-paste errors in the card's "GLOSSA ACTUAL" field: the file name
says `DIVENDRES-B` but the card says `DIVENDRES-8`. Others may be real homonyms
(BAIX). With overwrite disabled the second card is reported as a duplicate and
skipped. With overwrite enabled **it replaces the first gloss**, and the result only
counts it as "updated".

Action:
- Send this list to the linguists to correct the cards.
- Make the import match an existing gloss by `externalId` (card id) first and by name
  only for cards without one, so two cards never collapse into one gloss.

### 2. "Other glosses" are dropped

Their `other_glosses` comes from the card field "ALTRES GLOSSES O TRADUCCIONS", for
example `ABELLA-0e: VESPA-0e / INSECTE-VOLADOR`. In the SignBank JSON this is the
`synonyms` array, which the import requirements decided to skip as "legacy labels".
SigneBML uses it to search by alternative names, and it is the only way to find a sign
by a name that is not its main gloss.

Action: decide with the linguists. The proposal is to store these as searchable
alternative names (not as relations).

### 3. Cards with no phonology

941 cards have no top-level phonology. 904 of them are compounds, whose phonology
lives in the components (handled by SignBank). The other **37 have no phonology at
all** and will produce no eBML. Their parser also discards cards that have no
morphology, hand count, configuration or English translation, as "not a gloss".

Action: list the 37 cards after the full import and ask the linguists whether they are
incomplete or not glosses.

## Present in the SignBank JSON, dropped by the importer

The scraper already outputs these fields, but `FitxaJson` does not declare them, so the
mapper ignores them. The fitxa import requirements decided to store most of them
(§2.1), and they were never implemented. They need schema fields (see
[database-versioning.md](database-versioning.md)) and mapper support:

| JSON field | Their name | Decision in import requirements |
|---|---|---|
| `categories` | `semantic_field` | Store (`Category`, many-to-many) |
| `valencia` | `valency` | Store |
| `signes_claus` | `definition_key_signs` | Store (`KeySignGroup[]`) |
| `corpus_forms` | `corpus_forms` | Store (hidden in the viewer) |
| `entitat_amb_nom` | `named_entity` | Store |
| `morfologia_simultania` | `morphology_simultaneous` | Store |
| `morfologia_abreujada` | `morphology_shortening` | Store |
| `annotations` | `annotation_1..5` | Not decided. Proposal: internal notes. |
| `notes` | `observations` | Imported into `editComment`. Proposal: a dedicated internal-notes field. |
| `occurrences` | `dict_*`, `score_*` | Skipped. To confirm, since SigneBML displays them. |
| `relacio_signes_forasters` | `loanword`, `related_language*` | Skipped (about 12 cards) |

## Handled better by SignBank

- **Compound phonology.** On the cards, the second component's values sit in the same
  cell with a `2n COMP:` prefix. Their parser keeps that text as is, and their
  converter then reads a value like `2n COMP: 2a` as an unknown hand count. The
  SignBank scraper splits it into components with their own phonology.
- **Two-hand values.** `3 (3) / Bd (B_bent)` becomes separate dominant and
  non-dominant values in SignBank. Their parser keeps one string.
- **Catalog normalisation.** Unknown values are reported as import issues instead of
  being passed through as free text.

## Present only in their parser

- **Hyperlinks per field.** Their parser records the URL behind every linked text,
  including the video of each compound component and of each related sign. SignBank
  only imports `video_urls` at gloss level. Linked components take their video from the
  linked gloss. Inline components (no `comp_id`) get no video. Check whether the
  scraper can output component video URLs, since `CompoundPart.inlineSignVideo` exists
  for them.
- **`lema_id`** (169 cards) and **`link`** (226 cards). Their meaning is unclear;
  confirm with the linguists before storing.
