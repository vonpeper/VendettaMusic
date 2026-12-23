/**
 * Selección y sanitización estricta de datos públicos para /status/[id] y /propuesta/[id].
 * Garantiza que ningún secreto (tokens OAuth de Google, llaves API, firmas/notas internas
 * o tabuladores de nómina) llegue al payload RSC serializado en HTML público.
 */

export const PUBLIC_GLOBAL_CONFIG_SELECT = {
  id: true,
  bankName: true,
  bankAccount: true,
  bankClabe: true,
  bankBeneficiary: true,
  contractLegalText: true,
  contractBarLegalText: true,
  payMercadoPagoActive: true,
  payTransferenciaActive: true,
  payPersonalActive: true,
  payStripeActive: true,
  whatsappUrl: true,
  instagramUrl: true,
  facebookUrl: true,
  tiktokUrl: true,
} as const

export interface PublicGlobalConfig {
  id: string
  bankName: string | null
  bankAccount: string | null
  bankClabe: string | null
  bankBeneficiary: string | null
  contractLegalText: string | null
  contractBarLegalText: string | null
  payMercadoPagoActive: boolean
  payTransferenciaActive: boolean
  payPersonalActive: boolean
  payStripeActive: boolean
  whatsappUrl: string | null
  instagramUrl: string | null
  facebookUrl: string | null
  tiktokUrl: string | null
}

export function sanitizeBookingForPublicView(booking: any) {
  if (!booking) return null

  return {
    id: booking.id,
    shortId: booking.shortId ?? null,
    packageId: booking.packageId ?? null,
    packageName: booking.packageName ?? null,
    guestCount: booking.guestCount ?? 0,
    venueType: booking.venueType ?? null,
    ceremonyType: booking.ceremonyType ?? null,
    calle: booking.calle ?? null,
    numero: booking.numero ?? null,
    colonia: booking.colonia ?? null,
    zipCode: booking.zipCode ?? null,
    municipio: booking.municipio ?? null,
    address: booking.address ?? null,
    city: booking.city ?? null,
    state: booking.state ?? null,
    isOutsideZone: Boolean(booking.isOutsideZone),
    mapsLink: booking.mapsLink ?? null,
    requestedDate: booking.requestedDate ?? null,
    startTime: booking.startTime ?? null,
    endTime: booking.endTime ?? null,
    setupTime: booking.setupTime ?? null,
    arrivalTime: booking.arrivalTime ?? null,
    bandHours: booking.bandHours ?? null,
    djHours: booking.djHours ?? 0,
    isDjWithTvs: Boolean(booking.isDjWithTvs),
    hasTemplete: Boolean(booking.hasTemplete),
    hasPista: Boolean(booking.hasPista),
    hasRobot: Boolean(booking.hasRobot),
    hasPantalla: Boolean(booking.hasPantalla),
    baseAmount: Number(booking.baseAmount || 0),
    viaticosAmount: Number(booking.viaticosAmount || 0),
    discountAmount: Number(booking.discountAmount || 0),
    depositAmount: Number(booking.depositAmount || 0),
    originalPrice: Number(booking.originalPrice || 0),
    invoice: Boolean(booking.invoice),
    paymentMethod: booking.paymentMethod ?? null,
    paymentStatus: booking.paymentStatus ?? "pending",
    paymentRef: booking.paymentRef ?? null,
    clientName: booking.clientName ?? "",
    customName: booking.customName ?? null,
    status: booking.status ?? "pendiente",
    isPublic: Boolean(booking.isPublic),
    clientProvidesAudio: Boolean(booking.clientProvidesAudio || booking.event?.clientProvidesAudio),
    clientProvidesContract: Boolean(booking.clientProvidesContract || booking.event?.clientProvidesContract),
    repertoireAcceptedAt: booking.repertoireAcceptedAt ?? null,
    preferredGenres: booking.preferredGenres ?? booking.event?.preferredGenres ?? null,
    mustPlaySongIds: booking.mustPlaySongIds ?? booking.event?.mustPlaySongIds ?? null,
    doNotPlaySongIds: booking.doNotPlaySongIds ?? booking.event?.doNotPlaySongIds ?? null,
    musicPreferencesUpdatedAt:
      booking.musicPreferencesUpdatedAt ?? booking.event?.musicPreferencesUpdatedAt ?? null,
    adminSignature: booking.adminSignature ?? null,
    clientSignature: booking.clientSignature ?? null,
    signedAt: booking.signedAt ?? null,
    createdAt: booking.createdAt ?? null,
    lineItems: Array.isArray(booking.lineItems)
      ? booking.lineItems.map((it: any) => ({
          id: it.id,
          description: it.description,
          quantity: Number(it.quantity || 1),
          unitCost: Number(it.unitCost || 0),
          lineTotal: Number(it.lineTotal || 0),
        }))
      : [],
    payments: (() => {
      const merged = [
        ...(Array.isArray(booking.payments) ? booking.payments : []),
        ...(Array.isArray(booking.event?.payments) ? booking.event.payments : []),
      ]
      const seenIds = new Set<string>()
      return merged
        .filter((p: any) => {
          if (!p?.id) return true
          if (seenIds.has(p.id)) return false
          seenIds.add(p.id)
          return true
        })
        .map((p: any) => ({
          id: p.id,
          amount: Number(p.amount || 0),
          status: p.status,
          method: p.method ?? null,
          createdAt: p.createdAt ?? null,
        }))
    })(),
    event: booking.event
      ? {
          id: booking.event.id,
          status: booking.event.status ?? null,
          amount: Number(booking.event.amount || 0),
          invoice: Boolean(booking.event.invoice),
          bandHours: booking.event.bandHours ?? null,
          venueType: booking.event.venueType ?? null,
          clientProvidesAudio: Boolean(booking.event.clientProvidesAudio),
          clientProvidesContract: Boolean(booking.event.clientProvidesContract),
          contracts: Array.isArray(booking.event.contracts)
            ? booking.event.contracts.map((c: any) => ({
                id: c.id,
                status: c.status,
                signedAt: c.signedAt ?? null,
              }))
            : [],
          musicians: Array.isArray(booking.event.musicians)
            ? booking.event.musicians.map((em: any) => ({
                id: em.id,
                status: em.status,
                musician: em.musician
                  ? {
                      instrument: em.musician.instrument ?? null,
                    }
                  : null,
              }))
            : [],
        }
      : null,
  }
}
