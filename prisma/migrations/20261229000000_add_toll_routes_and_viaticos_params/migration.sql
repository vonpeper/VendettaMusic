-- AlterTable: GlobalConfig viaticos parameters (idempotent defaults)
ALTER TABLE "GlobalConfig" ADD COLUMN "viaticosKmPerLiter" REAL DEFAULT 7.0;
ALTER TABLE "GlobalConfig" ADD COLUMN "viaticosFuelPricePerLiter" REAL DEFAULT 29.0;
ALTER TABLE "GlobalConfig" ADD COLUMN "viaticosFallbackTollPerKm" REAL DEFAULT 2.8;

-- CreateTable: TollRoute
CREATE TABLE IF NOT EXISTS "TollRoute" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "destinationKey" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "oneWayKm" REAL NOT NULL,
    "tollBoothsJson" TEXT NOT NULL DEFAULT '[]',
    "roundTripTollPerVehicle" REAL NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'seed_2026',
    "notes" TEXT,
    "verifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "TollRoute_destinationKey_key" ON "TollRoute"("destinationKey");
CREATE INDEX IF NOT EXISTS "TollRoute_active_idx" ON "TollRoute"("active");
CREATE INDEX IF NOT EXISTS "TollRoute_state_idx" ON "TollRoute"("state");
