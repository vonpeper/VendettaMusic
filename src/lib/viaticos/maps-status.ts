export type MapsTrafficStatus = "missing" | "unverified" | "verified"

export interface MapsStatusResult {
  status: MapsTrafficStatus
  label: string
  detail: string
  badgeText: string
  coords: { lat: number; lng: number } | null
  distanceKm: number | null
  zone: "local" | "foraneo" | null
}

export const BASE_ORIGIN_LAT = 19.2554
export const BASE_ORIGIN_LNG = -99.6053
export const LOCAL_RADIUS_KM = 25

export function extractCoordinatesFromUrl(url: string): { lat: number; lng: number } | null {
  if (!url || typeof url !== "string") return null

  const isValid = (lat: number, lng: number) =>
    !isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180

  // Pattern 1: !3dlat!4dlng (pin exacto de Google Maps)
  const dataMatch = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
  if (dataMatch) {
    const lat = parseFloat(dataMatch[1])
    const lng = parseFloat(dataMatch[2])
    if (isValid(lat, lng)) return { lat, lng }
  }

  // Pattern 2: /@lat,lng
  const atMatch = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (atMatch) {
    const lat = parseFloat(atMatch[1])
    const lng = parseFloat(atMatch[2])
    if (isValid(lat, lng)) return { lat, lng }
  }

  // Pattern 3: q=lat,lng o ll=lat,lng o destination=lat,lng
  const qMatch = url.match(/[?&](?:q|ll|destination|query|center)=(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (qMatch) {
    const lat = parseFloat(qMatch[1])
    const lng = parseFloat(qMatch[2])
    if (isValid(lat, lng)) return { lat, lng }
  }

  // Pattern 4: /maps/search/lat,lng, /maps/dir//lat,lng o /maps/place/lat,lng
  const pathMatch = url.match(/\/maps\/(?:search|dir|place)\/+(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (pathMatch) {
    const lat = parseFloat(pathMatch[1])
    const lng = parseFloat(pathMatch[2])
    if (isValid(lat, lng)) return { lat, lng }
  }

  return null
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

export function isValidGoogleMapsUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false
  const trimmed = rawUrl.trim()
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return false
  if (trimmed.toLowerCase().includes("vendetta.mx")) return false

  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.toLowerCase()
    const path = parsed.pathname.toLowerCase()

    if (host === "maps.app.goo.gl" || host === "goo.gl" || host === "g.co") {
      return host === "maps.app.goo.gl" || path.startsWith("/maps")
    }
    if (host.startsWith("maps.google.")) {
      return true
    }
    if ((host === "google.com" || host === "www.google.com" || host === "google.com.mx" || host === "www.google.com.mx") && path.includes("/maps")) {
      if (path.includes("http:") || path.includes("https:")) {
        return false
      }
      return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * Helper puro de semáforo de Google Maps para UI y servidor.
 * - 'missing'    (Rojo):   sin URL válida de Google Maps ni coordenadas
 * - 'unverified' (Ámbar):  URL de Google Maps presente, aún sin @lat,lng / !3d!4d resueltas
 * - 'verified'   (Verde):  coordenadas GPS válidas (con clasificación Local <=25km vs Foráneo)
 */
export function getMapsStatus(
  mapsLink?: string | null,
  lat?: number | null,
  lng?: number | null
): MapsStatusResult {
  const hasExplicitCoords =
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)

  const urlCoords = mapsLink ? extractCoordinatesFromUrl(mapsLink) : null
  const coords = hasExplicitCoords ? { lat: lat as number, lng: lng as number } : urlCoords

  if (coords) {
    const dist = Math.round(haversineKm(BASE_ORIGIN_LAT, BASE_ORIGIN_LNG, coords.lat, coords.lng) * 10) / 10
    const zone = dist <= LOCAL_RADIUS_KM ? "local" : "foraneo"
    const detail = zone === "local" ? `Local <=${LOCAL_RADIUS_KM}km` : "Foráneo"
    return {
      status: "verified",
      label: "Maps OK",
      detail,
      badgeText: `Maps OK · ${detail}`,
      coords,
      distanceKm: dist,
      zone,
    }
  }

  if (isValidGoogleMapsUrl(mapsLink)) {
    return {
      status: "unverified",
      label: "Maps sin GPS",
      detail: "Falta coordenada",
      badgeText: "Maps sin GPS",
      coords: null,
      distanceKm: null,
      zone: null,
    }
  }

  return {
    status: "missing",
    label: "Falta Maps",
    detail: "Sin enlace",
    badgeText: "Falta Maps",
    coords: null,
    distanceKm: null,
    zone: null,
  }
}

export function getPinRequestWhatsAppUrl(
  phone?: string | null,
  clientName?: string | null,
  shortId?: string | null
): string | null {
  const digits = (phone || "").replace(/\D/g, "")
  if (digits.length < 10) return null
  const cleanPhone = digits.length === 10 ? `52${digits}` : digits
  const namePart = clientName?.trim() ? ` ${clientName.trim()}` : ""
  const folioPart = shortId ? ` (${shortId})` : ""
  const text = `Hola${namePart} 👋 Para confirmar logística y calcular con exactitud la ruta de tu evento${folioPart}, ¿nos podrías compartir por favor el enlace o pin exacto de ubicación en Google Maps del salón o jardín? ¡Mil gracias!`
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
}
