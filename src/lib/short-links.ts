/**
 * Helpers puros para generar y parsear enlaces cortos de Vendetta
 * (`/c/<m8>-<e8>` para confirmación de músicos y `/mapa/<token>` para Google Maps),
 * evitando URLs largas en WhatsApp sin requerir migraciones de base de datos.
 */

export function compactUuidPrefix(id?: string | null, length = 8): string {
  if (!id) return ""
  return id.replace(/[^a-zA-Z0-9]/g, "").slice(0, length).toLowerCase()
}

export function buildShortConfirmCode(musicianId: string, eventId: string): string {
  const m = compactUuidPrefix(musicianId, 8)
  const e = compactUuidPrefix(eventId, 8)
  if (!m || !e) return ""
  return `${m}-${e}`
}

export function buildShortConfirmLink(
  baseUrl: string,
  musicianId?: string | null,
  eventId?: string | null
): string {
  const cleanBase = (baseUrl || "https://vendetta.mx").replace(/\/$/, "")
  if (!musicianId || !eventId) return `${cleanBase}/agenda`
  const code = buildShortConfirmCode(musicianId, eventId)
  if (!code) return `${cleanBase}/confirmar/${musicianId}/${eventId}`
  return `${cleanBase}/c/${code}`
}

export function parseShortConfirmCode(
  code?: string | null
): { musicianPrefix: string; eventPrefix: string } | null {
  const clean = decodeURIComponent(code || "").trim().toLowerCase()
  const parts = clean.split("-").filter(Boolean)
  if (parts.length !== 2) return null
  const [musicianPrefix, eventPrefix] = parts
  if (!/^[a-z0-9]{6,32}$/.test(musicianPrefix)) return null
  if (!/^[a-z0-9]{6,32}$/.test(eventPrefix)) return null
  return { musicianPrefix, eventPrefix }
}

export function buildShortMapsLink(
  baseUrl: string,
  opts: { shortId?: string | null; eventId?: string | null }
): string {
  const cleanBase = (baseUrl || "https://vendetta.mx").replace(/\/$/, "")
  const shortId = (opts.shortId || "").trim().toUpperCase()
  if (shortId && /^[A-Z0-9-]+$/.test(shortId)) {
    return `${cleanBase}/mapa/${shortId}`
  }
  const eventPrefix = compactUuidPrefix(opts.eventId, 8)
  if (eventPrefix) {
    return `${cleanBase}/mapa/${eventPrefix}`
  }
  return ""
}

export function formatWhatsappMapsSection(shortMapsLink?: string | null): string {
  const clean = (shortMapsLink || "").trim()
  if (!clean || !clean.startsWith("http")) return ""
  return `\n\n📍 *Mapa:* ${clean}`
}
