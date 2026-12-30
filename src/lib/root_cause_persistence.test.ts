import { test, describe, before, after } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { createClient } from "@libsql/client"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import { submitPublicQuoteAction } from "@/actions/quote-direct"
import { syncBookingLifecycle } from "@/lib/events-sync"
import {
  formatDurationProrateBreakdown,
  resolveClosingCardInitialState,
} from "@/lib/closing-card-state"
import { isLocalCity, resolveZoneClassification } from "@/lib/viaticos/zone"
import { persistOperationalCostsUpdate } from "@/lib/operational-costs-service"
import { seedInitialTollRoutesWithClient } from "@/lib/toll-routes-seed"

const TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-root-cause.db")
const TEST_DB_URL = `file:${TEST_DB_PATH}`

function futureDateISO(daysAhead = 60): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

describe("Pruebas de Integración en BD Real (Causa Raíz Logística, Por Definir y Ciclo Booking->Event)", () => {
  let prisma: PrismaClient

  before(async () => {
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH)
    const migrateEnv: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: TEST_DB_URL }
    delete migrateEnv.NODE_TEST_CONTEXT
    delete migrateEnv.NODE_CHANNEL_FD
    delete migrateEnv.NODE_OPTIONS
    execSync(`npx prisma migrate deploy`, { stdio: "pipe", env: migrateEnv })
    const libsqlClient = createClient({ url: TEST_DB_URL })
    try {
      await seedInitialTollRoutesWithClient(libsqlClient)
    } finally {
      libsqlClient.close()
    }
    const adapter = new PrismaLibSql({ url: TEST_DB_URL })
    prisma = new PrismaClient({ adapter })
    await prisma.globalConfig.upsert({
      where: { id: "vendetta_config" },
      update: {
        viaticosLocalRadius: 25.0,
        viaticosVehicleCount: 2,
        viaticosKmPerLiter: 7.0,
        viaticosFuelPricePerLiter: 29.0,
        viaticosFallbackTollPerKm: 2.8,
      },
      create: {
        id: "vendetta_config",
        viaticosLocalRadius: 25.0,
        viaticosVehicleCount: 2,
        viaticosKmPerLiter: 7.0,
        viaticosFuelPricePerLiter: 29.0,
        viaticosFallbackTollPerKm: 2.8,
      },
    })
  })

  after(async () => {
    if (prisma) {
      await prisma.$disconnect()
    }
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
  })

  test("1. Cotización en Huixquilucan (80 pax) persiste guestCount=80, isOutsideZone=true, distanceKm>25 y viaticosAmount>0", async () => {
    const res = await submitPublicQuoteAction(
      {
        nombre: "Sofía Huixquilucan Test",
        telefono: "5512345678",
        tipoEvento: "Boda",
        fecha: futureDateISO(90),
        horaInicio: "20:00",
        horaFin: "23:00",
        horasShow: 3,
        invitados: 80,
        estado: "Estado de México",
        municipio: "Huixquilucan",
        lugarEvento: "Hacienda Dos Ríos",
        repertoireAccepted: true,
      },
      { prismaClient: prisma as any, skipWhatsapp: true }
    )

    assert.equal(res.success, true)
    assert.ok(res.bookingId)

    const saved = await prisma.bookingRequest.findUnique({ where: { id: res.bookingId! } })
    assert.ok(saved)
    assert.equal(saved.guestCount, 80)
    assert.equal(saved.isOutsideZone, true)
    assert.ok(saved.distanceKm !== null && saved.distanceKm > 25, `Esperado distanceKm > 25, recibido ${saved.distanceKm}`)
    assert.ok(saved.viaticosAmount > 0, `Esperado viaticosAmount > 0, recibido ${saved.viaticosAmount}`)
    assert.equal(saved.baseAmount, 0)
    assert.equal(saved.packageName, "Show Vendetta (Por definir)")
  })

  test("2. Cotización en Metepec (<=25 km) persiste isOutsideZone=false y viaticosAmount=0", async () => {
    const res = await submitPublicQuoteAction(
      {
        nombre: "Diego Metepec Test",
        telefono: "7223456789",
        tipoEvento: "Corporativo",
        fecha: futureDateISO(95),
        horaInicio: "21:00",
        horaFin: "23:00",
        horasShow: 2,
        invitados: 120,
        estado: "Estado de México",
        municipio: "Metepec",
        lugarEvento: "Salón Galerías Metepec",
        repertoireAccepted: true,
      },
      { prismaClient: prisma as any, skipWhatsapp: true }
    )

    assert.equal(res.success, true)
    assert.ok(res.bookingId)

    const saved = await prisma.bookingRequest.findUnique({ where: { id: res.bookingId! } })
    assert.ok(saved)
    assert.equal(saved.isOutsideZone, false)
    assert.equal(saved.viaticosAmount, 0)
    assert.equal(
      resolveZoneClassification({
        city: saved.city,
        state: saved.state,
        distanceKm: saved.distanceKm,
        viaticosAmount: saved.viaticosAmount,
        explicitIsOutsideZone: saved.isOutsideZone,
      }).status,
      "local"
    )

    // Temoaya (>25 km desde Metepec) ya NO es local: cobra $500 de gasolina en 2 SUVs con $0 de casetas
    assert.equal(isLocalCity("Temoaya", "Estado de México"), false)
    const temoayaRes = await submitPublicQuoteAction(
      {
        nombre: "Elena Temoaya Test",
        telefono: "7225551122",
        tipoEvento: "Boda",
        fecha: futureDateISO(98),
        horaInicio: "20:00",
        horaFin: "22:00",
        horasShow: 2,
        invitados: 100,
        estado: "Estado de México",
        municipio: "Temoaya",
        lugarEvento: "Hacienda Temoaya",
        repertoireAccepted: true,
      },
      { prismaClient: prisma as any, skipWhatsapp: true }
    )
    assert.equal(temoayaRes.success, true)
    assert.ok(temoayaRes.bookingId)
    const savedTemoaya = await prisma.bookingRequest.findUnique({ where: { id: temoayaRes.bookingId! } })
    assert.ok(savedTemoaya)
    assert.equal(savedTemoaya.isOutsideZone, true)
    assert.equal(savedTemoaya.distanceKm, 27)
    assert.equal(savedTemoaya.viaticosAmount, 500)
    assert.equal(savedTemoaya.tollCost, 0)
  })

  test("3. Folio 'Por definir' con baseAmount=0 NO se infla a Full Band al abrir ni al guardar, y sede sin GPS queda 'pending'", async () => {
    const booking = await prisma.bookingRequest.create({
      data: {
        shortId: "VND-TEST03",
        clientName: "Lead Por Definir",
        clientPhone: "7719998877",
        requestedDate: new Date(futureDateISO(75) + "T18:00:00.000Z"),
        packageName: "Show Vendetta (Por definir)",
        venueType: "boda",
        ceremonyType: "boda",
        address: "Por definir",
        city: "Pachuca",
        state: "Hidalgo",
        startTime: "20:00",
        endTime: "23:00",
        baseAmount: 0,
        viaticosAmount: 0,
        discountAmount: 0,
        depositAmount: 0,
        distanceKm: null,
        isOutsideZone: false,
        status: "pendiente_aprobacion",
        paymentMethod: "transferencia",
        paymentStatus: "pending",
      },
    })

    const initialUi = resolveClosingCardInitialState({
      initialPackage: booking.packageName,
      initialBase: booking.baseAmount,
      durationHours: 3,
      city: booking.city,
      state: booking.state,
      isOutsideZone: booking.isOutsideZone,
      distanceKm: booking.distanceKm,
      initialViaticos: booking.viaticosAmount,
    })

    assert.equal(initialUi.catalogBasePrice, 0)
    assert.equal(initialUi.packageKind, "pending")
    assert.notEqual(initialUi.packageKind, "custom")
    assert.equal(initialUi.packageName, "Show Vendetta (Por definir)")
    assert.equal(initialUi.isPackagePending, true)
    assert.equal(initialUi.zoneStatus, "pending")
    assert.equal(initialUi.initialForaneo, false)

    // Tarifa personalizada explícita con baseAmount > 0 fuera de catálogo sí activa "custom"
    const customUi = resolveClosingCardInitialState({
      initialPackage: "Show Personalizado",
      initialBase: 14000,
      durationHours: 3,
      city: "Metepec",
      state: "Estado de México",
      isOutsideZone: false,
      distanceKm: 10,
      initialViaticos: 0,
    })
    assert.equal(customUi.packageKind, "custom")
    assert.equal(customUi.catalogBasePrice, 14000)

    // Desglose de prorrateo para duración > 2h
    assert.equal(
      formatDurationProrateBreakdown("essential", 3),
      "$8,500 base (2h) + $4,250 (1h extra) = $12,750"
    )
    assert.equal(formatDurationProrateBreakdown("essential", 2), null)

    // Guardar estado/datos sin definir tarifa: NO debe inflar baseAmount a Full Band ($23,250)
    await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      baseShowPrice: 0,
      viaticosAmount: 0,
      packageName: "Show Vendetta (Por definir)",
      venueCity: "Pachuca",
      venueState: "Hidalgo",
    })

    const reloaded = await prisma.bookingRequest.findUnique({ where: { id: booking.id } })
    assert.ok(reloaded)
    assert.equal(reloaded.baseAmount, 0)
    assert.equal(reloaded.packageName, "Show Vendetta (Por definir)")
  })

  test("4. Ciclo BookingRequest -> ClientProfile -> Event no genera duplicados en Event ni pierde eventType, dressCode, arrivalTime o setupTime", async () => {
    const booking = await prisma.bookingRequest.create({
      data: {
        shortId: "VND-TEST04",
        clientName: "Mariana Ciclo Completo",
        clientPhone: "+52 1 55 8888 7766",
        clientEmail: "mariana.ciclo@test.mx",
        requestedDate: new Date(futureDateISO(110) + "T18:00:00.000Z"),
        packageName: "Show Vendetta - Full Band",
        venueType: "boda",
        ceremonyType: "boda",
        address: "Ex Hacienda Santa Catarina",
        city: "Toluca",
        state: "Estado de México",
        startTime: "21:00",
        endTime: "23:00",
        arrivalTime: "18:30",
        setupTime: "19:30",
        dressCode: "Etiqueta rigurosa negro",
        guestCount: 150,
        baseAmount: 15500,
        viaticosAmount: 0,
        discountAmount: 0,
        depositAmount: 7750,
        status: "pendiente",
        paymentMethod: "transferencia",
        paymentStatus: "pending",
      },
    })

    // Paso A: Envío de propuesta -> crea ClientProfile, todavía sin Event
    const resPropuesta = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      status: "propuesta_enviada",
      venueType: "boda",
      dressCode: "Etiqueta rigurosa negro",
      arrivalTime: "18:30",
      setupTime: "19:30",
      baseShowPrice: 15500,
      viaticosAmount: 0,
      depositOverride: null,
      venueCity: "Toluca",
      venueState: "Estado de México",
      isOutsideZone: false,
    })

    assert.ok(resPropuesta.clientId)
    assert.equal(resPropuesta.eventId, null)

    // Paso B: Confirmación + pago de anticipo -> crea 1 Event con todos los metadatos
    const resConfirm = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      status: "confirmado",
      paymentStatus: "paid",
      recordPaidPaymentIfMissing: true,
      baseShowPrice: 15500,
      viaticosAmount: 0,
      depositOverride: 7750,
      venueCity: "Toluca",
      venueState: "Estado de México",
      isOutsideZone: false,
    })

    assert.ok(resConfirm.eventId)

    // Paso C: Re-sincronizaciones posteriores sin reenviar dressCode/arrivalTime/setupTime/venueType
    const resResync = await syncBookingLifecycle(booking.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      status: "confirmado",
      baseShowPrice: 15500,
      viaticosAmount: 0,
      depositOverride: 7750,
      venueCity: "Toluca",
      venueState: "Estado de México",
      isOutsideZone: false,
    })

    assert.equal(resResync.eventId, resConfirm.eventId)

    const linkedEventsCount = await prisma.event.count({
      where: { bookingRequest: { id: booking.id } },
    })
    assert.equal(linkedEventsCount, 1)

    const event = await prisma.event.findUnique({ where: { id: resConfirm.eventId! } })
    assert.ok(event)
    assert.equal(event.ceremonyType, "boda")
    assert.equal(event.venueType, "boda")
    assert.equal(event.dressCode, "Etiqueta rigurosa negro")
    assert.equal(event.arrivalTime, "18:30")
    assert.equal(event.setupTime, "19:30")
    assert.equal(event.clientId, resPropuesta.clientId)
  })

  test("5. persistOperationalCostsUpdate guarda nómina y staff sin error tanto sin Event como con Event vinculado", async () => {
    const leadOnly = await prisma.bookingRequest.create({
      data: {
        shortId: "VND-TEST05",
        clientName: "Lead Nómina Pendiente",
        clientPhone: "5511223344",
        requestedDate: new Date(futureDateISO(120) + "T18:00:00.000Z"),
        packageName: "Show Vendetta - Essential",
        venueType: "privado",
        address: "Salón Test",
        city: "Metepec",
        state: "Estado de México",
        startTime: "21:00",
        endTime: "00:00",
        baseAmount: 12750,
        viaticosAmount: 0,
        discountAmount: 0,
        depositAmount: 6375,
        status: "propuesta_enviada",
        paymentMethod: "transferencia",
        paymentStatus: "pending",
      },
    })

    // Caso A: BookingRequest sin Event vinculado (no debe lanzar Unknown argument bookingRequestId)
    const resLead = await persistOperationalCostsUpdate(
      {
        bookingId: leadOnly.id,
        customMusicianPay: 2800,
        customStaffPay: 900,
        customMusiciansCount: 4,
      },
      prisma
    )
    assert.equal(resLead.success, true)

    const savedLead = await prisma.bookingRequest.findUnique({ where: { id: leadOnly.id } })
    assert.ok(savedLead)
    assert.equal(savedLead.customMusicianPay, 2800)
    assert.equal(savedLead.customStaffPay, 900)
    assert.equal(savedLead.customMusiciansCount, 4)

    // Caso B: Sincronizar Event y actualizar nómina propagada hacia ambos modelos
    const confirmed = await syncBookingLifecycle(leadOnly.id, {
      prismaClient: prisma as any,
      skipCalendarSync: true,
      status: "confirmado",
      paymentStatus: "paid",
      recordPaidPaymentIfMissing: true,
      baseShowPrice: 12750,
      viaticosAmount: 0,
      depositOverride: 6375,
      venueCity: "Metepec",
      venueState: "Estado de México",
      isOutsideZone: false,
    })
    assert.ok(confirmed.eventId)

    const resEvt = await persistOperationalCostsUpdate(
      {
        bookingId: leadOnly.id,
        customMusicianPay: 3000,
        customStaffPay: 1000,
        customMusiciansCount: 5,
      },
      prisma
    )
    assert.equal(resEvt.success, true)

    const updatedEvent = await prisma.event.findUnique({ where: { id: confirmed.eventId! } })
    assert.ok(updatedEvent)
    assert.equal(updatedEvent.customMusicianPay, 3000)
    assert.equal(updatedEvent.customStaffPay, 1000)
    assert.equal(updatedEvent.customMusiciansCount, 5)
  })
})
