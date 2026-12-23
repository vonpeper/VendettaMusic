import { formatDateMX } from "../utils"
import { getAppUrl } from "../url"
import { parseTemplate } from "./templates"
import { dispatchNotification } from "./dispatcher"
import { toWhatsAppJid } from "../phone"
import { buildShortConfirmLink } from "../short-links"
import { resolveEvolutionConfig } from "./evolution-config"
import {
  MUSICIAN_GIG_DEFAULT_TEMPLATE,
  formatEventWeekdayDateMX,
  resolveMusicianGigTemplateData,
} from "./musician-gig-payload"

/**
 * Notificador de Músicos optimizado (Bucle centralizado)
 */
export async function notifyMusicians(eventId: string, gigDetails: any, db: any, targetMusicianIds?: string[], forceResend = false) {
  const event = await db.event.findUnique({ 
    where: { id: eventId },
    include: { 
      bookingRequest: {
        include: {
          sourceInquiry: { select: { message: true } }
        }
      },
      location: true,
      musicians: true,
      client: {
        include: { user: true }
      }
    }
  })

  // Log de inicio
  await db.notification.create({
    data: {
      type: "SYSTEM_DEBUG",
      channel: "log",
      message: `notifyMusicians iniciado para ${eventId}. Músicos en relación: ${event?.musicians?.length || 0}`,
      status: "info"
    }
  }).catch(() => {})
  
  // 1. Resolver qué músicos notificar:
  //    - Si se pasan IDs específicos, usarlos.
  //    - Si no, tomar todos los asignados al evento en EventMusician.
  let resolvedIds: string[]
  if (targetMusicianIds !== undefined) {
    resolvedIds = targetMusicianIds
  } else {
    const assigned = await db.eventMusician.findMany({
      where: { eventId },
      select: { musicianId: true }
    })
    resolvedIds = assigned.map((em: any) => em.musicianId)
  }

  if (resolvedIds.length === 0) {
    console.warn(`⚠️ notifyMusicians: Evento ${eventId} no tiene músicos asignados ni IDs específicos. Abortando.`)
    return { success: false, message: "No hay músicos asignados a este evento." }
  }

  const profiles = await db.musicianProfile.findMany({
    where: {
      id: { in: resolvedIds },
      whatsapp: { not: null },
      status: "active"
    },
    include: { 
      user: true,
      eventMusicians: {
        where: { eventId: eventId }
      }
    }
  })

  // 2. Filtrar: Solo enviar a los que están "pending" (no han respondido o son nuevos)
  // O a los que explícitamente se pasaron por targetMusicianIds
  const allRecipients = profiles.map((p: any) => ({ 
    id: p.id, 
    userId: p.userId,
    name: p.user?.name || "Músico", 
    phone: p.whatsapp,
    instrument: p.instrument || "",
    currentStatus: p.eventMusicians[0]?.status || "pending"
  })).filter((r: any) => {
    // Si ya aceptó o rechazó la convocatoria, no le volvemos a enviar mensaje en envíos automáticos o en lote
    if ((r.currentStatus === "confirmed" || r.currentStatus === "rejected") && !forceResend) {
      return false
    }
    return (
      r.currentStatus === "pending" || 
      (targetMusicianIds && targetMusicianIds.includes(r.id))
    )
  }) 

  console.log(`📣 notifyMusicians: Iniciando convocatoria para Evento ${eventId}. Destinatarios filtrados: ${allRecipients.length}`)

  if (allRecipients.length === 0) {
    const reason = profiles.length === 0 ? "No hay perfiles activos con teléfono" : "Todos los músicos ya tienen estatus distinto a pending"
    console.warn(`⚠️ No se encontraron destinatarios válidos para el evento ${eventId}. Razón: ${reason}`)
    return { success: false, message: `No se encontraron destinatarios válidos. Razón: ${reason}` }
  }

  console.log("📋 PASE DE LISTA PARA CONVOCATORIA:", allRecipients.map((r: any) => `${r.name} (${r.instrument})`).join(", "))

  // Obtenemos la configuración para el número del Admin (Sandbox)
  const [config, activeSongs] = await Promise.all([
    db.globalConfig.findUnique({ where: { id: "vendetta_config" } }),
    db.song.findMany({
      where: { status: "active" },
      select: { id: true, title: true, artist: true },
    }),
  ])
  const songsById = new Map<string, { title: string; artist: string }>(
    activeSongs.map((s: any) => [s.id, { title: s.title, artist: s.artist }])
  )
  const sandboxRows: any[] = await db.$queryRaw`SELECT isSandbox FROM GlobalConfig WHERE id = 'vendetta_config' LIMIT 1`
  const isSandbox = sandboxRows.length > 0 ? Boolean(sandboxRows[0].isSandbox) : false

  const baseUrl = getAppUrl()

  // Compactar o geocodificar el pin de Google Maps a su versión corta oficial antes de enviar WhatsApps
  let resolvedCompactMapsLink: string | undefined
  try {
    const { resolveCompactGoogleMapsPin } = await import("../viaticos/googleMaps")
    const rawMapCandidate =
      gigDetails?.mapsLink ||
      event?.location?.mapsLink ||
      event?.mapsLink ||
      event?.bookingRequest?.mapsLink ||
      null
    const addrCandidate = [
      gigDetails?.address || gigDetails?.locationAddress || event?.location?.address || event?.bookingRequest?.address,
      event?.location?.city || event?.bookingRequest?.city,
      event?.location?.state || event?.bookingRequest?.state,
    ]
      .filter(Boolean)
      .join(", ")
    const compact = await resolveCompactGoogleMapsPin(rawMapCandidate, addrCandidate)
    if (compact) resolvedCompactMapsLink = compact
  } catch (mapErr) {
    console.warn("⚠️ No se pudo compactar mapa con Google:", mapErr)
  }

  // Pre-calcular fecha con día de semana en CDMX ("Jueves 17 de diciembre")
  const rawEventDate = event?.date || gigDetails?.date
  const eventDate = event?.date
    ? formatEventWeekdayDateMX(event.date)
    : rawEventDate
      ? (typeof rawEventDate === "string" && rawEventDate.includes("de")
          ? rawEventDate
          : formatEventWeekdayDateMX(rawEventDate))
      : "Por confirmar"

  const ceremonyLabel: Record<string, string> = {
    boda: "💒 Boda", xv_anos: "👸 XV Años", cumpleanos: "🎂 Cumpleaños",
    corporativo: "🏢 Evento Corp", festival: "🎪 Festival", happening: "🎵 Happening",
    privado: "🏠 Privado", bar: "🍺 Bar / Venue", otro: "📋 Otro",
  }

  const dressCodeMap: Record<string, string> = {
    "formal": "🎩 Formal",
    "formal_casual": "👔 Formal Casual",
    "rock": "🎸 Rock / Casual",
    "nocturno": "🌙 Concierto Nocturno"
  }

  // Enviar Notificación Push Batch a la App Móvil y WebPush a la banda
  try {
    const eventName = gigDetails.clientName || gigDetails.eventName || "Evento Vendetta"
    const userIds = allRecipients.map((r: any) => r.userId).filter(Boolean)
    if (userIds.length > 0) {
      const { sendPushNotificationToUsers } = await import("../push-notifications")
      await sendPushNotificationToUsers(userIds, {
        title: "⚡ VENDETTA | ¡Nuevo Show Confirmado!",
        body: `🎸 Fecha confirmada para "${eventName}" el ${eventDate}. ¡Revisa tus horarios en la app!`,
        data: { eventId }
      })
    }

    // WebPush a todos los miembros de la banda suscritos en navegador/PWA
    const { broadcastWebPush } = await import("../webpush")
    const { getMusicianAppPath } = await import("../musician-app")
    const musicianAgendaUrl = await getMusicianAppPath()
    await broadcastWebPush({
      title: "⚡ VENDETTA | ¡Nuevo Show Confirmado!",
      body: `🎸 Show "${eventName}" confirmado para el ${eventDate}. ¡Toca para consultar los detalles en la agenda!`,
      url: musicianAgendaUrl,
      data: { eventId }
    }).catch(e => console.error("⚠️ Error enviando WebPush a la banda:", e))
  } catch (pushErr) {
    console.error("⚠️ Error enviando push notifications en batch:", pushErr)
  }

  for (const r of allRecipients) {
    if (!r.phone) continue

    // Ingenieros de Audio: convocatoria manual (a menos que se fuerce el envío individual)
    const isExplicitTarget = targetMusicianIds && targetMusicianIds.includes(r.id)
    if (!isExplicitTarget && (r.instrument.toLowerCase().includes("ingeniero") || r.instrument.toLowerCase().includes("audio"))) {
      console.log(`⏭️ Saltando a ${r.name} (${r.instrument}): Convocatoria manual.`)
      continue
    }

    const confirmLink = buildShortConfirmLink(baseUrl, r.id, eventId)

    // Determinar destinatario real (respetando sandbox)
    const realRecipient = isSandbox
      ? (config?.adminWhatsapp || "7222417045")
      : r.phone

    if (!forceResend) {
      const existing = await db.notification.findFirst({
        where: {
          type: "MUSICIAN_GIG",
          eventId: eventId,
          recipient: realRecipient,
          status: "sent"
        }
      })
      
      if (existing) {
        console.log(`⚠️ Convocatoria ya enviada a ${r.name} (${realRecipient}) para evento ${eventId}. Saltando...`)
        continue
      }
    }

    if (isSandbox) {
      console.log(`🧪 [SANDBOX] Desviando convocatoria de ${r.name} (${r.phone}) -> ADMIN (${realRecipient})`)
    } else {
      console.log(`📤 Enviando convocatoria a ${r.name} (${r.instrument}) -> ${realRecipient}`)
    }

    // Obtener template de la DB o actualizar si usa estructura heredada (con enlace Maps largo, Dirección duplicada o sin sección corta de mapa)
    const dbTemplate = config?.msgTemplateGig
    const isLegacyMusicianTemplate =
      !dbTemplate ||
      dbTemplate.includes("NUEVO GIG") ||
      !dbTemplate.includes("Hola") ||
      dbTemplate.includes("{{mapsLink}}") ||
      dbTemplate.includes("Dirección:") ||
      dbTemplate.includes("Hora de Montaje:") ||
      dbTemplate.includes("🔗 *Por favor confirma") ||
      !dbTemplate.includes("{{mapsSection}}")
    const template = isLegacyMusicianTemplate ? MUSICIAN_GIG_DEFAULT_TEMPLATE : dbTemplate

    // Sustituir variables usando el resolvedor centralizado (incluye fallback de Evento/Booking + horarios derivados)
    const templateData = resolveMusicianGigTemplateData({
      musicianName: r.name,
      confirmLink,
      baseUrl,
      formattedDate: eventDate,
      gigDetails: resolvedCompactMapsLink ? { ...gigDetails, mapsLink: resolvedCompactMapsLink } : gigDetails,
      event,
      booking: event?.bookingRequest || null,
      songsById,
    })
    
    const message = parseTemplate(template, templateData)

    const { baseUrl: evolutionUrl, apiKey: evolutionKey, instance: evolutionInstance } =
      resolveEvolutionConfig(config as any)

    if (!evolutionUrl || !evolutionKey || !evolutionInstance) {
      console.error(`❌ Evolution API no configurada. URL: ${evolutionUrl}, Instance: ${evolutionInstance}`)
      continue
    }

    const jid = toWhatsAppJid(realRecipient)
    if (!jid) {
      console.warn(`⚠️ Número inválido para ${r.name}: "${realRecipient}" — omitiendo.`)
      continue
    }

    try {
      const resp = await fetch(`${evolutionUrl}/message/sendText/${encodeURIComponent(evolutionInstance)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": evolutionKey },
        body: JSON.stringify({
          number: jid,
          text: message,
          linkPreview: true,
          options: {
            delay: 1200,
            presence: "composing",
            linkPreview: true
          }
        }),
        signal: AbortSignal.timeout(15000),
      })

      if (resp.ok) {
        console.log(`✅ Convocatoria enviada a ${r.name} (${r.instrument})`)
        // Registrar notificación exitosa
        await db.notification.create({
          data: {
            type: "MUSICIAN_GIG",
            channel: "whatsapp",
            recipient: realRecipient,
            status: "sent",
            message: message.substring(0, 500),
            eventId: eventId,
            bookingRequestId: event?.bookingRequest?.id || null,
          }
        }).catch(() => {})
      } else {
        const err = await resp.text()
        console.error(`❌ Error Evolution para ${r.name}:`, err)
        // Registrar notificación fallida
        await db.notification.create({
          data: {
            type: "MUSICIAN_GIG",
            channel: "whatsapp",
            recipient: realRecipient,
            status: "failed",
            message: message,
            errorDetails: err,
            eventId: eventId,
            bookingRequestId: event?.bookingRequest?.id || null,
          }
        }).catch(() => {})
      }
    } catch (err: any) {
      console.error(`❌ Fallo de red al notificar a ${r.name}:`, err?.message)
      // Registrar fallo de red como notificación fallida
      await db.notification.create({
        data: {
          type: "MUSICIAN_GIG",
          channel: "whatsapp",
          recipient: realRecipient,
          status: "failed",
          message: message,
          errorDetails: `Fallo de red: ${err?.message}`,
          eventId: eventId,
          bookingRequestId: event?.bookingRequest?.id || null,
        }
      }).catch(() => {})
    }
  }

  await db.event.update({ where: { id: eventId }, data: { notificationSent: true } })
  
  return { success: true, message: `Convocatoria enviada a ${allRecipients.length} músicos.` }
}

/**
 * Notifica a los músicos asignados que un evento ha sido cancelado
 */
export async function notifyEventCancellation(eventId: string, prisma?: any) {
  const { db } = await import("../db")
  const client = prisma || db

  const event = await client.event.findUnique({
    where: { id: eventId },
    include: {
      musicians: {
        include: { musician: { include: { user: true } } }
      }
    }
  })

  if (!event) return

  // 🛡️ CANDADO ESTRICTO DE CANCELACIÓN:
  // Solo se avisa a los músicos SI Y SOLO SI:
  // 1. Al evento previamente se le envió una convocatoria formal (notificationSent === true), O
  // 2. Al menos un músico estaba explícitamente confirmado (status === "confirmed").
  // Si el evento era solo una solicitud pendiente, cotización web no confirmada, borrador o expirado: NO MOLESTAR A LOS MÚSICOS.
  const hasEverBeenNotified = event.notificationSent === true
  const hasConfirmedMusicians = event.musicians.some((em: any) => em.status === "confirmed")

  if (!hasEverBeenNotified && !hasConfirmedMusicians) {
    console.log(`ℹ️ notifyEventCancellation: El evento ${eventId} (${event.customName || 'Sin Nombre'}) nunca fue convocado ni estuvo confirmado. Omitiendo mensaje de cancelación para evitar confusiones.`)
    return
  }

  const dateStr = formatDateMX(event.date, "d 'de' MMMM")
  const eventName = event.customName || "Evento Vendetta"

  const userIdsToNotify: string[] = []

  for (const em of event.musicians) {
    // Notificar solo a los que realmente estaban confirmados o fueron formalmente convocados
    if (em.status !== "confirmed" && !hasEverBeenNotified) continue

    const musician = em.musician
    if (musician.status !== "active") {
      console.log(`⏭️ Saltando notificación de cancelación para ${musician.user?.name || "Músico"} porque está inactivo.`)
      continue
    }

    if (musician.userId) {
      userIdsToNotify.push(musician.userId)
    }
    const phone = musician.whatsapp
    
    if (phone) {
      await dispatchNotification({
        type: "EVENT_CANCELLED",
        to: phone,
        customData: {
          date: dateStr,
          eventName: eventName
        }
      }).catch(e => console.error(`Error enviando cancelación a ${musician.user?.name}:`, e))
    }
  }

  // Enviar notificaciones push por cancelación
  if (userIdsToNotify.length > 0) {
    try {
      const { sendPushNotificationToUsers } = await import("../push-notifications")
      await sendPushNotificationToUsers(userIdsToNotify, {
        title: "Show Cancelado ⚠️",
        body: `El show "${eventName}" del ${dateStr} ha sido cancelado.`,
        data: { eventId }
      })
    } catch (pushErr) {
      console.error("⚠️ Error enviando push notifications de cancelación:", pushErr)
    }
  }

  // Registrar en notificaciones el aviso de cancelación global
  await client.notification.create({
    data: {
      type: "EVENT_CANCELLED",
      channel: "whatsapp",
      message: `Aviso de cancelación enviado para el evento ${eventId}`,
      status: "sent",
      recipient: "Multiples músicos",
      bookingRequestId: event.bookingRequestId
    }
  }).catch(() => {})
}
