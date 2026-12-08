import { db as defaultDb } from "@/lib/db"
import { sendWhatsApp as defaultSendWhatsApp } from "@/lib/notifications/whatsapp"
import { getValidWhatsappPhone } from "@/lib/phone"
import { formatDateMX } from "@/lib/utils"

export interface QuoteFollowUpResult {
  evaluated: number
  touch1Sent: number
  touch2Sent: number
  autoClosed: number
  errors: string[]
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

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

/**
 * Motor automático de seguimiento, prórrogas y cierre para cotizaciones enviadas
 * (`cotizado` / `propuesta_enviada`) sin anticipo ni contrato firmado.
 *
 * Secuencia:
 *  - Toque 1 (>= 48h post-envío, followUpCount < 1): ¿Pudiste revisar tu propuesta? + resolución de dudas.
 *  - Toque 2 (<= 72h antes de vencer o Día 5+, followUpCount < 2): oferta de prórroga 48h o liberación de fecha.
 *  - Cierre Automático (now >= expiresAt o fecha pasada o >= 7d sin prórroga): mensaje cordial + status = 'no_cerrado'.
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
    errors: [],
  }

  const config = await dbClient.globalConfig
    .findUnique({ where: { id: "vendetta_config" } })
    .catch(() => null)

  const autoFollowUpEnabled = config?.autoFollowUpEnabled ?? true
  if (!autoFollowUpEnabled) {
    return res
  }

  const isSandbox = Boolean(config?.isSandbox)
  const mxDateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
  const startOfTodayMX = new Date(`${mxDateStr}T00:00:00-06:00`)

  const candidates = await dbClient.bookingRequest.findMany({
    where: {
      status: { in: ["cotizado", "propuesta_enviada"] },
      paymentStatus: { not: "paid" },
      signedAt: null,
      clientSignature: null,
    },
    include: {
      client: { select: { whatsapp: true, name: true } },
      event: {
        select: {
          id: true,
          contracts: { select: { status: true, signedAt: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  })

  for (const booking of candidates) {
    try {
      // Omitir si ya tiene contrato firmado en Event
      const hasSignedContract = Boolean(
        booking.event?.contracts?.some(
          (c: any) => c.status === "signed" || c.status === "firmado" || Boolean(c.signedAt)
        )
      )
      if (hasSignedContract) continue

      // Omitir shows de formato Bar (operación recurrente B2B distinta)
      const isBar = [booking.venueType, booking.packageName].some(
        (v: string | null | undefined) => v && v.toLowerCase().includes("bar")
      )
      if (isBar) continue

      res.evaluated++

      const anchorSentAt = new Date(booking.quoteSentAt || booking.createdAt)
      const effectiveExpiresAt = booking.expiresAt
        ? new Date(booking.expiresAt)
        : new Date(anchorSentAt.getTime() + 7 * DAY_MS)

      const elapsedMs = now.getTime() - anchorSentAt.getTime()
      const msUntilExpire = effectiveExpiresAt.getTime() - now.getTime()
      const pastRequestedDate = booking.requestedDate && new Date(booking.requestedDate) < startOfTodayMX

      const clientName = (booking.clientName || booking.client?.name || "Hola").trim()
      const firstName = clientName.split(/\s+/)[0] || clientName
      const proposalUrl = resolveProposalUrl(booking.shortId, booking.id)
      const eventDateLabel = booking.requestedDate
        ? formatDateMX(new Date(booking.requestedDate), "dd 'de' MMMM")
        : "la fecha solicitada"

      const delivery = await resolveDeliveryTarget({
        rawPhone: booking.clientPhone || booking.client?.whatsapp,
        clientName,
        isSandbox,
        adminWhatsapp: config?.adminWhatsapp,
      })

      // -------------------------------------------------------------
      // FASE 3: CIERRE AUTOMÁTICO (Vencida o fecha pasada sin anticipo/firma)
      // -------------------------------------------------------------
      if (msUntilExpire <= 0 || pastRequestedDate) {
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

          await dbClient.notification.create({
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
          }).catch(() => {})
        }

        await dbClient.bookingRequest.update({
          where: { id: booking.id },
          data: {
            status: "no_cerrado",
            closedAt: now,
            lastFollowUpAt: now,
            cancellationReason: pastRequestedDate
              ? "Cierre automático: fecha del evento vencida sin anticipo ni firma."
              : "Cierre automático tras vencimiento de vigencia (sin anticipo ni firma).",
          },
        })

        if (booking.sourceInquiryId) {
          await dbClient.contactInquiry.updateMany({
            where: { id: booking.sourceInquiryId },
            data: { status: "no_cerrado" },
          }).catch(() => {})
        }

        res.autoClosed++
        if (sentError && !sentMessageId) {
          res.errors.push(`Auto-cierre ${booking.shortId}: ${sentError}`)
        }
        continue
      }

      // Evitar doble disparo en la misma ventana de 20h
      if (booking.lastFollowUpAt) {
        const sinceLastTouchMs = now.getTime() - new Date(booking.lastFollowUpAt).getTime()
        if (sinceLastTouchMs < 20 * HOUR_MS) {
          continue
        }
      }

      // -------------------------------------------------------------
      // FASE 2: TOQUE 2 (Día 5 o <= 72h antes de vencimiento)
      // -------------------------------------------------------------
      const isWithinTouch2Window = msUntilExpire <= 72 * HOUR_MS || elapsedMs >= 5 * DAY_MS
      if (isWithinTouch2Window && (booking.followUpCount || 0) < 2) {
        if (!delivery.recipient) {
          await dbClient.bookingRequest.update({
            where: { id: booking.id },
            data: { followUpCount: 2, lastFollowUpAt: now },
          })
          continue
        }

        const touch2Msg =
          `${delivery.prefix}Hola ${firstName} 👋 Tu cotización para el *${eventDateLabel}* sigue vigente hasta el *${formatDateMX(effectiveExpiresAt, "dd 'de' MMMM")}*.\n\n` +
          `¿Necesitas una *prórroga de 48 horas* para confirmar el apartado con el 50%, o liberamos la fecha por ahora?\n\n` +
          `👉 ${proposalUrl}`

        const sent = await sender(
          delivery.recipient,
          touch2Msg,
          `Toque 2 Prórroga [${booking.shortId || booking.id}] - ${clientName}`
        )

        await dbClient.notification.create({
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
        }).catch(() => {})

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
      // FASE 1: TOQUE 1 (>= 48h post-envío de propuesta)
      // -------------------------------------------------------------
      if (elapsedMs >= 48 * HOUR_MS && (booking.followUpCount || 0) < 1) {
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

        await dbClient.notification.create({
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
        }).catch(() => {})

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
