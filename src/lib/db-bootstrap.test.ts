import { describe, it } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createClient } from "@libsql/client"

describe("SQLite Schema Bootstrap (db-bootstrap.ts)", () => {
  it("debe agregar columnas faltantes como clientProvidesContract de manera idempotente", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vendetta-bootstrap-"))
    const dbFile = path.join(tmpDir, "test.db")
    const client = createClient({ url: `file:${dbFile}` })

    try {
      // Crear tablas mínimas sin la columna clientProvidesContract
      await client.execute(`CREATE TABLE "Event" ("id" TEXT PRIMARY KEY);`)
      await client.execute(`CREATE TABLE "BookingRequest" ("id" TEXT PRIMARY KEY);`)
      await client.execute(`CREATE TABLE "GlobalConfig" ("id" TEXT PRIMARY KEY);`)

      const prevDbUrl = process.env.DATABASE_URL
      process.env.DATABASE_URL = `file:${dbFile}`
      // Resetear cache global para este test aislado
      ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined

      const { ensureSqliteSchemaReady } = await import("./db-bootstrap")
      await ensureSqliteSchemaReady()

      const eventCols = await client.execute(`PRAGMA table_info("Event");`)
      const eventColNames = eventCols.rows.map((r) => String((r as Record<string, unknown>).name))
      assert.ok(eventColNames.includes("clientProvidesContract"))
      assert.ok(eventColNames.includes("customMusicianPay"))
      assert.ok(eventColNames.includes("customMusiciansCount"))

      const bookingCols = await client.execute(`PRAGMA table_info("BookingRequest");`)
      const bookingColNames = bookingCols.rows.map((r) => String((r as Record<string, unknown>).name))
      assert.ok(bookingColNames.includes("clientProvidesContract"))
      assert.ok(bookingColNames.includes("customMusiciansCount"))
      assert.ok(bookingColNames.includes("closedAt"))

      // Segunda ejecución idempotente (sin error por columnas duplicadas)
      ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined
      await ensureSqliteSchemaReady()

      process.env.DATABASE_URL = prevDbUrl
    } finally {
      client.close()
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it("sincroniza lista blanca oficial una sola vez con respaldo previo y respeta ediciones posteriores", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vendetta-whitelist-"))
    const dbFile = path.join(tmpDir, "test.db")
    const client = createClient({ url: `file:${dbFile}` })

    try {
      await client.execute(
        `CREATE TABLE "Song" ("id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "artist" TEXT NOT NULL, "language" TEXT, "genre" TEXT, "era" TEXT, "status" TEXT NOT NULL DEFAULT 'active', "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);`
      )
      await client.execute(
        `CREATE TABLE "SetlistSong" ("id" TEXT PRIMARY KEY, "setlistId" TEXT NOT NULL, "songId" TEXT NOT NULL, "order" INTEGER NOT NULL);`
      )
      await client.execute(
        `INSERT INTO "Song" ("id", "title", "artist", "genre", "status") VALUES ('old-1', 'Prende la luz', 'Plástiko', 'Ska', 'active'), ('old-2', 'Wannabe', 'Spice Girls', 'Pop', 'active'), ('ref-1', 'Canción Referenciada', 'Otro', 'Pop', 'active');`
      )
      await client.execute(
        `INSERT INTO "SetlistSong" ("id", "setlistId", "songId", "order") VALUES ('sl-1', 's1', 'ref-1', 0);`
      )

      const prevDbUrl = process.env.DATABASE_URL
      process.env.DATABASE_URL = `file:${dbFile}`
      ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined

      const { ensureSqliteSchemaReady } = await import("./db-bootstrap")
      await ensureSqliteSchemaReady()

      assert.ok(fs.existsSync(`${dbFile}.bak_whitelist_20261221`))

      const activeCount = await client.execute(`SELECT COUNT(*) AS cnt FROM "Song" WHERE status = 'active';`)
      assert.equal(Number((activeCount.rows[0] as Record<string, unknown>).cnt), 163)

      const prendeluz = await client.execute(`SELECT COUNT(*) AS cnt FROM "Song" WHERE title = 'Prende la luz';`)
      assert.equal(Number((prendeluz.rows[0] as Record<string, unknown>).cnt), 0)

      const refRow = await client.execute(`SELECT status FROM "Song" WHERE id = 'ref-1';`)
      assert.equal(String((refRow.rows[0] as Record<string, unknown>).status), "inactive")

      const takeOnMe = await client.execute(`SELECT title, artist, internalSet FROM "Song" WHERE title = 'Take On Me';`)
      assert.equal(takeOnMe.rows.length, 1)
      assert.equal(String((takeOnMe.rows[0] as Record<string, unknown>).internalSet), "Pop 80s Inglés")

      // Simular una edición posterior desde /admin/repertorio y re-ejecutar bootstrap
      await client.execute(
        `INSERT INTO "Song" ("id", "title", "artist", "genre", "status") VALUES ('manual-new', 'Tema Nuevo Admin', 'Banda Nueva', '2000s', 'active');`
      )
      ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined
      await ensureSqliteSchemaReady()

      const manualCheck = await client.execute(`SELECT COUNT(*) AS cnt FROM "Song" WHERE id = 'manual-new' AND status = 'active';`)
      assert.equal(Number((manualCheck.rows[0] as Record<string, unknown>).cnt), 1)

      process.env.DATABASE_URL = prevDbUrl
    } finally {
      client.close()
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
