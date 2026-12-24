import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { dispatchNotification } from "@/lib/notifications"
import { getMexicoDayBounds } from "@/lib/financial-helpers"
import { formatDateMX } from "@/lib/utils"
import { getAppUrl } from "@/lib/url"

import { autoCompleteConcludedEvents } from "@/lib/events-automation"
import { autoExpireInactiveLeads } from "@/lib/lead-lifecycle"
import { runQuoteFollowUpLifecycle } from "@/lib/quote-followup"
import { buildShortConfirmLink } from "@/lib/short-links"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return handleCron(request)
}

export async function POST(request: Request) {
  return handleCron(request)
}

async function handleCron(request: Request) {
  try {
    const url = new URL(request.url)
    const queryToken = url.searchParams.get("token")?.trim()
    const authHeader = request.headers.get("authorization") || ""
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null
    const providedToken = queryToken || bearerToken

    const CRON_SECRET = process.env.CRON_SECRET?.trim()

    if (!CRON_SECRET || !providedToken || providedToken !== CRON_SECRET) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const now = new Date()
    const results = {
      followups5Days: 0,
      followups10Days: 0,
      vipReminders: 0,
      musicianReminders3Days: 0,
      musicianReminders: 0,
      weekendReminders: 0,
      postEventThanks: 0,
      autoCompletedEvents: 0,
      quoteTouch1Sent: 0,
      quoteTouch2Sent: 0,
      quoteAutoClosed: 0,
      quoteAdminSignedAlertsSent: 0,
      quoteSkippedOutsideHours: false,
      expiredPastDateLeads: 0,
      expiredInactivityLeads: 0,
      errors: [] as string[]
    }

    // Check if followups are enabled
    const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })
    const autoFollowUpEnabled = config?.autoFollowUpEnabled ?? true

    if (autoFollowUpEnabled) {
      // Helper function to identify bar events
      const isBarEvent = (booking: any) => {
        return [
          booking.venueType,
          booking.packageName,
        ].some((str: string | null | undefined) => str && str.toLowerCase().includes("bar"))
      }

      // Helper function to get clean 10-digit phone number suffix
      const getCleanPhoneSuffix = (phone: string | null | undefined) => {
        if (!phone) return ""
        return phone.replace(/\D+/g, "").slice(-10)
      }

      // Fetch followups already sent today to avoid duplicates (America/Mexico_City)
      const { start: startOfToday, end: endOfToday } = getMexicoDayBounds(0, now)

      const sentFollowUpsToday = await db.notification.findMany({
        where: {
          type: "client_followup",
          status: "sent",
          createdAt: {
            gte: startOfToday,
            lte: endOfToday
          }
        },
        select: {
          recipient: true
        }
      })

      const sentPhoneSuffixes = new Set(
        sentFollowUpsToday
          .map(n => getCleanPhoneSuffix(n.recipient))
          .filter(Boolean)
      )

      // 1. Follow-ups (5 días) - Solo para eventos con fecha futura (America/Mexico_City)
      const { start: fiveDaysAgo, end: fiveDaysAgoEnd } = getMexicoDayBounds(-5, now)
      
      const pending5Days = await db.bookingRequest.findMany({
        where: {
          status: "pendiente",
          eventId: null,
          signedAt: null,
          clientSignature: null,
          paymentStatus: { notIn: ["paid", "partial", "review"] },
          followUpCount: 0,
          requestedDate: { gte: now }, // Evitar enviar seguimientos si la fecha del evento ya pasó
          createdAt: {
            gte: fiveDaysAgo,
            lte: fiveDaysAgoEnd
          }
        }
      })

      for (const booking of pending5Days) {
        try {
          // Skip if it is a bar event
          if (isBarEvent(booking)) {
            console.log(`ℹ️ Skipping 5-day follow-up for booking ${booking.id} (${booking.shortId}) because it is a bar event.`)
            await db.bookingRequest.update({
              where: { id: booking.id },
              data: { followUpCount: 1 }
            })
            continue
          }

          // Skip if we already sent a follow-up to this client today
          const cleanPhone = getCleanPhoneSuffix(booking.clientPhone)
          if (cleanPhone && sentPhoneSuffixes.has(cleanPhone)) {
            console.log(`ℹ️ Skipping 5-day follow-up for booking ${booking.id} (${booking.shortId}) to avoid duplicate message to ${booking.clientPhone} today.`)
            await db.bookingRequest.update({
              where: { id: booking.id },
              data: { followUpCount: 1 }
            })
            continue
          }

          await dispatchNotification({ type: "CLIENT_FOLLOWUP", bookingId: booking.id })
          await db.bookingRequest.update({
            where: { id: booking.id },
            data: { followUpCount: 1 }
          })
          if (cleanPhone) {
            sentPhoneSuffixes.add(cleanPhone)
          }
          results.followups5Days++
        } catch (err: any) {
          results.errors.push(`Error in 5-day followup for ${booking.id}: ${err.message}`)
        }
      }

      // 2. Follow-ups (10 días) - Solo para eventos con fecha futura (America/Mexico_City)
      const { start: tenDaysAgo, end: tenDaysAgoEnd } = getMexicoDayBounds(-10, now)
      
      const pending10Days = await db.bookingRequest.findMany({
        where: {
          status: "pendiente",
          eventId: null,
          signedAt: null,
          clientSignature: null,
          paymentStatus: { notIn: ["paid", "partial", "review"] },
          followUpCount: 1, // Already had the first follow-up
          requestedDate: { gte: now }, // Evitar enviar seguimientos si la fecha del evento ya pasó
          createdAt: {
            gte: tenDaysAgo,
            lte: tenDaysAgoEnd
          }
        }
      })

      for (const booking of pending10Days) {
        try {
          // Skip if it is a bar event
          if (isBarEvent(booking)) {
            console.log(`ℹ️ Skipping 10-day follow-up for booking ${booking.id} (${booking.shortId}) because it is a bar event.`)
            await db.bookingRequest.update({
              where: { id: booking.id },
              data: { followUpCount: 2 }
            })
            continue
          }

          // Skip if we already sent a follow-up to this client today
          const cleanPhone = getCleanPhoneSuffix(booking.clientPhone)
          if (cleanPhone && sentPhoneSuffixes.has(cleanPhone)) {
            console.log(`ℹ️ Skipping 10-day follow-up for booking ${booking.id} (${booking.shortId}) to avoid duplicate message to ${booking.clientPhone} today.`)
            await db.bookingRequest.update({
              where: { id: booking.id },
              data: { followUpCount: 2 }
            })
            continue
          }

          await dispatchNotification({ type: "CLIENT_FOLLOWUP", bookingId: booking.id })
          await db.bookingRequest.update({
            where: { id: booking.id },
            data: { followUpCount: 2 }
          })
          if (cleanPhone) {
            sentPhoneSuffixes.add(cleanPhone)
          }
          results.followups10Days++
        } catch (err: any) {
          results.errors.push(`Error in 10-day followup for ${booking.id}: ${err.message}`)
        }
      }
    }

    // 3. VIP Reminders (7 días antes del evento en America/Mexico_City)
    const { start: sevenDaysFromNow, end: sevenDaysFromNowEnd } = getMexicoDayBounds(7, now)

    const upcomingEvents = await db.bookingRequest.findMany({
      where: {
        status: { in: ["agendado", "completado"] },
        requestedDate: {
          gte: sevenDaysFromNow,
          lte: sevenDaysFromNowEnd
        }
      }
    })

    for (const booking of upcomingEvents) {
      try {
        // Check if we already sent a reminder
        const existingReminder = await db.notification.findFirst({
          where: {
            bookingRequestId: booking.id,
            type: "CLIENT_REMINDER",
            status: { in: ["sent", "successful"] }
          }
        })

        if (!existingReminder) {
          await dispatchNotification({ type: "CLIENT_REMINDER", bookingId: booking.id })
          results.vipReminders++
        }
      } catch (err: any) {
        results.errors.push(`Error in VIP reminder for ${booking.id}: ${err.message}`)
      }
    }

    // 3.3. Recordatorio a Músicos a 3 días del show si siguen en estatus 'pending' (para suplencias)
    try {
      const { start: threeDaysFromNow, end: threeDaysFromNowEnd } = getMexicoDayBounds(3, now)

      const eventsIn3Days = await db.event.findMany({
        where: {
          status: { in: ["agendado", "confirmado", "confirmed", "scheduled"] },
          date: {
            gte: threeDaysFromNow,
            lte: threeDaysFromNowEnd
          }
        },
        include: {
          location: true,
          client: { include: { user: true } },
          bookingRequest: {
            include: { sourceInquiry: { select: { message: true } } }
          },
          musicians: {
            where: {
              status: "pending" // Solo los que no han confirmado ni rechazado
            },
            include: {
              musician: {
                include: { user: true }
              }
            }
          }
        }
      })

      const baseUrl = getAppUrl()
      const { resolveMusicianGigTemplateData, formatEventWeekdayDateMX } = await import("@/lib/notifications/musician-gig-payload")
      const { resolveCompactGoogleMapsPin } = await import("@/lib/viaticos/googleMaps")

      for (const event of eventsIn3Days) {
        const rawMap = event.location?.mapsLink || event.mapsLink || event.bookingRequest?.mapsLink || null
        const addrMap = [
          event.location?.address || event.bookingRequest?.address,
          event.location?.city || event.bookingRequest?.city,
          event.location?.state || event.bookingRequest?.state,
        ]
          .filter(Boolean)
          .join(", ")
        const compactMapPin = await resolveCompactGoogleMapsPin(rawMap, addrMap).catch(() => "")

        for (const em of event.musicians) {
          const musician = em.musician
          if (musician.status !== "active" || !musician.whatsapp) continue

          try {
            const dateStr = formatEventWeekdayDateMX(event.date)
            const confirmLink = buildShortConfirmLink(baseUrl, musician.id, event.id)
            const reminderPayload = resolveMusicianGigTemplateData({
              musicianName: musician.user?.name || "Músico",
              confirmLink,
              baseUrl,
              formattedDate: dateStr,
              gigDetails: compactMapPin ? { mapsLink: compactMapPin } : undefined,
              event,
              booking: event.bookingRequest || null,
            })

            await dispatchNotification({
              type: "MUSICIAN_REMINDER_3DAYS",
              to: musician.whatsapp,
              eventId: event.id,
              customData: reminderPayload,
            })
            results.musicianReminders3Days++
          } catch (m3Err: any) {
            results.errors.push(`Error in 3-day reminder for event ${event.id} musician ${musician.id}: ${m3Err.message}`)
          }
        }
      }
    } catch (cron3DErr: any) {
      results.errors.push(`Error querying 3-day events: ${cron3DErr.message}`)
    }

    // 3.4. Reminders for musicians on the day of the event (Hoy)
    // Respeta el toggle msgTodayReminderActive del panel de notificaciones
    const msgTodayReminderActive = config?.msgTodayReminderActive ?? true

    if (msgTodayReminderActive) {
      try {
        const { start: startOfToday, end: endOfToday } = getMexicoDayBounds(0, now)

        const todayEvents = await db.event.findMany({
          where: {
            status: { in: ["agendado", "confirmado", "confirmed", "scheduled"] },
            date: {
              gte: startOfToday,
              lte: endOfToday
            }
          },
          include: {
            musicians: {
              include: {
                musician: {
                  include: { user: true }
                }
              }
            }
          }
        })

        const todayBaseUrl = getAppUrl()
        for (const event of todayEvents) {
          for (const em of event.musicians) {
            if (em.status === "REJECTED" || em.status === "rejected") continue
            
            const musician = em.musician
            if (musician.status !== "active" || !musician.whatsapp) continue

            try {
              const recipientPhone = musician.whatsapp
              const confirmLink = buildShortConfirmLink(todayBaseUrl, musician.id, event.id)
              
              await dispatchNotification({
                type: "MUSICIAN_TODAY_REMINDER",
                to: recipientPhone,
                eventId: event.id,
                customData: {
                  musicianName: musician.user?.name || "Músico",
                  confirmLink,
                }
              })
              
              results.musicianReminders++
            } catch (err: any) {
              results.errors.push(`Error in today reminder for event ${event.id} musician ${musician.id}: ${err.message}`)
            }
          }
        }
        // Web Push reminder to all subscribed devices for today's events
        if (todayEvents.length > 0) {
          const { broadcastWebPush } = await import("@/lib/webpush")
          const { getMusicianAppPath } = await import("@/lib/musician-app")
          const musicianAgendaUrl = await getMusicianAppPath()
          for (const event of todayEvents) {
            const title = event.customName || "Show Vendetta"
            const time = event.performanceStart || "21:00"
            const location = (event as any).location?.name || "Lugar confirmado"
            const arrival = event.arrivalTime || event.setupTime ? ` (Llegada: ${event.arrivalTime || event.setupTime})` : ""

            await broadcastWebPush({
              title: "⚡ VENDETTA | ¡HOY HAY SHOW!",
              body: `🎸 ${title} — ${time} hrs en ${location}${arrival}. Toca para ver los detalles.`,
              url: musicianAgendaUrl,
              data: { eventId: event.id }
            }).catch(e => console.error("WebPush broadcast error in cron:", e))
          }
        }
      } catch (cronMusErr: any) {
        results.errors.push(`Error querying today's events for musicians: ${cronMusErr.message}`)
      }
    }

    // 3.4.1. Recordatorio de Lunes para Músicos (Shows de toda la semana: Lunes a Domingo)
    // Se ejecuta los lunes hora CDMX para preparar la semana completa (incluye eventos entre semana como 15 de sep y fin de semana)
    const cdmxDayOfWeek = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Mexico_City",
      weekday: "short"
    }).format(now)

    if (cdmxDayOfWeek === "Mon") {
      try {
        const { start: weekStart } = getMexicoDayBounds(0, now)
        const { end: weekEnd } = getMexicoDayBounds(6, now)

        const weekEvents = await db.event.findMany({
          where: {
            status: { in: ["agendado", "confirmado", "confirmed", "scheduled"] },
            date: {
              gte: weekStart,
              lte: weekEnd
            }
          },
          include: { location: true },
          orderBy: { date: "asc" }
        })

        if (weekEvents.length > 0) {
          const { broadcastWebPush } = await import("@/lib/webpush")
          const { getMusicianAppPath } = await import("@/lib/musician-app")
          const musicianAgendaUrl = await getMusicianAppPath()
          const eventsList = weekEvents.map(e => {
            const dayName = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", weekday: "short", day: "numeric", month: "short" }).format(e.date)
            return `${dayName}: ${e.customName || "Show Vendetta"}`
          }).join(" | ")

          await broadcastWebPush({
            title: "📅 VENDETTA | Shows de esta Semana",
            body: `🎸 Esta semana tenemos ${weekEvents.length} show(s): ${eventsList}. ¡Revisa tus horarios en la agenda!`,
            url: musicianAgendaUrl,
            data: { type: "weekly_reminder" }
          }).catch(e => console.error("WebPush weekly reminder error:", e))

          results.weekendReminders = weekEvents.length
        }
      } catch (weekErr: any) {
        results.errors.push(`Error in Monday weekly reminders: ${weekErr.message}`)
      }
    }

    // 3.5. Post-Event Thanks y Testimoniales
    // Reglas de negocio solicitadas:
    // 1. Horario prudente: Solo enviar entre las 9:00 AM y las 21:00 PM hora México (nunca de madrugada).
    // 2. Al día siguiente del evento: Solo eventos cuya fecha concluyó estrictamente antes de hoy (requestedDate < startOfTodayMX).
    // 3. Una sola vez: No repetir si ya se envió para esta reserva o evento.
    // 4. Cliente repetido: Si el cliente ya recibió la recomendación anteriormente (por teléfono, clientId o reseña existente), no se le vuelve a molestar.
    const msgThanksActive = config?.msgThanksActive ?? true

    if (msgThanksActive) {
      // Validar hora actual en México (America/Mexico_City)
      const cdmxHour = parseInt(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "America/Mexico_City",
          hour: "numeric",
          hour12: false
        }).format(now),
        10
      )

      const isPrudentHour = cdmxHour >= 9 && cdmxHour < 21

      if (!isPrudentHour) {
        console.log(`ℹ️ [CRON TESTIMONIALES] Fuera de horario prudente (hora actual CDMX: ${cdmxHour}:00 hrs). Las solicitudes de reseña solo se envían a partir de las 9:00 AM.`)
      } else {
        // Ventana de búsqueda en hora CDMX: eventos concluidos estrictamente antes de hoy (máximo 4 días atrás)
        const { start: startOfTodayMX } = getMexicoDayBounds(0, now)
        const { start: windowStartMX } = getMexicoDayBounds(-4, now)
        const windowEndMX = new Date(startOfTodayMX.getTime() - 1) // 23:59:59.999 del día de ayer

        const candidateBookings = await db.bookingRequest.findMany({
          where: {
            status: { in: ["agendado", "completado"] },
            source: { notIn: ["post_show", "historical", "past_show"] },
            requestedDate: {
              gte: windowStartMX,
              lte: windowEndMX
            }
          },
          include: {
            event: true
          },
          orderBy: {
            requestedDate: "asc" // Procesar primero los más antiguos
          }
        })

        const sentPhonesInThisRun = new Set<string>()
        const sentClientIdsInThisRun = new Set<string>()

        for (const booking of candidateBookings) {
          try {
            const cleanPhoneSuffix = booking.clientPhone?.replace(/\D+/g, "").slice(-10) || ""

            // 1. Verificar si ya se envió para esta reserva o evento específico
            const alreadySentForThisBooking = await db.notification.findFirst({
              where: {
                type: "client_thanks",
                status: { in: ["sent", "successful"] },
                OR: [
                  { bookingRequestId: booking.id },
                  ...(booking.eventId ? [{ eventId: booking.eventId }] : [])
                ]
              }
            })

            if (alreadySentForThisBooking) {
              continue
            }

            // 2. Verificar cliente repetido en la misma ejecución (ej. multi-fechas de bares)
            if (cleanPhoneSuffix && sentPhonesInThisRun.has(cleanPhoneSuffix)) {
              console.log(`ℹ️ [CRON TESTIMONIALES] Omitiendo ${booking.clientName} (${booking.shortId}): cliente repetido en la misma ejecución.`)
              continue
            }
            if (booking.clientId && sentClientIdsInThisRun.has(booking.clientId)) {
              console.log(`ℹ️ [CRON TESTIMONIALES] Omitiendo ${booking.clientName} (${booking.shortId}): cliente repetido (clientId) en la misma ejecución.`)
              continue
            }

            // 3. Regla de Cliente Repetido: Si ya se le envió en el pasado a su teléfono, no molestar con otra recomendación
            if (cleanPhoneSuffix && cleanPhoneSuffix.length >= 7) {
              const previousThanksToPhone = await db.notification.findFirst({
                where: {
                  type: "client_thanks",
                  status: { in: ["sent", "successful"] },
                  recipient: { contains: cleanPhoneSuffix }
                }
              })

              if (previousThanksToPhone) {
                console.log(`ℹ️ [CRON TESTIMONIALES] Omitiendo para ${booking.clientName} (${booking.shortId}): el cliente ya recibió recomendación testimonial previamente al teléfono ${cleanPhoneSuffix}.`)
                continue
              }
            }

            // 4. Regla de Cliente Repetido por perfil de cliente (clientId)
            if (booking.clientId) {
              const allBookingsForClient = await db.bookingRequest.findMany({
                where: { clientId: booking.clientId },
                select: { id: true }
              })
              const clientBookingIds = allBookingsForClient.map(b => b.id)

              if (clientBookingIds.length > 0) {
                const previousThanksToClient = await db.notification.findFirst({
                  where: {
                    type: "client_thanks",
                    status: { in: ["sent", "successful"] },
                    bookingRequestId: { in: clientBookingIds }
                  }
                })

                if (previousThanksToClient) {
                  console.log(`ℹ️ [CRON TESTIMONIALES] Omitiendo para ${booking.clientName} (${booking.shortId}): el cliente con perfil ${booking.clientId} ya recibió recomendación previamente.`)
                  continue
                }
              }
            }

            // 5. Verificar si el cliente ya dejó una reseña registrada en el sitio
            if (booking.clientName) {
              const existingReview = await db.review.findFirst({
                where: {
                  name: { equals: booking.clientName.trim() }
                }
              })

              if (existingReview) {
                console.log(`ℹ️ [CRON TESTIMONIALES] Omitiendo para ${booking.clientName} (${booking.shortId}): el cliente ya tiene una reseña registrada en el sitio.`)
                continue
              }
            }

            // Cumple todas las condiciones: enviar el agradecimiento / testimonial
            const msgId = await dispatchNotification({
              type: "CLIENT_THANKS",
              bookingId: booking.id,
              eventId: booking.eventId || undefined
            })

            if (msgId) {
              results.postEventThanks++
              if (cleanPhoneSuffix) sentPhonesInThisRun.add(cleanPhoneSuffix)
              if (booking.clientId) sentClientIdsInThisRun.add(booking.clientId)
            }
          } catch (err: any) {
            results.errors.push(`Error in post-event thanks for ${booking.id}: ${err.message}`)
          }
        }
      }
    }

    // 3.6. Auto-completar eventos concluidos cuya fecha ya concluyó en hora México
    try {
      const { count } = await autoCompleteConcludedEvents()
      results.autoCompletedEvents = count
    } catch (err: any) {
      results.errors.push(`Error in autoCompleteConcludedEvents: ${err.message}`)
    }

    // 3.65. Estrategia Automática de Seguimiento, Prórrogas dinámicas y Cierre de Cotizaciones
    try {
      const qRes = await runQuoteFollowUpLifecycle(db, now)
      results.quoteTouch1Sent = qRes.touch1Sent
      results.quoteTouch2Sent = qRes.touch2Sent
      results.quoteAutoClosed = qRes.autoClosed
      results.quoteAdminSignedAlertsSent = qRes.adminSignedAlertsSent
      results.quoteSkippedOutsideHours = qRes.skippedOutsideHours
      if (qRes.errors.length > 0) {
        results.errors.push(...qRes.errors)
      }
    } catch (err: any) {
      results.errors.push(`Error in runQuoteFollowUpLifecycle: ${err.message}`)
    }

    // 3.7. Depuración Automatizada de Leads Inactivos y No Confirmados (Vigencia 7 días o fecha pasada)
    try {
      const { expiredPastDate, expiredInactivity, totalExpired } = await autoExpireInactiveLeads(db)
      results.expiredPastDateLeads = expiredPastDate
      results.expiredInactivityLeads = expiredInactivity
      if (totalExpired > 0) {
        console.log(`🧹 [CRON LIFECYCLE] ${totalExpired} leads depurados: ${expiredPastDate} por fecha pasada, ${expiredInactivity} por inactividad >7d.`)
      }
    } catch (err: any) {
      results.errors.push(`Error in autoExpireInactiveLeads: ${err.message}`)
      console.error("⚠️ Error in autoExpireInactiveLeads:", err)
    }

    // 3.8. Reconciliar ContactInquiry huérfanos hacia BookingRequest de forma desatendida
    try {
      const orphanInquiries = await db.contactInquiry.findMany({
        where: {
          convertedBooking: null,
          status: { notIn: ["discarded", "closed", "prospecto_cotizando"] }
        }
      })

      if (orphanInquiries.length > 0) {
        const { generateUniqueShortId } = await import("@/lib/folios")
        const { findExistingActiveBookingForPhoneAndDate, normalizePhone10 } = await import("@/lib/quote-dedup")
        const { formatMexicoDateKey } = await import("@/lib/financial-helpers")
        for (const inq of orphanInquiries) {
          const cleanPhone10 = normalizePhone10(inq.phone)
          const reqDate = inq.requestedDate || new Date()
          if (cleanPhone10.length >= 10 && inq.requestedDate) {
            const existingForDate = await findExistingActiveBookingForPhoneAndDate(
              db,
              cleanPhone10,
              formatMexicoDateKey(inq.requestedDate)
            )
            if (existingForDate) {
              await db.contactInquiry.update({
                where: { id: inq.id },
                data: { status: "closed" },
              }).catch(() => null)
              continue
            }
          }
          const shortId = await generateUniqueShortId(db)
          const guestMatch = inq.message?.match(/Aforo:\s*(\d+)|(\d+)\s*(?:pax|invitados|personas)/i)
          const parsedGuests = guestMatch ? Number(guestMatch[1] || guestMatch[2]) : 0
          await db.bookingRequest.create({
            data: {
              shortId,
              sourceInquiryId: inq.id,
              clientName: inq.name,
              clientPhone: inq.phone || "Sin teléfono",
              clientEmail: inq.email || `lead_${inq.id.slice(0, 8)}@vendetta.mx`,
              packageName: inq.message?.includes(">100") ? "Producción Especial (>100 pax)" : "Cotización Web",
              guestCount: parsedGuests > 0 ? parsedGuests : 0,
              venueType: inq.eventType || "evento",
              requestedDate: reqDate,
              startTime: "21:00",
              endTime: "23:00",
              city: "Por definir",
              state: "Estado de México",
              address: "Por definir",
              baseAmount: 0,
              depositAmount: 0,
              paymentMethod: "transfer",
              paymentStatus: "pending",
              adminNote: inq.message || `Lead recibido desde formulario web (Inquiry ID: ${inq.id})`,
              status: "requiere_llamada",
              source: "web"
            }
          })
        }
      }
    } catch (err: any) {
      results.errors.push(`Error in reconcileOrphanInquiries: ${err.message}`)
      console.error("⚠️ Error reconciling orphan inquiries in cron:", err)
    }

    // 4. Retry Failed Notifications
    const failedNotifications = await db.notification.findMany({
      where: {
        status: "failed",
        retries: { lt: 3 }
      },
      take: 20 // Process in batches so it doesn't timeout
    })

    const { sendWhatsApp } = await import("@/lib/notifications")
    let retriesCount = 0

    for (const notif of failedNotifications) {
      if (!notif.recipient) continue
      try {
        // Failsafe para registros eliminados: si la reserva o el evento vinculados ya no existen, abortar reintento
        if (notif.bookingRequestId) {
          const bookingExists = await db.bookingRequest.findUnique({
            where: { id: notif.bookingRequestId }
          })
          if (!bookingExists) {
            console.warn(`🛑 [CRON FAILSAFE] Cancelado reintento para ${notif.recipient} porque la reserva ${notif.bookingRequestId} fue eliminada.`)
            await db.notification.update({
              where: { id: notif.id },
              data: { status: "blocked", retries: 3, errorDetails: "Blocked: Linked BookingRequest was deleted." }
            })
            continue
          }
        }
        if (notif.eventId) {
          const eventExists = await db.event.findUnique({
            where: { id: notif.eventId }
          })
          if (!eventExists) {
            console.warn(`🛑 [CRON FAILSAFE] Cancelado reintento para ${notif.recipient} porque el evento ${notif.eventId} fue eliminado.`)
            await db.notification.update({
              where: { id: notif.id },
              data: { status: "blocked", retries: 3, errorDetails: "Blocked: Linked Event was deleted." }
            })
            continue
          }
        }

        // Failsafe para reintentos de músicos: si es de tipo músico y ya no está activo, descartar reintento
        const isMusicianType = ["musician_gig", "musician_rehearsal", "event_cancelled"].includes(notif.type.toLowerCase())
        if (isMusicianType) {
          const { toWhatsAppNumber } = await import("@/lib/phone")
          const normalizedTarget = toWhatsAppNumber(notif.recipient)
          if (normalizedTarget) {
            const cleanTarget = normalizedTarget.replace(/\D+/g, "")
            const allActive = await db.musicianProfile.findMany({
              where: { status: "active", whatsapp: { not: null } }
            })
            const hasActiveProfile = allActive.some((m: any) => {
              const cleanM = m.whatsapp.replace(/\D+/g, "")
              return cleanM.slice(-10) === cleanTarget.slice(-10)
            })

            if (!hasActiveProfile) {
              console.warn(`🛑 [CRON FAILSAFE] Cancelado reintento para ${notif.recipient} (músico inactivo o eliminado).`)
              await db.notification.update({
                where: { id: notif.id },
                data: { status: "blocked", retries: 3, errorDetails: "Blocked: Recipient is no longer an active musician." }
              })
              continue
            }
          }
        }

        // Failsafe contra duplicados: si ya se envió con éxito una notificación del mismo tipo para este destino y evento/reserva
        const alreadySent = await db.notification.findFirst({
          where: {
            recipient: notif.recipient,
            type: notif.type,
            status: "sent",
            ...(notif.eventId ? { eventId: notif.eventId } : {}),
            ...(notif.bookingRequestId ? { bookingRequestId: notif.bookingRequestId } : {})
          }
        })
        if (alreadySent) {
          console.warn(`🛑 [CRON FAILSAFE] Cancelando reintento para ${notif.recipient} porque ya existe un registro exitoso.`)
          await db.notification.update({
            where: { id: notif.id },
            data: { 
              status: "blocked", 
              errorDetails: "Duplicate: A successful notification was already sent." 
            }
          }).catch(() => {})
          continue
        }

        let cleanMessage = notif.message
        let extractedError = notif.errorDetails
        if (cleanMessage.startsWith("ERROR: ") && cleanMessage.includes(" | MSG: ")) {
          const parts = cleanMessage.split(" | MSG: ")
          const errPart = parts[0].substring(7) // Strip "ERROR: "
          cleanMessage = parts.slice(1).join(" | MSG: ")
          extractedError = errPart
          // Guardar los valores limpios en la base de datos para corregir el registro corrupto
          await db.notification.update({
            where: { id: notif.id },
            data: {
              message: cleanMessage,
              errorDetails: extractedError
            }
          }).catch(() => {})
        }

        const { messageId, error } = await sendWhatsApp(notif.recipient, cleanMessage)
        if (messageId) {
          await db.notification.update({
            where: { id: notif.id },
            data: { status: "sent", retries: notif.retries + 1, lastRetryAt: new Date(), messageId, errorDetails: null }
          })
          retriesCount++
        } else {
          await db.notification.update({
            where: { id: notif.id },
            data: { retries: notif.retries + 1, lastRetryAt: new Date(), errorDetails: error }
          })
          // Alert Admin if max retries reached
          if (notif.retries + 1 >= 3) {
            if (config?.adminWhatsapp) {
              await sendWhatsApp(config.adminWhatsapp, `🚨 *FALLO CRÍTICO DE ENVÍO*\nSe ha intentado enviar un mensaje 3 veces sin éxito.\n\nDestino: ${notif.recipient}\nTipo: ${notif.type}\nError: ${error}\n\nPor favor, revisa el panel de notificaciones.`)
            }
          }
        }
      } catch (err: any) {
        results.errors.push(`Error retrying notif ${notif.id}: ${err.message}`)
      }
    }

    return NextResponse.json({
      success: true,
      results,
      message: `Procesados: ${results.followups5Days} seguimientos (5d), ${results.followups10Days} seguimientos (10d), ${results.vipReminders} recordatorios VIP, ${results.musicianReminders} recordatorios de músicos hoy, ${results.postEventThanks} agradecimientos post-evento, ${results.autoCompletedEvents} eventos concluidos auto-completados, ${results.expiredPastDateLeads + results.expiredInactivityLeads} leads inactivos depurados, ${retriesCount} reintentos exitosos.`
    })
    
  } catch (error: any) {
    console.error("CRON Error:", error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
