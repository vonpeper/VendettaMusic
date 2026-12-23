import { addMinutesToTime, normalizeTimeTo24h } from "../inquiry-parser"
import { stripBookingAndEventIds, toShortGoogleMapsUrl, resolveVenueLocationFields } from "../locations-shared"
import { formatWhatsappMapsSection } from "../short-links"
import { formatMusicPreferencesSummary, parseStoredMusicPreferences } from "../repertoire"

export const EVENT_TYPE_PRESETS = [
  "Boda",
  "XV Años",
  "Cumpleaños",
  "Empresarial",
  "Fiesta Privada",
  "Corporativo",
  "Festival",
  "Bar / Venue",
] as const

export const CEREMONY_LABELS_MAP: Record<string, string> = {
  boda: "💒 Boda",
  xv_anos: "👸 XV Años",
  cumpleanos: "🎂 Cumpleaños",
  empresarial: "🏢 Empresarial",
  corporativo: "🏢 Evento Corp",
  fiesta_privada: "🎉 Fiesta Privada",
  festival: "🎪 Festival",
  happening: "🎵 Happening",
  privado: "🏠 Privado",
  bar: "🍺 Bar / Venue",
  otro: "📋 Otro",
}

export const DRESS_CODE_LABELS_MAP: Record<string, string> = {
  formal_negro: "🎩 Formal Negro",
  semi_formal: "👔 Semi-formal",
  tematica_80s: "🕺 Temática 80s",
  formal: "🎩 Formal",
  formal_casual: "👔 Formal Casual",
  rock: "🎸 Rock / Casual",
  nocturno: "🌙 Concierto Nocturno",
}

export const MUSICIAN_GIG_DEFAULT_TEMPLATE = `¡Hola {{musicianName}}! 🎸 Te convocamos al próximo show de Vendetta Live Music:

📅 *Fecha:* {{date}}
🎉 *Evento:* {{ceremony}} — {{clientName}}
📍 *Lugar:* {{location}}
⏰ *Cita y Montaje:* {{arrivalTime}} hrs
🎛️ *Soundcheck:* {{setupTime}} hrs
🎤 *Show en Vivo:* {{performanceStart}} - {{performanceEnd}} hrs
👔 *Vestimenta:* {{dressCode}}{{audioSection}}{{musicPreferencesSection}}

📝 *Notas:* {{notes}}

👉 *Confirma tu asistencia aquí:*
{{confirmLink}}{{mapsSection}}`

/**
 * Formatea una fecha de evento con día de semana en español y zona America/Mexico_City
 * (ej. "Jueves 17 de diciembre").
 */
export function formatEventWeekdayDateMX(dateInput?: Date | string | null): string {
  if (!dateInput) return "Por confirmar"
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (isNaN(d.getTime())) return "Por confirmar"

  const raw = new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Mexico_City",
  })
    .format(d)
    .replace(",", "")
    .trim()

  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Por confirmar"
}

/**
 * Deriva automáticamente hora de Cita y Montaje (-60 min) y Soundcheck (-30 min)
 * respecto a `startTime` cuando no existen horarios capturados manualmente.
 */
export function deriveOperationalScheduleTimes(input: {
  startTime?: string | null
  arrivalTime?: string | null
  setupTime?: string | null
}): { arrivalTime: string; setupTime: string } {
  const rawArrival = (input.arrivalTime || "").trim()
  const rawSetup = (input.setupTime || "").trim()
  const cleanStart = normalizeTimeTo24h(input.startTime || "")

  const arrivalTime =
    rawArrival && rawArrival.toLowerCase() !== "por definir"
      ? rawArrival
      : cleanStart
        ? addMinutesToTime(cleanStart, -60)
        : ""

  const setupTime =
    rawSetup && rawSetup.toLowerCase() !== "por definir"
      ? rawSetup
      : cleanStart
        ? addMinutesToTime(cleanStart, -30)
        : ""

  return { arrivalTime, setupTime }
}

/**
 * Filtra notas internas automáticas del CRM ("🚨 Nueva solicitud de cotización...")
 * para no exponer texto administrativo de cotización a los músicos.
 */
