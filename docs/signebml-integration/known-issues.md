# Known issues in SigneBML and the converter

Bugs and weak points found while reviewing
[SigneBML](https://github.com/upf-gti/SigneBML) and
[GSB2eBMLconverterAPI](https://github.com/upf-gti/GSB2eBMLconverterAPI) (December 2026).
Each item says whether it survives the integration. Many disappear because the data
layer moves to SignBank. A full security review follows the merge.

Severity:
- **High**: wrong results or data loss today.
- **Medium**: breaks in specific cases.
- **Low**: quality or maintenance.

## Converter (`GSB2eBMLconverterAPI`)

| # | Severity | Where | Problem | After integration |
|---|---|---|---|---|
| C1 | High | `gsb_resolver.py:17` | `neg(v)` returns `[-v[0], -1**v[1], -v[2]]`. In Python `-1**x` is `-(1**x)`, always `-1`, so the Y component of every negated vector becomes `-1`. It is used for contact directions (lines 667 and 728), so those signs get a wrong vertical direction. Fix: `-v[1]`. | **Fix** |
| C2 | High | `new_converter.py`, `gsb_resolver.py` | Compounds are not supported. Second-component values carry a `2n COMP:` prefix (`"2n COMP: 2a"`), which matches no branch (for example `hands_number == "2a"`), so the converter falls back to one-handed defaults. 408 cards carry that prefix and 1,358 have sequential morphology. | **Fix**: SignBank sends one phonology segment per compound part |
| C3 | High | `api.py`, `change_glossa_review_state` | New reviews are saved as `{"<gloss>": {"review": {...}}}`, but the loader expects `{"<gloss>": {...}}`. After a restart, a gloss's review becomes `{"review": {...}}`, and the UI shows a field called "review" instead of the real ones. 29 of the 45 entries in `glosa_reviews.json` already have the nested shape. | Goes away (reviews move to SignBank). **The migration script must read both shapes.** |
| C4 | Medium | `api.py`, `load_or_build_dataset` | Deletes from `SIGNBANK_DATA` while iterating it with `enumerate`, so the card after each removed one is never checked. | Goes away (dataset removed) |
| C5 | Medium | `api.py` | The dataset is loaded twice: by `lifespan` and by `@app.on_event("startup")`. With a lifespan, FastAPI ignores `on_event` handlers, so it is dead code at best. | Goes away |
| C6 | Medium | `api.py` | Lookups by `gloss_id` return the first match, but 8 gloss names repeat across cards (see [import-comparison.md](import-comparison.md)). The second card can never be opened, and both share one review entry. | Goes away (SignBank ids) |
| C7 | Medium | `api.py` | Reviews are written by rewriting a whole JSON file on each request, without locking and without authentication. Concurrent saves can lose data, and anyone who can reach the port can change reviews. | Goes away |
| C8 | Low | `api.py` | `CORS allow_origins=["*"]` together with `allow_credentials=True`. | Remove CORS: only SignBank calls the converter |
| C9 | Low | `api.py:get_drive_service` | `credentials.json` and `token.json` are swapped: the token is read from `credentials.json` and the client secrets from `token.json`. | Goes away (Drive removed) |
| C10 | Low | All modules | 21 `print` calls instead of logging. No health endpoint. No Dockerfile. | **Fix**: JSON logs, `/health`, Docker image |
| C11 | Low | `GSB2eBMLconverter.py` | Old converter, no longer imported. | Delete |
| C12 | Low | Repository | `lsc_signbank_data.json` (787k lines) is committed. Removing it does not shrink the repository unless the history is rewritten. | Delete after migrating reviews |

## Frontend (`SigneBML`)

| # | Severity | Where | Problem | After integration |
|---|---|---|---|---|
| F1 | High | `SignBankAPI.js`, gloss card and list | Values from the API are inserted with `innerHTML` without escaping (gloss names, phonology, notes, filter option labels). `escapeHtml` exists but is used only in the review control. With editors writing data, this becomes stored XSS. | **Fix**: escape everything or render through a framework |
| F2 | High | `renderSignBankCard`, minimal pairs | Pair names go into an inline handler: `onclick="onClickMinimalPair('${pairName}')"`. A name containing `'` (glosses like `MENJAR-S'HO` exist) breaks the handler or injects code. | **Fix** |
| F3 | High | eBML panel | The hand-edited eBML in `<pre contenteditable>` is never saved. Edits are lost when another gloss is selected. | **Fix**: save through the new SignBank endpoint |
| F4 | Medium | `fallbackSignbankToBML` | When the converter fails, the UI shows invented eBML, built from raw strings, without saying so. Users may review or export it as if it were real. | **Remove**: show an error |
| F5 | Medium | `renderDictTable` | Reads `i.apareix` and `i.glossa`, but the data has `appears` and `gloss`, so the "Apareix" and "Glossa" columns always show `-`. It also reads `score_materials`, `score_especifics` and `score_webs`, which the parser never produces. | Fix if these tables are kept |
| F6 | Medium | Play button | Calls `JSON.parse` on the edited text without `try`, so invalid JSON throws. Then it writes to `#avatarStatus`, which is commented out in `index.html`, so it throws again after every play. | **Fix** |
| F7 | Medium | Review save | Errors only reach `console.error`. The user is never told that a review was not saved. | **Fix** |
| F8 | Medium | Initial load | Downloads the full dataset (4,264 cards) on every page load and filters in the browser. | **Replace** with `/search` (paged, server-side facets) |
| F9 | Low | `SignBankAPI.js` | `API_BASE_URL` is hard-coded to `http://127.0.0.1:8000`. | Relative `/api` |
| F10 | Low | `index.html` | `es-module-shims@0.10.7` is no longer needed (import maps are native). lexgui is declared in the import map but not used by the app code. | Clean up |
| F11 | Low | Gloss search | The main gloss only matches by prefix (`startsWith`), while alternative names match anywhere. Inconsistent results. | Goes away (Typesense search) |
| F12 | Low | Video | Only Google Drive and `youtu.be` URLs are recognised. Drive previews need a Google session and are slow. | **Replace** with SignBank videos |

## Integration risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Fields SigneBML shows today (categories, key signs, corpus forms, valency, internal notes) do not exist in SignBank yet. Switching the API first would hide them. | Add them to SignBank before the switch ([database-versioning.md](database-versioning.md)) |
| R2 | The SignBank Content-Security-Policy blocks SigneBML's CDN scripts and avatar files. | Separate CSP for `/ebml/`, or bundle the libraries |
| R3 | Converter tables are keyed by Global SignBank names. SignBank sends catalog codes. | Generate the code → GSB mapping from catalog aliases. Unknown codes are reported, never guessed. |
| R4 | Deleting a video in the editor today deletes the file, which a published revision may still use. | Delete files only when no draft or revision references them |
| R5 | SigneBML must build many edit forms in vanilla JS. | See [frontend-framework.md](frontend-framework.md) |
