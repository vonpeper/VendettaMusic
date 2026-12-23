import { db } from "@/lib/db"
import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { dispatchNotification, notifyMusicians } from "@/lib/notifications"
import { assignDefaultMusicians } from "@/lib/musicians"
import { calculateViaticos, resolveZoneClassification } from "@/lib/viaticos/googleMaps";
import { findOrCreateClient } from "@/lib/clients"
import { formatDateMX } from "@/lib/utils"
import crypto from "crypto"
import { getAppUrl } from "@/lib/url"
import { requireAdminApi as requireAdmin } from "@/lib/auth-guards"
import { generateUniqueShortId } from "@/lib/folios"
import { computeCanonicalFinancials, parseMexicoNoonDate, revalidateEventRoutes, safeSyncGoogleCalendar } from "@/lib/events-sync"

// --- 🛡️ IN-MEMORY RATE LIMITER (Anti-Spam) ---
const bookingAttempts = new Map<string, { count: number; firstAttempt: number }>()
const MAX_BOOKINGS = 3
const BOOKING_LOCKOUT_MS = 10 * 60 * 1000 // 10 minutos

export async function POST(req: NextRequest) {
  try {
    // 1. Rate Limiting Check por IP
    // En Vercel / Cloudflare usamos headers, si no, intentamos sacar la IP
    const ip = req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown-ip"
    const now = Date.now()
    const record = bookingAttempts.get(ip)

    if (record) {
      if (now - record.firstAttempt < BOOKING_LOCKOUT_MS) {
        if (record.count >= MAX_BOOKINGS) {
          console.warn(`🛑 Spam bloqueado para IP: ${ip}`)
          return NextResponse.json({ success: false, error: "Demasiadas cotizaciones recientes. Por favor, intenta de nuevo en unos minutos o contáctanos por WhatsApp." }, { status: 429 })
        }
        record.count += 1
        bookingAttempts.set(ip, record)
      } else {
        bookingAttempts.set(ip, { count: 1, firstAttempt: now })
      }
    } else {
      bookingAttempts.set(ip, { count: 1, firstAttempt: now })
    }

    const body = await req.json()

    const { packageId, packageName, guestCount, venueType,
      address, city, state, zipCode, mapsLink,
      requestedDate, startTime, endTime,
      baseAmount, depositAmount, paymentMethod,
      clientName, clientPhone, clientEmail,
      isPublic, clientProvidesAudio, invoice,
      vehicleType } = body

    // 1. Generar Short ID amigable oficial con garantía de unicidad en BD
    const shortId = await generateUniqueShortId(db)

    // Calcular viáticos usando Google Maps (prioriza mapsLink si existe) y vehículo seleccionado
    const vehicleKey = vehicleType || "escape_2014";
    const destination = (mapsLink && typeof mapsLink === "string" && mapsLink.trim().startsWith("http"))
      ? mapsLink.trim()
      : `${city}, ${state}`;
    const viaticosResult = await calculateViaticos(destination, vehicleKey);
    // viaticosResult contiene distanceKm, durationSec, tollCost y viaticosAmount

    console.log("📝 Intentando crear booking con data:", {
      packageName, clientName, shortId, city
    })

    // Crear BookingRequest con fecha mediodía CDMX (-06:00)
    const cleanDate = parseMexicoNoonDate(requestedDate)
    if (!cleanDate) {
      throw new Error(`Fecha inválida recibida: ${requestedDate}`)
    }

    // Validar regla de duración oficial de la banda (mínimo 2 horas, máximo 4 horas)
    const bandHours = Number(body.bandHours) || 2
    if (bandHours < 2) {
      return NextResponse.json({
        success: false,
        error: "Regla oficial de show: La banda no realiza presentaciones menores a 2 horas (mínimo 2 horas de show en vivo)."
      }, { status: 400 })
    }
    if (bandHours > 4) {
      return NextResponse.json({
        success: false,
        error: "Regla oficial de show: La banda no tocará más de 4 horas de show en vivo (máximo 4 horas por evento)."
      }, { status: 400 })
    }

    const booking = await db.bookingRequest.create({
      data: {
        shortId,
        packageId:     packageId || null,
        packageName:   packageName || "Sin Nombre",
        guestCount:    parseInt(guestCount) || 0,
        venueType:     venueType || "salon",
        calle:         body.street || null,
        numero:        body.houseNumber || null,
        colonia:       body.colonia || null,
        zipCode:       zipCode || body.zipCode || null,
        municipio:     body.municipio || city,
        address:       address || "No especificada",
        city:          city || "No especificada",
        state:         state || "México",
        isOutsideZone: resolveZoneClassification({
          city,
          state,
          distanceKm: !viaticosResult.routeNotResolved ? viaticosResult.distanceKm : null,
          viaticosAmount: viaticosResult.viaticosAmount,
          requiresManualQuote: viaticosResult.requiresManualQuote || body.requiresManualQuote === true,
        }).status === "foraneo",
        viaticosAmount: viaticosResult.viaticosAmount || 0,
        distanceKm:    viaticosResult.distanceKm,
        durationSec:   viaticosResult.durationSec,
        tollCost:      viaticosResult.tollCost,
        fuelCost:      viaticosResult.fuelCost,
        requiresManualQuote: viaticosResult.requiresManualQuote || body.requiresManualQuote === true,
        mapsLink:      mapsLink || null,
        requestedDate: cleanDate,
        startTime:     startTime || "21:00",
        endTime:       endTime || "23:00",
        baseAmount:    parseFloat(baseAmount) || 0,
        depositAmount: parseFloat(depositAmount) || 0,
        discountAmount: parseFloat(body.discountAmount) || 0,
        originalPrice: parseFloat(body.originalPrice) || 0,
        paymentMethod: paymentMethod || "transfer",
        paymentStatus: "pending",
        clientName:    clientName || "ClienteAnónimo",
        clientPhone:   clientPhone || "",
        clientEmail:   clientEmail || null,
        clientId:      null,
        isPublic:      Boolean(isPublic),
        clientProvidesAudio: Boolean(clientProvidesAudio),
        invoice:       Boolean(invoice),
        status:        "pendiente", // Nuevo estándar: pendiente
        // Campos de Personalización
        bandHours:     body.bandHours || 2,
        djHours:       body.djHours || 0,
        isDjWithTvs:   Boolean(body.isDjWithTvs),
        hasTemplete:   Boolean(body.hasTemplete),
        hasPista:      Boolean(body.hasPista),
        hasRobot:      Boolean(body.hasRobot),
      }
    })

    console.log("✅ Booking creado exitosamente:", booking.id, "shortId:", shortId)

    try {
      await dispatchNotification({
        type: "ADMIN_NEW_BOOKING",
        bookingId: booking.id
      })
    } catch (notifyErr) {
      console.error("⚠️ Error silencioso enviando notificación admin:", notifyErr)
    }

    return NextResponse.json({
      success:   true,
      bookingId: booking.id,
      shortId:   shortId
    })
  } catch (error) {
    console.error("POST /api/booking:", error)
    return NextResponse.json({ success: false, error: "Error al crear el booking." }, { status: 500 })
  }
}

