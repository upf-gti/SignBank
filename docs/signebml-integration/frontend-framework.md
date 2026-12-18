# SigneBML frontend: stay vanilla, Vue or React?

**Recommendation: rebuild SigneBML on Vue 3 + TypeScript + Vite with Quasar, the same
stack as SignBank, and start from SignBank's existing edit components.** Keep the
avatar (`performs`) and the eBML panel as they are, wrapped in a component.

## Current state

SigneBML has no framework and no build step:

- One `index.html` and one 1,130-line `SignBankAPI.js` that builds the UI with template
  strings and `innerHTML`, plus 1,370 lines of hand-written CSS. (It does not use
  Bootstrap.)
- Libraries come from CDNs through an import map: three.js, Font Awesome, lexgui
  (declared but unused by the app code). The avatar engine is a vendored 705 KB module
  (`external/performs.nogui.module.js`).
- Global mutable state (`ALL_SIGNS_DATA`, `activeGlossSign`, …), with event listeners
  attached by hand after every render.

This is reasonable for what it does today: a read-only card, review dropdowns and an
avatar. It does not scale to what it has to become.

## What the editor will need

From [feature-comparison.md](feature-comparison.md) and
[editorial-workflow.md](editorial-workflow.md):

- Around ten edit forms: translations, definitions with translations, examples with
  video, compound parts with per-part phonology, relations, minimal pairs, the
  phonology table with dominant and non-dominant hand, and video upload.
- Login, token refresh and role-based screens.
- Several screens with navigation: search, gloss editor, release, history.
- Published / Draft / Differences views, presence banners, `409 Conflict` handling.
- Safe rendering of user-written data, which today's `innerHTML` approach does not give
  (see [known-issues.md](known-issues.md) F1 and F2).

Doing this by hand means writing state management, routing, form binding and
escaping from scratch, which is what a framework provides.

## Options

| | Vanilla JS (today) | **Vue 3 + Quasar** | React |
|---|---|---|---|
| Forms, state, routing | All by hand | Built in (`v-model`, Pinia, vue-router) | Libraries to choose and combine |
| Safe rendering | Manual escaping everywhere | Escaped by default | Escaped by default |
| Reuse SignBank code | None | **Direct**: the edit components, phonology table, video upload, API client, auth store and i18n already exist in Vue/Quasar | None; everything rewritten |
| Help and review from the SignBank side | Hard | Same stack, same patterns | Different stack |
| Fit with their current code | — | Template strings map almost 1:1 to Vue templates | JSX rewrite |
| Build step | None | Vite | Vite |
| Avatar / three.js | Works | Works (mount in `onMounted`) | Works (mount in `useEffect`) |

React has no advantage here. Its only argument would be a team that already knows it
well, and even then it gives up reusing SignBank's components.

## SignBank pieces that can be reused

From `frontend/src` in SignBank:

- `components/GlossDetail/components/`: `CompoundEditorComponent`,
  `CompoundPhonologyTable`, `DefinitionsComponent`, `ExamplesComponent`,
  `GlossTranslationsComponent`, `RelatedGlosses`, `MinimalPairCard`,
  `VideosComponent`, `SignFonologyComponent`.
- `components/Shared/`: `PhonologyTable`, `PhonologyFilters`, `EditableModule`.
- `components/UploadVideoComponent.vue`, `VideoPlayer.vue`, `StoredVideo.vue`.
- `services/api.ts` (axios with token refresh), `stores/user.store.ts`,
  `stores/phonology-catalog.store.ts`, `i18n/`.

These are removed from the SignBank viewer as part of the integration, so SigneBML is
their natural new home. Start by copying them. A shared package is only worth it if
both applications keep evolving the same components.

## Migration path

1. Create the Vite + Vue 3 + TypeScript + Quasar project in the SigneBML repository.
   Keep `external/performs.nogui.module.js` and wrap the avatar in an
   `AvatarPlayer` component.
2. Port the current screen (gloss list, gloss card, eBML panel, reviews) against the
   SignBank API, with login. This reaches feature parity with today.
3. Bring in SignBank's edit components, then build the new workflow screens: status,
   diff, history, release and conflict handling.
4. Bundle three.js and the other CDN libraries, so the strict SignBank
   Content-Security-Policy can apply to `/ebml/` as well.
5. Publish a Docker image (nginx serving the build) that SignBank's compose files
   reference.

## Decision needed from the SigneBML team

- Whether they agree to Vue. If they prefer React, step 3 becomes rewriting the
  SignBank edit components instead of reusing them.
- Whether to keep their visual design (custom CSS) or adopt Quasar components.
  Quasar can be themed to match their current look.
