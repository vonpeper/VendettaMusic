import test from "node:test"
import assert from "node:assert/strict"
import { getMapsStatus, getPinRequestWhatsAppUrl } from "./viaticos/googleMaps"
import {
  computeQuoteSLA,
  fetchQuoteFollowUpCandidates,
  isWithinMexicoBusinessHours,
  runQuoteFollowUpLifecycle,
} from "./quote-followup"
import { db } from "./db"
import { getUncontactedInfo } from "@/components/admin/VentasTableClient"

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

test("computeQuoteSLA: asigna ventanas dinámicas exactas según cercanía del evento", () => {
  const now = new Date("2026-12-10T16:00:00Z") // 10:00 AM CDMX
  const DAY = 24 * 60 * 60 * 1000
  const HOUR = 60 * 60 * 1000

  // 1) Último Minuto (<= 14 días): 48h vigencia, T1=12h, T2=30h, Prórroga=12h
  const lastMin = computeQuoteSLA(new Date(now.getTime() + 10 * DAY), now)
  assert.equal(lastMin.tier, "ultimo_minuto")
  assert.equal(lastMin.validityHours, 48)
  assert.equal(lastMin.touch1AfterHours, 12)
  assert.equal(lastMin.touch2AfterHours, 30)
  assert.equal(lastMin.extensionHours, 12)
  assert.equal(lastMin.expiresAt.getTime(), now.getTime() + 48 * HOUR)

  // Último Minuto con < 72h al evento: recorta vigencia a 24h antes del evento
  const urgentEvent = new Date(now.getTime() + 36 * HOUR)
  const urgentSla = computeQuoteSLA(urgentEvent, now)
  assert.equal(urgentSla.tier, "ultimo_minuto")
  assert.equal(urgentSla.expiresAt.getTime(), urgentEvent.getTime() - 24 * HOUR)

  // 2) Corto Plazo (15..45 días): 4d vigencia (96h), T1=24h, T2=72h, Prórroga=24h
  const shortTerm = computeQuoteSLA(new Date(now.getTime() + 20 * DAY), now)
  assert.equal(shortTerm.tier, "corto_plazo")
  assert.equal(shortTerm.validityHours, 96)
  assert.equal(shortTerm.touch1AfterHours, 24)
  assert.equal(shortTerm.touch2AfterHours, 72)
  assert.equal(shortTerm.extensionHours, 24)
  assert.equal(shortTerm.expiresAt.getTime(), now.getTime() + 96 * HOUR)

  // 3) Mediano Plazo (46..120 días): 7d vigencia (168h), T1=48h, T2=120h, Prórroga=48h
  const midTerm = computeQuoteSLA(new Date(now.getTime() + 90 * DAY), now)
  assert.equal(midTerm.tier, "mediano_plazo")
  assert.equal(midTerm.validityHours, 168)
  assert.equal(midTerm.touch1AfterHours, 48)
  assert.equal(midTerm.touch2AfterHours, 120)
  assert.equal(midTerm.extensionHours, 48)
  assert.equal(midTerm.expiresAt.getTime(), now.getTime() + 168 * HOUR)

  // 4) Planeación Larga (> 120 días): 12d vigencia (288h), T1=72h, T2=216h, Prórroga=72h
  const longTerm = computeQuoteSLA(new Date(now.getTime() + 180 * DAY), now)
  assert.equal(longTerm.tier, "planeacion_larga")
  assert.equal(longTerm.validityHours, 288)
  assert.equal(longTerm.touch1AfterHours, 72)
  assert.equal(longTerm.touch2AfterHours, 216)
  assert.equal(longTerm.extensionHours, 72)
  assert.equal(longTerm.expiresAt.getTime(), now.getTime() + 288 * HOUR)
})

