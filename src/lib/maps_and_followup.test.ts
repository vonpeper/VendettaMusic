import test from "node:test"
import assert from "node:assert/strict"
import { getMapsStatus, getPinRequestWhatsAppUrl } from "./viaticos/googleMaps"
import { runQuoteFollowUpLifecycle } from "./quote-followup"

test("Semáforo de Google Maps: clasifica missing, unverified y verified (Local <=25km vs Foráneo)", () => {
  // Missing (vacío, texto plano o dominio propio)
  assert.equal(getMapsStatus(null).status, "missing")
  assert.equal(getMapsStatus("Salón Bellavista Metepec").status, "missing")
  assert.equal(getMapsStatus("https://vendetta.mx/propuesta/VND-1234").status, "missing")

  // Unverified (URL válida de Google Maps sin @lat,lng ni !3d!4d)
  const shortRes = getMapsStatus("https://maps.app.goo.gl/AbCdEf123")
  assert.equal(shortRes.status, "unverified")
  assert.equal(shortRes.label, "Maps sin GPS")

  const searchRes = getMapsStatus("https://www.google.com/maps/search/?api=1&query=Metepec")
  assert.equal(searchRes.status, "unverified")

  // Verified Local (Metepec <= 25km)
  const localRes = getMapsStatus("https://www.google.com/maps/@19.2611,-99.5892,15z")
  assert.equal(localRes.status, "verified")
  assert.equal(localRes.zone, "local")
  assert.ok(localRes.detail.includes("25km"))

  // Verified Foráneo (CDMX Polanco > 25km via !3d!4d)
  const foraneoRes = getMapsStatus("https://www.google.com/maps/place/Polanco/data=!3d19.4326!4d-99.1900")
  assert.equal(foraneoRes.status, "verified")
  assert.equal(foraneoRes.zone, "foraneo")

  // Explicit lat/lng fallback
  const explicitRes = getMapsStatus("https://maps.app.goo.gl/AbCdEf123", 19.255, -99.605)
  assert.equal(explicitRes.status, "verified")
  assert.equal(explicitRes.zone, "local")

  // Botón Pedir Pin por WhatsApp
  const waUrl = getPinRequestWhatsAppUrl("7221234567", "Mariana", "VND-9001")
  assert.ok(waUrl && waUrl.startsWith("https://wa.me/527221234567?text="))
  assert.ok(decodeURIComponent(waUrl).includes("VND-9001"))
})

test("Motor de Seguimiento y Cierre: Toque 1 (48h), Toque 2 (<=72h), Cierre Automático (no_cerrado) y Sandbox", async () => {
  const sentCalls: Array<{ to: string; message: string; label?: string }> = []
  const fakeSender = async (to: string, message: string, label?: string) => {
    sentCalls.push({ to, message, label })
    return { messageId: `msg_${sentCalls.length}`, error: null }
  }

  const baseNow = new Date("2026-12-10T16:00:00Z")
  const bookingState = {
    id: "bk_1",
    shortId: "VND-TEST1",
    clientName: "Mariana López",
    clientPhone: "7225551234",
    status: "propuesta_enviada",
    paymentStatus: "pending",
    signedAt: null,
    clientSignature: null,
    venueType: "boda",
    packageName: "Experience",
    requestedDate: new Date("2027-02-20T20:00:00Z"),
    quoteSentAt: new Date(baseNow.getTime() - 50 * 60 * 60 * 1000), // 50h atrás -> dispara Toque 1
    expiresAt: new Date(baseNow.getTime() + 5 * 24 * 60 * 60 * 1000),
    followUpCount: 0,
    lastFollowUpAt: null as Date | null,
    closedAt: null as Date | null,
    cancellationReason: null as string | null,
    sourceInquiryId: null,
    createdAt: new Date(baseNow.getTime() - 50 * 60 * 60 * 1000),
    client: { whatsapp: "7225551234", name: "Mariana López" },
    event: null,
  }

  let sandboxFlag = true
  const notificationsLog: any[] = []

  const mockDb: any = {
    globalConfig: {
      findUnique: async () => ({
        id: "vendetta_config",
        autoFollowUpEnabled: true,
        isSandbox: sandboxFlag,
        adminWhatsapp: "7220009999",
      }),
    },
    bookingRequest: {
      findMany: async () => (bookingState.status === "no_cerrado" ? [] : [bookingState]),
      update: async ({ data }: any) => {
        Object.assign(bookingState, data)
        return bookingState
      },
    },
    notification: {
      findFirst: async ({ where }: any) =>
        notificationsLog.find((n) => n.type === where.type && n.status === "sent") || null,
      create: async ({ data }: any) => {
        notificationsLog.push(data)
        return data
      },
    },
    contactInquiry: {
      updateMany: async () => ({ count: 0 }),
    },
  }

  // 1) Toque 1 a las 50h en modo Sandbox (debe desviar a adminWhatsapp normalizado)
  const r1 = await runQuoteFollowUpLifecycle(mockDb, baseNow, fakeSender)
  assert.equal(r1.touch1Sent, 1)
  assert.equal(bookingState.followUpCount, 1)
  assert.equal(sentCalls[0].to, "5217220009999")
  assert.ok(sentCalls[0].message.includes("SANDBOX"))
  assert.ok(sentCalls[0].message.includes("/propuesta/VND-TEST1"))

  // 2) Toque 2 cuando faltan 48h para expirar (modo producción)
  sandboxFlag = false
  const day5Now = new Date(bookingState.expiresAt.getTime() - 48 * 60 * 60 * 1000)
  const r2 = await runQuoteFollowUpLifecycle(mockDb, day5Now, fakeSender)
  assert.equal(r2.touch2Sent, 1)
  assert.equal(bookingState.followUpCount, 2)
  assert.equal(sentCalls[1].to, "5217225551234")
  assert.ok(sentCalls[1].message.includes("prórroga de 48 horas"))

  // 3) Simular prórroga (+48h): 1h después del vencimiento original NO debe cerrar aún
  const extendedExpires = new Date(bookingState.expiresAt.getTime() + 48 * 60 * 60 * 1000)
  const originalExpiryPlus1h = new Date(bookingState.expiresAt.getTime() + 60 * 60 * 1000)
  bookingState.expiresAt = extendedExpires
  const rDuringExtension = await runQuoteFollowUpLifecycle(mockDb, originalExpiryPlus1h, fakeSender)
  assert.equal(rDuringExtension.autoClosed, 0)
  assert.equal(bookingState.status, "propuesta_enviada")

  // 4) Cierre Automático tras vencer la prórroga -> status = 'no_cerrado'
  const afterExtended = new Date(extendedExpires.getTime() + 60 * 1000)
  const r3 = await runQuoteFollowUpLifecycle(mockDb, afterExtended, fakeSender)
  assert.equal(r3.autoClosed, 1)
  assert.equal(bookingState.status, "no_cerrado")
  assert.ok(bookingState.closedAt !== null)
  assert.ok(sentCalls[2].message.includes("liberamos por ahora la fecha"))
})