// Confirmar booking (llamado desde admin)
export async function PATCH(req: NextRequest) {
  try {
    const unauthorized = await requireAdmin()
    if (unauthorized) return unauthorized

    const { bookingId, action, adminNote, musicianIds } = await req.json()

    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { sourceInquiry: { select: { message: true } } },
    })
    
    if (!booking) {
      // Intentar buscar en Quote (Legacy)
      const quote = await db.quote.findUnique({ 
        where: { id: bookingId },
        include: { event: true }
      })
      if (!quote) return NextResponse.json({ error: "Not found" }, { status: 404 })

      // Procesar acciones de Quote Legacy
      if (action === "cancel" || action === "reject") {
        await db.quote.update({
          where: { id: bookingId },
          data: { status: "cancelado", notes: adminNote || undefined }
        })
        if (quote.event) {
          if (quote.event.googleCalendarId) {
            try {
              const { deleteFromGoogleCalendar } = await import("@/lib/google-calendar")
              await deleteFromGoogleCalendar(quote.event.googleCalendarId)
            } catch (calErr) {
              console.error("⚠️ Error borrando calendario para quote legacy al rechazar:", calErr)
            }
          }
          await db.event.update({
            where: { id: quote.event.id },
            data: { status: "cancelado", googleCalendarId: null, musicianNotes: adminNote || undefined }
          })
        }
        return NextResponse.json({ success: true })
      }

      if (action === "confirm") {
        await db.quote.update({
          where: { id: bookingId },
          data: { status: "agendado", notes: adminNote || undefined }
        })

        let eventId = quote.event?.id
        if (!eventId) {
          const event = await db.event.create({
            data: {
              quoteId:          quote.id,
              date:             quote.eventDate || new Date(),
              guestCount:       quote.guestCount,
              amount:           quote.totalEstimated,
              deposit:          0,
              balance:          quote.totalEstimated,
              status:           "agendado",
              ceremonyType:     quote.ceremonyType || "otro",
              clientId:         quote.clientId,
              musicianNotes:    adminNote || quote.notes || null,
              source:           "funnel"
            }
          })
          eventId = event.id
        } else {
          await db.event.update({
            where: { id: eventId },
            data: { 
              status: "agendado",
              musicianNotes: adminNote || undefined
            }
          })
        }

        // Asignar músicos manuales si se pasaron
        if (Array.isArray(musicianIds)) {
          await db.eventMusician.deleteMany({
            where: {
              eventId: eventId as string,
              musicianId: { notIn: musicianIds }
            }
          })

          for (const mId of musicianIds) {
            await db.eventMusician.upsert({
              where: { id: `${eventId}-${mId}` },
              create: {
                id: `${eventId}-${mId}`,
                eventId: eventId as string,
                musicianId: mId,
                status: "pending"
              },
              update: {}
            })
          }
        }

        await safeSyncGoogleCalendar(eventId)
        revalidateEventRoutes({ eventId })

        return NextResponse.json({ success: true, eventId })
      }

      return NextResponse.json({ error: "Invalid action for legacy quote" }, { status: 400 })
    }

    if (action === "confirm") {
      let eventId = booking.eventId
      if (!eventId) {
        const linkedByBooking = await db.event.findFirst({
          where: { bookingRequest: { id: bookingId } },
          select: { id: true },
        })
        if (linkedByBooking) {
          eventId = linkedByBooking.id
          await db.bookingRequest.update({
            where: { id: bookingId },
            data: { eventId },
          })
        }
      }

      if (!eventId) {
        // 1. Crear o Vincular Lugar (Location)
        const { findOrCreateLocation, resolveVenueLocationFields } = await import("@/lib/locations")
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
        const locationId = await findOrCreateLocation({
          name:     resolvedLoc.locationName,
          address:  resolvedLoc.locationAddress,
          colonia:  booking.colonia,
          municipio: booking.municipio || booking.city,
          city:      booking.city,
          state:     booking.state,
          mapsLink:  booking.mapsLink
        })

        // 2. Actualizar status del booking
        await db.bookingRequest.update({
          where: { id: bookingId },
          data:  { status: "agendado", adminNote: adminNote || null }
        })

        let finalClientId = booking.clientId
        if (!finalClientId) {
          const { findOrCreateClient } = await import("@/lib/clients")
          finalClientId = await findOrCreateClient({
            name: booking.clientName,
            email: booking.clientEmail,
            whatsapp: booking.clientPhone,
            city: booking.city,
            state: booking.state
          })
          await db.bookingRequest.update({
            where: { id: bookingId },
            data: { clientId: finalClientId }
          })
        }

        // 3. Crear Cotización (Legacy compatibility)
        const quoteId = crypto.randomUUID()
        let quoteCreated = false
        
        if (finalClientId) {
          await db.quote.create({
            data: {
              id: quoteId,
              clientId: finalClientId,
              status: "agendado",
              totalEstimated: booking.baseAmount,
              guestCount: booking.guestCount,
              ceremonyType: booking.venueType,
              notes: booking.adminNote || "",
              eventDate: booking.requestedDate,
              items: {
                create: [
                  {
                    description: `Confirmación Web: ${booking.packageName}`,
                    quantity: 1,
                    unitCost: booking.baseAmount
                  }
                ]
              }
            }
          })
          quoteCreated = true
        }

        const lineItems = await db.bookingLineItem.findMany({ where: { bookingRequestId: booking.id } })
        const lineItemsTotal = lineItems.reduce((acc, it) => acc + (it.lineTotal || (it.quantity * it.unitCost) || 0), 0)
        const financials = computeCanonicalFinancials({
          baseAmount: booking.baseAmount,
          viaticosAmount: booking.viaticosAmount || 0,
          additionalItemsTotal: lineItemsTotal,
          discountAmount: booking.discountAmount || 0,
          invoice: Boolean(booking.invoice),
          depositAmount: booking.depositAmount ?? 0,
        })

        // 4. Crear Event automáticamente con horarios operativos derivados si faltan (sin exponer adminNote)
        const { deriveOperationalScheduleTimes, sanitizeMusicianNotes } = await import("@/lib/notifications/musician-gig-payload")
        const derivedTimes = deriveOperationalScheduleTimes({
          startTime: booking.startTime,
          arrivalTime: booking.arrivalTime,
          setupTime: booking.setupTime,
        })
        const cleanNotesForMusicians = sanitizeMusicianNotes(booking.musicianNotes)
        const eventDateCDMX = parseMexicoNoonDate(booking.requestedDate) || booking.requestedDate
        eventId = await db.$transaction(async (tx) => {
          const existingInsideTx = await tx.event.findFirst({
            where: { bookingRequest: { id: bookingId } },
            select: { id: true },
          })
          if (existingInsideTx) {
            await tx.bookingRequest.update({
              where: { id: bookingId },
              data: { eventId: existingInsideTx.id },
            })
            return existingInsideTx.id
          }

          const created = await tx.event.create({
            data: {
              quoteId:          quoteCreated ? quoteId : null,
              date:             eventDateCDMX,
              guestCount:       booking.guestCount,
              startTime:        booking.startTime,
              performanceStart: booking.startTime,
              performanceEnd:   booking.endTime,
              arrivalTime:      derivedTimes.arrivalTime || null,
              setupTime:        derivedTimes.setupTime || null,
              dressCode:        booking.dressCode || "",
              amount:           financials.subtotal,
              deposit:          financials.deposit,
              balance:          financials.balance,
              depositMethod:    booking.paymentMethod,
              status:           "agendado",
              venueType:        booking.venueType,
              mapsLink:         booking.mapsLink,
              ceremonyType:     booking.ceremonyType || booking.venueType,
              clientId:         finalClientId,
              locationId:       locationId,
              isPublic:         booking.isPublic,
              clientProvidesAudio: booking.clientProvidesAudio,
              clientProvidesContract: booking.clientProvidesContract,
              musicianNotes:    cleanNotesForMusicians !== "Ninguna" ? cleanNotesForMusicians : null,
              invoice:          financials.invoice,
              ivaAmount:        financials.ivaAmount,
              totalWithTax:     financials.totalWithTax,
              totalIncome:      financials.totalWithTax,
              source:           "funnel"
            }
          })

          // 5. Vincular booking con el eventId
          await tx.bookingRequest.update({
            where: { id: bookingId },
            data:  { eventId: created.id }
          })
          return created.id
        })
      } else {
        // Si ya existe, actualizamos status (jamás copiar adminNote en musicianNotes)
        await db.bookingRequest.update({
          where: { id: bookingId },
          data: { 
            status: "agendado",
            adminNote: adminNote || undefined 
          }
        })
        await db.event.update({
          where: { id: eventId },
          data: { 
            status: "agendado",
          }
        })
      }

      // 5. Asignar automáticamente los músicos titulares al evento solo si es un show nuevo y no se pasaron músicos manuales
      const isNewEvent = !booking.eventId
      if (isNewEvent && (!musicianIds || !Array.isArray(musicianIds))) {
        await assignDefaultMusicians(eventId as string, db)
      }

      // Procesar la lista si es una selección manual explícita
      if (Array.isArray(musicianIds)) {
        // Eliminar de EventMusician los músicos que ya no están en la selección
        await db.eventMusician.deleteMany({
          where: {
            eventId: eventId as string,
            musicianId: { notIn: musicianIds }
          }
        })

        // Asegurar que todos los musicianIds seleccionados tengan un registro en EventMusician
        for (const mId of musicianIds) {
          await db.eventMusician.upsert({
            where: { id: `${eventId}-${mId}` },
            create: {
              id: `${eventId}-${mId}`,
              eventId: eventId as string,
              musicianId: mId,
              status: "pending"
            },
            update: {} // No sobrescribir si ya existe y tiene status confirmed/rejected
          });
        }
      }

      // Obtener IDs finales de los asignados para notificar
      const targetMusicianIds: string[] = (await db.eventMusician.findMany({
        where: { eventId: eventId as string },
        select: { musicianId: true }
      })).map((em: any) => em.musicianId)

      // 6. Notificar a los músicos (template + confirmLink por músico) — solo si es la primera vez que se agenda
      if (isNewEvent) {
        const { resolveVenueLocationFields } = await import("@/lib/locations")
        const { deriveOperationalScheduleTimes, sanitizeMusicianNotes } = await import("@/lib/notifications/musician-gig-payload")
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
        const derivedTimes = deriveOperationalScheduleTimes({
          startTime: booking.startTime,
          arrivalTime: booking.arrivalTime,
          setupTime: booking.setupTime,
        })
        const cleanNotesForMusicians = sanitizeMusicianNotes(booking.musicianNotes)
        const gig = {
          clientName:       booking.clientName,
          date:             booking.requestedDate,
          guestCount:       booking.guestCount,
          ceremonyType:     booking.ceremonyType || booking.venueType,
          locationName:     resolvedLoc.locationName,
          address:          resolvedLoc.locationAddress,
          locationAddress:  resolvedLoc.locationAddress,
          mapsLink:         booking.mapsLink,
          arrivalTime:      derivedTimes.arrivalTime,
          setupTime:        derivedTimes.setupTime,
          performanceStart: booking.startTime,
          performanceEnd:   booking.endTime,
          dressCode:        booking.dressCode || "",
          musicianNotes:    cleanNotesForMusicians !== "Ninguna" ? cleanNotesForMusicians : "",
          packageName:      booking.packageName,
          isPublic:         booking.isPublic,
        }
        await notifyMusicians(eventId as string, gig, db, targetMusicianIds)
          .catch(e => console.error("notifyMusicians:", e))
      }
      
      // 7. Notificar al CLIENTE (Push Confirmation) — Solo si es la primera vez que se agenda
      if (!booking.eventId) {
        await dispatchNotification({
          type: "CLIENT_CONFIRMED",
          bookingId: bookingId
        }).catch(e => console.error("Error notificado cliente closure:", e))
      }

      revalidateEventRoutes({
        bookingId: booking.id,
        shortId: booking.shortId,
        eventId: eventId as string,
      })
      await safeSyncGoogleCalendar(eventId as string)

      return NextResponse.json({ success: true, eventId: eventId })
    }

    if (action === "cancel" || action === "reject") {
      await db.bookingRequest.update({
        where: { id: bookingId },
        data:  { status: "cancelado", adminNote: adminNote || null }
      })
      
      if (booking.eventId) {
        const event = await db.event.findUnique({
          where: { id: booking.eventId },
          select: { googleCalendarId: true }
        })
        if (event?.googleCalendarId) {
          try {
            const { deleteFromGoogleCalendar } = await import("@/lib/google-calendar")
            await deleteFromGoogleCalendar(event.googleCalendarId)
          } catch (calErr) {
            console.error("⚠️ Error borrando calendario al rechazar booking:", calErr)
          }
        }
        await db.event.update({
          where: { id: booking.eventId },
          data: { status: "cancelado", googleCalendarId: null }
        })
      }
      revalidateEventRoutes({
        bookingId: booking.id,
        shortId: booking.shortId,
        eventId: booking.eventId,
      })
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  } catch (error) {
    console.error("PATCH /api/booking:", error)
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}