test("Guardia de Horario CDMX: permite 09:00-20:00 America/Mexico_City y bloquea madrugada/noche", () => {
  // America/Mexico_City es UTC-6 permanente
  assert.equal(isWithinMexicoBusinessHours(new Date("2026-12-10T14:59:00Z")), false) // 08:59 CDMX
  assert.equal(isWithinMexicoBusinessHours(new Date("2026-12-10T15:00:00Z")), true)  // 09:00 CDMX
  assert.equal(isWithinMexicoBusinessHours(new Date("2026-12-10T21:30:00Z")), true)  // 15:30 CDMX
  assert.equal(isWithinMexicoBusinessHours(new Date("2026-12-11T02:00:00Z")), true)  // 20:00 CDMX
  assert.equal(isWithinMexicoBusinessHours(new Date("2026-12-11T02:01:00Z")), false) // 20:01 CDMX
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
        notificationsLog.find(
          (n) => n.type === where.type && n.status === "sent" && n.bookingRequestId === where.bookingRequestId
        ) || null,
      create: async ({ data }: any) => {
        notificationsLog.push(data)
        return data
      },
    },
    contactInquiry: {
      updateMany: async () => ({ count: 0 }),
    },
  }

  // 0) Fuera de horario CDMX (08:30 AM CDMX) debe omitirse sin mutar ni enviar
  const earlyNow = new Date("2026-12-10T14:30:00Z")
  const rEarly = await runQuoteFollowUpLifecycle(mockDb, earlyNow, fakeSender)
  assert.equal(rEarly.skippedOutsideHours, true)
  assert.equal(sentCalls.length, 0)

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

  // 3) Simular prórroga manual (+48h) que reinicia followUpCount=1: NO debe reenviar Toque 2 ni cerrar antes de tiempo
  const extendedExpires = new Date(bookingState.expiresAt.getTime() + 48 * 60 * 60 * 1000)
  const originalExpiryPlus1h = new Date(bookingState.expiresAt.getTime() + 60 * 60 * 1000)
  bookingState.expiresAt = extendedExpires
  bookingState.followUpCount = 1
  const rDuringExtension = await runQuoteFollowUpLifecycle(mockDb, originalExpiryPlus1h, fakeSender)
  assert.equal(rDuringExtension.autoClosed, 0)
  assert.equal(rDuringExtension.touch2Sent, 0)
  assert.equal(bookingState.status, "propuesta_enviada")

  // 4) Cierre Automático tras vencer la prórroga -> status = 'no_cerrado'
  const afterExtended = new Date(extendedExpires.getTime() + 60 * 1000)
  const r3 = await runQuoteFollowUpLifecycle(mockDb, afterExtended, fakeSender)
  assert.equal(r3.autoClosed, 1)
  assert.equal(bookingState.status, "no_cerrado")
  assert.ok(bookingState.closedAt !== null)
  assert.ok(sentCalls[2].message.includes("liberamos por ahora la fecha"))
})