export function sanitizeMusicianNotes(...candidates: Array<string | null | undefined>): string {
  for (const raw of candidates) {
    const trimmed = (raw || "").trim()
    if (!trimmed) continue
    if (
      trimmed.startsWith("🚨 Nueva solicitud de cotización") ||
      trimmed.includes("Pendiente de aprobación técnica y definición de precio")
    ) {
      // Si el texto interno trae "Notas: ..." al final, rescatar solo esa parte sin IDs
      const extraMatch = trimmed.match(/Notas:\s*([^\n]+)$/i)
      if (extraMatch?.[1]?.trim()) {
        const cleaned = stripBookingAndEventIds(extraMatch[1].trim())
        if (cleaned) return cleaned
      }
      continue
    }
    const cleaned = stripBookingAndEventIds(trimmed)
    return cleaned || "Ninguna"
  }
  return "Ninguna"
}

export function formatDressCodeLabel(raw?: string | null): string {
  const clean = (raw || "").trim()
  if (!clean) return "Por confirmar"
  const normalizedKey = clean
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-\s]+/g, "_")
  return DRESS_CODE_LABELS_MAP[clean] || DRESS_CODE_LABELS_MAP[normalizedKey] || clean
}

export function formatCeremonyLabel(raw?: string | null): string {
  const clean = (raw || "").trim()
  if (!clean) return "Por confirmar"
  const key = clean.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_")
  return CEREMONY_LABELS_MAP[key] || CEREMONY_LABELS_MAP[clean.toLowerCase()] || clean
}

export interface ResolveMusicianGigInput {
  musicianName?: string | null
  confirmLink?: string | null
  baseUrl?: string | null
  formattedDate?: string | null
  gigDetails?: Record<string, any> | null
  event?: {
    id?: string | null
    customName?: string | null
    ceremonyType?: string | null
    venueType?: string | null
    performanceStart?: string | null
    startTime?: string | null
    performanceEnd?: string | null
    arrivalTime?: string | null
    setupTime?: string | null
    dressCode?: string | null
    musicianNotes?: string | null
    mapsLink?: string | null
    clientProvidesAudio?: boolean | null
    preferredGenres?: string | null
    mustPlaySongIds?: string | null
    doNotPlaySongIds?: string | null
    location?: {
      name?: string | null
      address?: string | null
      city?: string | null
      state?: string | null
      mapsLink?: string | null
    } | null
    client?: {
      user?: { name?: string | null } | null
      city?: string | null
    } | null
  } | null
  booking?: {
    shortId?: string | null
    clientName?: string | null
    venueType?: string | null
    ceremonyType?: string | null
    startTime?: string | null
    endTime?: string | null
    arrivalTime?: string | null
    setupTime?: string | null
    dressCode?: string | null
    musicianNotes?: string | null
    clientProvidesAudio?: boolean | null
    preferredGenres?: string | null
    mustPlaySongIds?: string | null
    doNotPlaySongIds?: string | null
    address?: string | null
    calle?: string | null
    numero?: string | null
    colonia?: string | null
    municipio?: string | null
    city?: string | null
    state?: string | null
    zipCode?: string | null
    mapsLink?: string | null
    sourceInquiry?: { message?: string | null } | null
  } | null
  songsById?: Map<string, { title: string; artist: string }>
}

/**
 * Construye el payload completo para las plantillas de WhatsApp enviadas a músicos
 * (convocatoria inicial, recordatorio 3 días y recordatorio del día del show),
 * resolviendo recinto, dirección, enlace Maps, horarios de llegada/montaje, vestimenta y notas limpias.
 */
