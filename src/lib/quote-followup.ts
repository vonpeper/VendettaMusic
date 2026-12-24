import { db as defaultDb } from "@/lib/db"
import { sendWhatsApp as defaultSendWhatsApp } from "@/lib/notifications/whatsapp"
import { getValidWhatsappPhone } from "@/lib/phone"
import { formatDateMX } from "@/lib/utils"

export interface QuoteFollowUpResult {
  evaluated: number
  touch1Sent: number
  touch2Sent: number
  autoClosed: number
  adminSignedAlertsSent: number
  skippedOutsideHours: boolean
  errors: string[]
}

export type QuoteSLATier =
  | "ultimo_minuto"
  | "corto_plazo"
  | "mediano_plazo"
  | "planeacion_larga"

export interface QuoteSLA {
  tier: QuoteSLATier
  daysToEvent: number | null
  validityHours: number
  touch1AfterHours: number
  touch2AfterHours: number
  extensionHours: number
  expiresAt: Date
  touch1At: Date
  touch2At: Date
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function getMexicoDateYMD(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

/**
 * Devuelve la hora y minuto local en CDMX (`America/Mexico_City`).
 */
export function getMexicoTimeParts(now: Date = new Date()): { hour: number; minute: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  const parts = fmt.formatToParts(now)
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value ?? "12")
  const rawMinute = Number(parts.find((p) => p.type === "minute")?.value ?? "0")
  return {
    hour: Number.isNaN(rawHour) ? 12 : rawHour % 24,
    minute: Number.isNaN(rawMinute) ? 0 : rawMinute,
  }
}

/**
 * Guardia de Horario Humano CDMX (`America/Mexico_City`):
 * Solo permite envíos automáticos entre las 09:00 y las 20:00 hrs.
 */
export function isWithinMexicoBusinessHours(now: Date = new Date()): boolean {
  const { hour, minute } = getMexicoTimeParts(now)
  const totalMinutes = hour * 60 + minute
  return totalMinutes >= 9 * 60 && totalMinutes <= 20 * 60
}

/**
 * Calcula dinámicamente la ventana de vigencia (SLA), toques de seguimiento y prórroga única
 * en función de la cercanía a la fecha del evento (`America/Mexico_City`).
 *
 * - Último Minuto (`<= 14d`): 48h vigencia (o 24h antes del evento si falta menos), Toque 1 a 12h, Toque 2 a 30h (prórroga única 12h).
 * - Corto Plazo (`15..45d`): 4 días vigencia, Toque 1 a 24h, Toque 2 Día 3 / 72h (prórroga única 24h).
 * - Mediano Plazo (`46..120d`): 7 días vigencia, Toque 1 a 48h, Toque 2 Día 5 / 120h (prórroga única 48h).
 * - Planeación Larga / Bodas & XV (`> 120d`): 12 días vigencia, Toque 1 Día 3 / 72h, Toque 2 Día 9 / 216h (prórroga única 72h).
 */
export function computeQuoteSLA(
  eventDate?: Date | string | null,
  now: Date = new Date()
): QuoteSLA {
  const parsedEvent = eventDate ? new Date(eventDate) : null
  const hasValidEventDate = Boolean(parsedEvent && !Number.isNaN(parsedEvent.getTime()))

  let daysToEvent: number | null = null
  if (hasValidEventDate && parsedEvent) {
    const nowDayMs = Date.parse(`${getMexicoDateYMD(now)}T00:00:00Z`)
    const eventDayMs = Date.parse(`${getMexicoDateYMD(parsedEvent)}T00:00:00Z`)
    daysToEvent = Math.round((eventDayMs - nowDayMs) / DAY_MS)
  }

  let tier: QuoteSLATier = "mediano_plazo"
  let validityHours = 168 // 7 días
  let touch1AfterHours = 48
  let touch2AfterHours = 120 // Día 5
  let extensionHours = 48

  if (daysToEvent !== null && daysToEvent <= 14) {
    tier = "ultimo_minuto"
    validityHours = 48
    touch1AfterHours = 12
    touch2AfterHours = 30
    extensionHours = 12
  } else if (daysToEvent !== null && daysToEvent <= 45) {
    tier = "corto_plazo"
    validityHours = 96 // 4 días
    touch1AfterHours = 24
    touch2AfterHours = 72 // Día 3
    extensionHours = 24
  } else if (daysToEvent !== null && daysToEvent <= 120) {
    tier = "mediano_plazo"
    validityHours = 168 // 7 días
    touch1AfterHours = 48
    touch2AfterHours = 120 // Día 5
    extensionHours = 48
  } else if (daysToEvent !== null && daysToEvent > 120) {
    tier = "planeacion_larga"
    validityHours = 288 // 12 días
    touch1AfterHours = 72 // Día 3
    touch2AfterHours = 216 // Día 9
    extensionHours = 72
  }

  let expiresAt = new Date(now.getTime() + validityHours * HOUR_MS)
  if (tier === "ultimo_minuto" && hasValidEventDate && parsedEvent) {
    const beforeEvent24hMs = parsedEvent.getTime() - 24 * HOUR_MS
    if (beforeEvent24hMs < expiresAt.getTime()) {
      expiresAt = new Date(Math.max(now.getTime(), beforeEvent24hMs))
    }
  }

  return {
    tier,
    daysToEvent,
    validityHours,
    touch1AfterHours,
    touch2AfterHours,
    extensionHours,
    expiresAt,
    touch1At: new Date(now.getTime() + touch1AfterHours * HOUR_MS),
    touch2At: new Date(now.getTime() + touch2AfterHours * HOUR_MS),
  }
}

function resolveProposalUrl(shortId?: string | null, id?: string): string {
  return `https://vendetta.mx/propuesta/${shortId || id}`
}

async function resolveDeliveryTarget(params: {
  rawPhone?: string | null
  clientName: string
  isSandbox: boolean
  adminWhatsapp?: string | null
}): Promise<{ recipient: string | null; prefix: string }> {
  const validClientPhone = getValidWhatsappPhone(params.rawPhone || "")
  if (!validClientPhone) {
    return { recipient: null, prefix: "" }
  }

  if (params.isSandbox) {
    const sandboxPhone = getValidWhatsappPhone(params.adminWhatsapp || "") || "7222417045"
    return {
      recipient: sandboxPhone,
      prefix: `🧪 *[SANDBOX — PRUEBA]*\n_Originalmente para: ${params.clientName} (${validClientPhone})_\n\n`,
    }
  }

  return { recipient: validClientPhone, prefix: "" }
}

const CONFIRMED_OR_TERMINAL_FOLLOWUP_STATUSES = new Set([
  "confirmado",
  "confirmed",
  "agendado",
  "scheduled",
  "completado",
  "completed",
  "no_cerrado",
  "cancelado",
  "cancelled",
  "expirado",
  "expired",
  "no_interesado",
  "discarded",
])

const PROTECTED_PAYMENT_STATUSES = new Set(["paid", "partial", "review"])

export async function fetchQuoteFollowUpCandidates(dbClient: typeof defaultDb) {
  return dbClient.bookingRequest.findMany({
    where: {
      status: { in: ["cotizado", "propuesta_enviada", "llamada_agendada"] },
      paymentStatus: { notIn: ["paid", "partial", "review"] },
      eventId: null,
      payments: {
        none: {
          status: { in: ["completed", "paid"] },
        },
      },
    },
    include: {
      client: { select: { whatsapp: true, user: { select: { name: true } } } },
      payments: { select: { status: true } },
      event: {
        select: {
          id: true,
          status: true,
          contracts: { select: { status: true, signedAt: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  })
}

/**
 * Motor automático de seguimiento, prórrogas dinámicas y cierre para cotizaciones enviadas
 * (`cotizado` / `propuesta_enviada` y `llamada_agendada` vigente).
 *
 * Blindajes operativos:
 *  - Guardia de horario humano CDMX (09:00 a 20:00 hrs `America/Mexico_City`).
 *  - Protección de contratos ya firmados sin anticipo confirmado: jamás cierra como `no_cerrado`,
 *    dispara alerta `ADMIN_SIGNED_NO_DEPOSIT` al WhatsApp del administrador.
 *  - Respeto a negociación activa (`llamada_agendada`): pospone cierre automático mientras la fecha siga vigente.
 *  - Ventana SLA dinámica (`computeQuoteSLA`) + límite estricto de máximo 1 prórroga/toque 2 automático,
 *    respetando prórrogas manuales aplicadas desde `/admin/ventas/[id]`.
 */
export async function runQuoteFollowUpLifecycle(
  dbClient: any = defaultDb,
  now: Date = new Date(),
  sender: typeof defaultSendWhatsApp = defaultSendWhatsApp
): Promise<QuoteFollowUpResult> {
  const res: QuoteFollowUpResult = {
    evaluated: 0,
    touch1Sent: 0,
    touch2Sent: 0,
    autoClosed: 0,
    adminSignedAlertsSent: 0,
    skippedOutsideHours: false,
    errors: [],
  }

  const config = await dbClient.globalConfig
    .findUnique({ where: { id: "vendetta_config" } })
    .catch(() => null)

  const autoFollowUpEnabled = config?.autoFollowUpEnabled ?? true
  if (!autoFollowUpEnabled) {
    return res
  }

  // Guardia de Horario CDMX (09:00 - 20:00 hrs)
  if (!isWithinMexicoBusinessHours(now)) {
    res.skippedOutsideHours = true
    return res
  }

  const isSandbox = Boolean(config?.isSandbox)
  const mxDateStr = getMexicoDateYMD(now)
  const startOfTodayMX = new Date(`${mxDateStr}T00:00:00-06:00`)

  const candidates = await fetchQuoteFollowUpCandidates(dbClient)

  for (const booking of candidates) {
    try {
      // Omitir shows de formato Bar (operación recurrente B2B distinta)
      const isBar = [booking.venueType, booking.packageName].some(
        (v: string | null | undefined) => v && v.toLowerCase().includes("bar")
      )
      if (isBar) continue

      // Blindaje absoluto: jamás enviar seguimiento ni liberar fecha si ya está confirmado,
      // tiene evento vinculado activo, o tiene algún pago/anticipo registrado o en revisión.
      const statusNorm = String(booking.status || "").toLowerCase().trim()
      const payNorm = String(booking.paymentStatus || "").toLowerCase().trim()
      const eventStatusNorm = String(booking.event?.status || "").toLowerCase().trim()
      const hasLinkedActiveEvent =
        Boolean(booking.eventId) ||
        Boolean(booking.event?.id && !["cancelado", "cancelled"].includes(eventStatusNorm))
      const hasPaidTransaction =
        Array.isArray(booking.payments) &&
        booking.payments.some((p: { status?: string | null }) => {
          const ps = String(p?.status || "").toLowerCase().trim()
          return ps === "completed" || ps === "paid"
        })

      if (
        CONFIRMED_OR_TERMINAL_FOLLOWUP_STATUSES.has(statusNorm) ||
        PROTECTED_PAYMENT_STATUSES.has(payNorm) ||
        hasLinkedActiveEvent ||
        hasPaidTransaction
      ) {
        continue
      }

      res.evaluated++

      const clientName = (
        booking.clientName ||
        booking.client?.user?.name ||
        (booking.client as { name?: string | null } | null)?.name ||
        "Hola"
      ).trim()
      const firstName = clientName.split(/\s+/)[0] || clientName
      const proposalUrl = resolveProposalUrl(booking.shortId, booking.id)
      const eventDateLabel = booking.requestedDate
        ? formatDateMX(new Date(booking.requestedDate), "dd 'de' MMMM")
        : "la fecha solicitada"
      const pastRequestedDate = Boolean(
        booking.requestedDate && new Date(booking.requestedDate) < startOfTodayMX
      )

      // -------------------------------------------------------------
      // BLINDAJE 1: CONTRATO YA FIRMADO SIN ANTICIPO CONFIRMADO
      // Prohibido marcar como 'no_cerrado'. Alertar al admin por WhatsApp.
      // -------------------------------------------------------------
      const hasSignedContract = Boolean(
        booking.signedAt ||
          booking.clientSignature ||
          booking.event?.contracts?.some(
            (c: any) => c.status === "signed" || c.status === "firmado" || Boolean(c.signedAt)
          )
      )

      if (hasSignedContract) {
        const alreadyAdminAlerted = await dbClient.notification.findFirst({
          where: {
            bookingRequestId: booking.id,
            type: "ADMIN_SIGNED_NO_DEPOSIT",
            status: "sent",
          },
        })

        const adminPhone = getValidWhatsappPhone(config?.adminWhatsapp || "")
        if (!alreadyAdminAlerted && adminPhone) {
          const depositExpected = Number(booking.depositAmount || 0)
          const adminMsg =
            `⚠️ *CONTRATO FIRMADO SIN ANTICIPO — VENDETTA*\n\n` +
            `El cliente *${clientName}* ya estampó su firma digital, pero aún no refleja el SPEI del 50%.\n\n` +
            `📋 *Folio:* ${booking.shortId || booking.id}\n` +
            `📅 *Fecha del evento:* ${eventDateLabel}\n` +
            (depositExpected > 0
              ? `💰 *Anticipo esperado:* $${depositExpected.toLocaleString("es-MX")} MXN\n`
              : "") +
            `⛔ *Protección activa:* El folio NO se cerrará automáticamente.\n\n` +
            `👉 Verificar pago en: https://vendetta.mx/admin/ventas/${booking.id}`

          const sent = await sender(
            adminPhone,
            adminMsg,
            `Alerta Contrato Firmado Sin Anticipo [${booking.shortId || booking.id}] - ${clientName}`
          )

          await dbClient.notification
            .create({
              data: {
                bookingRequestId: booking.id,
                type: "ADMIN_SIGNED_NO_DEPOSIT",
                channel: "whatsapp",
                recipient: adminPhone,
                status: sent.messageId ? "sent" : "failed",
                message: adminMsg,
                messageId: sent.messageId || undefined,
                errorDetails: sent.error || null,
                category: "admin_alert",
              },
            })
            .catch(() => {})

          if (sent.messageId) res.adminSignedAlertsSent++
          else if (sent.error) res.errors.push(`ADMIN_SIGNED_NO_DEPOSIT ${booking.shortId}: ${sent.error}`)
        }
        continue
      }

      // -------------------------------------------------------------
      // BLINDAJE 2: RESPETO A NEGOCIACIÓN ACTIVA (`llamada_agendada`)
      // Pospone cierre automático mientras la fecha del evento siga vigente.
      // -------------------------------------------------------------
      const statusLower = (booking.status || "").toLowerCase().trim()
      if (statusLower === "llamada_agendada" && !pastRequestedDate) {
        continue
      }

      // -------------------------------------------------------------
      // BLINDAJE 3: EVENTO CON FECHA YA PASADA (`pastRequestedDate`)
      // Cierre estrictamente SILENCIOSO en BD — PROHIBIDO enviar WhatsApp al cliente.
      // -------------------------------------------------------------
      if (pastRequestedDate) {
        await dbClient.bookingRequest.update({
          where: { id: booking.id },
          data: {
            status: "no_cerrado",
            closedAt: now,
            lastFollowUpAt: now,
            cancellationReason:
              "Cierre automático silencioso: fecha del evento vencida sin anticipo ni firma.",
          },
        })

        if (booking.sourceInquiryId) {
          await dbClient.contactInquiry
            .updateMany({
              where: { id: booking.sourceInquiryId },
              data: { status: "no_cerrado" },
            })
            .catch(() => {})
        }

        res.autoClosed++
        continue
      }

      const anchorSentAt = new Date(booking.quoteSentAt || booking.createdAt)
      const sla = computeQuoteSLA(booking.requestedDate, anchorSentAt)
      const effectiveExpiresAt = booking.expiresAt
        ? new Date(booking.expiresAt)
        : sla.expiresAt

      const elapsedMs = now.getTime() - anchorSentAt.getTime()
      const msUntilExpire = effectiveExpiresAt.getTime() - now.getTime()

      const delivery = await resolveDeliveryTarget({
        rawPhone: booking.clientPhone || booking.client?.whatsapp,
        clientName,
        isSandbox,
        adminWhatsapp: config?.adminWhatsapp,
      })

      // -------------------------------------------------------------
      // FASE 3: CIERRE AUTOMÁTICO (Vigencia vencida con fecha de evento aún futura)
      // -------------------------------------------------------------
      if (msUntilExpire <= 0) {
        const alreadyClosedNotif = await dbClient.notification.findFirst({
          where: {
            bookingRequestId: booking.id,
            type: "quote_auto_closed",
            status: "sent",
          },
        })

        let sentMessageId: string | null = null
        let sentError: string | null = null

        const closeMsg =
          `${delivery.prefix}Hola ${firstName}, para mantener actualizada nuestra agenda liberamos por ahora la fecha tentativa del *${eventDateLabel}* (folio ${booking.shortId || ""}).\n\n` +
          `Si más adelante retoman el evento, con mucho gusto reactivamos tu propuesta de Pop & Rock 100% en vivo. ¡Mucho éxito con tu celebración! 🎸`

        if (!alreadyClosedNotif && delivery.recipient) {
          const sent = await sender(
            delivery.recipient,
            closeMsg,
            `Cierre Automático [${booking.shortId || booking.id}] - ${clientName}`
          )
          sentMessageId = sent.messageId
          sentError = sent.error

          await dbClient.notification
            .create({
              data: {
                bookingRequestId: booking.id,
                type: "quote_auto_closed",
                channel: "whatsapp",
                recipient: delivery.recipient,
                status: sent.messageId ? "sent" : "failed",
                message: closeMsg,
                messageId: sent.messageId || undefined,
                errorDetails: sent.error || null,
                category: "quote_auto_closed",
              },
            })
            .catch(() => {})
        }

        await dbClient.bookingRequest.update({
          where: { id: booking.id },
          data: {
            status: "no_cerrado",
            closedAt: now,
            lastFollowUpAt: now,
            cancellationReason: "Cierre automático tras vencimiento de vigencia (sin anticipo ni firma).",
          },
        })

        if (booking.sourceInquiryId) {
          await dbClient.contactInquiry
            .updateMany({
              where: { id: booking.sourceInquiryId },
              data: { status: "no_cerrado" },
            })
            .catch(() => {})
        }

        res.autoClosed++
        if (sentError && !sentMessageId) {
          res.errors.push(`Auto-cierre ${booking.shortId}: ${sentError}`)
        }
        continue
      }

      // Evitar doble disparo en la misma ventana (12h en Último Minuto, 20h en los demás)
      const minCooldownMs = sla.tier === "ultimo_minuto" ? 12 * HOUR_MS : 20 * HOUR_MS
      if (booking.lastFollowUpAt) {
        const sinceLastTouchMs = now.getTime() - new Date(booking.lastFollowUpAt).getTime()
        if (sinceLastTouchMs < minCooldownMs) {
          continue
        }
      }

      // -------------------------------------------------------------
      // FASE 2: TOQUE 2 (Prórroga única según SLA dinámico vs liberación)
      // Máximo 1 vez por folio aunque el admin otorgue prórrogas manuales.
      // -------------------------------------------------------------
      const touch2RemainingMs = Math.max(0, sla.validityHours - sla.touch2AfterHours) * HOUR_MS
      const isManuallyExtended = Boolean(
        booking.expiresAt && new Date(booking.expiresAt).getTime() > sla.expiresAt.getTime() + HOUR_MS
      )
      const isWithinTouch2Window = isManuallyExtended
        ? msUntilExpire <= touch2RemainingMs
        : msUntilExpire <= touch2RemainingMs || elapsedMs >= sla.touch2AfterHours * HOUR_MS

      if (isWithinTouch2Window && (booking.followUpCount || 0) < 2) {
        const alreadySentTouch2 = await dbClient.notification.findFirst({
          where: {
            bookingRequestId: booking.id,
            type: "quote_followup_2",
            status: "sent",
          },
        })

        if (alreadySentTouch2) {
          continue
        }

        if (!delivery.recipient) {
          await dbClient.bookingRequest.update({
            where: { id: booking.id },
            data: { followUpCount: 2, lastFollowUpAt: now },
          })
          continue
        }

        const touch2Msg =
          `${delivery.prefix}Hola ${firstName} 👋 Tu cotización para el *${eventDateLabel}* sigue vigente hasta el *${formatDateMX(effectiveExpiresAt, "dd 'de' MMMM")}*.\n\n` +
          `¿Necesitas una *prórroga de ${sla.extensionHours} horas* (única ocasión) para confirmar el apartado con el 50%, o liberamos la fecha por ahora?\n\n` +
          `👉 ${proposalUrl}`

        const sent = await sender(
          delivery.recipient,
          touch2Msg,
          `Toque 2 Prórroga [${booking.shortId || booking.id}] - ${clientName}`
        )

        await dbClient.notification
          .create({
            data: {
              bookingRequestId: booking.id,
              type: "quote_followup_2",
              channel: "whatsapp",
              recipient: delivery.recipient,
              status: sent.messageId ? "sent" : "failed",
              message: touch2Msg,
              messageId: sent.messageId || undefined,
              errorDetails: sent.error || null,
              category: "client_followup",
            },
          })
          .catch(() => {})

        await dbClient.bookingRequest.update({
          where: { id: booking.id },
          data: {
            followUpCount: 2,
            lastFollowUpAt: now,
          },
        })

        if (sent.messageId) res.touch2Sent++
        else if (sent.error) res.errors.push(`Toque 2 ${booking.shortId}: ${sent.error}`)
        continue
      }

      // -------------------------------------------------------------
      // FASE 1: TOQUE 1 (Validación de recepción según SLA dinámico)
      // -------------------------------------------------------------
      if (elapsedMs >= sla.touch1AfterHours * HOUR_MS && (booking.followUpCount || 0) < 1) {
        if (!delivery.recipient) {
          await dbClient.bookingRequest.update({
            where: { id: booking.id },
            data: { followUpCount: 1, lastFollowUpAt: now },
          })
          continue
        }

        const touch1Msg =
          `${delivery.prefix}Hola ${firstName} 🎸 Soy parte del equipo de *Vendetta*.\n` +
          `¿Pudiste revisar tu propuesta para el *${eventDateLabel}*?\n\n` +
          `Si tienes cualquier duda sobre nuestro show de Pop & Rock 100% en vivo, repertorio, audio o producción, dime y con gusto la resolvemos:\n` +
          `👉 ${proposalUrl}`

        const sent = await sender(
          delivery.recipient,
          touch1Msg,
          `Toque 1 Seguimiento [${booking.shortId || booking.id}] - ${clientName}`
        )

        await dbClient.notification
          .create({
            data: {
              bookingRequestId: booking.id,
              type: "quote_followup_1",
              channel: "whatsapp",
              recipient: delivery.recipient,
              status: sent.messageId ? "sent" : "failed",
              message: touch1Msg,
              messageId: sent.messageId || undefined,
              errorDetails: sent.error || null,
              category: "client_followup",
            },
          })
          .catch(() => {})

        await dbClient.bookingRequest.update({
          where: { id: booking.id },
          data: {
            followUpCount: 1,
            lastFollowUpAt: now,
          },
        })

        if (sent.messageId) res.touch1Sent++
        else if (sent.error) res.errors.push(`Toque 1 ${booking.shortId}: ${sent.error}`)
      }
    } catch (err: any) {
      res.errors.push(`Error quote-followup ${booking.id}: ${err?.message || String(err)}`)
    }
  }

  return res
}
