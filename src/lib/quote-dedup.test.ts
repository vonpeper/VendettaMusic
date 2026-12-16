import { describe, it, before, after } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import {
  findExistingActiveBookingForPhoneAndDate,
  findRecentDraftInquiry,
  normalizePhone10,
  parseExactGuestCount,
} from "./quote-dedup"
import { syncBookingLifecycle } from "./events-sync"

const TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-quote-dedup.db")
const TEST_DB_URL = `file:${TEST_DB_PATH}`

let prisma: PrismaClient

describe("Deduplicación de cotizaciones y borradores (quote-dedup.ts)", () => {
  before(async () => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
    execSync(`npx prisma migrate deploy`, {
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      stdio: "pipe",
    })

    const adapter = new PrismaLibSql({ url: TEST_DB_URL })
    prisma = new PrismaClient({ adapter })
    await prisma.$connect()
  })

  after(async () => {
    if (prisma) await prisma.$disconnect()
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
  })

  it("normaliza teléfonos a 10 dígitos y detecta borradores recientes sin BookingRequest", async () => {
    assert.equal(normalizePhone10("+52 (722) 123-4567"), "7221234567")

    const draft = await prisma.contactInquiry.create({
      data: {
        name: "Arturo Gutiérrez",
        phone: "5217229998877",
        email: "cliente_7229998877@prospectos.vendetta.mx",
        requestedDate: new Date("2026-12-18T12:00:00"),
        eventType: "Otro (Borrador)",
        message: "[Borrador Cualificación]",
        status: "prospecto_cotizando",
      },
    })

    const found = await findRecentDraftInquiry(prisma, "7229998877")
    assert.ok(found)
    assert.equal(found.id, draft.id)

    // Si ya tiene un BookingRequest vinculado, no debe considerarse borrador libre
    await prisma.bookingRequest.create({
      data: {
        shortId: "VND-D001",
        sourceInquiryId: draft.id,
        clientName: "Arturo Gutiérrez",
        clientPhone: "7229998877",
        requestedDate: new Date("2026-12-18T12:00:00"),
        startTime: "21:00",
        endTime: "23:00",
        baseAmount: 0,
        depositAmount: 0,
        packageName: "Show Vendetta",
        venueType: "Otro",
        address: "Metepec",
        city: "Metepec",
        paymentMethod: "transferencia",
        status: "pendiente_aprobacion",
      },
    })

    const afterLink = await findRecentDraftInquiry(prisma, "7229998877")
    assert.equal(afterLink, null)
  })

  it("detecta solicitud activa existente para el mismo teléfono y fecha (evitando duplicado), permitiendo otra fecha o cancelados", async () => {
    await prisma.bookingRequest.create({
      data: {
        shortId: "VND-TEST1",
        clientName: "Arturo Gutiérrez",
        clientPhone: "5217225551122",
        requestedDate: new Date("2026-12-18T18:00:00.000Z"),
        startTime: "21:00",
        endTime: "23:00",
        baseAmount: 8500,
        depositAmount: 4250,
        packageName: "Essential",
        venueType: "Otro",
        address: "Metepec",
        city: "Metepec",
        paymentMethod: "transferencia",
        status: "agendado",
      },
    })

    // Mismo teléfono y fecha 2026-12-18 -> debe encontrar el existente
    const dup = await findExistingActiveBookingForPhoneAndDate(prisma, "7225551122", "2026-12-18")
    assert.ok(dup)
    assert.equal(dup.shortId, "VND-TEST1")

    // Mismo teléfono pero fecha distinta 2026-12-17 -> no es duplicado
    const otherDate = await findExistingActiveBookingForPhoneAndDate(prisma, "7225551122", "2026-12-17")
    assert.equal(otherDate, null)

    // Registro cancelado para el 19 no debe bloquear nueva cotización el 19
    await prisma.bookingRequest.create({
      data: {
        shortId: "VND-CANC1",
        clientName: "Arturo Gutiérrez",
        clientPhone: "7225551122",
        requestedDate: new Date("2026-12-19T18:00:00.000Z"),
        startTime: "21:00",
        endTime: "23:00",
        baseAmount: 8500,
        depositAmount: 0,
        packageName: "Essential",
        venueType: "Otro",
        address: "Metepec",
        city: "Metepec",
        paymentMethod: "transferencia",
        status: "cancelado",
      },
    })
    const cancelledDate = await findExistingActiveBookingForPhoneAndDate(prisma, "7225551122", "2026-12-19")
    assert.equal(cancelledDate, null)
  })

  it("valida y persiste guestCount exacto (50, 80, 120) en BookingRequest y Event sin default de 200", async () => {
    assert.equal(parseExactGuestCount(50), 50)
    assert.equal(parseExactGuestCount("80"), 80)
    assert.equal(parseExactGuestCount(" 120 "), 120)
    assert.equal(parseExactGuestCount(""), null)
    assert.equal(parseExactGuestCount(0), null)
    assert.equal(parseExactGuestCount(null), null)
    assert.equal(parseExactGuestCount(undefined), null)

    const counts = [50, 80, 120]
    for (let i = 0; i < counts.length; i++) {
      const exactGuests = counts[i]
      const booking = await prisma.bookingRequest.create({
        data: {
          shortId: `VND-G${exactGuests}`,
          clientName: `Cliente ${exactGuests}`,
          clientPhone: `72210000${i}0`,
          requestedDate: new Date(`2026-12-2${i + 1}T18:00:00.000Z`),
          startTime: "21:00",
          endTime: "23:00",
          guestCount: exactGuests,
          baseAmount: 8500,
          depositAmount: 4250,
          packageName: "Essential",
          venueType: "Boda",
          address: "Toluca",
          city: "Toluca",
          paymentMethod: "transferencia",
          status: "pendiente",
        },
      })

      const syncRes = await syncBookingLifecycle(booking.id, {
        prismaClient: prisma as any,
        skipCalendarSync: true,
        status: "agendado",
        guestCount: exactGuests,
      })

      const updatedBr = await prisma.bookingRequest.findUnique({ where: { id: booking.id } })
      const createdEvt = await prisma.event.findUnique({ where: { id: syncRes.eventId! } })

      assert.equal(updatedBr?.guestCount, exactGuests)
      assert.equal(createdEvt?.guestCount, exactGuests)
      assert.notEqual(updatedBr?.guestCount, 200)
      assert.notEqual(createdEvt?.guestCount, 200)
    }
  })
})
