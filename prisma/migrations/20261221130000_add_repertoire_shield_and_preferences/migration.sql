-- AlterTable
ALTER TABLE "BookingRequest" ADD COLUMN "repertoireAcceptedAt" DATETIME;
ALTER TABLE "BookingRequest" ADD COLUMN "preferredGenres" TEXT;
ALTER TABLE "BookingRequest" ADD COLUMN "mustPlaySongIds" TEXT;
ALTER TABLE "BookingRequest" ADD COLUMN "doNotPlaySongIds" TEXT;
ALTER TABLE "BookingRequest" ADD COLUMN "musicPreferencesUpdatedAt" DATETIME;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "preferredGenres" TEXT;
ALTER TABLE "Event" ADD COLUMN "mustPlaySongIds" TEXT;
ALTER TABLE "Event" ADD COLUMN "doNotPlaySongIds" TEXT;
ALTER TABLE "Event" ADD COLUMN "musicPreferencesUpdatedAt" DATETIME;
