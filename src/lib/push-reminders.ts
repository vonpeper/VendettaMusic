import { db } from "@/lib/db"
import { broadcastWebPush } from "@/lib/webpush"
import { getMusicianAppPath } from "@/lib/musician-app"

/**
 * Sends a Web Push reminder for today's scheduled shows (or next upcoming show).
 */
export async function runTodayShowReminder() {
  try {
    const cdmxDateStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date())

    const todayStart = new Date(`${cdmxDateStr}T00:00:00.000Z`)
    const todayEnd = new Date(`${cdmxDateStr}T23:59:59.999Z`)
    const agendaUrl = await getMusicianAppPath()

    const todayEvents = await db.event.findMany({
      where: {
        date: { gte: todayStart, lte: todayEnd },
        status: { in: ["agendado", "confirmed"] }
      },
      include: { location: true }
    })

    console.log(`[sendTodayShowReminder] Found ${todayEvents.length} events for ${cdmxDateStr}`)

    if (todayEvents.length > 0) {
      for (const evt of todayEvents) {
        const title = evt.customName || "Show Vendetta"
        const time = evt.performanceStart || "20:00"
        const location = evt.location?.name || "Lugar confirmado"
        const arrival = evt.arrivalTime || evt.setupTime ? ` (Llegada: ${evt.arrivalTime || evt.setupTime})` : ""

        await broadcastWebPush({
          title: "⚡ VENDETTA | ¡HOY HAY SHOW!",
          body: `🎸 ${title} — ${time} hrs en ${location}${arrival}. Toca para ver la agenda.`,
          icon: "/images/branding/logo-vendetta.png",
          badge: "/images/branding/logo-vendetta.png",
          url: agendaUrl,
          data: { eventId: evt.id }
        })
      }

      return {
        success: true,
        message: `Recordatorio enviado para ${todayEvents.length} show(s) de hoy.`
      }
    }

    const nextEvent = await db.event.findFirst({
      where: {
        date: { gte: todayStart },
        status: { in: ["agendado", "confirmed"] }
      },
      orderBy: { date: "asc" },
      include: { location: true }
    })

    if (nextEvent) {
      const d = new Date(nextEvent.date)
      const dateStr = d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "America/Mexico_City" })
      const title = nextEvent.customName || "Próximo Show"

      await broadcastWebPush({
        title: "⚡ VENDETTA MUSIC | Próxima Fecha",
        body: `📅 Próximo show: ${title} el ${dateStr}. Toca para consultar horarios y locación.`,
        url: agendaUrl,
        data: { eventId: nextEvent.id }
      })

      return {
        success: true,
        message: "Se envió recordatorio del próximo evento agendado."
      }
    }

    return {
      success: true,
      message: "No hay eventos próximos registrados para notificar."
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Error desconocido"
    console.error("Error in runTodayShowReminder:", error)
    return { success: false, message: `Error: ${msg}` }
  }
}

/**
 * Sends a Web Push digest for all shows in the next 7 days.
 */
export async function runWeekShowsReminder() {
  try {
    const cdmxDateStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date())

    const weekStart = new Date(`${cdmxDateStr}T00:00:00.000Z`)
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000 - 1)
    const agendaUrl = await getMusicianAppPath()

    const weekEvents = await db.event.findMany({
      where: {
        date: { gte: weekStart, lte: weekEnd },
        status: { in: ["agendado", "confirmed"] }
      },
      include: { location: true },
      orderBy: { date: "asc" }
    })

    if (weekEvents.length > 0) {
      const eventsList = weekEvents.map(e => {
        const dayName = new Intl.DateTimeFormat("es-MX", {
          timeZone: "America/Mexico_City",
          weekday: "short",
          day: "numeric",
          month: "short"
        }).format(e.date)
        return `${dayName}: ${e.customName || "Show Vendetta"}`
      }).join(" | ")

      const res = await broadcastWebPush({
        title: "📅 VENDETTA | Shows de esta Semana",
        body: `🎸 Esta semana tenemos ${weekEvents.length} show(s): ${eventsList}. ¡Revisa tus horarios en la agenda!`,
        url: agendaUrl,
        data: { type: "weekly_reminder" }
      })

      return {
        success: true,
        message: `Recordatorio semanal enviado a ${res.successCount} dispositivo(s) para ${weekEvents.length} show(s).`
      }
    }

    return {
      success: true,
      message: "No hay eventos programados para los próximos 7 días."
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Error desconocido"
    console.error("Error in runWeekShowsReminder:", error)
    return { success: false, message: `Error: ${msg}` }
  }
}

/**
 * Broadcasts a test push notification to all registered musician devices.
 */
export async function runTestPushBroadcast() {
  try {
    const agendaUrl = await getMusicianAppPath()
    const result = await broadcastWebPush({
      title: "⚡ VENDETTA MUSIC | Notificación de Prueba",
      body: "🎸 Las notificaciones de recordatorio de shows están activas y funcionando en tu dispositivo.",
      url: agendaUrl
    })

    return {
      success: true,
      message: `Notificación enviada a ${result.successCount} dispositivo(s).`
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Error desconocido"
    return { success: false, message: `Error: ${msg}` }
  }
}
