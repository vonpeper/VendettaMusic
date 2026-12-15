/**
 * Utilidades de gestión de músicos para eventos.
 */

const STAFF_INSTRUMENTS = ["Proveedor"]

const NON_BAND_ROLE_KEYWORDS = [
  "ingeniero",
  "staff",
  "tecnico",
  "técnico",
  "audio",
  "proveedor",
]

/**
 * Determina si un perfil corresponde a personal técnico/staff/proveedor externo
 * (quienes se cotizan aparte en "Staff Audio" o proveedores) en lugar de un músico ejecutante.
 */
export function isStaffOrProviderRole(
  instrument?: string | null,
  role?: string | null
): boolean {
  const combined = `${instrument || ""} ${role || ""}`.toLowerCase()
  return NON_BAND_ROLE_KEYWORDS.some((kw) => combined.includes(kw))
}

export interface EventMusicianLike {
  status?: string | null
  musician?: {
    instrument?: string | null
    role?: string | null
  } | null
}

/**
 * Cuenta únicamente los músicos ejecutantes activos (excluye rechazados y personal técnico/staff/proveedores
 * para evitar cobrar al ingeniero de audio dos veces como músico y como Staff Audio).
 * Si no hay músicos asignados o ninguno califica, devuelve 4 (formato base Vendetta).
 */
export function countActiveBandMusicians(
  eventMusicians?: EventMusicianLike[] | null,
  fallbackCount: number = 4
): number {
  if (!eventMusicians || eventMusicians.length === 0) {
    return fallbackCount
  }

  const bandMusicians = eventMusicians.filter((em) => {
    const status = String(em.status || "").trim().toLowerCase()
    if (status === "rejected" || status === "rechazado") return false
    if (isStaffOrProviderRole(em.musician?.instrument, em.musician?.role)) return false
    return true
  })

  return bandMusicians.length > 0 ? bandMusicians.length : fallbackCount
}

/**
 * Asigna automáticamente todos los músicos titulares activos al evento indicado.
 * Se considera "titular" cualquier músico activo que NO sea un Proveedor externo.
 * (Staff e Ingenieros ahora se incluyen por default a petición del usuario).
 * Usa upsert para ser idempotente (seguro llamar múltiples veces).
 */
export async function assignDefaultMusicians(eventId: string, db: any): Promise<void> {
  try {
    const titulares = await db.musicianProfile.findMany({
      where: {
        status: "active",
        isTitular: true, // Solo titulares por default
        NOT: {
          instrument: { in: STAFF_INSTRUMENTS }
        }
      },
      select: { id: true, instrument: true }
    })

    if (titulares.length === 0) {
      console.warn(`⚠️ assignDefaultMusicians: No se encontraron músicos titulares activos.`)
      return
    }

    for (const m of titulares) {
      await db.eventMusician.upsert({
        where: { id: `${eventId}-${m.id}` },
        create: {
          id: `${eventId}-${m.id}`,
          eventId,
          musicianId: m.id,
          status: "pending"
        },
        update: {} // Si ya existe, no cambiar nada
      })
    }

    console.log(`✅ assignDefaultMusicians: ${titulares.length} titulares asignados al evento ${eventId}`)
  } catch (error: any) {
    console.error(`❌ assignDefaultMusicians error:`, error?.message)
  }
}
