import { formatMexicoDateKey } from "./financial-helpers"

type PrismaLike = {
  contactInquiry: {
    findFirst: (args: any) => Promise<any>
  }
  bookingRequest: {
    findMany: (args: any) => Promise<any[]>
  }
}

/**
 * Normaliza un teléfono a sus últimos 10 dígitos para comparación consistente.
 */
export function normalizePhone10(phone?: string | null): string {
  const digits = (phone || "").replace(/\D/g, "")
  return digits.length >= 10 ? digits.slice(-10) : digits
}

/**
 * Parsea el número exacto de invitados sin caer en defaults fantasma (como 200 o 100).
 * Devuelve el entero exacto (>= 1) o null si no es un número válido positivo.
 */
export function parseExactGuestCount(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null
  const num = typeof raw === "number" ? raw : Number(String(raw).trim())
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.max(1, Math.round(num))
}

/**
 * Busca un borrador reciente ("prospecto_cotizando") sin BookingRequest vinculado
 * para el mismo teléfono de 10 dígitos, evitando multiplicar borradores por recargas o reintentos.
 */
export async function findRecentDraftInquiry(
  prisma: PrismaLike,
  cleanPhone10: string,
  withinHours: number = 24,
  now: Date = new Date()
) {
  if (!cleanPhone10 || cleanPhone10.length < 10) return null
  const since = new Date(now.getTime() - withinHours * 60 * 60 * 1000)

  return prisma.contactInquiry.findFirst({
    where: {
      status: "prospecto_cotizando",
      convertedBooking: null,
      createdAt: { gte: since },
      OR: [
        { phone: cleanPhone10 },
        { phone: { endsWith: cleanPhone10 } },
      ],
    },
    orderBy: { createdAt: "desc" },
  })
}

/**
 * Busca si ya existe una solicitud BookingRequest activa (no cancelada ni expirada)
 * para el mismo teléfono (10 dígitos) y la misma fecha de evento en zona horaria México.
 */
export async function findExistingActiveBookingForPhoneAndDate(
  prisma: PrismaLike,
  cleanPhone10: string,
  targetDateStr: string
) {
  if (!cleanPhone10 || cleanPhone10.length < 10 || !targetDateStr) return null

  const normalizedTarget = targetDateStr.trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedTarget)) return null

  const candidates = await prisma.bookingRequest.findMany({
    where: {
      status: { notIn: ["cancelado", "cancelled", "EXPIRED"] },
      OR: [
        { clientPhone: cleanPhone10 },
        { clientPhone: { endsWith: cleanPhone10 } },
      ],
    },
    orderBy: { updatedAt: "desc" },
  })

  const matchingDate = candidates.filter((b) => {
    if (!b.requestedDate) return false
    return formatMexicoDateKey(new Date(b.requestedDate)) === normalizedTarget
  })

  if (matchingDate.length === 0) return null

  const priority = new Map<string, number>([
    ["agendado", 5],
    ["completado", 5],
    ["propuesta_enviada", 4],
    ["pendiente", 3],
    ["pendiente_aprobacion", 2],
    ["requiere_llamada", 1],
  ])

  matchingDate.sort(
    (a, b) => (priority.get(b.status) || 0) - (priority.get(a.status) || 0)
  )

  return matchingDate[0]
}
