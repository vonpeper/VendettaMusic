import { test, describe, before, after } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import {
  computeCanonicalFinancials,
  formatMexicoDateKey,
  parseMexicoNoonDate,
  safeSyncGoogleCalendar,
  syncBookingLifecycle,
} from "./events-sync"

const SYNC_TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-events-sync.db")
const SYNC_TEST_DB_URL = `file:${SYNC_TEST_DB_PATH}`

describe("Motor Canónico de Sincronización Financiera (events-sync.ts)", () => {
  test("debe calcular subtotal y saldo correctamente con valores estándar", () => {
    const res = computeCanonicalFinancials({
      baseAmount: 10000,
      viaticosAmount: 1500,
      discountAmount: 500,
      additionalItemsTotal: 1000,
      invoice: false,
      depositAmount: 4000,
    })

    assert.equal(res.subtotal, 12000)
    assert.equal(res.ivaAmount, 0)
    assert.equal(res.totalWithTax, 12000)
    assert.equal(res.deposit, 4000)
    assert.equal(res.balance, 8000)
  })

  test("debe respetar estrictamente anticipo de $0 sin sobreescribirlo con 50%", () => {
    const res = computeCanonicalFinancials({
      baseAmount: 6500,
      viaticosAmount: 0,
      invoice: false,
      depositAmount: 0,
    })

    assert.equal(res.subtotal, 6500)
    assert.equal(res.totalWithTax, 6500)
    assert.equal(res.deposit, 0)
    assert.equal(res.balance, 6500)
  })

  test("debe calcular IVA del 16% cuando invoice es true y respetar anticipo", () => {
    const res = computeCanonicalFinancials({
      baseAmount: 10000,
      viaticosAmount: 2000,
      invoice: true,
      depositAmount: 5000,
    })

    assert.equal(res.subtotal, 12000)
    assert.equal(res.ivaAmount, 1920)
    assert.equal(res.totalWithTax, 13920)
    assert.equal(res.deposit, 5000)
    assert.equal(res.balance, 8920)
  })

  test("no debe permitir saldos negativos si el anticipo supera el total", () => {
    const res = computeCanonicalFinancials({
      baseAmount: 5000,
      depositAmount: 6000,
    })

    assert.equal(res.subtotal, 5000)
    assert.equal(res.totalWithTax, 5000)
    assert.equal(res.deposit, 6000)
    assert.equal(res.balance, 0)
  })

  test("debe manejar valores nulos o indefinidos de manera segura", () => {
    const res = computeCanonicalFinancials({
      baseAmount: 8500,
      viaticosAmount: undefined,
      discountAmount: undefined,
      additionalItemsTotal: undefined,
      depositAmount: undefined,
    })

    assert.equal(res.baseAmount, 8500)
    assert.equal(res.viaticosAmount, 0)
    assert.equal(res.discountAmount, 0)
    assert.equal(res.additionalItemsTotal, 0)
    assert.equal(res.subtotal, 8500)
    assert.equal(res.deposit, 0)
    assert.equal(res.balance, 8500)
  })

  test("safeSyncGoogleCalendar ignora eventId nulo o vacío sin lanzar errores", async () => {
    await safeSyncGoogleCalendar(null)
    await safeSyncGoogleCalendar(undefined)
    await safeSyncGoogleCalendar("")
  })
})

