import { describe, it, before, after } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { saveUnifiedEventQuoteSchema } from "@/lib/schemas/events"
import { createUnifiedQuote, convertQuoteToEvent } from "@/lib/quote-service"
import { generateContractPdf } from "@/lib/pdf/contract-generator"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"

const TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-client-terms.db")
const TEST_DB_URL = `file:${TEST_DB_PATH}`

let testPrisma: PrismaClient

describe("Opciones de Audio PA, 1 Hora y Contrato Provisto por el Cliente", () => {
  before(() => {
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH)
    execSync(`DATABASE_URL="${TEST_DB_URL}" npx prisma migrate deploy`, { stdio: "pipe" })
    const adapter = new PrismaLibSql({ url: TEST_DB_URL })
    testPrisma = new PrismaClient({ adapter })
  })

  after(async () => {
    if (testPrisma) {
      await testPrisma.$disconnect()
    }
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH)
  })

  it("saveUnifiedEventQuoteSchema acepta y respeta clientProvidesAudio y clientProvidesContract", () => {
    const defaults = saveUnifiedEventQuoteSchema.parse({
      clientName: "Cliente Default",
      customName: "Show Default",
      eventDate: "2026-12-12",
      basePrice: 8500,
    })
    assert.equal(defaults.clientProvidesAudio, false)
    assert.equal(defaults.clientProvidesContract, false)

    const custom = saveUnifiedEventQuoteSchema.parse({
      clientName: "MARIA QUIROZ",
      customName: "Evento de MARIA QUIROZ",
      eventDate: "2026-12-12",
      basePrice: 8500,
      bandHours: 1,
      clientProvidesAudio: true,
      clientProvidesContract: true,
    })
    assert.equal(custom.bandHours, 1)
    assert.equal(custom.clientProvidesAudio, true)
    assert.equal(custom.clientProvidesContract, true)
  })

  it("createUnifiedQuote y convertQuoteToEvent persisten y sincronizan clientProvidesAudio y clientProvidesContract", async () => {
    const created = await testPrisma.$transaction(async (tx) => {
      return await createUnifiedQuote(tx, {
        clientName: "MARIA QUIROZ",
        clientPhone: "5563196381",
        customName: "Evento de MARIA QUIROZ",
        eventDate: "2026-12-12",
        startTime: "10:30",
        endTime: "11:30",
        bandHours: 1,
        basePrice: 8500,
        discountAmount: 4000,
        invoice: true,
        clientProvidesAudio: true,
        clientProvidesContract: true,
        status: "pendiente",
      })
    })

    const booking = await testPrisma.bookingRequest.findUnique({
      where: { id: created.bookingId },
    })
    assert.ok(booking)
    assert.equal(booking.bandHours, 1)
    assert.equal(booking.clientProvidesAudio, true)
    assert.equal(booking.clientProvidesContract, true)

    const converted = await testPrisma.$transaction(async (tx) => {
      return await convertQuoteToEvent(tx, created.bookingId)
    })

    const event = await testPrisma.event.findUnique({
      where: { id: converted.eventId },
    })
    assert.ok(event)
    assert.equal(event.clientProvidesAudio, true)
    assert.equal(event.clientProvidesContract, true)
  })

  it("generateContractPdf genera PDF de cotización y contrato legal válido para 1 hora y sin audio PA (solo backline)", async () => {
    const baseData = {
      bookingId: "test-afec",
      shortId: "VND-AFEC",
      packageId: "missing-package-id",
      packageName: "Show Vendetta - Essential",
      packagePrice: 8500,
      guestCount: 400,
      venueType: "Corporativo",
      bandHours: 1,
      djHours: 0,
      isDjWithTvs: false,
      hasTemplete: false,
      hasPista: false,
      hasRobot: false,
      hasPantalla: false,
      clientProvidesAudio: true,
      clientProvidesContract: false,
      street: "Chevrolet Tollocan",
      houseNumber: "",
      colonia: "",
      municipio: "Lerma",
      address: "Chevrolet Tollocan",
      city: "Lerma",
      state: "Estado de México",
      isOutsideZone: false,
      viaticosAmount: 0,
      viaticosLabel: "Zona Estándar",
      requestedDate: "2026-12-12T12:00:00.000Z",
      startTime: "10:30",
      endTime: "11:30",
      paymentMethod: "transferencia",
      depositAmount: 0,
      clientName: "MARIA QUIROZ",
      clientPhone: "5563196381",
      clientEmail: "",
      discountAmount: 4000,
      invoice: true,
    }

    const quoteBytes = await generateContractPdf(baseData, "VND-AFEC", { includeLegal: false })
    assert.ok(quoteBytes instanceof Uint8Array)
    assert.ok(quoteBytes.length > 1000)

    const contractBytes = await generateContractPdf(baseData, "VND-AFEC", { includeLegal: true })
    assert.ok(contractBytes instanceof Uint8Array)
    assert.ok(contractBytes.length > quoteBytes.length)
  })
})