// Actualizar campos de la cotización
export async function PUT(req: NextRequest) {
  try {
    const unauthorized = await requireAdmin()
    if (unauthorized) return unauthorized

    const { bookingId, ...updates } = await req.json()

    // 1. Limpiar data de entrada
    const dataToUpdate: any = {}
    if (updates.clientName !== undefined) dataToUpdate.clientName = updates.clientName
    if (updates.clientPhone !== undefined) dataToUpdate.clientPhone = updates.clientPhone
    if (updates.clientEmail !== undefined) dataToUpdate.clientEmail = updates.clientEmail
    if (updates.packageName)   dataToUpdate.packageName   = updates.packageName
    if (updates.guestCount)    dataToUpdate.guestCount    = parseInt(updates.guestCount)
    if (updates.venueType)     dataToUpdate.venueType     = updates.venueType
    if (updates.address) {
      dataToUpdate.address = updates.address
      // Parsear dirección para mantener en sincronía calle, número y colonia
      const parts = updates.address.split(",").map((p: string) => p.trim())
      if (parts.length > 0) {
        const firstPart = parts[0]
        const match = firstPart.match(/^(.*?)\s+(\d+[-a-zA-Z0-9]*)$/)
        if (match) {
          dataToUpdate.calle = match[1]
          dataToUpdate.numero = match[2]
        } else {
          dataToUpdate.calle = firstPart
          dataToUpdate.numero = ""
        }
      }
      if (parts.length > 1) {
        dataToUpdate.colonia = parts[1]
      } else {
        dataToUpdate.colonia = ""
      }
      if (parts.length > 2 && !updates.city) {
        dataToUpdate.municipio = parts[2]
      }
    }
    if (updates.city) {
      dataToUpdate.city = updates.city
      dataToUpdate.municipio = updates.city
    }
    if (updates.mapsLink)      dataToUpdate.mapsLink      = updates.mapsLink
    if (updates.requestedDate) {
      const parsed = parseMexicoNoonDate(updates.requestedDate)
      if (parsed) dataToUpdate.requestedDate = parsed
    }
    if (updates.isPublic !== undefined) dataToUpdate.isPublic = Boolean(updates.isPublic)
    if (updates.clientProvidesAudio !== undefined) dataToUpdate.clientProvidesAudio = Boolean(updates.clientProvidesAudio)
    if (updates.clientProvidesContract !== undefined) dataToUpdate.clientProvidesContract = Boolean(updates.clientProvidesContract)
    if (updates.startTime)     dataToUpdate.startTime     = updates.startTime
    if (updates.endTime)       dataToUpdate.endTime       = updates.endTime
    if (updates.baseAmount !== undefined && updates.baseAmount !== null && updates.baseAmount !== "") {
      dataToUpdate.baseAmount = parseFloat(updates.baseAmount)
    }
    if (updates.depositAmount !== undefined && updates.depositAmount !== null && updates.depositAmount !== "") {
      dataToUpdate.depositAmount = parseFloat(updates.depositAmount)
    }
    if (updates.viaticosAmount !== undefined && updates.viaticosAmount !== null && updates.viaticosAmount !== "") {
      dataToUpdate.viaticosAmount = parseFloat(updates.viaticosAmount)
    }
    if (updates.adminNote !== undefined) dataToUpdate.adminNote = updates.adminNote
    // Campos de Personalización
    if (updates.bandHours !== undefined)   dataToUpdate.bandHours   = parseInt(updates.bandHours)
    if (updates.djHours !== undefined)     dataToUpdate.djHours     = parseInt(updates.djHours)
    if (updates.isDjWithTvs !== undefined) dataToUpdate.isDjWithTvs = Boolean(updates.isDjWithTvs)
    if (updates.hasTemplete !== undefined) dataToUpdate.hasTemplete = Boolean(updates.hasTemplete)
    if (updates.hasPista !== undefined)    dataToUpdate.hasPista    = Boolean(updates.hasPista)
    if (updates.hasRobot !== undefined)    dataToUpdate.hasRobot    = Boolean(updates.hasRobot)
    if (updates.originalPrice !== undefined) dataToUpdate.originalPrice = parseFloat(updates.originalPrice)
    if (updates.discountAmount !== undefined) dataToUpdate.discountAmount = parseFloat(updates.discountAmount)

    const booking = await db.bookingRequest.update({
      where: { id: bookingId },
      data: dataToUpdate
    })

    // Sincronizar con ClientProfile si existe para no dejar datos huérfanos
    if (booking.clientId && (updates.clientName !== undefined || updates.clientPhone !== undefined || updates.clientEmail !== undefined)) {
      await db.clientProfile.update({
        where: { id: booking.clientId },
        data: {
          ...(updates.clientPhone !== undefined ? { whatsapp: updates.clientPhone } : {}),
          user: {
            update: {
              ...(updates.clientName !== undefined ? { name: updates.clientName } : {}),
              ...(updates.clientEmail !== undefined ? { email: updates.clientEmail } : {}),
            }
          }
        }
      })
    }

    // 2. Si tiene evento sincronizado, actualizarlo también
    if (booking.eventId) {
      const existingEvent = await db.event.findUnique({
        where: { id: booking.eventId },
        select: { locationId: true }
      })

      let locationId = existingEvent?.locationId

      const { findOrCreateLocation, resolveVenueLocationFields } = await import("@/lib/locations")
      const resolvedLoc = resolveVenueLocationFields({
        venueName: updates.venueName,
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
      })

      if (locationId) {
        const sharedCount = await db.event.count({
          where: { locationId, id: { not: booking.eventId } },
        })
        if (sharedCount > 0) {
          locationId = await findOrCreateLocation({
            name: resolvedLoc.locationName,
            address: resolvedLoc.locationAddress,
            city: booking.city || null,
            state: booking.state || "Estado de México",
            mapsLink: booking.mapsLink || null,
          })
        } else {
          await db.location.update({
            where: { id: locationId },
            data: {
              name: resolvedLoc.locationName,
              address: resolvedLoc.locationAddress,
              city: booking.city || null,
              state: booking.state || "Estado de México",
              mapsLink: booking.mapsLink || null,
            },
          })
        }
      } else if (booking.address || booking.city) {
        locationId = await findOrCreateLocation({
          name: resolvedLoc.locationName,
          address: resolvedLoc.locationAddress,
          city: booking.city || null,
          state: booking.state || "Estado de México",
          mapsLink: booking.mapsLink || null,
        })
      }

      const lineItems = await db.bookingLineItem.findMany({ where: { bookingRequestId: booking.id } })
      const lineItemsTotal = lineItems.reduce((acc, it) => acc + (it.lineTotal || (it.quantity * it.unitCost) || 0), 0)

      const financials = computeCanonicalFinancials({
        baseAmount: booking.baseAmount,
        viaticosAmount: booking.viaticosAmount || 0,
        additionalItemsTotal: lineItemsTotal,
        discountAmount: booking.discountAmount || 0,
        invoice: Boolean(booking.invoice),
        depositAmount: booking.depositAmount ?? undefined,
      })

      await db.event.update({
        where: { id: booking.eventId },
        data: {
          date:             booking.requestedDate,
          guestCount:       booking.guestCount,
          performanceStart: booking.startTime,
          performanceEnd:   booking.endTime,
          amount:           financials.subtotal,
          deposit:          financials.deposit,
          ivaAmount:        financials.ivaAmount,
          totalWithTax:     financials.totalWithTax,
          totalIncome:      financials.totalWithTax,
          balance:          financials.balance,
          invoice:          financials.invoice,
          venueType:        booking.venueType,
          mapsLink:         booking.mapsLink,
          isPublic:         booking.isPublic,
          clientProvidesAudio: booking.clientProvidesAudio,
          clientProvidesContract: booking.clientProvidesContract,
          musicianNotes:    booking.adminNote || null,
          ...(locationId ? { location: { connect: { id: locationId } } } : {})
        }
      })
    }

    revalidateEventRoutes({
      bookingId: booking.id,
      shortId: booking.shortId,
      eventId: booking.eventId,
    })
    await safeSyncGoogleCalendar(booking.eventId)

    return NextResponse.json({ success: true, booking })
  } catch (error) {
    console.error("PUT /api/booking:", error)
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 })
  }
}

