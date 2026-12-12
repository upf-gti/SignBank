-- Tokens were exposed through gloss request responses; force everyone to log in again.
UPDATE "User" SET "accessToken" = NULL, "refreshToken" = NULL;
