import type { Metadata } from "next"
import { db } from "@/lib/db"
import { formatEventWeekdayDateMX } from "@/lib/notifications/musician-gig-payload"
import { parseShortConfirmCode } from "@/lib/short-links"

export async function loadConfirmationContext(musicianId: string, eventId: string) {
  const [musician, event, existingAssignment, activeSongs] = await Promise.all([
    db.musicianProfile.findUnique({
      where: { id: musicianId },
      include: { user: true },
    }),
    db.event.findUnique({
      where: { id: eventId },
      include: {
        location: true,
        client: { include: { user: true } },
        bookingRequest: {
          include: { sourceInquiry: { select: { message: true } } },
        },
      },
    }),
    db.eventMusician.findFirst({
      where: { eventId, musicianId },
    }),
    db.song.findMany({
      where: { status: "active" },
      select: { id: true, title: true, artist: true },
    }),
  ])

  const songsById = new Map(activeSongs.map((s) => [s.id, { title: s.title, artist: s.artist }]))
  return { musician, event, existingAssignment, songsById }
}

export async function resolveConfirmationIdsFromShortCode(
  code: string
): Promise<{ musicianId: string; eventId: string } | null> {
  const parsed = parseShortConfirmCode(code)
  if (!parsed) return null

  const [musician, event] = await Promise.all([
    db.musicianProfile.findFirst({
      where: { id: { startsWith: parsed.musicianPrefix } },
      select: { id: true },
    }),
    db.event.findFirst({
      where: { id: { startsWith: parsed.eventPrefix } },
      select: { id: true },
    }),
  ])

  if (!musician || !event) return null
  return { musicianId: musician.id, eventId: event.id }
}

export async function buildMusicianNotificationMetadata(params: {
  musicianId: string
  eventId: string
  canonicalUrl: string
}): Promise<Metadata> {
  const { musicianId, eventId, canonicalUrl } = params

  const [musician, event] = await Promise.all([
    db.musicianProfile.findUnique({
      where: { id: musicianId },
      include: { user: true },
    }),
    db.event.findUnique({
      where: { id: eventId },
      include: { location: true },
    }),
  ])

  const musicianName = musician?.user?.name || "Músico"
  const eventName = event?.customName || "Show Vendetta"
  const eventDate = formatEventWeekdayDateMX(event?.date)
  const venueLabel = event?.location?.name || "Sede por confirmar"
  const ogImageUrl = `https://vendetta.mx/confirmar/${musicianId}/${eventId}/opengraph-image?v=2`

  return {
    title: `Notificación: ${musicianName} - ${eventName} | Vendetta Music`,
    description: `📅 ${eventDate} · 📍 ${venueLabel} · Confirma tu asistencia y abre el mapa.`,
    openGraph: {
      title: `🎸 Notificación: ${eventName}`,
      description: `Hola ${musicianName} — 📅 ${eventDate} · 📍 ${venueLabel}. Toca para confirmar tu asistencia.`,
      url: canonicalUrl,
      siteName: "Vendetta Live Music",
      images: [
        {
          url: ogImageUrl,
          secureUrl: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `Notificación - ${musicianName} | Vendetta Live Music`,
          type: "image/png",
        },
      ],
      locale: "es_MX",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `🎸 Notificación: ${eventName}`,
      description: `📅 ${eventDate} · 📍 ${venueLabel} · Confirma tu asistencia`,
      images: [ogImageUrl],
    },
  }
}
