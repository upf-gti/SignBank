# The eBML converter stays a separate Python service owned by UPF-GTI

- Date: 2026-12-21
- Status: accepted
- Area: architecture

## Context
Two backends run side by side: the SignBank NestJS backend and the Python
GSB2eBMLconverterAPI. Once SigneBML uses the SignBank API, the Python service's data
role is obsolete: Google Drive fitxas, its JSON dataset, `glosa_reviews.json` and its
read and review endpoints. What remains is the eBML conversion: about 2,600 lines of
pure Python with no third-party dependencies, which the UPF-GTI team develops actively.

## Decision
- The conversion stays in Python, in the UPF-GTI repository. It concerns the avatar,
  which is their domain; SignBank does not maintain or port it.
- All dictionary data lives in the SignBank database and is reached only through the
  SignBank backend. The converter keeps no data of its own: when the avatar needs data,
  SignBank sends it in the request, as `POST /convert` does with the phonology. New data
  needs are met by extending that connector or a SignBank endpoint, never by the converter
  reading the database or keeping its own copy.
- The Python service is reduced to stateless conversion (`POST /convert`, `GET /health`),
  internal to the Docker network and called only by the SignBank backend.
- Its data and review endpoints, Drive access and JSON files go away once SigneBML
  works on the SignBank API.

## Rejected alternatives
- Porting the converter to TypeScript inside the SignBank backend: one service fewer,
  but every algorithm change by UPF-GTI would have to be ported again, and SignBank
  would own code it does not know.

## Consequences
- The platform keeps two backend containers, but the converter has no database, no
  state and no public route.
- Removing its legacy endpoints and the temporary `/ebml-api` nginx route waits for
  upf-gti/SigneBML#37 and upf-gti/GSB2eBMLconverterAPI#6 to be merged.
