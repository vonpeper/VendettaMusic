import { Prisma } from "@prisma/client"
import { calculateQuoteTotals, AdditionalLineItem } from "./pricing"
import { findOrCreateClient } from "./clients"
import { findOrCreateLocation, resolveVenueLocationFields } from "./locations"
import { deriveOperationalScheduleTimes, sanitizeMusicianNotes } from "./notifications/musician-gig-payload"
import { generateUniqueShortId } from "./folios"
import { parseMexicoNoonDate } from "./financial-helpers"

export interface CreateQuoteInput {
  clientId?: string | null
  clientName: string
  clientPhone?: string | null
  clientEmail?: string | null
  clientCity?: string | null

  customName?: string | null
  isPublic?: boolean
  ceremonyType?: string | null
  eventDate: string // YYYY-MM-DD
  startTime?: string | null
  endTime?: string | null
  bandHours?: number | null
  arrivalTime?: string | null
  setupTime?: string | null
  guestCount?: number
  dressCode?: string | null
  status?: "pendiente" | "pendiente_aprobacion" | "propuesta_enviada" | "agendado" | "completado" | "cancelado"
  musicianNotes?: string | null
  audioEngineer?: string | null

  locationId?: string | null
  venueName?: string | null
  venueAddress?: string | null
  venueCity?: string | null
  venueState?: string | null
  mapsLink?: string | null

  packageId?: string | null
  packageName?: string | null
  basePrice: number
  viaticosAmount?: number | null
  discountAmount?: number | null
  additionalItems?: Array<{
    id?: string
    description: string
    quantity: number
    unitCost: number
    order?: number
  }>
  invoice?: boolean
  clientProvidesAudio?: boolean
  clientProvidesContract?: boolean
  depositAmount?: number | null
  paymentMethod?: string | null
  originInquiryId?: string | null
  adminNote?: string | null
  source?: string | null
}

export interface UpdateQuoteInput extends CreateQuoteInput {
  targetId: string
}

/**
 * Servicio de dominio para crear una cotización / evento unificado dentro de una transacción Prisma.
 * Es completamente independiente de la capa HTTP y es utilizado directamente por Server Actions y pruebas.
 */
