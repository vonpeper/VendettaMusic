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
})
