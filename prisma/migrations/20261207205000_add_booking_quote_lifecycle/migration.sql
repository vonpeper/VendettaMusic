-- AlterTable
ALTER TABLE "BookingRequest" ADD COLUMN "quoteSentAt" DATETIME;
ALTER TABLE "BookingRequest" ADD COLUMN "expiresAt" DATETIME;
ALTER TABLE "BookingRequest" ADD COLUMN "lastFollowUpAt" DATETIME;
