-- AlterTable
ALTER TABLE "BookingRequest" ADD COLUMN "clientProvidesContract" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "clientProvidesContract" BOOLEAN NOT NULL DEFAULT false;
