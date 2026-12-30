import path from "path"
import { createClient } from "@libsql/client"
import { sanitizeMapsUrlInput } from "./locations-shared"
import {
  ensureSeedHistoryTable,
  hasWhitelistSeedRun,
  OFFICIAL_REPERTOIRE_WHITELIST_ID,
  syncOfficialRepertoireStrictWithClient,
} from "./official-repertoire-whitelist"
import { recoverEdselJan16BookingWithClient } from "./booking-recovery"
import {
  seedInitialTollRoutesWithClient,
  TOLL_ROUTES_SEED_ID,
} from "./toll-routes-seed"

export function resolveDbUrl(): string {
  const env = process.env.DATABASE_URL?.trim()
  if (env) {
    if (env.startsWith("file:") || env.startsWith("libsql:") || env.startsWith("http")) {
      return env
    }
    return `file:${env}`
  }
  const defaultPath = path.join(process.cwd(), "prisma", "prod.db")
  return `file:${defaultPath}`
}

interface ColumnMigration {
  table: string
  column: string
  definition: string
}

const REQUIRED_COLUMNS: ColumnMigration[] = [
  { table: "BookingRequest", column: "customMusicianPay", definition: "REAL" },
  { table: "BookingRequest", column: "customStaffPay", definition: "REAL" },
  { table: "BookingRequest", column: "customMusiciansCount", definition: "INTEGER" },
  { table: "BookingRequest", column: "cancellationReason", definition: "TEXT" },
  { table: "BookingRequest", column: "closedAt", definition: "DATETIME" },
  { table: "BookingRequest", column: "quoteSentAt", definition: "DATETIME" },
  { table: "BookingRequest", column: "expiresAt", definition: "DATETIME" },
  { table: "BookingRequest", column: "lastFollowUpAt", definition: "DATETIME" },
  { table: "BookingRequest", column: "lastContactedAt", definition: "DATETIME" },
  { table: "BookingRequest", column: "clientProvidesContract", definition: "BOOLEAN NOT NULL DEFAULT false" },
  { table: "BookingRequest", column: "repertoireAcceptedAt", definition: "DATETIME" },
  { table: "BookingRequest", column: "preferredGenres", definition: "TEXT" },
  { table: "BookingRequest", column: "mustPlaySongIds", definition: "TEXT" },
  { table: "BookingRequest", column: "doNotPlaySongIds", definition: "TEXT" },
  { table: "BookingRequest", column: "musicPreferencesUpdatedAt", definition: "DATETIME" },
  { table: "Event", column: "customMusicianPay", definition: "REAL" },
  { table: "Event", column: "customStaffPay", definition: "REAL" },
  { table: "Event", column: "customMusiciansCount", definition: "INTEGER" },
  { table: "Event", column: "clientProvidesContract", definition: "BOOLEAN NOT NULL DEFAULT false" },
  { table: "Event", column: "preferredGenres", definition: "TEXT" },
  { table: "Event", column: "mustPlaySongIds", definition: "TEXT" },
  { table: "Event", column: "doNotPlaySongIds", definition: "TEXT" },
  { table: "Event", column: "musicPreferencesUpdatedAt", definition: "DATETIME" },
  { table: "GlobalConfig", column: "googleAnalyticsPropertyId", definition: "TEXT" },
  { table: "GlobalConfig", column: "googleAnalyticsMeasurementId", definition: "TEXT" },
  { table: "GlobalConfig", column: "googleSearchConsoleSiteUrl", definition: "TEXT" },
  { table: "GlobalConfig", column: "googleSiteVerification", definition: "TEXT" },
  { table: "GlobalConfig", column: "viaticosKmPerLiter", definition: "REAL DEFAULT 7.0" },
  { table: "GlobalConfig", column: "viaticosFuelPricePerLiter", definition: "REAL DEFAULT 29.0" },
  { table: "GlobalConfig", column: "viaticosFallbackTollPerKm", definition: "REAL DEFAULT 2.8" },
  { table: "Song", column: "internalSet", definition: "TEXT" },
]

const globalForBootstrap = globalThis as unknown as {
  sqliteBootstrapPromise?: Promise<void>
}

