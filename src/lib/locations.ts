import { db } from "./db"
import { Prisma, PrismaClient } from "@prisma/client"
import {
  getValidMapsLink,
  isGenericLocationText,
  extractVenueFromInquiryMessage,
  normalizeGeoToken,
  normalizeStateToken,
  resolveVenueLocationFields,
  sanitizeMapsUrlInput,
  stripBookingAndEventIds,
  toShortGoogleMapsUrl,
} from "./locations-shared"

export {
  getValidMapsLink,
  isGenericLocationText,
  extractVenueFromInquiryMessage,
  resolveVenueLocationFields,
  sanitizeMapsUrlInput,
  stripBookingAndEventIds,
  toShortGoogleMapsUrl,
}

/**
 * Busca un lugar real exigiendo coincidencia estricta de nombre + municipio/ciudad + estado
 * para impedir que un recinto de otra ciudad (ej. CDMX) se asigne a Metepec/Toluca.
 */
export async function findOrCreateLocation(
  data: {
    name: string
    address?: string | null
    city?: string | null
    state?: string | null
    colonia?: string | null
    municipio?: string | null
    mapsLink?: string | null
  },
  prismaClient: PrismaClient | Prisma.TransactionClient = db
): Promise<string> {
  const cleanName = data.name?.trim() || "Ubicación Particular"
  const cleanAddress = data.address?.trim() || "No especificada"
  const cleanCity = data.city?.trim() || data.municipio?.trim() || null
  const cleanState = data.state?.trim() || "Estado de México"
  const validMapsLink = getValidMapsLink(data.mapsLink, cleanAddress)

  const targetNameKey = normalizeGeoToken(cleanName)
  const targetCityKey = normalizeGeoToken(cleanCity)
  const targetStateKey = normalizeStateToken(cleanState)

  const candidates = await prismaClient.location.findMany({
    where: {
      name: { equals: cleanName },
    },
    orderBy: { createdAt: "desc" },
  })

  const existing = candidates.find((loc) => {
    const locNameKey = normalizeGeoToken(loc.name)
    const locCityKey = normalizeGeoToken(loc.city)
    const locStateKey = normalizeStateToken(loc.state)
    if (locNameKey !== targetNameKey) return false
    if (locCityKey !== targetCityKey) return false
    if (locStateKey !== targetStateKey) return false
    return true
  })

  if (existing) {
    const updates: Record<string, string> = {}
    if (validMapsLink && (!existing.mapsLink || existing.mapsLink.includes("vendetta.mx"))) {
      updates.mapsLink = validMapsLink
    }
    if (
      cleanAddress &&
      !isGenericLocationText(cleanAddress, cleanCity, cleanState) &&
      isGenericLocationText(existing.address, existing.city, existing.state)
    ) {
      updates.address = cleanAddress
    }
    if (Object.keys(updates).length > 0) {
      await prismaClient.location
        .update({
          where: { id: existing.id },
          data: updates,
        })
        .catch(() => null)
    }
    return existing.id
  }

  const newLocation = await prismaClient.location.create({
    data: {
      name: cleanName,
      address: cleanAddress,
      city: cleanCity,
      state: cleanState,
      mapsLink: validMapsLink,
      active: true,
    },
  })

  return newLocation.id
}
