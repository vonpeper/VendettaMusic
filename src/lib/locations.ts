import { db } from "./db"
import { Prisma, PrismaClient } from "@prisma/client"

function normalizeGeoToken(value?: string | null): string {
  if (!value) return ""
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
}

function normalizeStateToken(value?: string | null): string {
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

  // Buscar candidatos por ciudad/estado o nombre y filtrar con clave normalizada (nombre + municipio + estado)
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
    // Exigir coincidencia exacta de ciudad/municipio (si viene vacío, solo coincide si el registro tampoco tiene ciudad)
    if (locCityKey !== targetCityKey) return false
    // Exigir coincidencia de estado normalizado
    if (locStateKey !== targetStateKey) return false
    return true
  })

  if (existing) {
    const updates: Record<string, string> = {}
    if (validMapsLink && (!existing.mapsLink || existing.mapsLink.includes("vendetta.mx"))) {
      updates.mapsLink = validMapsLink
    }
    if (cleanAddress && cleanAddress !== "No especificada" && (!existing.address || existing.address === "No especificada")) {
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