export async function createUnifiedQuote(
  tx: Prisma.TransactionClient,
  input: CreateQuoteInput
) {
  const dateObj = parseMexicoNoonDate(input.eventDate)
  if (!dateObj) {
    throw new Error("Fecha del evento inválida")
  }

  // 1. Cálculo canónico de totales y validación de anticipo
  const totals = calculateQuoteTotals({
    basePrice: input.basePrice,
    viaticosAmount: input.viaticosAmount,
    discountAmount: input.discountAmount,
    additionalItems: (input.additionalItems || []) as AdditionalLineItem[],
    invoice: Boolean(input.invoice),
    depositAmount: input.depositAmount
  })

  if (totals.depositExceedsTotal) {
    throw new Error(
      (input.depositAmount || 0) < 0
        ? "El anticipo solicitado no puede ser negativo"
        : "El anticipo solicitado no puede superar el total del evento"
    )
  }

  // 2. Resolver o registrar Cliente
  let finalClientId = input.clientId || null
  if (!finalClientId && input.clientName) {
    finalClientId = await findOrCreateClient({
      name: input.clientName,
      email: input.clientEmail || null,
      whatsapp: input.clientPhone || null,
      city: input.clientCity || null
    }, tx)
  }

  // 3. Resolver o registrar Venue / Ubicación
  let finalLocationId = input.locationId || null
  if (!finalLocationId && input.venueName) {
    finalLocationId = await findOrCreateLocation({
      name: input.venueName,
      address: input.venueAddress || input.venueName,
      city: input.venueCity || null,
      state: input.venueState || "México",
      mapsLink: input.mapsLink || null
    }, tx)
  }

  // 4. Generar Folio Criptográficamente Seguro (80 bits de entropía)
  const shortId = await generateUniqueShortId(tx)

  // 5. Crear Evento ÚNICAMENTE si el estatus es 'agendado' o 'completado'.
  // Si es 'pendiente', NO se crea ningún Event en base de datos.
  let createdEventId: string | null = null
  const quoteStatus = input.status || "pendiente"

  if (quoteStatus === "agendado" || quoteStatus === "completado") {
    const newEvent = await tx.event.create({
      data: {
        customName: input.customName || `Evento ${input.clientName}`,
        ceremonyType: input.ceremonyType || "boda",
        date: dateObj,
        startTime: input.startTime || "",
        performanceStart: input.startTime || "",
        performanceEnd: input.endTime || "",
        arrivalTime: input.arrivalTime || null,
        setupTime: input.setupTime || null,
        guestCount: input.guestCount || 0,
        dressCode: input.dressCode || "",
        musicianNotes: input.musicianNotes || null,
        audioEngineer: input.audioEngineer || null,
        package: input.packageId ? { connect: { id: input.packageId } } : undefined,
        location: finalLocationId ? { connect: { id: finalLocationId } } : undefined,
        client: finalClientId ? { connect: { id: finalClientId } } : undefined,
        amount: totals.subtotal,
        deposit: totals.depositAmount,
        balance: totals.balanceAmount,
        ivaAmount: totals.ivaAmount,
        totalWithTax: totals.totalAmount,
        totalIncome: totals.totalAmount,
        invoice: Boolean(input.invoice),
        isPublic: Boolean(input.isPublic),
        clientProvidesAudio: Boolean(input.clientProvidesAudio),
        clientProvidesContract: Boolean(input.clientProvidesContract),
        status: quoteStatus === "completado" ? "completado" : "agendado",
        mapsLink: input.mapsLink || null,
        source: "admin"
      }
    })
    createdEventId = newEvent.id
  }

  // Si proviene de un prospecto, verificar primero si ya fue convertido previamente
  if (input.originInquiryId) {
    const existingConverted = await tx.bookingRequest.findUnique({
      where: { sourceInquiryId: input.originInquiryId }
    })
    if (existingConverted) {
      return {
        bookingId: existingConverted.id,
        eventId: existingConverted.eventId,
        shortId: existingConverted.shortId || "",
        isNew: false
      }
    }
  }

  // 6. Crear Registro de Cotización (BookingRequest)
  let newBooking
  try {
    newBooking = await tx.bookingRequest.create({
      data: {
        shortId,
        sourceInquiryId: input.originInquiryId || null,
        clientName: input.clientName,
        clientPhone: input.clientPhone || "",
        clientEmail: input.clientEmail || null,
        clientId: finalClientId || null,
        customName: input.customName || null,
        isPublic: Boolean(input.isPublic),
        clientProvidesAudio: Boolean(input.clientProvidesAudio),
        clientProvidesContract: Boolean(input.clientProvidesContract),
        ceremonyType: input.ceremonyType || "",
        requestedDate: dateObj,
        startTime: input.startTime || "",
        endTime: input.endTime || "",
        bandHours: input.bandHours !== undefined && input.bandHours !== null ? input.bandHours : (input.packageId ? 2 : 0),
        arrivalTime: input.arrivalTime || null,
        setupTime: input.setupTime || null,
        guestCount: input.guestCount || 0,
        dressCode: input.dressCode || "",
        musicianNotes: input.musicianNotes || null,
        venueType: input.venueName ? "custom" : "",
        packageId: input.packageId || null,
        packageName: input.packageName || "",
        baseAmount: totals.basePrice,
        viaticosAmount: totals.viaticosAmount,
        discountAmount: totals.discountAmount,
        invoice: Boolean(input.invoice),
        depositAmount: totals.depositAmount,
        paymentMethod: input.paymentMethod || "",
        paymentStatus: "pending",
        address: input.venueAddress || input.venueName || "",
        city: input.venueCity || "",
        state: input.venueState || "",
        mapsLink: input.mapsLink || null,
        status: quoteStatus,
        adminNote: input.adminNote || null,
        eventId: createdEventId,
        source: input.source || (input.originInquiryId ? "contacto" : "admin")
      }
    })
  } catch (err: unknown) {
    // Manejo seguro ante colisión de concurrencia sobre sourceInquiryId (@unique)
    if (
      input.originInquiryId &&
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: string }).code === "P2002"
    ) {
      const concurrentExisting = await tx.bookingRequest.findUnique({
        where: { sourceInquiryId: input.originInquiryId }
      })
      if (concurrentExisting) {
        return {
          bookingId: concurrentExisting.id,
          eventId: concurrentExisting.eventId,
          shortId: concurrentExisting.shortId || "",
          isNew: false
        }
      }
    }
    throw err
  }

  // 7. Guardar Conceptos Adicionales en BookingLineItem
  if (input.additionalItems && input.additionalItems.length > 0) {
    await tx.bookingLineItem.createMany({
      data: input.additionalItems.map((item, idx) => ({
        bookingRequestId: newBooking.id,
        description: item.description,
        quantity: item.quantity,
        unitCost: item.unitCost,
        lineTotal: item.quantity * item.unitCost,
        order: item.order ?? idx
      }))
    })
  }

  // 8. Marcar ContactInquiry como convertido y enlazar al cliente generado
  if (input.originInquiryId) {
    await tx.contactInquiry.update({
      where: { id: input.originInquiryId },
      data: {
        status: "converted",
        ...(finalClientId ? { matchedClientId: finalClientId } : {})
      }
    }).catch(() => null)
  }

  return {
    bookingId: newBooking.id,
    eventId: createdEventId,
    shortId,
    isNew: true
  }
}

/**
 * Convierte explícitamente una cotización existente en un evento agendado de forma idempotente.
 */