test("Blindajes Operativos: Último Minuto, Contrato Firmado sin SPEI (ADMIN_SIGNED_NO_DEPOSIT) y llamada_agendada", async () => {
  const sentCalls: Array<{ to: string; message: string; label?: string }> = []
  const fakeSender = async (to: string, message: string, label?: string) => {
    sentCalls.push({ to, message, label })
    return { messageId: `msg_${sentCalls.length}`, error: null }
  }

  const now = new Date("2026-12-10T17:00:00Z") // 11:00 AM CDMX
  const HOUR = 60 * 60 * 1000
  const DAY = 24 * HOUR

  // A) Último Minuto: Touch 1 a 12h, Touch 2 a 30h con prórroga de 12h
  const lastMinBooking: any = {
    id: "bk_lm",
    shortId: "VND-LM01",
    clientName: "Carlos Ruiz",
    clientPhone: "7221112233",
    status: "propuesta_enviada",
    paymentStatus: "pending",
    signedAt: null,
    clientSignature: null,
    venueType: "privado",
    packageName: "Essential",
    requestedDate: new Date(now.getTime() + 7 * DAY),
    quoteSentAt: new Date(now.getTime() - 31 * HOUR), // 31h atrás -> dispara Toque 2 (30h) con prórroga 12h
    expiresAt: new Date(now.getTime() + 17 * HOUR),
    followUpCount: 1,
    lastFollowUpAt: new Date(now.getTime() - 18 * HOUR), // Hace 18h fue Toque 1 (<20h pero >=12h cooldown Último Minuto)
    sourceInquiryId: null,
    createdAt: new Date(now.getTime() - 31 * HOUR),
    client: null,
    event: null,
  }

  // B) Contrato ya firmado (signedAt != null) y expirado sin anticipo -> NO cierra, alerta al admin
  const signedBooking: any = {
    id: "bk_signed",
    shortId: "VND-SIGN",
    clientName: "Sofía Méndez",
    clientPhone: "7223334455",
    status: "propuesta_enviada",
    paymentStatus: "pending",
    depositAmount: 12000,
    signedAt: new Date(now.getTime() - 4 * DAY),
    clientSignature: "data:image/png;base64,...",
    venueType: "boda",
    packageName: "Experience",
    requestedDate: new Date(now.getTime() + 30 * DAY),
    quoteSentAt: new Date(now.getTime() - 10 * DAY),
    expiresAt: new Date(now.getTime() - 2 * DAY), // Ya expirado en fecha
    followUpCount: 2,
    lastFollowUpAt: new Date(now.getTime() - 3 * DAY),
    sourceInquiryId: null,
    createdAt: new Date(now.getTime() - 10 * DAY),
    client: null,
    event: null,
  }

  // C) Negociación activa (llamada_agendada) con fecha vigente aunque vigencia vencida -> pospone cierre
  const callBooking: any = {
    id: "bk_call",
    shortId: "VND-CALL",
    clientName: "Andrés Vega",
    clientPhone: "7224445566",
    status: "llamada_agendada",
    paymentStatus: "pending",
    signedAt: null,
    clientSignature: null,
    venueType: "boda",
    packageName: "Festival",
    requestedDate: new Date(now.getTime() + 25 * DAY),
    quoteSentAt: new Date(now.getTime() - 10 * DAY),
    expiresAt: new Date(now.getTime() - 2 * DAY),
    followUpCount: 1,
    lastFollowUpAt: new Date(now.getTime() - 3 * DAY),
    sourceInquiryId: null,
    createdAt: new Date(now.getTime() - 10 * DAY),
    client: null,
    event: null,
  }

  const rows = [lastMinBooking, signedBooking, callBooking]
  const notificationsLog: any[] = []

  const mockDb: any = {
    globalConfig: {
      findUnique: async () => ({
        id: "vendetta_config",
        autoFollowUpEnabled: true,
        isSandbox: false,
        adminWhatsapp: "7220009999",
      }),
    },
    bookingRequest: {
      findMany: async () => rows,
      update: async ({ where, data }: any) => {
        const target = rows.find((r) => r.id === where.id)
        if (target) Object.assign(target, data)
        return target
      },
    },
    notification: {
      findFirst: async ({ where }: any) =>
        notificationsLog.find(
          (n) => n.type === where.type && n.status === "sent" && n.bookingRequestId === where.bookingRequestId
        ) || null,
      create: async ({ data }: any) => {
        notificationsLog.push(data)
        return data
      },
    },
    contactInquiry: {
      updateMany: async () => ({ count: 0 }),
    },
  }

  const res = await runQuoteFollowUpLifecycle(mockDb, now, fakeSender)

  assert.equal(res.touch2Sent, 1)
  assert.equal(res.adminSignedAlertsSent, 1)
  assert.equal(res.autoClosed, 0)

  // Verifica Último Minuto prórroga de 12 horas
  const lmCall = sentCalls.find((c) => c.to === "5217221112233")
  assert.ok(lmCall && lmCall.message.includes("prórroga de 12 horas"))

  // Verifica blindaje de contrato firmado: no cerró y notificó al admin
  assert.equal(signedBooking.status, "propuesta_enviada")
  const adminCall = sentCalls.find((c) => c.to === "5217220009999")
  assert.ok(adminCall && adminCall.message.includes("CONTRATO FIRMADO SIN ANTICIPO"))
  assert.ok(notificationsLog.some((n) => n.type === "ADMIN_SIGNED_NO_DEPOSIT" && n.bookingRequestId === "bk_signed"))

  // Verifica blindaje de llamada_agendada vigente: no cerró
  assert.equal(callBooking.status, "llamada_agendada")

  // Segunda ejecución no duplica ADMIN_SIGNED_NO_DEPOSIT
  const res2 = await runQuoteFollowUpLifecycle(mockDb, new Date(now.getTime() + HOUR), fakeSender)
  assert.equal(res2.adminSignedAlertsSent, 0)
})

