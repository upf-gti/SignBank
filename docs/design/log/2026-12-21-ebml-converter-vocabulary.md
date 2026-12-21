# The eBML converter gets fitxa wording from a table generated from its own dataset

- Date: 2026-12-21
- Status: accepted
- Area: architecture

## Context
The API contract said SignBank would send the converter each catalog code's Global
SignBank alias, with `EMPTY` as `No`. The converter does not work that way: it matches the
fitxa text itself, accents and in places case included (`Mà no-dominant: palmell`,
`Circular`). Catalog aliases are normalized for matching (`brac`, no accents, lower case),
and catalog labels are worded differently (`Espai neutral` against the fitxas'
`Espai neutre`, `Ipsilateral a contralateral` against `Ipsilateral > Contralateral`).

## Decision
- `backend/src/ebml/converter-vocabulary.json` maps each catalog code to the converter's
  wording. `backend/scripts/generate-converter-vocabulary.js` builds it from the
  converter's dataset: it resolves every fitxa value the way the bulk import does and
  keeps the most common spelling for each code.
- `EMPTY` and missing values are sent as an empty string, not `No`.
- A code with no wording in the table is sent empty and reported as a warning.

## Rejected alternatives
- Aliases or labels: measured on the converter's 4,264 signs, they do not match its
  tables.
- A converter wording column in the catalog, editable by admins: more schema and UI for
  a table nobody maintains by hand today.
- Making the converter accept catalog codes: moves SignBank's catalog into another team's
  repository.

## Consequences
- Round trip on the converter's dataset (fitxa text, then catalog code, then wording,
  then eBML): 2,836 of the 2,876 signs the catalog represents without loss give the same
  eBML. The other 40 differ because their source text has a typo or variant that the
  table replaces with the common spelling.
- The converter treats `No` and an empty field differently in some fields, and the fitxas
  use both. SignBank stores both as `EMPTY`, so it cannot reproduce which one a fitxa had.
- 145 catalog codes have no wording, because no fitxa in the converter's dataset resolves
  to them. Glosses that use them get warnings until the table is regenerated from data
  that includes them.