export async function convertQuoteToEvent(
  tx: Prisma.TransactionClient,
  bookingId: string
) {
  const booking = await tx.bookingRequest.findUnique({
    where: { id: bookingId },
    include: { lineItems: true, sourceInquiry: { select: { message: true } } }
  })

  if (!booking) {
    throw new Error("Cotización no encontrada")
  }

  // Idempotencia: Si ya tiene un evento vinculado, retornar ese evento
  if (booking.eventId) {
    const existingEvent = await tx.event.findUnique({
      where: { id: booking.eventId }
    })
    if (existingEvent) {
      return { eventId: existingEvent.id, isNew: false }
    }
  }

  // Garantizar Cliente y Location si no estaban vinculados aún
  let finalClientId = booking.clientId || null
  if (!finalClientId && booking.clientName) {
    finalClientId = await findOrCreateClient({
      name: booking.clientName,
      email: booking.clientEmail || null,
      whatsapp: booking.clientPhone || null,
      city: booking.city || null,
    }, tx)
  }

  let finalLocationId: string | null = null
  if (booking.address || booking.city || booking.venueType) {
    const resolvedLoc = resolveVenueLocationFields({
      address: booking.address,
      calle: booking.calle,
      numero: booking.numero,
      colonia: booking.colonia,
      municipio: booking.municipio,
      city: booking.city,
      state: booking.state,
      zipCode: booking.zipCode,
      clientName: booking.clientName,
      shortId: booking.shortId,
      inquiryMessage: booking.sourceInquiry?.message,
    })

    finalLocationId = await findOrCreateLocation({
      name: resolvedLoc.locationName,
      address: resolvedLoc.locationAddress,
      city: booking.city || null,
      state: booking.state || "México",
      mapsLink: booking.mapsLink || null,
    }, tx)
  }

  // Crear nuevo Evento
  const lineItemsTotal = (booking.lineItems || []).reduce(
    (acc, it) => acc + Number(it.lineTotal || (it.quantity * it.unitCost) || 0),
    0
  )
  const subtotal = Math.max(0, (booking.baseAmount || 0) + (booking.viaticosAmount || 0) + lineItemsTotal - (booking.discountAmount || 0))
  const ivaAmount = booking.invoice ? Math.round(subtotal * 0.16 * 100) / 100 : 0
  const totalWithTax = subtotal + ivaAmount
  const deposit = Number(booking.depositAmount || 0)
  const balance = Math.max(0, totalWithTax - deposit)

  const newEvent = await tx.event.create({
    data: {
      customName: booking.customName || `Evento ${booking.clientName}`,
      ceremonyType: booking.ceremonyType || booking.venueType || "boda",
      venueType: booking.venueType || null,
      mapsLink: booking.mapsLink || null,
      date: booking.requestedDate,
      startTime: booking.startTime || "",
      performanceStart: booking.startTime || "",
      performanceEnd: booking.endTime || "",
      arrivalTime: booking.arrivalTime || deriveOperationalScheduleTimes({ startTime: booking.startTime }).arrivalTime || null,
      setupTime: booking.setupTime || deriveOperationalScheduleTimes({ startTime: booking.startTime }).setupTime || null,
      guestCount: booking.guestCount || 0,
      dressCode: booking.dressCode || "",
      musicianNotes: (() => {
        const clean = sanitizeMusicianNotes(booking.musicianNotes)
        return clean !== "Ninguna" ? clean : null
      })(),
      package: booking.packageId ? { connect: { id: booking.packageId } } : undefined,
      location: finalLocationId ? { connect: { id: finalLocationId } } : undefined,
      client: finalClientId ? { connect: { id: finalClientId } } : undefined,
      amount: subtotal,
      deposit: deposit,
      balance: balance,
      ivaAmount: ivaAmount,
      totalWithTax: totalWithTax,
      totalIncome: totalWithTax,
      depositMethod: booking.paymentMethod || null,
      invoice: booking.invoice,
      status: "agendado",
      isPublic: Boolean(booking.isPublic),
      clientProvidesAudio: Boolean(booking.clientProvidesAudio),
      clientProvidesContract: Boolean(booking.clientProvidesContract),
      preferredGenres: booking.preferredGenres ?? null,
      mustPlaySongIds: booking.mustPlaySongIds ?? null,
      doNotPlaySongIds: booking.doNotPlaySongIds ?? null,
      musicPreferencesUpdatedAt: booking.musicPreferencesUpdatedAt ?? null,
      source: booking.source || "admin"
    }
  })

  if (booking.signedAt || booking.clientSignature) {
    await tx.contract.create({
      data: {
        eventId: newEvent.id,
        status: "signed",
      }
    }).catch(() => null)
  }

  // Vincular a BookingRequest
  await tx.bookingRequest.update({
    where: { id: bookingId },
    data: {
      eventId: newEvent.id,
      ...(finalClientId && !booking.clientId ? { clientId: finalClientId } : {}),
      status: "agendado"
    }
  })

  return { eventId: newEvent.id, isNew: true }
}