// Eliminar/Cancelar cotización
export async function DELETE(req: NextRequest) {
  try {
    const unauthorized = await requireAdmin()
    if (unauthorized) return unauthorized

    const { searchParams } = new URL(req.url)
    const idParam = searchParams.get("id")
    if (!idParam) return NextResponse.json({ error: "IDs faltantes" }, { status: 400 })
    const ids = idParam.split(",").filter(Boolean)
    const results = []

    for (const rawId of ids) {
      const id = rawId.trim()
      if (!id) continue

      const booking = await db.bookingRequest.findFirst({
        where: {
          OR: [
            { id: id },
            { shortId: id.toUpperCase() }
          ]
        },
        include: { client: true }
      })

      if (!booking) {
        // Attempt legacy Quote deletion if no BookingRequest found
        const quote = await db.quote.findFirst({
          where: {
            OR: [
              { id: id }
            ]
          }
        })

        if (quote) {
          // Delete associated Event if exists (linked via quoteId)
          const event = await db.event.findFirst({ where: { quoteId: quote.id } })
          if (event) {
            if (event.googleCalendarId) {
              try {
                const { deleteFromGoogleCalendar } = await import("@/lib/notifications")
                await deleteFromGoogleCalendar(event.googleCalendarId)
              } catch (calErr) {
                console.error(`⚠️ Error borrando calendario para quote ${id}:`, calErr)
              }
            }
            await db.eventMusician.deleteMany({ where: { eventId: event.id } }).catch(() => {})
            await db.contract.deleteMany({ where: { eventId: event.id } }).catch(() => {})
            await db.payment.deleteMany({ where: { eventId: event.id } }).catch(() => {})
            await db.event.delete({ where: { id: event.id } }).catch(e => console.error(`Error delete event ${event.id}:`, e))
          }
          await db.quoteItem.deleteMany({ where: { quoteId: quote.id } }).catch(() => {})
          await db.quote.delete({ where: { id: quote.id } })
          results.push({ id, status: "deleted" })
          continue
        }
        results.push({ id, status: "not_found" })
        continue
      }

      const bookingId = booking.id

      // 1. Si tiene evento, borrar de Google Calendar si existe ID
      if (booking.eventId) {
        const event = await db.event.findUnique({
          where: { id: booking.eventId }
        })

        // 2. Borrar de Google Calendar si existe ID
        if (event?.googleCalendarId) {
          try {
            const { deleteFromGoogleCalendar } = await import("@/lib/notifications")
            await deleteFromGoogleCalendar(event.googleCalendarId)
          } catch (calErr) {
            console.error(`⚠️ Error borrando calendario para ${bookingId}:`, calErr)
          }
        }
      }

      // 2. Desvincular dependencias y limpiar datos para evitar Foreign Key Violations
      await db.$transaction([
        db.notification.updateMany({
          where: { bookingRequestId: bookingId },
          data: { bookingRequestId: null }
        }),
        db.payment.deleteMany({
          where: { bookingRequestId: bookingId }
        }),
        db.bookingLineItem.deleteMany({
          where: { bookingRequestId: bookingId }
        }),
        db.bookingRequest.update({
          where: { id: bookingId },
          data: { eventId: null }
        })
      ])

      // 3. Si tiene evento, borrarlo limpiando sus relaciones hijas
      if (booking.eventId) {
        await db.eventMusician.deleteMany({ where: { eventId: booking.eventId } }).catch(() => {})
        await db.contract.deleteMany({ where: { eventId: booking.eventId } }).catch(() => {})
        await db.payment.deleteMany({ where: { eventId: booking.eventId } }).catch(() => {})
        await db.event.delete({ where: { id: booking.eventId } }).catch(e => console.error(`Error delete event ${booking.eventId}:`, e))
      }

      // 4. Borrar el BookingRequest
      await db.bookingRequest.delete({ where: { id: bookingId } })
      results.push({ id, status: "deleted" })
    }

    revalidatePath("/admin/ventas")
    revalidatePath("/admin/eventos")
    revalidatePath("/admin/eventualidades")
    revalidatePath("/agenda")

    return NextResponse.json({ success: true, count: results.filter(r => r.status === "deleted").length })
  } catch (error) {
    console.error("DELETE /api/booking:", error)
    return NextResponse.json({ error: "Error al eliminar" }, { status: 500 })
  }
}

