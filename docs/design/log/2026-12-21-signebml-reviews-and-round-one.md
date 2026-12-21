# SigneBML reviews keep suggested values; integration starts with read, reviews and eBML

- Date: 2026-12-21
- Status: accepted
- Area: data

## Context
The API contract (2026-12-18-signebml-api-contract.md) described a review as a status
(`NONE`, `LABEL`, `EBML`, `BOTH`) plus notes. SigneBML's current code works differently:
a reviewer flags a field, may pick the value it should have, writes notes, and marks the
whole gloss as accepted. The suggestions also drive a "suggested eBML" the avatar plays.
None of the contract was built yet, and SigneBML does not edit content today.

## Decision
- A review stores, per flagged field, an optional suggested catalog value of that
  field's dimension and notes (`PhonologyReview`); a gloss stores whether it was
  accepted (`GlossData.reviewAccepted`, who and when). Unflagged fields have no row.
- The eBML endpoint gets a `suggested` variant that applies the suggestions.
- Round 1 builds only what SigneBML uses today: EDITOR role, reviews, draft read,
  review state in search, eBML through the internal converter. Drafts, releases,
  locking and presence wait for round 2, when SigneBML starts editing content.
- The SigneBML and converter changes are pull requests left for the UPF-GTI team.

## Rejected alternatives
- The contract's status enum: SigneBML would lose suggested values and suggested eBML,
  which its users rely on.
- Building the full contract first: months before SigneBML can use our data, for
  features it does not have yet.

## Consequences
- The contract's review section, OpenAPI file and data model now describe this model.
- Migrating `glosa_reviews.json` must map suggestion names to catalog codes through
  aliases, and keep unmapped ones as notes.
