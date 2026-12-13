-- Accepted requests never got their dictionary link; fill it for the ones already accepted.
UPDATE "GlossRequest"
SET "glossId" = "requestedGlossDataId"
WHERE "status" = 'ACCEPTED' AND "glossId" IS NULL;

UPDATE "DictionaryEntry" AS entry
SET "glossRequestId" = request."id"
FROM "GlossRequest" AS request
WHERE entry."glossDataId" = request."requestedGlossDataId"
  AND entry."glossRequestId" IS NULL;