describe("Puente Atómico Único syncBookingLifecycle (BookingRequest <-> ClientProfile <-> Event)", () => {
  let prisma: PrismaClient

  before(() => {
    if (fs.existsSync(SYNC_TEST_DB_PATH)) fs.unlinkSync(SYNC_TEST_DB_PATH)
    execSync(`DATABASE_URL="${SYNC_TEST_DB_URL}" npx prisma migrate deploy`, { stdio: "pipe" })
    const adapter = new PrismaLibSql({ url: SYNC_TEST_DB_URL })
    prisma = new PrismaClient({ adapter })
  })

  after(async () => {
    if (prisma) {
      await prisma.$disconnect()
    }
    if (fs.existsSync(SYNC_TEST_DB_PATH)) {
      fs.unlinkSync(SYNC_TEST_DB_PATH)
    }
  })

  test("normaliza ClientProfile sin duplicar, sincroniza totales y crea Event al firmar o pagar", async () => {
    const booking = await prisma.bookingRequest.create({
      data: {
        shortId: "VND-9091",
        clientName: "Carlos Méndez",
        clientPhone: "+52 1 722 999 8877",
        clientEmail: "CARLOS@TEST.MX",
        requestedDate: new Date("2026-11-20T18:00:00.000Z"),
        packageName: "Essential",
        venueType: "privado",
        address: "Av. Tecnologico 100",
        city: "Metepec",
        startTime: "20:00",
        endTime: "22:00",
        paymentMethod: "transfer",
        baseAmount: 8500,
        viaticosAmount: 0,
        discountAmount: 0,
        depositAmount: 4250,
        status: "pendiente",
        paymentStatus: "pending",
      },
    })

    // 1. Primera sincronización en propuesta_enviada: hace upsert de ClientProfile (10 dígitos) y calcula IVA/totales sin crear Event
    const res1 = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      status: "propuesta_enviada",
      clientPhone: "+52 1 722 999 8877",
      clientEmail: "carlos@test.mx",
      baseShowPrice: 10200,
      viaticosAmount: 1400,
      discountAmount: 1000,
      applyIva: true,
      depositOverride: null,
      packageName: "Essential",
      venueCity: "Metepec",
    })

    assert.equal(res1.financials.clientSubtotal, 10600)
    assert.equal(res1.financials.ivaAmount, 1696)
    assert.equal(res1.financials.clientTotal, 12296)
    assert.equal(res1.financials.depositAmount, 6148)
    assert.equal(res1.eventId, null)

    const profilesAfter1 = await prisma.clientProfile.findMany()
    assert.equal(profilesAfter1.length, 1)
    assert.equal(profilesAfter1[0].whatsapp, "7229998877")

    // 2. Segunda sincronización al firmar digitalmente: NO duplica ClientProfile y crea Event + Contract automáticamente
    const res2 = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      clientSignature: "data:image/png;base64,AAA",
      signedAt: new Date("2026-10-01T12:00:00.000Z"),
    })

    assert.ok(res2.eventId, "Debe crear Event cuando existe firma digital")
    assert.equal(res2.isNewEvent, true)

    const profilesAfter2 = await prisma.clientProfile.findMany()
    assert.equal(profilesAfter2.length, 1, "No debe duplicar ClientProfile existente")

    const createdEvent = await prisma.event.findUnique({
      where: { id: res2.eventId! },
      include: { contracts: true },
    })
    assert.ok(createdEvent)
    assert.equal(createdEvent.amount, 10600)
    assert.equal(createdEvent.totalWithTax, 12296)
    assert.equal(createdEvent.balance, 6148)
    assert.equal(createdEvent.contracts[0]?.status, "signed")

    // 3. Parseo CDMX y sincronización de fecha/logística: actualiza el MISMO Event sin crear duplicado
    const noonParsed = parseMexicoNoonDate("2026-12-18")
    assert.ok(noonParsed)
    assert.equal(noonParsed.toISOString(), "2026-12-18T18:00:00.000Z")
    assert.equal(formatMexicoDateKey(noonParsed), "2026-12-18")

    const res3 = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      requestedDate: "2026-12-18",
      venueType: "Empresarial",
      ceremonyType: "Empresarial",
      dressCode: "Formal Negro",
      arrivalTime: "19:00",
      setupTime: "19:30",
      musicianNotes: "Acceso por portón lateral",
    })

    assert.equal(res3.eventId, res2.eventId, "Cambiar fecha no debe crear un segundo Event")
    assert.equal(res3.isNewEvent, false)

    const updatedEvent = await prisma.event.findUnique({ where: { id: res2.eventId! } })
    assert.ok(updatedEvent)
    assert.equal(formatMexicoDateKey(updatedEvent.date), "2026-12-18")
    assert.equal(updatedEvent?.ceremonyType, "Empresarial")
    assert.equal(updatedEvent?.venueType, "Empresarial")
    assert.equal(updatedEvent?.dressCode, "Formal Negro")
    assert.equal(updatedEvent?.arrivalTime, "19:00")
    assert.equal(updatedEvent?.setupTime, "19:30")
    assert.equal(updatedEvent?.musicianNotes, "Acceso por portón lateral")

    const allEvents = await prisma.event.findMany()
    assert.equal(allEvents.length, 1, "Idempotencia estricta: máximo 1 Event por BookingRequest")

    // 4. Cambio de horario (+1h: 21:00 -> 00:00 = 3h) y cambio de ubicación foránea con viáticos + métricas de ruta
    const res4 = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      startTime: "21:00",
      endTime: "00:00",
      baseShowPrice: 16200,
      viaticosAmount: 1800,
      isOutsideZone: true,
      distanceKm: 132,
      durationSec: 5400,
      tollCost: 350,
      fuelCost: 620,
      requiresManualQuote: false,
      venueAddress: "Salón Campestre Querétaro",
      venueCity: "Querétaro",
      venueState: "Querétaro",
      depositOverride: 6148,
    })

    const br4 = await prisma.bookingRequest.findUnique({ where: { id: booking.id } })
    const evt4 = await prisma.event.findUnique({ where: { id: res4.eventId! }, include: { location: true } })
    assert.equal(br4?.bandHours, 3)
    assert.equal(br4?.baseAmount, 16200)
    assert.equal(br4?.viaticosAmount, 1800)
    assert.equal(br4?.isOutsideZone, true)
    assert.equal(br4?.distanceKm, 132)
    assert.equal(br4?.tollCost, 350)
    assert.equal(evt4?.performanceEnd, "00:00")
    assert.equal(evt4?.deposit, 6148, "El anticipo previamente pagado se preserva intacto")
    assert.equal(evt4?.location?.city, "Querétaro")
    assert.equal((await prisma.event.count()), 1)
  })
})