test("Radar Sin Contactar: detecta pendientes sin contacto y cotizados >24h, limpia al marcar lastContactedAt", () => {
  const now = new Date("2026-12-10T18:00:00Z")
  const HOUR = 60 * 60 * 1000

  // 1) Pendiente sin lastContactedAt ni followUpCount -> Sin contactar
  const pendingNew = getUncontactedInfo(
    {
      status: "pendiente",
      lastContactedAt: null,
      followUpCount: 0,
      createdAt: new Date(now.getTime() - 3 * HOUR),
    },
    now
  )
  assert.ok(pendingNew !== null)
  assert.equal(pendingNew?.ageLabel, "hace 3h")

  // 2) pendiente_aprobacion sin contacto > 24h -> hace 2d
  const pendingApproval = getUncontactedInfo(
    {
      status: "pendiente_aprobacion",
      lastContactedAt: null,
      followUpCount: 0,
      createdAt: new Date(now.getTime() - 50 * HOUR),
    },
    now
  )
  assert.ok(pendingApproval !== null)
  assert.equal(pendingApproval?.ageLabel, "hace 2d")

  // 3) Propuesta enviada < 24h -> aún NO alerta
  assert.equal(
    getUncontactedInfo(
      {
        status: "propuesta_enviada",
        lastContactedAt: null,
        followUpCount: 0,
        quoteSentAt: new Date(now.getTime() - 12 * HOUR),
        createdAt: new Date(now.getTime() - 30 * HOUR),
      },
      now
    ),
    null
  )

  // 4) Propuesta enviada > 24h sin followUp ni firma -> alerta
  const quotedStale = getUncontactedInfo(
    {
      status: "cotizado",
      lastContactedAt: null,
      followUpCount: 0,
      quoteSentAt: new Date(now.getTime() - 30 * HOUR),
      createdAt: new Date(now.getTime() - 36 * HOUR),
    },
    now
  )
  assert.ok(quotedStale !== null)
  assert.equal(quotedStale?.reason, "quoted_24h_no_followup")
  assert.equal(quotedStale?.ageLabel, "hace 1d")

  // 5) Al marcar lastContactedAt = now() desaparece de Sin Contactar
  assert.equal(
    getUncontactedInfo(
      {
        status: "propuesta_enviada",
        lastContactedAt: now,
        followUpCount: 0,
        quoteSentAt: new Date(now.getTime() - 30 * HOUR),
        createdAt: new Date(now.getTime() - 36 * HOUR),
      },
      now
    ),
    null
  )

  // 6) Estados excluidos (confirmado, agendado, no_cerrado, cancelado, EXPIRED)
  for (const st of ["confirmado", "agendado", "no_cerrado", "cancelado", "EXPIRED"]) {
    assert.equal(
      getUncontactedInfo(
        {
          status: st,
          lastContactedAt: null,
          followUpCount: 0,
          createdAt: new Date(now.getTime() - 72 * HOUR),
        },
        now
      ),
      null
    )
  }
})

test("fetchQuoteFollowUpCandidates: consulta real contra Prisma schema sin errores de campos", async () => {
  const candidates = await fetchQuoteFollowUpCandidates(db)
  assert.ok(Array.isArray(candidates))
})

test("Blindaje fecha pasada: cierra silenciosamente sin enviar ningún mensaje de WhatsApp", async () => {
  const sentCalls: Array<{ to: string; message: string; label?: string }> = []
  const fakeSender = async (to: string, message: string, label?: string) => {
    sentCalls.push({ to, message, label })
    return { messageId: `msg_${sentCalls.length}`, error: null }
  }

  const now = new Date("2026-12-10T17:00:00Z") // 11:00 AM CDMX
  const DAY = 24 * 60 * 60 * 1000
  const pastBooking: any = {
    id: "bk_past_event",
    shortId: "VND-PAST",
    clientName: "Cliente Pasado",
    clientPhone: "7225559999",
    status: "propuesta_enviada",
    paymentStatus: "pending",
    signedAt: null,
    clientSignature: null,
    venueType: "privado",
    packageName: "Essential",
    requestedDate: new Date(now.getTime() - 5 * DAY),
    quoteSentAt: new Date(now.getTime() - 10 * DAY),
    expiresAt: new Date(now.getTime() - 3 * DAY),
    followUpCount: 0,
    lastFollowUpAt: null,
    sourceInquiryId: null,
    createdAt: new Date(now.getTime() - 10 * DAY),
    client: null,
    event: null,
  }

  const notificationsLog: any[] = []
  const mockDb: any = {
    globalConfig: {
      findUnique: async () => ({
        id: "vendetta_config",
        autoFollowUpEnabled: true,
        isSandbox: false,
        adminWhatsapp: "7220009999",
      }),
    },
    bookingRequest: {
      findMany: async () => [pastBooking],
      update: async ({ data }: any) => {
        Object.assign(pastBooking, data)
        return pastBooking
      },
    },
    notification: {
      findFirst: async () => null,
      create: async ({ data }: any) => {
        notificationsLog.push(data)
        return data
      },
    },
    contactInquiry: {
      updateMany: async () => ({ count: 0 }),
    },
  }

  const res = await runQuoteFollowUpLifecycle(mockDb, now, fakeSender)
  assert.equal(res.autoClosed, 1)
  assert.equal(pastBooking.status, "no_cerrado")
  assert.equal(sentCalls.length, 0)
  assert.equal(notificationsLog.length, 0)
})