export function resolveMusicianGigTemplateData(input: ResolveMusicianGigInput): Record<string, string> {
  const { event, booking, gigDetails } = input
  const clientName =
    event?.client?.user?.name ||
    booking?.clientName ||
    gigDetails?.clientName ||
    "Sin Nombre"

  const eventName =
    stripBookingAndEventIds(
      event?.customName ||
        gigDetails?.eventName ||
        (clientName !== "Sin Nombre" ? `Evento ${clientName}` : "Evento Vendetta")
    ) || "Evento Vendetta"

  const performanceStart =
    gigDetails?.performanceStart ||
    event?.performanceStart ||
    event?.startTime ||
    booking?.startTime ||
    ""

  const performanceEnd =
    gigDetails?.performanceEnd ||
    event?.performanceEnd ||
    booking?.endTime ||
    ""

  const { arrivalTime, setupTime } = deriveOperationalScheduleTimes({
    startTime: performanceStart,
    arrivalTime: gigDetails?.arrivalTime || event?.arrivalTime || booking?.arrivalTime,
    setupTime: gigDetails?.setupTime || event?.setupTime || booking?.setupTime,
  })

  const city =
    event?.location?.city ||
    booking?.city ||
    booking?.municipio ||
    event?.client?.city ||
    ""
  const state = event?.location?.state || booking?.state || "Estado de México"

  const resolvedLoc = resolveVenueLocationFields({
    venueName:
      gigDetails?.locationName ||
      event?.location?.name,
    address:
      gigDetails?.address ||
      gigDetails?.locationAddress ||
      booking?.address ||
      event?.location?.address,
    calle: booking?.calle,
    numero: booking?.numero,
    colonia: booking?.colonia,
    municipio: booking?.municipio,
    city,
    state,
    zipCode: booking?.zipCode,
    clientName,
    shortId: booking?.shortId,
    inquiryMessage: booking?.sourceInquiry?.message,
  })

  const rawMaps =
    gigDetails?.mapsLink ||
    event?.location?.mapsLink ||
    event?.mapsLink ||
    booking?.mapsLink ||
    null
  const fallbackMapAddress =
    resolvedLoc.locationAddress !== "Dirección no especificada"
      ? `${resolvedLoc.locationAddress}${city && !resolvedLoc.locationAddress.toLowerCase().includes(city.toLowerCase()) ? `, ${city}` : ""}`
      : ""
  const shortGoogleMapsUrl = toShortGoogleMapsUrl(rawMaps, fallbackMapAddress)

  const ceremony = formatCeremonyLabel(
    gigDetails?.ceremonyType ||
      gigDetails?.venueType ||
      event?.ceremonyType ||
      event?.venueType ||
      booking?.ceremonyType ||
      booking?.venueType
  )

  const dressCode = formatDressCodeLabel(
    gigDetails?.dressCode ||
      event?.dressCode ||
      booking?.dressCode
  )

  const notes = sanitizeMusicianNotes(
    gigDetails?.musicianNotes,
    gigDetails?.notes,
    event?.musicianNotes,
    booking?.musicianNotes
  )

  const shortMapsLink = shortGoogleMapsUrl
  const mapsSection = formatWhatsappMapsSection(shortMapsLink)

  const clientProvidesAudio = Boolean(
    gigDetails?.clientProvidesAudio ??
      event?.clientProvidesAudio ??
      booking?.clientProvidesAudio
  )
  const audioMode = clientProvidesAudio ? "client" : "vendetta"
  const audioLabel = clientProvidesAudio
    ? "⚠️ PROVISTO POR EL CLIENTE (Llevar solo backline e instrumentos; PA/monitoreo/ingeniero externos)"
    : "Equipo de Audio Vendetta incluido"
  const audioSection = clientProvidesAudio
    ? `\n🔊 *Audio:* ⚠️ PROVISTO POR EL CLIENTE (Solo backline e instrumentos propios)`
    : `\n🔊 *Audio:* Equipo Vendetta incluido`

  const prefsParsed = parseStoredMusicPreferences({
    preferredGenres: event?.preferredGenres ?? booking?.preferredGenres,
    mustPlaySongIds: event?.mustPlaySongIds ?? booking?.mustPlaySongIds,
    doNotPlaySongIds: event?.doNotPlaySongIds ?? booking?.doNotPlaySongIds,
  })
  const prefsSummary = formatMusicPreferencesSummary(
    prefsParsed,
    input.songsById || new Map()
  )

  const cleanLocationLabel = stripBookingAndEventIds(resolvedLoc.locationName) || "Lugar por confirmar"
  const cleanLocationAddress = stripBookingAndEventIds(resolvedLoc.locationAddress) || "Dirección no especificada"

  return {
    eventName,
    date: input.formattedDate || "Por confirmar",
    ceremony: ceremony || "Por confirmar",
    location: cleanLocationLabel,
    address: cleanLocationAddress,
    mapsLink: shortGoogleMapsUrl || "Por confirmar",
    shortMapsLink,
    mapsSection,
    audioMode,
    audioLabel,
    audioSection,
    preferredGenresLabel: prefsSummary.genresLabel,
    mustPlaySummary: prefsSummary.mustPlayLabels.join(" | "),
    doNotPlaySummary: prefsSummary.doNotPlayLabels.join(" | "),
    musicPreferencesSection: prefsSummary.whatsappBlock,
    setupTime: setupTime || "Por confirmar",
    arrivalTime: arrivalTime || "Por confirmar",
    performanceStart: performanceStart || "Por confirmar",
    performanceEnd: performanceEnd || "Por confirmar",
    dressCode: dressCode || "Por confirmar",
    notes,
    clientName,
    fullName: clientName,
    time: performanceStart || setupTime || "Por confirmar",
    confirmLink: input.confirmLink || "",
    musicianName: input.musicianName || "Músico",
  }
}
