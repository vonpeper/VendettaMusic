"use server"

import { db } from "@/lib/db"
import { autoCompleteConcludedEvents } from "@/lib/events-automation"
import { formatMexicoDateKey } from "@/lib/financial-helpers"
import { resolveVenueLocationFields, stripBookingAndEventIds, toShortGoogleMapsUrl } from "@/lib/locations"
import { sanitizeMusicianNotes } from "@/lib/notifications/musician-gig-payload"

export interface AgendaEvent {
  id: string
  date: string // ISO string YYYY-MM-DD
  dateTimeISO: string
  title: string
  status: "agendado" | "pendiente" | "completado" | "cancelado" | string
  startTime: string
  endTime: string
  arrivalTime?: string | null
  setupTime?: string | null
  locationName?: string | null
  locationAddress?: string | null
  city?: string | null
  mapsLink?: string | null
  ceremonyType?: string | null
  packageName?: string | null
  dressCode?: string | null
  musicianNotes?: string | null
  isPublic?: boolean
  musiciansCount?: number
  confirmedMusiciansCount?: number
  source: "event" | "bandEvent"
}

export async function getAgendaEventsAction(): Promise<AgendaEvent[]> {
  try {
    await autoCompleteConcludedEvents()

    const [events, bandEvents] = await Promise.all([
      db.event.findMany({
        orderBy: { date: "asc" },
        include: {
          location: true,
          package: true,
          client: { include: { user: true } },
          bookingRequest: {
            include: {
              sourceInquiry: { select: { message: true } }
            }
          },
          musicians: {
            include: {
              musician: { include: { user: true } }
            }
          }
        }
      }),
      db.bandEvent.findMany({
        orderBy: { eventDate: "asc" }
      })
    ])

    const mappedEvents: AgendaEvent[] = events.map((e) => {
      const dateKey = formatMexicoDateKey(e.date)

      const title =
        stripBookingAndEventIds(
          e.customName ||
            e.client?.user?.name ||
            e.bookingRequest?.clientName ||
            e.location?.name
        ) || "Evento Vendetta"

      const start = e.performanceStart || e.startTime || "21:00"
      const end = e.performanceEnd || "23:00"

      const confirmedCount = e.musicians?.filter((m) => m.status === "confirmed").length || 0
      const resolvedLoc = e.bookingRequest
        ? resolveVenueLocationFields({
            venueName: e.location?.name,
            address: e.bookingRequest.address || e.location?.address,
            calle: e.bookingRequest.calle,
            numero: e.bookingRequest.numero,
            colonia: e.bookingRequest.colonia,
            municipio: e.bookingRequest.municipio,
            city: e.location?.city || e.bookingRequest.city || e.client?.city,
            state: e.location?.state || e.bookingRequest.state,
            zipCode: e.bookingRequest.zipCode,
            clientName: title,
            inquiryMessage: e.bookingRequest.sourceInquiry?.message,
          })
        : null

      const cleanLocName =
        stripBookingAndEventIds(
          resolvedLoc?.locationName ||
            e.location?.name ||
            e.bookingRequest?.address ||
            (e.isPublic ? "Evento Público" : "Lugar Privado")
        ) || "Lugar por confirmar"
      const cleanLocAddress = stripBookingAndEventIds(
        resolvedLoc?.locationAddress || e.location?.address || e.bookingRequest?.address
      )

      const rawEventStatus = (e.status || "").toLowerCase().trim()
      const normalizedAgendaStatus =
        rawEventStatus === "scheduled" || rawEventStatus === "confirmado" || rawEventStatus === "confirmed"
          ? "agendado"
          : (e.status || "agendado")

      return {
        id: e.id,
        date: dateKey,
        dateTimeISO: e.date.toISOString(),
        title,
        status: normalizedAgendaStatus,
        startTime: start,
        endTime: end,
        arrivalTime: e.arrivalTime,
        setupTime: e.setupTime,
        locationName: cleanLocName,
        locationAddress: cleanLocAddress || null,
        city: e.location?.city || e.bookingRequest?.city || e.client?.city || null,
        mapsLink:
          toShortGoogleMapsUrl(
            e.mapsLink || e.location?.mapsLink || e.bookingRequest?.mapsLink,
            [cleanLocAddress, e.location?.city || e.bookingRequest?.city || e.client?.city]
              .filter(Boolean)
              .join(", ")
          ) || null,
        ceremonyType: e.ceremonyType || e.bookingRequest?.venueType || "Show",
        packageName: e.package?.name || e.bookingRequest?.packageName || "Show Vendetta",
        dressCode: e.dressCode || e.bookingRequest?.dressCode || null,
        musicianNotes: (() => {
          const cleanNotes = stripBookingAndEventIds(sanitizeMusicianNotes(e.musicianNotes))
          return !cleanNotes || cleanNotes === "Ninguna" ? null : cleanNotes
        })(),
        isPublic: !!e.isPublic,
        musiciansCount: e.musicians?.length || 0,
        confirmedMusiciansCount: confirmedCount,
        source: "event"
      }
    })

    // Also include legacy BandEvents if they don't already match an event ID
    const eventIds = new Set(events.map((e) => e.id))
    const mappedBandEvents: AgendaEvent[] = bandEvents
      .filter((be) => !eventIds.has(be.id))
      .map((be) => {
        const dateKey = formatMexicoDateKey(be.eventDate)

        return {
          id: be.id,
          date: dateKey,
          dateTimeISO: be.eventDate.toISOString(),
          title: stripBookingAndEventIds(be.clientName) || "Show Vendetta",
          status: be.status || "completado",
          startTime: "21:00",
          endTime: "23:00",
          arrivalTime: null,
          setupTime: null,
          locationName: stripBookingAndEventIds(be.location) || null,
          locationAddress: null,
          city: null,
          mapsLink: null,
          ceremonyType: be.eventType || "Show",
          packageName: "Show Vendetta",
          dressCode: null,
          musicianNotes: stripBookingAndEventIds(be.notes) || null,
          isPublic: false,
          musiciansCount: 0,
          confirmedMusiciansCount: 0,
          source: "bandEvent"
        }
      })

    // Combine and sort by date ascending
    const all = [...mappedEvents, ...mappedBandEvents].sort((a, b) => {
      return new Date(a.dateTimeISO).getTime() - new Date(b.dateTimeISO).getTime()
    })

    return JSON.parse(JSON.stringify(all))
  } catch (error) {
    console.error("Error in getAgendaEventsAction:", error)
    return []
  }
}
