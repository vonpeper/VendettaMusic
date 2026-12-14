import { describe, it, before, after } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import {
  calculatePastShowBreakdown,
  calculatePastShowDefaultMusicianPay,
  calculatePastShowDefaultStaffPay,
  executeCreatePastShow,
  PAST_SHOW_SOURCE,
} from "./past-show"
import { resolveEventFinancialSummary } from "./financial-helpers"
import { calculateOfficeProfit, computeEventFinancials } from "./pricing"
import { createPastShowAction } from "@/actions/events"

const TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-past-show.db")
const TEST_DB_URL = `file:${TEST_DB_PATH}`

let prisma: PrismaClient

describe("Registro Histórico / Show Pasado (Post-Evento) y Zero-Contact", () => {
  before(async () => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
    execSync("npx prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      stdio: "pipe",
    })
    const adapter = new PrismaLibSql({ url: TEST_DB_URL })
    prisma = new PrismaClient({ adapter })
    await prisma.$connect()
  })

  after(async () => {
    if (prisma) {
      await prisma.$disconnect()
    }
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
  })

  it("calcula nómina proporcional desde $1,200 base por 2h y respeta tarifas personalizadas", () => {
    assert.equal(calculatePastShowDefaultMusicianPay(2), 1200)
    assert.equal(calculatePastShowDefaultMusicianPay(3), 1800)
    assert.equal(calculatePastShowDefaultMusicianPay(4), 2400)
    assert.equal(calculatePastShowDefaultMusicianPay(5), 3000)

    assert.equal(calculatePastShowDefaultStaffPay(2), 600)
    assert.equal(calculatePastShowDefaultStaffPay(3), 900)

    const breakdown = calculatePastShowBreakdown({
      clientChargedAmount: 18000,
      viaticosAmount: 1500,
      externalProviderCost: 3500,
      applyIva: false,
      hasPendingBalance: false,
      durationHours: 2,
      musiciansCount: 4,
    })

    assert.equal(breakdown.baseShowAmount, 13000)
    assert.equal(breakdown.subtotal, 18000)
    assert.equal(breakdown.totalAmount, 18000)
    assert.equal(breakdown.paidAmount, 18000)
    assert.equal(breakdown.pendingBalance, 0)
    assert.equal(breakdown.musicianPayEach, 1200)
    assert.equal(breakdown.musiciansTotal, 4800)
    assert.equal(breakdown.staffPay, 600)
    assert.equal(breakdown.totalPayroll, 5400)
    assert.equal(breakdown.baseGravableShow, 13000)
    assert.equal(breakdown.realOfficeProfit, 7600)

    // Consistencia con calculateOfficeProfit & computeEventFinancials
    const officeCheck = calculateOfficeProfit({
      subtotal: 18000,
      viaticos: 1500,
      productionProviderCost: 3500,
      bandPayroll: 5400,
    })
    assert.equal(breakdown.realOfficeProfit, officeCheck.realOfficeProfit)
  })

  it("createPastShowAction rechaza peticiones sin sesión administrativa", async () => {
    const res = await createPastShowAction({
      clientName: "Show Sin Auth",
      eventDate: "2026-01-15",
      durationHours: 2,
      city: "Metepec",
      clientChargedAmount: 12000,
    })
    assert.equal(res.success, false)
  })

  it("createPastShowAction / executeCreatePastShow crea BookingRequest + Event + Payment en completado y cero notificaciones ni Google Calendar", async () => {
    // Crear 2 músicos (1 titular no seleccionado, 1 seleccionado) para validar que NO auto-asigna titulares
    const uTitular = await prisma.user.create({
      data: { name: "Titular No Invitado", email: "titular-past@test.com", role: "MUSICIAN" },
    })
    const mTitular = await prisma.musicianProfile.create({
      data: { userId: uTitular.id, instrument: "Guitarra", isTitular: true, status: "active", whatsapp: "7221112233" },
    })

    const uPlayed = await prisma.user.create({
      data: { name: "Músico Participante", email: "played-past@test.com", role: "MUSICIAN" },
    })
    const mPlayed = await prisma.musicianProfile.create({
      data: { userId: uPlayed.id, instrument: "Voz", isTitular: true, status: "active", whatsapp: "7224445566" },
    })

    const revalidated: Array<{ bookingId: string; shortId: string; eventId: string }> = []

    const res = await executeCreatePastShow(
      {
        clientName: "Boda Carlos - Jardín Metepec",
        clientPhone: "", // Teléfono vacío explícitamente permitido
        eventDate: "2026-02-14",
        durationHours: 3,
        city: "Metepec",
        customLocation: "Jardín San José Metepec",
        eventType: "boda",
        clientChargedAmount: 18000,
        hasPendingBalance: false,
        viaticosAmount: 1500,
        externalProviderCost: 3500,
        applyIva: false,
        musicianPayEach: 1800,
        staffPay: 900,
        musicianIds: [mPlayed.id],
        paymentMethod: "TRANSFER",
        notes: "Acuerdo cerrado por fuera, cliente liquidó en efectivo al finalizar.",
      },
      {
        prisma,
        isAuthorized: async () => true,
        revalidate: (ids) => revalidated.push(ids),
      }
    )

    if (!res.success) throw new Error(res.error)
    assert.equal(res.success, true)

    assert.ok(res.bookingId)
    assert.ok(res.eventId)
    assert.ok(res.shortId.startsWith("VND-"))
    assert.ok(res.paymentId)
    assert.equal(res.assignedMusiciansCount, 1)
    assert.equal(revalidated.length, 1)

    // Verificar BookingRequest
    const booking = await prisma.bookingRequest.findUnique({
      where: { id: res.bookingId },
      include: { lineItems: true, payments: true, event: { include: { musicians: true, location: true, payments: true } } },
    })
    assert.ok(booking)
    assert.equal(booking.status, "completado")
    assert.equal(booking.paymentStatus, "paid")
    assert.equal(booking.source, PAST_SHOW_SOURCE)
    assert.equal(booking.clientPhone, "")
    assert.equal(booking.baseAmount, 13000)
    assert.equal(booking.viaticosAmount, 1500)
    assert.equal(booking.depositAmount, 18000)
    assert.equal(booking.bandHours, 3)
    assert.equal(booking.customMusicianPay, 1800)
    assert.equal(booking.customStaffPay, 900)
    assert.equal(booking.lineItems.length, 1)
    assert.equal(booking.lineItems[0].lineTotal, 3500)

    // Verificar Event vinculado
    assert.ok(booking.event)
    assert.equal(booking.event.id, res.eventId)
    assert.equal(booking.event.status, "completado")
    assert.equal(booking.event.source, PAST_SHOW_SOURCE)
    assert.equal(booking.event.amount, 18000)
    assert.equal(booking.event.deposit, 18000)
    assert.equal(booking.event.balance, 0)
    assert.equal(booking.event.totalIncome, 18000)
    assert.equal(booking.event.notificationSent, false)
    assert.equal(booking.event.googleCalendarId, null)
    assert.equal(booking.event.customMusicianPay, 1800)
    assert.equal(booking.event.customStaffPay, 900)

    // Verificar Payment en estado completed
    assert.equal(booking.payments.length, 1)
    assert.equal(booking.payments[0].status, "completed")
    assert.equal(booking.payments[0].amount, 18000)
    assert.equal(booking.payments[0].eventId, res.eventId)

    // Verificar que SOLO el músico seleccionado quedó en EventMusician con status confirmed (no titular no seleccionado)
    assert.equal(booking.event.musicians.length, 1)
    assert.equal(booking.event.musicians[0].musicianId, mPlayed.id)
    assert.equal(booking.event.musicians[0].status, "confirmed")
    assert.notEqual(booking.event.musicians[0].musicianId, mTitular.id)

    // Verificar CERO notificaciones creadas (WhatsApp / Email)
    const notifCount = await prisma.notification.count()
    assert.equal(notifCount, 0, "No deben generarse registros ni disparos de notificación")

    // Verificar compatibilidad total con resolveEventFinancialSummary & computeEventFinancials
    const finSummary = resolveEventFinancialSummary({
      ...booking.event,
      bookingRequest: booking,
    })
    assert.equal(finSummary.subtotal, 18000)
    assert.equal(finSummary.viaticos, 1500)
    assert.equal(finSummary.baseIncome, 16500)
    assert.equal(finSummary.totalIncome, 18000)
    assert.equal(finSummary.deposit, 18000)
    assert.equal(finSummary.balance, 0)

    const canonical = computeEventFinancials({
      baseShowPrice: booking.baseAmount,
      viaticosAmount: booking.viaticosAmount,
      discountAmount: booking.discountAmount,
      lineItems: booking.lineItems,
      applyIva: booking.invoice,
      depositOverride: booking.depositAmount,
    })
    assert.equal(canonical.clientSubtotal, 18000)
    assert.equal(canonical.bandAndOfficePool, 13000)
  })

  it("soporta saldo pendiente explícito sin perder consistencia en Eventualidades y Ventas", async () => {
    const res = await executeCreatePastShow(
      {
        clientName: "Corporativo Saldo Pendiente",
        clientPhone: "7229876543",
        eventDate: "2026-03-10",
        durationHours: 2,
        city: "Toluca",
        clientChargedAmount: 12000,
        hasPendingBalance: true,
        pendingBalance: 4000,
        viaticosAmount: 0,
        externalProviderCost: 0,
      },
      {
        prisma,
        isAuthorized: async () => true,
      }
    )

    if (!res.success) throw new Error(res.error)
    assert.equal(res.success, true)

    const event = await prisma.event.findUnique({
      where: { id: res.eventId },
      include: {
        payments: true,
        bookingRequest: { include: { lineItems: true, payments: true } },
      },
    })
    assert.ok(event && event.bookingRequest)
    assert.equal(event.status, "completado")
    assert.equal(event.bookingRequest.paymentStatus, "pending")
    assert.equal(event.deposit, 8000)
    assert.equal(event.balance, 4000)
    assert.equal(event.payments.length, 1)
    assert.equal(event.payments[0].amount, 8000)

    const summary = resolveEventFinancialSummary(event)
    assert.equal(summary.totalIncome, 12000)
    assert.equal(summary.deposit, 8000)
    assert.equal(summary.balance, 4000)
  })

  it("rechaza fechas futuras y garantiza por contrato que past-show / createPastShowAction / cron cumplen Zero-Contact", async () => {
    const futureRes = await executeCreatePastShow(
      {
        clientName: "Show Futuro Inválido",
        eventDate: "2099-12-31",
        durationHours: 2,
        city: "Metepec",
        clientChargedAmount: 10000,
      },
      {
        prisma,
        isAuthorized: async () => true,
      }
    )
    assert.equal(futureRes.success, false)

    // Verificación estructural: el módulo past-show y createPastShowAction jamás importan/llaman dispatchNotification, sendWhatsApp ni syncEventToGoogleCalendar
    const pastShowSource = fs.readFileSync(path.join(process.cwd(), "src/lib/past-show.ts"), "utf8")
    assert.equal(pastShowSource.includes("sendWhatsApp"), false)
    assert.equal(pastShowSource.includes("dispatchNotification"), false)
    assert.equal(pastShowSource.includes("notifyMusicians"), false)
    assert.equal(pastShowSource.includes("syncEventToGoogleCalendar"), false)

    const eventsActionSource = fs.readFileSync(path.join(process.cwd(), "src/actions/events.ts"), "utf8")
    const actionBlock = eventsActionSource.slice(eventsActionSource.indexOf("export async function createPastShowAction"))
    assert.equal(actionBlock.includes("sendWhatsApp"), false)
    assert.equal(actionBlock.includes("dispatchNotification"), false)
    assert.equal(actionBlock.includes("syncEventToGoogleCalendar"), false)

    // Verificación cron post-event thanks excluye explícitamente post_show
    const cronSource = fs.readFileSync(path.join(process.cwd(), "src/app/api/cron/daily/route.ts"), "utf8")
    assert.equal(cronSource.includes('"post_show"'), true)
  })
})
