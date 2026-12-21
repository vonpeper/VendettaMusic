import path from "path"
import { createClient } from "@libsql/client"
import { OFFICIAL_GENRES, planLegacyCatalogNormalization } from "./repertoire"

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

        // Saneamiento único idempotente del catálogo heredado de Song -> 5 géneros oficiales
        try {
          const officialListSql = OFFICIAL_GENRES.map((g) => `'${g}'`).join(", ")
          const countRes = await client.execute(
            `SELECT COUNT(*) AS total, SUM(CASE WHEN genre IN (${officialListSql}) THEN 1 ELSE 0 END) AS officialCount FROM "Song";`
          )
          const total = Number((countRes.rows[0] as Record<string, unknown>)?.total ?? 0)
          const officialCount = Number(
            (countRes.rows[0] as Record<string, unknown>)?.officialCount ?? 0
          )

          if (total >= 10 && officialCount <= 1) {
            const [songsRes, refsRes] = await Promise.all([
              client.execute(
                `SELECT id, title, artist, genre, era, status FROM "Song" ORDER BY createdAt ASC, id ASC;`
              ),
              client
                .execute(
                  `SELECT DISTINCT songId FROM "SetlistSong" UNION SELECT DISTINCT songId FROM "RehearsalSong";`
                )
                .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
            ])

            const referencedIds = new Set(
              refsRes.rows.map((r) => String((r as Record<string, unknown>).songId ?? ""))
            )
            const plan = planLegacyCatalogNormalization(
              songsRes.rows.map((r) => {
                const row = r as Record<string, unknown>
                const id = String(row.id)
                return {
                  id,
                  title: String(row.title ?? ""),
                  artist: String(row.artist ?? ""),
                  genre: row.genre ? String(row.genre) : null,
                  era: row.era ? String(row.era) : null,
                  status: row.status ? String(row.status) : "active",
                  isReferenced: referencedIds.has(id),
                }
              })
            )

            for (const u of plan.updates) {
              await client.execute({
                sql: `UPDATE "Song" SET title = ?, artist = ?, genre = ?, era = ?, status = ? WHERE id = ?;`,
                args: [u.title, u.artist, u.genre, u.era, u.status, u.id],
              })
            }
            for (const delId of plan.deleteIds) {
              await client.execute({
                sql: `DELETE FROM "Song" WHERE id = ?;`,
                args: [delId],
              })
            }
            console.log(
              `[DB Bootstrap] Normalized legacy Song catalog: ${plan.updates.length} updated, ${plan.deleteIds.length} duplicates removed`
            )
          }
        } catch (songErr) {
          console.warn("[DB Bootstrap] Skipped legacy Song catalog normalization:", songErr)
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
