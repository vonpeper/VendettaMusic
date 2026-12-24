import { revalidatePath } from "next/cache"
import { db } from "./db"
import { computeEventFinancials, calculateEventHours, type EventFinancialLineItemInput } from "./pricing"
import { normalizeClientEmail, normalizeClientPhone } from "./clients"
import { findOrCreateLocation, getValidMapsLink, isGenericLocationText, resolveVenueLocationFields, sanitizeMapsUrlInput } from "./locations"
import { deriveOperationalScheduleTimes, sanitizeMusicianNotes } from "./notifications/musician-gig-payload"
import { computeDrivingDistanceKm, extractCoordinatesFromUrl, LOCAL_COVERAGE_RADIUS_KM, resolveZoneClassification } from "./viaticos/googleMaps"
import { parseMexicoNoonDate } from "./financial-helpers"
export * from "./financial-helpers"

export interface EventFinancialInput {
  baseAmount: number
  viaticosAmount?: number
  discountAmount?: number
  additionalItemsTotal?: number
  invoice?: boolean
  depositAmount?: number // Anticipo cobrado / confirmado
}

export interface CalculatedFinancials {
  baseAmount: number
  viaticosAmount: number
  additionalItemsTotal: number
  discountAmount: number
  subtotal: number
  ivaAmount: number
  totalWithTax: number
  deposit: number
  balance: number
  invoice: boolean
}

/**
 * Motor canónico de cálculo financiero para eventos y cotizaciones.
 * Delega directamente a `computeEventFinancials` para garantizar una única fuente de verdad.
 */
export function computeCanonicalFinancials(input: EventFinancialInput): CalculatedFinancials {
  const additional = Math.max(0, Math.round((Number(input.additionalItemsTotal) || 0) * 100) / 100)
  const hasExplicitDeposit =
    input.depositAmount !== undefined &&
    input.depositAmount !== null &&
    !isNaN(Number(input.depositAmount))

  const res = computeEventFinancials({
    baseShowPrice: input.baseAmount,
    viaticosAmount: input.viaticosAmount,
    discountAmount: input.discountAmount,
    lineItems: additional > 0 ? [{ description: "Adicionales", quantity: 1, unitCost: additional, clientPrice: additional }] : [],
    applyIva: Boolean(input.invoice),
    depositOverride: hasExplicitDeposit ? Number(input.depositAmount) : 0,
  })

  return {
    baseAmount: res.showFinalPrice,
    viaticosAmount: res.viaticosAmount,
    additionalItemsTotal: res.lineItemsClientTotal,
    discountAmount: res.discountAmount,
    subtotal: res.clientSubtotal,
    ivaAmount: res.ivaAmount,
    totalWithTax: res.clientTotal,
    deposit: res.depositAmount,
    balance: res.balanceDue,
    invoice: Boolean(input.invoice),
  }
}

export interface SyncBookingLineItemInput extends EventFinancialLineItemInput {
  description: string
  quantity: number
  unitCost: number
  order?: number
}

export interface SyncBookingLifecycleInput {
  clientId?: string | null
  clientName?: string | null
  clientPhone?: string | null
  clientEmail?: string | null
  clientCity?: string | null
  clientState?: string | null
  customName?: string | null
  isPublic?: boolean
  ceremonyType?: string | null
  venueType?: string | null
  requestedDate?: Date | string | null
  startTime?: string | null
  endTime?: string | null
  bandHours?: number | null
  arrivalTime?: string | null
  setupTime?: string | null
  guestCount?: number | null
  dressCode?: string | null
  musicianNotes?: string | null
  adminNote?: string | null
  audioEngineer?: string | null
  locationId?: string | null
  venueName?: string | null
  venueAddress?: string | null
  venueCity?: string | null
  venueState?: string | null
  mapsLink?: string | null
  isOutsideZone?: boolean
  distanceKm?: number | null
  durationSec?: number | null
  tollCost?: number | null
  fuelCost?: number | null
  requiresManualQuote?: boolean
  packageId?: string | null
  packageName?: string | null
  baseShowPrice?: number
  viaticosAmount?: number
  discountAmount?: number
  applyIva?: boolean
  depositOverride?: number | null
  validateDepositMax?: boolean
  lineItems?: SyncBookingLineItemInput[]
  status?: string
  paymentStatus?: string
  paymentMethod?: string | null
  paymentRef?: string | null
  recordPaidPaymentIfMissing?: boolean
  paymentReferenceLabel?: string
  clientProvidesAudio?: boolean
  clientProvidesContract?: boolean
  repertoireAcceptedAt?: Date | null
  preferredGenres?: string | null
  mustPlaySongIds?: string | null
  doNotPlaySongIds?: string | null
  musicPreferencesUpdatedAt?: Date | null
  customMusicianPay?: number | null
  customStaffPay?: number | null
  clientSignature?: string | null
  adminSignature?: string | null
  signedAt?: Date | null
  signedIp?: string | null
  sourceInquiryStatus?: string | null
  skipCalendarSync?: boolean
  prismaClient?: typeof db
}

