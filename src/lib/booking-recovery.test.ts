import { describe, it } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execSync } from "node:child_process"
import { createClient } from "@libsql/client"
import { EDSEL_JAN16_RECOVERY_ID } from "./booking-recovery"

describe("Recuperación Única Edsel 16 Ene (booking-recovery.ts / db-bootstrap.ts)", () => {
  it("restaura un BookingRequest cerrado como no_cerrado a Agenda (agendado) creando Event vinculado con respaldo VACUUM y Zero-Contact", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vendetta-edsel-rec-"))
    const dbFile = path.join(tmpDir, "test.db")
    const dbUrl = `file:${dbFile}`

    try {
      execSync("npx prisma migrate deploy", {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: dbUrl },
        stdio: "pipe",
      })

      const client = createClient({ url: dbUrl })
      try {
        const bookingId = "bk-edsel-jan16"
        const unrelatedId = "bk-other-client"
        const nowIso = "2026-12-20T18:00:00.000Z"

        // Insertar prospecto de Edsel cerrado automáticamente por cron (no_cerrado) y otro cliente de control
        await client.execute({
          sql: `INSERT INTO "BookingRequest" (
            "id", "shortId", "packageName", "guestCount", "venueType",
            "address", "city", "state", "requestedDate", "startTime", "endTime",
            "baseAmount", "depositAmount", "paymentMethod", "paymentStatus",
            "clientName", "clientPhone", "status", "followUpCount",
            "closedAt", "cancellationReason", "source", "createdAt", "updatedAt"
          ) VALUES
          (?, 'VND-ED16', 'Show Vendetta - Essential', 120, 'privado',
           'Salón Metepec Centro', 'Metepec', 'Estado de México', '2027-01-16T18:00:00.000Z', '21:00', '23:00',
           8500, 4250, 'transferencia', 'pending',
           'Edsel Estrad', '7221234567', 'no_cerrado', 2,
           ?, 'Cierre automático tras vencimiento de vigencia (sin anticipo ni firma).', 'manual', ?, ?),
          (?, 'VND-OTR1', 'Show Vendetta - Essential', 80, 'privado',
           'Toluca Centro', 'Toluca', 'Estado de México', '2027-01-16T18:00:00.000Z', '21:00', '23:00',
           8500, 4250, 'transferencia', 'pending',
           'Otro Cliente Control', '7229998888', 'no_cerrado', 2,
           ?, 'Cierre automático', 'web', ?, ?);`,
          args: [bookingId, nowIso, nowIso, nowIso, unrelatedId, nowIso, nowIso, nowIso],
        })

        // Evitar que whitelist intente insertar 163 canciones en este test dejando Song vacía y NODE_ENV != production
        const prevDbUrl = process.env.DATABASE_URL
        process.env.DATABASE_URL = dbUrl
        ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined

        const { ensureSqliteSchemaReady } = await import("./db-bootstrap")
        await ensureSqliteSchemaReady()

        // 1. Verificar respaldo VACUUM INTO generado
        assert.ok(fs.existsSync(`${dbFile}.bak_edsel_20261224`))

        // 2. Verificar BookingRequest restaurado y vinculado a un Event real
        const brRes = await client.execute({
          sql: `SELECT status, eventId, closedAt, cancellationReason, followUpCount FROM "BookingRequest" WHERE id = ?;`,
          args: [bookingId],
        })
        assert.equal(brRes.rows.length, 1)
        const brRow = brRes.rows[0] as Record<string, unknown>
        assert.equal(brRow.status, "agendado")
        assert.ok(typeof brRow.eventId === "string" && brRow.eventId.length > 0)
        assert.equal(brRow.closedAt, null)
        assert.equal(brRow.cancellationReason, null)
        assert.ok(Number(brRow.followUpCount) >= 2)

        // 3. Verificar Event creado en Agenda con estatus 'agendado' y montos intactos
        const evRes = await client.execute({
          sql: `SELECT id, status, amount, deposit, balance, customName, startTime, performanceEnd, googleCalendarId FROM "Event" WHERE id = ?;`,
          args: [String(brRow.eventId)],
        })
        assert.equal(evRes.rows.length, 1)
        const evRow = evRes.rows[0] as Record<string, unknown>
        assert.equal(evRow.status, "agendado")
        assert.equal(Number(evRow.amount), 8500)
        assert.equal(Number(evRow.deposit), 4250)
        assert.equal(Number(evRow.balance), 8500)
        assert.ok(String(evRow.customName).includes("Edsel Estrad"))
        assert.equal(evRow.startTime, "21:00")
        assert.equal(evRow.performanceEnd, "23:00")
        assert.equal(evRow.googleCalendarId, null)

        // 4. Control: el registro de otro cliente en la misma fecha NO fue tocado
        const otherRes = await client.execute({
          sql: `SELECT status, eventId FROM "BookingRequest" WHERE id = ?;`,
          args: [unrelatedId],
        })
        const otherRow = otherRes.rows[0] as Record<string, unknown>
        assert.equal(otherRow.status, "no_cerrado")
        assert.equal(otherRow.eventId, null)

        // 5. Cero notificaciones creadas (Zero-Contact) y marca registrada en _VendettaSeedHistory
        const notifCount = await client.execute(`SELECT COUNT(*) AS cnt FROM "Notification";`)
        assert.equal(Number((notifCount.rows[0] as Record<string, unknown>).cnt), 0)

        const seedCheck = await client.execute({
          sql: `SELECT id FROM "_VendettaSeedHistory" WHERE id = ?;`,
          args: [EDSEL_JAN16_RECOVERY_ID],
        })
        assert.equal(seedCheck.rows.length, 1)

        // 6. Idempotencia: simular edición manual posterior a 'completado' y re-ejecutar bootstrap -> NO revierte
        await client.execute({
          sql: `UPDATE "Event" SET status = 'completado' WHERE id = ?;`,
          args: [String(brRow.eventId)],
        })
        ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined
        await ensureSqliteSchemaReady()

        const evAfter = await client.execute({
          sql: `SELECT status FROM "Event" WHERE id = ?;`,
          args: [String(brRow.eventId)],
        })
        assert.equal((evAfter.rows[0] as Record<string, unknown>).status, "completado")

        process.env.DATABASE_URL = prevDbUrl
      } finally {
        client.close()
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it("actualiza Event existente en status 'confirmado' a 'agendado' sin duplicar Event y cumple contrato Zero-Contact", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vendetta-edsel-ev-"))
    const dbFile = path.join(tmpDir, "test.db")
    const dbUrl = `file:${dbFile}`

    try {
      execSync("npx prisma migrate deploy", {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: dbUrl },
        stdio: "pipe",
      })

      const client = createClient({ url: dbUrl })
      try {
        const eventId = "ev-edsel-existing"
        const bookingId = "bk-edsel-linked"
        const nowIso = "2026-12-20T18:00:00.000Z"

        await client.execute({
          sql: `INSERT INTO "Event" (
            "id", "date", "startTime", "amount", "deposit", "balance", "totalIncome",
            "status", "customName", "createdAt", "updatedAt"
          ) VALUES (?, '2027-01-16T18:00:00.000Z', '21:00', 8500, 4250, 4250, 8500, 'confirmado', 'Edsel Estrada', ?, ?);`,
          args: [eventId, nowIso, nowIso],
        })
        await client.execute({
          sql: `INSERT INTO "BookingRequest" (
            "id", "shortId", "packageName", "venueType", "address", "city", "state",
            "requestedDate", "startTime", "endTime", "baseAmount", "depositAmount",
            "paymentMethod", "paymentStatus", "clientName", "clientPhone", "status",
            "eventId", "followUpCount", "createdAt", "updatedAt"
          ) VALUES (
            ?, 'VND-ED17', 'Show Vendetta - Essential', 'privado', 'Metepec', 'Metepec', 'México',
            '2027-01-16T18:00:00.000Z', '21:00', '23:00', 8500, 4250,
            'transferencia', 'partial', 'Edsel Estrada', '7221234567', 'confirmado',
            ?, 0, ?, ?
          );`,
          args: [bookingId, eventId, nowIso, nowIso],
        })

        const prevDbUrl = process.env.DATABASE_URL
        process.env.DATABASE_URL = dbUrl
        ;(globalThis as Record<string, unknown>).sqliteBootstrapPromise = undefined

        const { ensureSqliteSchemaReady } = await import("./db-bootstrap")
        await ensureSqliteSchemaReady()

        const totalEvents = await client.execute(`SELECT COUNT(*) AS cnt FROM "Event";`)
        assert.equal(Number((totalEvents.rows[0] as Record<string, unknown>).cnt), 1)

        const evRow = (
          await client.execute({ sql: `SELECT status FROM "Event" WHERE id = ?;`, args: [eventId] })
        ).rows[0] as Record<string, unknown>
        assert.equal(evRow.status, "agendado")

        const brRow = (
          await client.execute({
            sql: `SELECT status, eventId FROM "BookingRequest" WHERE id = ?;`,
            args: [bookingId],
          })
        ).rows[0] as Record<string, unknown>
        assert.equal(brRow.status, "agendado")
        assert.equal(brRow.eventId, eventId)

        process.env.DATABASE_URL = prevDbUrl
      } finally {
        client.close()
      }

      const recoverySource = fs.readFileSync(
        path.join(process.cwd(), "src/lib/booking-recovery.ts"),
        "utf8"
      )
      assert.equal(recoverySource.includes("sendWhatsApp"), false)
      assert.equal(recoverySource.includes("dispatchNotification"), false)
      assert.equal(recoverySource.includes("dispatchAdminAlert"), false)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