test("Blindaje confirmados/pagos: jamás envía seguimiento ni libera fecha si tiene eventId, anticipo parcial, revisión SPEI o pago completado", async () => {
  const sentCalls: Array<{ to: string; message: string }> = []
  const fakeSender = async (to: string, message: string) => {
    sentCalls.push({ to, message })
    return { messageId: `msg_${sentCalls.length}`, error: null }
  }

  const now = new Date("2026-12-24T17:00:00Z") // 11:00 AM CDMX
  const DAY = 24 * 60 * 60 * 1000

  const protectedBookings: any[] = [
    {
      id: "bk_with_event",
      shortId: "VND-EVT1",
      clientName: "Edsel Estrad",
      clientPhone: "7221112233",
      status: "propuesta_enviada",
      paymentStatus: "pending",
      eventId: "ev_123",
      signedAt: null,
      clientSignature: null,
      venueType: "privado",
      packageName: "Essential",
      requestedDate: new Date("2027-01-16T18:00:00Z"),
      quoteSentAt: new Date(now.getTime() - 10 * DAY),
      expiresAt: new Date(now.getTime() - 2 * DAY),
      followUpCount: 1,
      lastFollowUpAt: null,
      createdAt: new Date(now.getTime() - 10 * DAY),
      event: { id: "ev_123", status: "agendado", contracts: [] },
      payments: [],
    },
    {
      id: "bk_partial",
      shortId: "VND-PRT1",
      clientName: "Cliente Parcial",
      clientPhone: "7222223344",
      status: "cotizado",
      paymentStatus: "partial",
      eventId: null,
      signedAt: null,
      clientSignature: null,
      venueType: "boda",
      packageName: "Experience",
      requestedDate: new Date("2027-02-14T18:00:00Z"),
      quoteSentAt: new Date(now.getTime() - 10 * DAY),
      expiresAt: new Date(now.getTime() - 2 * DAY),
      followUpCount: 1,
      lastFollowUpAt: null,
      createdAt: new Date(now.getTime() - 10 * DAY),
      event: null,
      payments: [],
    },
    {
      id: "bk_paid_payment_row",
      shortId: "VND-PAY1",
      clientName: "Cliente Con Transferencia",
      clientPhone: "7223334455",
      status: "propuesta_enviada",
      paymentStatus: "pending",
      eventId: null,
      signedAt: null,
      clientSignature: null,
      venueType: "boda",
      packageName: "Essential",
      requestedDate: new Date("2027-02-20T18:00:00Z"),
      quoteSentAt: new Date(now.getTime() - 10 * DAY),
      expiresAt: new Date(now.getTime() - 2 * DAY),
      followUpCount: 1,
      lastFollowUpAt: null,
      createdAt: new Date(now.getTime() - 10 * DAY),
      event: null,
      payments: [{ status: "completed" }],
    },
  ]

  const mockDb: any = {
    globalConfig: {
      findUnique: async () => ({
        id: "vendetta_config",
        autoFollowUpEnabled: true,
        isSandbox: false,
        adminWhatsapp: "7220009999",
      }),
    },
    bookingRequest: {
      findMany: async () => protectedBookings,
      update: async () => {
        throw new Error("No debe mutar ningún BookingRequest protegido")
      },
    },
    notification: {
      findFirst: async () => null,
      create: async () => null,
    },
    contactInquiry: {
      updateMany: async () => ({ count: 0 }),
    },
  }

  const res = await runQuoteFollowUpLifecycle(mockDb, now, fakeSender)
  assert.equal(res.autoClosed, 0)
  assert.equal(res.touch1Sent, 0)
  assert.equal(res.touch2Sent, 0)
  assert.equal(sentCalls.length, 0)
})
