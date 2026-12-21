-- CreateEnum
CREATE TYPE "PhonologyReviewField" AS ENUM ('handedness', 'dominantConfiguration', 'nonDominantConfiguration', 'dominantRelationBetweenArticulators', 'nonDominantRelationBetweenArticulators', 'configurationChanges', 'location', 'movementRelatedOrientation', 'orientationRelatedToLocation', 'orientationChange', 'contactType', 'movementType', 'movementDirection');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'EDITOR';

-- AlterTable
ALTER TABLE "GlossData" ADD COLUMN     "reviewAccepted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reviewAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "reviewAcceptedById" TEXT;

-- CreateTable
CREATE TABLE "PhonologyReview" (
    "id" TEXT NOT NULL,
    "videoDataId" TEXT NOT NULL,
    "field" "PhonologyReviewField" NOT NULL,
    "suggestionId" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhonologyReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PhonologyReview_videoDataId_field_key" ON "PhonologyReview"("videoDataId", "field");

-- AddForeignKey
ALTER TABLE "GlossData" ADD CONSTRAINT "GlossData_reviewAcceptedById_fkey" FOREIGN KEY ("reviewAcceptedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhonologyReview" ADD CONSTRAINT "PhonologyReview_videoDataId_fkey" FOREIGN KEY ("videoDataId") REFERENCES "VideoData"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhonologyReview" ADD CONSTRAINT "PhonologyReview_suggestionId_fkey" FOREIGN KEY ("suggestionId") REFERENCES "PhonologyValue"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhonologyReview" ADD CONSTRAINT "PhonologyReview_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
