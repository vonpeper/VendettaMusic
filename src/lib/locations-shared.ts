export function normalizeGeoToken(value?: string | null): string {
  if (!value) return ""
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
}

export function normalizeStateToken(value?: string | null): string {
  const token = normalizeGeoToken(value)
  if (!token || token === "edomex" || token === "estado de mexico" || token === "mexico") {
    return "estado de mexico"
  }
  if (token === "cdmx" || token === "ciudad de mexico" || token === "df" || token === "distrito federal") {
    return "ciudad de mexico"
  }
  return token
}

/**
 * Valida un link de Google Maps. Si es vacío o no es una URL válida,
 * genera automáticamente un enlace de búsqueda en Google Maps basado en la dirección.
 */
export function getValidMapsLink(mapsLink?: string | null, address?: string | null): string {
  const cleanLink = mapsLink?.trim()
  if (cleanLink && (cleanLink.startsWith("http://") || cleanLink.startsWith("https://")) && !cleanLink.includes("vendetta.mx")) {
    return cleanLink
  }
  const cleanAddr = address?.trim()
  const isInvalidAddr =
    !cleanAddr ||
    cleanAddr.toLowerCase().includes("no especificada") ||
    cleanAddr.toLowerCase().includes("pendiente") ||
    cleanAddr.toLowerCase().includes("por confirmar") ||
    cleanAddr.toLowerCase().includes("por definir") ||
    cleanAddr === "null" ||
    cleanAddr === "undefined"

  if (!isInvalidAddr && cleanAddr.length > 3) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`
  }
  return ""
}

/**
 * Determina si una cadena de ubicación es genérica (solo ciudad/estado o pendiente)
 * en lugar de un recinto o dirección específica.
 */
export function isGenericLocationText(
  value?: string | null,
  city?: string | null,
  state?: string | null
): boolean {
  const norm = normalizeGeoToken(value)
  if (!norm) return true
  if (
    norm.includes("por definir") ||
    norm.includes("por confirmar") ||
    norm.includes("no especificada") ||
    norm.includes("pendiente") ||
    norm === "mexico" ||
    norm === "otro"
  ) {
    return true
  }
  const cityNorm = normalizeGeoToken(city)
  const stateNorm = normalizeGeoToken(state)
  if (cityNorm && norm === cityNorm) return true
  if (stateNorm && norm === stateNorm) return true
  if (cityNorm && stateNorm && (norm === `${cityNorm}, ${stateNorm}` || norm === `${cityNorm} ${stateNorm}`)) {
    return true
  }
  return false
}

/**
 * Extrae el recinto/lugar entre paréntesis guardado en el mensaje original de ContactInquiry,
 * por ejemplo: "Ubicación: Metepec, Estado de México (salon de eventos bambu) | ..."
 */
export function extractVenueFromInquiryMessage(message?: string | null): string {
  if (!message) return ""
  const match = message.match(/Ubicación:\s*[^|(\n]+?\(([^)\n]+)\)/i)
  return match?.[1]?.trim() || ""
}

/**
 * Resuelve de forma consistente el nombre y dirección física del recinto,
 * evitando que `municipio, estado` sobrescriba al nombre del salón/hacienda (`address`)
 * cuando no existen calle/número/colonia capturados.
 */
export function resolveVenueLocationFields(input: {
  venueName?: string | null
  address?: string | null
  calle?: string | null
  numero?: string | null
  colonia?: string | null
  municipio?: string | null
  city?: string | null
  state?: string | null
  zipCode?: string | null
  clientName?: string | null
  shortId?: string | null
  inquiryMessage?: string | null
}): { locationName: string; locationAddress: string } {
  const city = (input.city || input.municipio || "").trim()
  const state = (input.state || "").trim() || "Estado de México"
  const streetPart = [input.calle, input.numero, input.colonia].filter(Boolean).join(", ").trim()
  const inquiryVenue = extractVenueFromInquiryMessage(input.inquiryMessage)
  const rawAddress = (input.address || "").trim()

  const specificAddress = !isGenericLocationText(rawAddress, city, state)
    ? rawAddress
    : !isGenericLocationText(inquiryVenue, city, state)
      ? inquiryVenue
      : rawAddress

  let locationAddress = "Dirección no especificada"
  if (streetPart) {
    locationAddress = [streetPart, input.municipio || city, state, input.zipCode].filter(Boolean).join(", ")
  } else if (specificAddress) {
    locationAddress = specificAddress
  } else if (city || input.municipio) {
    locationAddress = [input.municipio || city, state].filter(Boolean).join(", ")
  }

  const cleanVenueName = (input.venueName || "").trim()
  const isSyntheticShowName = /^show\s*-\s*/i.test(cleanVenueName)
  const validExplicitName =
    cleanVenueName &&
    !isSyntheticShowName &&
    !isGenericLocationText(cleanVenueName, city, state) &&
    cleanVenueName !== "Lugar por confirmar" &&
    cleanVenueName !== "Lugar aún no definido"

  const isUrlAddress = /^https?:\/\//i.test(specificAddress)
  const locationName = validExplicitName
    ? cleanVenueName
    : specificAddress && !isUrlAddress && !isGenericLocationText(specificAddress, city, state)
      ? specificAddress
      : input.clientName
        ? `Show - ${input.clientName.trim()} (${input.shortId || "Web"})`
        : "Evento Vendetta"

  return { locationName, locationAddress }
}

/**
 * Elimina cualquier URL (Google Maps, enlaces cortos, etc.) de textos descriptivos
 * para evitar que WhatsApp genere vista previa de otro dominio antes del enlace oficial de Vendetta.
 */
export function stripUrlsFromText(value?: string | null): string {
  if (!value) return ""
  return value
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/\s*[,·|]+\s*[,·|]+\s*/g, ", ")
    .replace(/^[\s,·|()-]+|[\s,·|()-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/**
 * Construye una descripción limpia de ubicación para mensajes de WhatsApp (cliente y banda),
 * garantizando que jamás se filtren enlaces de Google Maps dentro de `*{{location}}*` o `📍 *Lugar:*`.
 */
export function formatCleanWhatsappLocation(input: {
  venueName?: string | null
  address?: string | null
  city?: string | null
  municipio?: string | null
  state?: string | null
  fallback?: string
}): string {
  const cleanVenue = stripUrlsFromText(input.venueName)
  const cleanAddress = stripUrlsFromText(input.address)
  const cleanCity = stripUrlsFromText(input.city || input.municipio)
  const cleanState = stripUrlsFromText(input.state)

  const parts: string[] = []
  const seen = new Set<string>()
  const pushUnique = (raw: string) => {
    if (!raw) return
    const norm = normalizeGeoToken(raw)
    if (!norm || seen.has(norm)) return
    if (
      norm.includes("por definir") ||
      norm.includes("por confirmar") ||
      norm.includes("no especificada") ||
      norm.includes("pendiente") ||
      norm === "mexico" ||
      /^show\s*-\s*/i.test(raw)
    ) {
      return
    }
    const existingSegments = parts
      .join(",")
      .split(",")
      .map((s) => normalizeGeoToken(s))
      .filter(Boolean)
    if (existingSegments.includes(norm)) return
    seen.add(norm)
    parts.push(raw)
  }

  pushUnique(cleanVenue)
  pushUnique(cleanAddress)
  pushUnique(cleanCity)
  pushUnique(cleanState)

  return parts.join(", ") || input.fallback || "tu locación"
}