export interface SyncBookingLifecycleResult {
  bookingId: string
  shortId: string | null
  clientId: string
  eventId: string | null
  isNewEvent: boolean
  financials: ReturnType<typeof computeEventFinancials>
}

/**
 * Puente atómico único (`BookingRequest` <-> `ClientProfile` <-> `Event`) dentro de `db.$transaction`:
 * 1) Normaliza y hace `upsert` de `ClientProfile` (por teléfono de 10 dígitos o email).
 * 2) Actualiza `BookingRequest` con los totales exactos de `computeEventFinancials`.
 * 3) Si el estado es `agendado` / `confirmado` / `completado`, o si tiene firma digital (`isSigned`)
 *    o anticipo pagado (`paymentStatus === 'paid'`), crea o actualiza obligatoriamente el `Event`
 *    asociado con los mismos montos, horarios, paquete y ubicación, y dispara `syncEventToGoogleCalendar`.
 */
export async function syncBookingLifecycle(
  bookingId: string,
  data: SyncBookingLifecycleInput = {}
): Promise<SyncBookingLifecycleResult> {
  const prisma = data.prismaClient || db
  const trimmedId = bookingId?.trim()
  if (!trimmedId) {
    throw new Error("ID de solicitud no proporcionado.")
  }

  const txResult = await prisma.$transaction(async (tx) => {
    // 0. Localizar BookingRequest por id, shortId o eventId vinculado
    const existing = await tx.bookingRequest.findFirst({
      where: {
        OR: [
          { id: trimmedId },
          { shortId: trimmedId.toUpperCase() },
          { eventId: trimmedId },
        ],
      },
      include: {
        client: { include: { user: true } },
        sourceInquiry: { select: { message: true } },
        lineItems: { orderBy: { order: "asc" } },
        payments: true,
        event: { include: { contracts: true, location: true } },
      },
    })

    if (!existing) {
      throw new Error("Solicitud de cotización no encontrada.")
    }

    // 1. Normalizar y hacer upsert atómico de ClientProfile (teléfono de 10 dígitos o email)
    const cleanPhone = normalizeClientPhone(data.clientPhone !== undefined ? data.clientPhone : existing.clientPhone)
    const cleanEmail = normalizeClientEmail(data.clientEmail !== undefined ? data.clientEmail : existing.clientEmail)
    const cleanName = (data.clientName !== undefined ? data.clientName : existing.clientName)?.trim() || "Cliente"
    const cleanCity = (data.clientCity !== undefined ? data.clientCity : (data.venueCity ?? existing.city))?.trim() || null
    const cleanState = (data.clientState !== undefined ? data.clientState : (data.venueState ?? existing.state))?.trim() || "México"

    let matchedProfile: {
      id: string
      userId: string
      whatsapp: string | null
      city: string | null
      state: string | null
      user: { id: string; name: string | null; email: string | null }
    } | null = null

    const candidateClientId =
      data.clientId && !data.clientId.startsWith("client-new-")
        ? data.clientId
        : existing.clientId || existing.event?.clientId || null

    if (candidateClientId) {
      matchedProfile = await tx.clientProfile.findUnique({
        where: { id: candidateClientId },
        include: { user: { select: { id: true, name: true, email: true } } },
      })
    }

    if (!matchedProfile && cleanEmail) {
      const existingUser = await tx.user.findUnique({
        where: { email: cleanEmail },
        include: { clientProfile: { include: { user: { select: { id: true, name: true, email: true } } } } },
      })
      if (existingUser) {
        if (existingUser.clientProfile) {
          matchedProfile = existingUser.clientProfile
        } else {
          const createdProfile = await tx.clientProfile.create({
            data: {
              userId: existingUser.id,
              whatsapp: cleanPhone,
              city: cleanCity,
              state: cleanState,
              type: "social",
            },
            include: { user: { select: { id: true, name: true, email: true } } },
          })
          matchedProfile = createdProfile
        }
      }
    }

    if (!matchedProfile && cleanPhone) {
      matchedProfile = await tx.clientProfile.findFirst({
        where: {
          OR: [{ whatsapp: cleanPhone }, { whatsapp: { endsWith: cleanPhone } }],
        },
        include: { user: { select: { id: true, name: true, email: true } } },
      })
    }

    if (matchedProfile) {
      const profileUpdates: { whatsapp?: string; city?: string; state?: string } = {}
      if (cleanPhone && (!matchedProfile.whatsapp || (data.clientPhone !== undefined && data.clientPhone !== existing.clientPhone))) {
        profileUpdates.whatsapp = cleanPhone
      }
      if (cleanCity && (!matchedProfile.city || (data.clientCity !== undefined && data.clientCity !== existing.city))) {
        profileUpdates.city = cleanCity
      }
      if (cleanState && !matchedProfile.state) {
        profileUpdates.state = cleanState
      }

      if (Object.keys(profileUpdates).length > 0) {
        await tx.clientProfile.update({
          where: { id: matchedProfile.id },
          data: profileUpdates,
        })
      }

      const userUpdates: { name?: string; email?: string } = {}
      if (cleanName && (!matchedProfile.user.name || matchedProfile.user.name === "Cliente" || matchedProfile.user.name === "Sin nombre")) {
        userUpdates.name = cleanName
      }
      if (cleanEmail && !matchedProfile.user.email) {
        const emailOwner = await tx.user.findUnique({ where: { email: cleanEmail }, select: { id: true } })
        if (!emailOwner) {
          userUpdates.email = cleanEmail
        }
      }
      if (Object.keys(userUpdates).length > 0) {
        await tx.user.update({
          where: { id: matchedProfile.userId },
          data: userUpdates,
        })
      }
    } else {
      const createdUser = await tx.user.create({
        data: {
          name: cleanName,
          email: cleanEmail,
          role: "CLIENT",
          clientProfile: {
            create: {
              whatsapp: cleanPhone,
              city: cleanCity,
              state: cleanState,
              type: "social",
            },
          },
        },
        include: { clientProfile: { include: { user: { select: { id: true, name: true, email: true } } } } },
      })
      matchedProfile = createdUser.clientProfile!
    }

    const finalClientId = matchedProfile.id
    const finalClientUserId = matchedProfile.userId

    // 2. Sincronizar lineItems y calcular totales exactos con computeEventFinancials
    if (data.lineItems !== undefined) {
      await tx.bookingLineItem.deleteMany({
        where: { bookingRequestId: existing.id },
      })
      if (data.lineItems.length > 0) {
        await tx.bookingLineItem.createMany({
          data: data.lineItems.map((item, idx) => ({
            bookingRequestId: existing.id,
            description: item.description,
            quantity: item.quantity || 1,
            unitCost: Number(item.unitCost) || 0,
            lineTotal: Number(item.lineTotal ?? item.clientPrice ?? (item.quantity || 1) * (Number(item.unitCost) || 0)),
            order: item.order ?? idx,
          })),
        })
      }
    }

    const effectiveLineItems = data.lineItems !== undefined ? data.lineItems : existing.lineItems
    const effectiveBaseShowPrice = data.baseShowPrice !== undefined ? data.baseShowPrice : existing.baseAmount
    const candidateMapsUrl = data.mapsLink !== undefined ? (data.mapsLink?.trim() || "") : (existing.mapsLink || "")
    const gpsCoords = candidateMapsUrl ? extractCoordinatesFromUrl(candidateMapsUrl) : null
    const gpsDistanceKm = gpsCoords ? computeDrivingDistanceKm(gpsCoords.lat, gpsCoords.lng) : null
    const gpsOutsideZone =
      gpsDistanceKm !== null
        ? Boolean(
            resolveZoneClassification({
              distanceKm: gpsDistanceKm,
              radiusKm: LOCAL_COVERAGE_RADIUS_KM,
            }).isOutsideZone
          )
        : null
    const effectiveIsForaneo =
      data.isOutsideZone !== undefined
        ? data.isOutsideZone
        : gpsOutsideZone !== null && data.mapsLink !== undefined
          ? gpsOutsideZone
          : Boolean(
              resolveZoneClassification({
                distanceKm: existing.distanceKm,
                viaticosAmount: data.viaticosAmount !== undefined ? data.viaticosAmount : existing.viaticosAmount,
                requiresManualQuote: existing.requiresManualQuote,
                city: data.venueCity !== undefined ? data.venueCity : existing.city,
                state: data.venueState !== undefined ? data.venueState : existing.state,
                explicitIsOutsideZone: existing.isOutsideZone,
              }).isOutsideZone
            )
    const effectiveViaticos = data.viaticosAmount !== undefined ? data.viaticosAmount : existing.viaticosAmount
    const effectiveDiscount = data.discountAmount !== undefined ? data.discountAmount : (existing.discountAmount ?? 0)
    const effectiveApplyIva = data.applyIva !== undefined ? data.applyIva : Boolean(existing.invoice || existing.event?.invoice)
    const effectiveDepositOverride =
      data.depositOverride !== undefined
        ? data.depositOverride
        : existing.depositAmount

    const financials = computeEventFinancials({
      baseShowPrice: effectiveBaseShowPrice,
      isForaneo: effectiveIsForaneo,
      viaticosAmount: effectiveViaticos,
      discountAmount: effectiveDiscount,
      lineItems: effectiveLineItems.map((it) => ({
        description: it.description,
        quantity: it.quantity,
        unitCost: it.unitCost,
        lineTotal: it.lineTotal,
        clientPrice: "clientPrice" in it ? it.clientPrice : undefined,
        providerCost: "providerCost" in it ? it.providerCost : undefined,
        officeMargin: "officeMargin" in it ? it.officeMargin : undefined,
      })),
      applyIva: effectiveApplyIva,
      depositOverride: effectiveDepositOverride,
    })

    if (data.validateDepositMax && financials.depositExceedsTotal) {
      throw new Error(financials.depositError || "El anticipo solicitado no puede superar el total del evento.")
    }

    // Resolver fecha, horarios y paquete (estandarizado siempre a mediodía CDMX -06:00)
    let nextDate = existing.requestedDate
    if (data.requestedDate !== undefined && data.requestedDate !== null) {
      const parsedDate = parseMexicoNoonDate(data.requestedDate)
      if (!parsedDate) {
        throw new Error("Fecha del evento inválida")
      }
      nextDate = parsedDate
    } else if (nextDate) {
      nextDate = parseMexicoNoonDate(nextDate) || nextDate
    }

    const nextStartTime = data.startTime !== undefined ? (data.startTime || "") : existing.startTime
    const nextEndTime = data.endTime !== undefined ? (data.endTime || "") : existing.endTime
    const rawArrivalTime = data.arrivalTime !== undefined ? data.arrivalTime : existing.arrivalTime
    const rawSetupTime = data.setupTime !== undefined ? data.setupTime : existing.setupTime
    const { arrivalTime: derivedArrival, setupTime: derivedSetup } = deriveOperationalScheduleTimes({
      startTime: nextStartTime,
      arrivalTime: rawArrivalTime,
      setupTime: rawSetupTime,
    })
    const nextArrivalTime = rawArrivalTime !== undefined && rawArrivalTime !== null && String(rawArrivalTime).trim() !== ""
      ? rawArrivalTime
      : (derivedArrival || rawArrivalTime)
    const nextSetupTime = rawSetupTime !== undefined && rawSetupTime !== null && String(rawSetupTime).trim() !== ""
      ? rawSetupTime
      : (derivedSetup || rawSetupTime)
    const nextBandHours =
      data.bandHours !== undefined && data.bandHours !== null
        ? data.bandHours
        : (data.startTime !== undefined || data.endTime !== undefined) && nextStartTime && nextEndTime
          ? calculateEventHours(nextStartTime, nextEndTime)
          : existing.bandHours || (nextStartTime && nextEndTime ? calculateEventHours(nextStartTime, nextEndTime) : 2)

    const requestedPackageId = data.packageId !== undefined ? data.packageId : existing.packageId
    const validPackage = requestedPackageId
      ? await tx.package.findUnique({ where: { id: requestedPackageId } })
      : null
    const nextPackageId = validPackage ? validPackage.id : null
    const nextPackageName =
      data.packageName !== undefined
        ? (data.packageName?.trim() || validPackage?.name || existing.packageName || "Show Vendetta")
        : (existing.packageName || validPackage?.name || "Show Vendetta")

    // Resolver ubicación sin cruzar ciudades/estados entre eventos
    const nextAddress = data.venueAddress !== undefined ? (data.venueAddress?.trim() || existing.address) : existing.address
    const nextCity = data.venueCity !== undefined ? (data.venueCity?.trim() || existing.city) : existing.city
    const nextState = data.venueState !== undefined ? (data.venueState?.trim() || existing.state) : existing.state
    const nextMapsLink =
      data.mapsLink !== undefined
        ? (sanitizeMapsUrlInput(data.mapsLink) || null)
        : (existing.mapsLink ? (sanitizeMapsUrlInput(existing.mapsLink) || existing.mapsLink) : null)

    const normLocKey = (v?: string | null) =>
      (v || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

    let finalLocationId =
      data.locationId !== undefined
        ? (data.locationId && !data.locationId.startsWith("venue-new-") ? data.locationId : null)
        : (existing.event?.locationId || null)

    if (finalLocationId && existing.event?.location && data.locationId === undefined) {
      const existingLocCity = normLocKey(existing.event.location.city)
      const targetLocCity = normLocKey(nextCity)
      if (targetLocCity && existingLocCity && existingLocCity !== targetLocCity) {
        finalLocationId = null
      }
    }

    const cleanVenueName = data.venueName?.trim()
    const isPendingVenue =
      !cleanVenueName ||
      cleanVenueName === "Lugar por confirmar" ||
      cleanVenueName === "Por confirmar" ||
      cleanVenueName === "No especificada" ||
      cleanVenueName === "Lugar aún no definido"

    if (!finalLocationId && !isPendingVenue && cleanVenueName) {
      finalLocationId = await findOrCreateLocation(
        {
          name: cleanVenueName,
          address: nextAddress || cleanVenueName,
          city: nextCity || null,
          state: nextState || "Estado de México",
          mapsLink: getValidMapsLink(nextMapsLink, nextAddress),
        },
        tx
      )
    }

    // Estatus, pagos y firma digital
    const nextStatus = data.status !== undefined ? data.status : existing.status
    const normStatus = (nextStatus || "").toLowerCase().trim()
    const isCompleted = normStatus === "completado" || normStatus === "completed"
    const isCancelled = normStatus === "cancelado" || normStatus === "cancelled"
    const isAgendado = normStatus === "agendado" || normStatus === "confirmado" || normStatus === "confirmed" || normStatus === "scheduled"

    const nextPaymentStatus =
      data.paymentStatus !== undefined
        ? data.paymentStatus
        : isCompleted
        ? "paid"
        : existing.paymentStatus
    const isPaid = (nextPaymentStatus || "").toLowerCase() === "paid"

    const nextClientSignature = data.clientSignature !== undefined ? data.clientSignature : existing.clientSignature
    const nextAdminSignature = data.adminSignature !== undefined ? data.adminSignature : existing.adminSignature
    const nextSignedAt = data.signedAt !== undefined ? data.signedAt : existing.signedAt
    const nextSignedIp = data.signedIp !== undefined ? data.signedIp : existing.signedIp

    const isSigned = Boolean(
      nextClientSignature ||
        nextSignedAt ||
        existing.event?.contracts?.some((c) => c.status === "signed" || c.status === "firmado" || Boolean(c.signedAt))
    )

    const nextClientProvidesAudio = data.clientProvidesAudio !== undefined ? Boolean(data.clientProvidesAudio) : Boolean(existing.clientProvidesAudio)
    const nextClientProvidesContract = data.clientProvidesContract !== undefined ? Boolean(data.clientProvidesContract) : Boolean(existing.clientProvidesContract)
    const nextRepertoireAcceptedAt =
      data.repertoireAcceptedAt !== undefined ? data.repertoireAcceptedAt : existing.repertoireAcceptedAt
    const nextPreferredGenres =
      data.preferredGenres !== undefined ? data.preferredGenres : (existing.preferredGenres ?? existing.event?.preferredGenres ?? null)
    const nextMustPlaySongIds =
      data.mustPlaySongIds !== undefined ? data.mustPlaySongIds : (existing.mustPlaySongIds ?? existing.event?.mustPlaySongIds ?? null)
    const nextDoNotPlaySongIds =
      data.doNotPlaySongIds !== undefined ? data.doNotPlaySongIds : (existing.doNotPlaySongIds ?? existing.event?.doNotPlaySongIds ?? null)
    const nextMusicPreferencesUpdatedAt =
      data.musicPreferencesUpdatedAt !== undefined
        ? data.musicPreferencesUpdatedAt
        : (existing.musicPreferencesUpdatedAt ?? existing.event?.musicPreferencesUpdatedAt ?? null)
    const nextCustomName = data.customName !== undefined ? (data.customName?.trim() || null) : existing.customName
    const nextCeremonyType =
      data.ceremonyType !== undefined
        ? (data.ceremonyType || existing.ceremonyType)
        : (data.venueType !== undefined ? (data.venueType || existing.ceremonyType) : existing.ceremonyType)
    const nextVenueType = data.venueType !== undefined ? (data.venueType || existing.venueType) : existing.venueType
    const nextGuestCount = data.guestCount !== undefined && data.guestCount !== null ? data.guestCount : existing.guestCount
    const nextDressCode = data.dressCode !== undefined ? data.dressCode : existing.dressCode
    const nextMusicianNotes = data.musicianNotes !== undefined ? data.musicianNotes : existing.musicianNotes
    const nextIsPublic = data.isPublic !== undefined ? Boolean(data.isPublic) : Boolean(existing.isPublic)
    const nextCustomMusicianPay = data.customMusicianPay !== undefined ? data.customMusicianPay : existing.customMusicianPay
    const nextCustomStaffPay = data.customStaffPay !== undefined ? data.customStaffPay : existing.customStaffPay

    await tx.bookingRequest.update({
      where: { id: existing.id },
      data: {
        clientId: finalClientId,
        clientUserId: finalClientUserId,
        clientName: cleanName,
        clientPhone: cleanPhone || existing.clientPhone || "",
        clientEmail: cleanEmail || existing.clientEmail,
        customName: nextCustomName,
        isPublic: nextIsPublic,
        clientProvidesAudio: nextClientProvidesAudio,
        clientProvidesContract: nextClientProvidesContract,
        repertoireAcceptedAt: nextRepertoireAcceptedAt,
        preferredGenres: nextPreferredGenres,
        mustPlaySongIds: nextMustPlaySongIds,
        doNotPlaySongIds: nextDoNotPlaySongIds,
        musicPreferencesUpdatedAt: nextMusicPreferencesUpdatedAt,
        ceremonyType: nextCeremonyType,
        venueType: nextVenueType,
        requestedDate: nextDate,
        startTime: nextStartTime,
        endTime: nextEndTime,
        bandHours: nextBandHours,
        arrivalTime: nextArrivalTime,
        setupTime: nextSetupTime,
        guestCount: nextGuestCount,
        dressCode: nextDressCode,
        musicianNotes: nextMusicianNotes,
        ...(data.adminNote !== undefined ? { adminNote: data.adminNote } : {}),
        packageId: nextPackageId,
        packageName: nextPackageName,
        baseAmount: financials.showFinalPrice,
        viaticosAmount: financials.viaticosAmount,
        ...(data.distanceKm !== undefined ? { distanceKm: data.distanceKm } : {}),
        ...(data.durationSec !== undefined ? { durationSec: data.durationSec } : {}),
        ...(data.tollCost !== undefined ? { tollCost: data.tollCost } : {}),
        ...(data.fuelCost !== undefined ? { fuelCost: data.fuelCost } : {}),
        ...(data.requiresManualQuote !== undefined ? { requiresManualQuote: data.requiresManualQuote } : {}),
        discountAmount: financials.discountAmount,
        depositAmount: financials.depositAmount,
        invoice: effectiveApplyIva,
        isOutsideZone: effectiveIsForaneo,
        address: nextAddress,
        city: nextCity,
        state: nextState,
        mapsLink: nextMapsLink,
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        ...(data.paymentMethod !== undefined ? { paymentMethod: data.paymentMethod || "" } : {}),
        ...(data.paymentRef !== undefined ? { paymentRef: data.paymentRef } : {}),
        customMusicianPay: nextCustomMusicianPay,
        customStaffPay: nextCustomStaffPay,
        clientSignature: nextClientSignature,
        adminSignature: nextAdminSignature,
        signedAt: nextSignedAt,
        signedIp: nextSignedIp,
      },
    })

    if (existing.sourceInquiryId && data.sourceInquiryStatus) {
      await tx.contactInquiry
        .update({
          where: { id: existing.sourceInquiryId },
          data: { status: data.sourceInquiryStatus },
        })
        .catch(() => null)
    }

    // 3. Crear o actualizar Event si es agendado / confirmado / completado, o tiene firma digital, o anticipo pagado
    const shouldSyncEvent = isAgendado || isCompleted || isSigned || isPaid || Boolean(existing.eventId)
    let targetEventId: string | null = existing.eventId || existing.event?.id || null
    let isNewEvent = false

    if (shouldSyncEvent) {
      const resolvedLoc = resolveVenueLocationFields({
        venueName: cleanVenueName,
        address: nextAddress,
        calle: existing.calle,
        numero: existing.numero,
        colonia: existing.colonia,
        municipio: existing.municipio,
        city: nextCity,
        state: nextState,
        zipCode: existing.zipCode,
        clientName: cleanName,
        shortId: existing.shortId,
        inquiryMessage: existing.sourceInquiry?.message,
      })

      // Garantizar Location para el Event si aún no hay locationId pero hay dirección/ciudad
      if (!finalLocationId && (nextAddress || nextCity || nextVenueType)) {
        finalLocationId = await findOrCreateLocation(
          {
            name: resolvedLoc.locationName,
            address: resolvedLoc.locationAddress,
            city: nextCity || null,
            state: nextState || "México",
            mapsLink: nextMapsLink || null,
          },
          tx
        )
      }

      let validLocation = finalLocationId
        ? await tx.location.findUnique({ where: { id: finalLocationId } })
        : null

      // Si Location es compartida por otros eventos y se editó el recinto/dirección, crear/vincular nueva Location sin mutar terceros
      if (validLocation && (data.venueName !== undefined || data.venueAddress !== undefined)) {
        const nameChanged = Boolean(resolvedLoc.locationName && resolvedLoc.locationName !== validLocation.name)
        const addressChanged = Boolean(resolvedLoc.locationAddress && resolvedLoc.locationAddress !== validLocation.address)
        if (nameChanged || addressChanged) {
          const sharedCount = await tx.event.count({
            where: { locationId: validLocation.id, ...(targetEventId ? { id: { not: targetEventId } } : {}) },
          })
          if (sharedCount > 0 && !isPendingVenue && cleanVenueName) {
            finalLocationId = await findOrCreateLocation(
              {
                name: resolvedLoc.locationName,
                address: nextAddress || cleanVenueName,
                city: nextCity || null,
                state: nextState || "Estado de México",
                mapsLink: getValidMapsLink(nextMapsLink, nextAddress),
              },
              tx
            )
            validLocation = finalLocationId
              ? await tx.location.findUnique({ where: { id: finalLocationId } })
              : validLocation
          }
        }
      }

      // Si Location ya existía con datos genéricos o se editó explícitamente el recinto/dirección, sincronizarla
      if (validLocation) {
        const locUpdates: Record<string, string | null> = {}
        const explicitVenueEdit = data.venueName !== undefined || data.venueAddress !== undefined
        const isExistingSyntheticName = /^show\s*-\s*/i.test(validLocation.name || "")
        if (
          (explicitVenueEdit || isExistingSyntheticName || isGenericLocationText(validLocation.name, validLocation.city, validLocation.state)) &&
          resolvedLoc.locationName &&
          !/^show\s*-\s*/i.test(resolvedLoc.locationName) &&
          resolvedLoc.locationName !== validLocation.name
        ) {
          locUpdates.name = resolvedLoc.locationName
        }
        if (
          (explicitVenueEdit || isGenericLocationText(validLocation.address, validLocation.city, validLocation.state)) &&
          resolvedLoc.locationAddress &&
          !isGenericLocationText(resolvedLoc.locationAddress, nextCity, nextState) &&
          resolvedLoc.locationAddress !== validLocation.address
        ) {
          locUpdates.address = resolvedLoc.locationAddress
        }
        if (data.venueCity !== undefined && nextCity && nextCity !== validLocation.city) {
          locUpdates.city = nextCity
        }
        if (data.venueState !== undefined && nextState && nextState !== validLocation.state) {
          locUpdates.state = nextState
        }
        if (data.mapsLink !== undefined && nextMapsLink && nextMapsLink !== validLocation.mapsLink) {
          locUpdates.mapsLink = nextMapsLink
        }
        if (Object.keys(locUpdates).length > 0) {
          await tx.location.update({
            where: { id: validLocation.id },
            data: locUpdates,
          })
        }
      }

      const eventStatus = isCompleted ? "completado" : isCancelled ? "cancelado" : "agendado"
      const eventBalance = isCompleted ? 0 : financials.balanceDue

      const eventPayload = {
        customName: nextCustomName || `Evento ${cleanName}`,
        isPublic: nextIsPublic,
        clientProvidesAudio: nextClientProvidesAudio,
        clientProvidesContract: nextClientProvidesContract,
        preferredGenres: nextPreferredGenres,
        mustPlaySongIds: nextMustPlaySongIds,
        doNotPlaySongIds: nextDoNotPlaySongIds,
        musicPreferencesUpdatedAt: nextMusicPreferencesUpdatedAt,
        ceremonyType: nextCeremonyType || nextVenueType || "boda",
        venueType: nextVenueType || null,
        date: nextDate,
        startTime: nextStartTime,
        performanceStart: nextStartTime,
        performanceEnd: nextEndTime,
        arrivalTime: nextArrivalTime || null,
        setupTime: nextSetupTime || null,
        guestCount: nextGuestCount || 0,
        dressCode: nextDressCode || "",
        musicianNotes: (() => {
          const cleanNote = sanitizeMusicianNotes(nextMusicianNotes)
          return cleanNote !== "Ninguna" ? cleanNote : null
        })(),
        ...(data.audioEngineer !== undefined ? { audioEngineer: data.audioEngineer || null } : {}),
        packageId: nextPackageId,
        locationId: validLocation ? validLocation.id : null,
        clientId: finalClientId,
        amount: financials.clientSubtotal,
        deposit: financials.depositAmount,
        balance: eventBalance,
        ivaAmount: financials.ivaAmount,
        totalWithTax: financials.clientTotal,
        totalIncome: financials.clientTotal,
        invoice: effectiveApplyIva,
        status: eventStatus,
        mapsLink: nextMapsLink,
        customMusicianPay: nextCustomMusicianPay,
        customStaffPay: nextCustomStaffPay,
      }

      // Idempotencia estricta (1 BookingRequest = máximo 1 Event, buscado exclusivamente por relación bookingRequest.id)
      if (!targetEventId) {
        const linkedByBooking = await tx.event.findFirst({
          where: { bookingRequest: { id: existing.id } },
          select: { id: true },
        })
        if (linkedByBooking) {
          targetEventId = linkedByBooking.id
        }
      }

      if (targetEventId) {
        const existingEvt = await tx.event.findUnique({ where: { id: targetEventId }, select: { id: true } })
        if (existingEvt) {
          await tx.event.update({
            where: { id: targetEventId },
            data: eventPayload,
          })
        } else {
          targetEventId = null
        }
      }

      if (!targetEventId) {
        const createdEvt = await tx.event.create({
          data: {
            ...eventPayload,
            depositMethod: data.paymentMethod ?? existing.paymentMethod ?? null,
            source: existing.source || "admin",
          },
        })
        targetEventId = createdEvt.id
        isNewEvent = true

        await tx.bookingRequest.update({
          where: { id: existing.id },
          data: { eventId: targetEventId },
        })
      }

      if (isSigned && targetEventId) {
        const existingContract = await tx.contract.findFirst({
          where: { eventId: targetEventId },
        })
        if (existingContract) {
          await tx.contract.update({
            where: { id: existingContract.id },
            data: {
              status: "signed",
              signedAt: existingContract.signedAt || nextSignedAt || new Date(),
            },
          })
        } else {
          await tx.contract.create({
            data: {
              eventId: targetEventId,
              status: "signed",
              signedAt: nextSignedAt || new Date(),
            },
          })
        }
      }

      if (data.recordPaidPaymentIfMissing && isPaid && financials.depositAmount > 0) {
        const existingPayments = await tx.payment.findMany({
          where: { bookingRequestId: existing.id, status: { in: ["completed", "paid"] } },
        })
        if (existingPayments.length === 0) {
          await tx.payment.create({
            data: {
              eventId: targetEventId,
              bookingRequestId: existing.id,
              amount: financials.depositAmount,
              method: "TRANSFER",
              status: "completed",
              reference: data.paymentReferenceLabel || "Anticipo Confirmado",
            },
          })
        }
      }
    }

    return {
      bookingId: existing.id,
      shortId: existing.shortId,
      clientId: finalClientId,
      eventId: targetEventId,
      isNewEvent,
      financials,
    }
  })

  if (txResult.isNewEvent && txResult.eventId) {
    const { assignDefaultMusicians } = await import("@/lib/musicians")
    await assignDefaultMusicians(txResult.eventId, prisma).catch((err) =>
      console.error("Error auto-assigning default musicians in syncBookingLifecycle:", err)
    )
  }

  if (txResult.eventId && !data.skipCalendarSync) {
    await safeSyncGoogleCalendar(txResult.eventId)
  }

  if (!data.prismaClient) {
    revalidateEventRoutes({
      bookingId: txResult.bookingId,
      shortId: txResult.shortId,
      eventId: txResult.eventId,
    })
  }

  return txResult
}

/**
 * Revalida de forma atómica y exhaustiva todas las vistas del dashboard y landings
 * afectadas por cambios en un evento o cotización.
 */
export function revalidateEventRoutes(params?: {
  bookingId?: string | null
  shortId?: string | null
  eventId?: string | null
}) {
  try {
    revalidatePath("/admin/ventas")
    revalidatePath("/admin/ventas", "page")
    if (params?.bookingId) {
      revalidatePath(`/admin/ventas/${params.bookingId}`)
    }
    if (params?.shortId) {
      revalidatePath(`/admin/ventas/${params.shortId}`)
      revalidatePath(`/propuesta/${params.shortId}`)
      revalidatePath(`/status/${params.shortId}`)
    }
    revalidatePath("/admin/ventas/[id]", "page")
    revalidatePath("/admin/eventos")
    revalidatePath("/admin/eventualidades")
    revalidatePath("/admin/finanzas")
    revalidatePath("/agenda")
    revalidatePath("/fechas")
    revalidatePath("/admin")
  } catch (err) {
    console.warn("⚠️ Error en revalidateEventRoutes (ignorado si no está en contexto de request):", err)
  }
}

/**
 * Sincroniza un evento con Google Calendar de forma segura sin interrumpir la respuesta principal.
 */
export async function safeSyncGoogleCalendar(eventId?: string | null): Promise<void> {
  if (!eventId) return
  try {
    const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
    await syncEventToGoogleCalendar(eventId)
  } catch (err) {
    console.error(`⚠️ Error syncing event ${eventId} to Google Calendar:`, err)
  }
}