/**
 * Ensures SQLite pragmas and any newly added schema columns exist before Next.js
 * serves HTTP requests, preventing runtime crashes if host deploy scripts lag behind Prisma migrations.
 */
export async function ensureSqliteSchemaReady(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.npm_lifecycle_event === "build") {
    return
  }

  const dbUrl = resolveDbUrl()
  if (!dbUrl.startsWith("file:")) return

  if (!globalForBootstrap.sqliteBootstrapPromise) {
    globalForBootstrap.sqliteBootstrapPromise = (async () => {
      const client = createClient({ url: dbUrl })
      try {
        await client.execute("PRAGMA journal_mode = WAL;")
        await client.execute("PRAGMA busy_timeout = 5000;")
        await client.execute("PRAGMA synchronous = NORMAL;")

        const tables = Array.from(new Set(REQUIRED_COLUMNS.map((c) => c.table)))
        const existingColumnsByTable = new Map<string, Set<string>>()

        for (const table of tables) {
          try {
            const info = await client.execute(`PRAGMA table_info("${table}");`)
            const cols = new Set<string>(
              info.rows
                .map((row) => String((row as Record<string, unknown>).name ?? ""))
                .filter(Boolean)
            )
            if (cols.size > 0) {
              existingColumnsByTable.set(table, cols)
            }
          } catch (err) {
            console.warn(`[DB Bootstrap] Could not inspect table ${table}:`, err)
          }
        }

        for (const item of REQUIRED_COLUMNS) {
          const cols = existingColumnsByTable.get(item.table)
          if (!cols || cols.has(item.column)) continue
          try {
            await client.execute(
              `ALTER TABLE "${item.table}" ADD COLUMN "${item.column}" ${item.definition};`
            )
            cols.add(item.column)
            console.log(`[DB Bootstrap] Added missing column ${item.table}.${item.column}`)
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err)
            if (!msg.toLowerCase().includes("duplicate column name")) {
              console.error(`[DB Bootstrap] Failed adding ${item.table}.${item.column}:`, err)
            }
          }
        }

        // Sincronización única e idempotente (lista blanca oficial 163 canciones)
        try {
          const songTableRes = await client.execute(
            `SELECT 1 AS existsFlag FROM sqlite_master WHERE type = 'table' AND name = 'Song' LIMIT 1;`
          )
          if (songTableRes.rows.length > 0) {
            const countRes = await client.execute(`SELECT COUNT(*) AS total FROM "Song";`)
            const totalSongs = Number((countRes.rows[0] as Record<string, unknown>)?.total ?? 0)
            const shouldSeed = process.env.NODE_ENV === "production" || totalSongs > 0

            if (shouldSeed && !(await hasWhitelistSeedRun(client, OFFICIAL_REPERTOIRE_WHITELIST_ID))) {
              const syncRes = await syncOfficialRepertoireStrictWithClient(client, {
                dbUrl,
                recordHistory: true,
                seedId: OFFICIAL_REPERTOIRE_WHITELIST_ID,
              })
              console.log(
                `[DB Bootstrap] Official whitelist synced (${syncRes.activeTotal} active, ${syncRes.deleted.length} deleted, ${syncRes.deactivated.length} archived)`
              )
            }
          }
        } catch (songErr) {
          console.warn("[DB Bootstrap] Skipped official Song whitelist sync:", songErr)
        }

        // Reparación única de URLs de Google Maps concatenadas (ej. google.com/maps/https://maps.app.goo.gl/...search/)
        try {
          const mapsRepairId = "repair_corrupted_maps_urls_20261222_v1"
          await ensureSeedHistoryTable(client)
          if (!(await hasWhitelistSeedRun(client, mapsRepairId))) {
            let repairedCount = 0
            for (const table of ["BookingRequest", "Event", "Location"]) {
              const cols = existingColumnsByTable.get(table)
              if (!cols) {
                const info = await client.execute(`PRAGMA table_info("${table}");`).catch(() => ({ rows: [] }))
                if (info.rows.length === 0) continue
              }
              const res = await client
                .execute(`SELECT id, mapsLink FROM "${table}" WHERE mapsLink IS NOT NULL AND mapsLink != '';`)
                .catch(() => ({ rows: [] }))
              for (const row of res.rows) {
                const rec = row as Record<string, unknown>
                const id = String(rec.id ?? "")
                const rawLink = String(rec.mapsLink ?? "")
                if (!id || !rawLink) continue
                const fixed = sanitizeMapsUrlInput(rawLink)
                if (fixed && fixed !== rawLink) {
                  await client.execute({
                    sql: `UPDATE "${table}" SET mapsLink = ? WHERE id = ?;`,
                    args: [fixed, id],
                  })
                  repairedCount++
                }
              }
            }
            await client.execute({
              sql: `INSERT OR REPLACE INTO "_VendettaSeedHistory" (id, appliedAt) VALUES (?, ?);`,
              args: [mapsRepairId, new Date().toISOString()],
            })
            if (repairedCount > 0) {
              console.log(`[DB Bootstrap] Repaired ${repairedCount} corrupted Google Maps URL(s)`)
            }
          }
        } catch (mapsErr) {
          console.warn("[DB Bootstrap] Skipped mapsLink repair:", mapsErr)
        }

        // Tabla TollRoute + seed idempotente de rutas/casetas + radio local 25 km
        try {
          await client.execute(`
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
          `)
          await client.execute(
            `CREATE UNIQUE INDEX IF NOT EXISTS "TollRoute_destinationKey_key" ON "TollRoute"("destinationKey");`
          )
          await client.execute(
            `CREATE INDEX IF NOT EXISTS "TollRoute_active_idx" ON "TollRoute"("active");`
          )
          await client.execute(
            `CREATE INDEX IF NOT EXISTS "TollRoute_state_idx" ON "TollRoute"("state");`
          )

          await ensureSeedHistoryTable(client)
          if (!(await hasWhitelistSeedRun(client, TOLL_ROUTES_SEED_ID))) {
            const count = await seedInitialTollRoutesWithClient(client)
            await client.execute({
              sql: `INSERT OR REPLACE INTO "_VendettaSeedHistory" (id, appliedAt) VALUES (?, ?);`,
              args: [TOLL_ROUTES_SEED_ID, new Date().toISOString()],
            })
            console.log(`[DB Bootstrap] Seeded ${count} initial TollRoute records`)
          }

          const radiusSeedId = "viaticos_local_radius_25km_v1"
          if (!(await hasWhitelistSeedRun(client, radiusSeedId))) {
            await client.execute(
              `UPDATE "GlobalConfig" SET "viaticosLocalRadius" = 25.0 WHERE "id" = 'vendetta_config' AND "viaticosLocalRadius" = 50.0;`
            )
            await client.execute({
              sql: `INSERT OR REPLACE INTO "_VendettaSeedHistory" (id, appliedAt) VALUES (?, ?);`,
              args: [radiusSeedId, new Date().toISOString()],
            })
          }
        } catch (tollErr) {
          console.warn("[DB Bootstrap] Skipped TollRoute setup/seed:", tollErr)
        }

        // Recuperación única e idempotente (Zero-Contact) del evento de Edsel (16 de enero) en Agenda
        try {
          const edselRes = await recoverEdselJan16BookingWithClient(client, { dbUrl })
          const totalRecovered =
            edselRes.recoveredBookings + edselRes.recoveredEvents + edselRes.recoveredBandEvents
          if (totalRecovered > 0) {
            console.log(
              `[DB Bootstrap] Recovered Edsel Jan 16 event (bookings=${edselRes.recoveredBookings}, events=${edselRes.recoveredEvents}, bandEvents=${edselRes.recoveredBandEvents})`
            )
          }
        } catch (recoveryErr) {
          console.warn("[DB Bootstrap] Skipped Edsel Jan 16 recovery:", recoveryErr)
        }
      } catch (err: unknown) {
        const code = (err as { code?: string } | null)?.code
        if (code !== "SQLITE_BUSY") {
          console.error("[DB Bootstrap] Error initializing SQLite schema:", err)
        }
      } finally {
        client.close()
      }
    })()
  }

  return globalForBootstrap.sqliteBootstrapPromise
}
