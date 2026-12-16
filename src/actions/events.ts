"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { notifyMusicians, notifyEventCancellation } from "@/lib/notifications"
import { assignDefaultMusicians } from "@/lib/musicians"
import crypto from "crypto"
import { computeCanonicalFinancials, parseMexicoNoonDate, revalidateEventRoutes, safeSyncGoogleCalendar, syncBookingLifecycle } from "@/lib/events-sync"
import { isAdminOrAgent } from "@/lib/auth-guards"
import { executeCreatePastShow } from "@/lib/past-show"

export async function updateEventAction(id: string, _prev: unknown, formData: FormData) {
  try {
    const data = Object.fromEntries(formData.entries())
    const amount = parseFloat(data.amount as string || "0")

    const existingEvt = await db.event.findUnique({ 
      where: { id },
      include: { location: true, package: true, bookingRequest: true, client: { include: { user: true } } }
    })
    if (!existingEvt) {
      return { success: false, message: "Evento no encontrado" }
    }

    const hasDepositInForm = data.deposit !== undefined && data.deposit !== null && data.deposit !== ""
    const deposit = hasDepositInForm 
      ? Math.max(0, parseFloat(data.deposit as string || "0"))
      : Number(existingEvt.deposit || 0)

    const invoice = data.invoice === "on" || data.invoice === "true"

    let dateValue: Date | undefined = undefined
    if (data.date) {
      const parsedDate = parseMexicoNoonDate(data.date as string)
      if (!parsedDate) {
        return { success: false, message: "Fecha inválida proporcionada" }
      }
      dateValue = parsedDate
    }

    let finalLocationId = data.locationId as string

    // Si hay texto libre, usamos la nueva utilidad de consolidación
    const locationFreeName = data.locationFreeName as string
    const locationFree = data.locationFree as string
    const locationFreeCity = data.locationFreeCity as string
    if (locationFree || locationFreeName) {
      const { findOrCreateLocation } = await import("@/lib/locations")
      const locId = await findOrCreateLocation({
        name: locationFreeName || locationFree,
        address: locationFree || locationFreeName,
        city: locationFreeCity || null,
        mapsLink: data.mapsLink as string || null
      })
      if (locId) finalLocationId = locId
    }

    const ivaAmount = invoice ? Math.round(amount * 0.16 * 100) / 100 : 0
    const totalWithTax = amount + ivaAmount
    const totalIncome = parseFloat(data.totalIncome as string || "0") || totalWithTax
    const isCompleted = (data.status as string) === "completado" || existingEvt.status === "completado"
    const balance = isCompleted ? 0 : Math.max(0, totalWithTax - deposit)

    await db.event.update({
      where: { id },
      data: {
        date: dateValue,
        amount,
        deposit,
        balance,
        ivaAmount,
        totalIncome,
        paymentMethod: (data.paymentMethod as string) || (data.depositMethod as string) || null,
        paymentRef: (data.paymentRef as string) || null,
        status: (data.status as string) || "scheduled",
        performanceStart: (data.performanceStart as string) || null,
        startTime: (data.performanceStart as string) || null,
        performanceEnd: (data.performanceEnd as string) || null,
        arrivalTime: (data.arrivalTime as string) || null,
        setupTime: (data.setupTime as string) || null,
        ceremonyType: (data.ceremonyType as string) || "show",
        dressCode: (data.dressCode as string) || null,
        location: finalLocationId ? { connect: { id: finalLocationId } } : { disconnect: true },
        package: data.packageId ? { connect: { id: data.packageId as string } } : { disconnect: true },
        guestCount: parseInt(data.guestCount as string || "0"),
        invoice,
        totalWithTax,
        depositMethod: (data.depositMethod as string) || null,
        musicianNotes: (data.musicianNotes as string) || null,
        customName: (data.customName as string) || null,
        isPublic: data.isPublic === "on" || data.isPublic === "true",
        clientProvidesAudio: data.clientProvidesAudio === "on" || data.clientProvidesAudio === "true",
        clientProvidesContract: data.clientProvidesContract === "on" || data.clientProvidesContract === "true",
        mapsLink: (data.mapsLink as string) || null,
        source: (data.source as string) || "manual",
        bitacora: (data.bitacora as string) || null,
        audioEngineer: (data.audioEngineer as string) || null,
      }
    })

    // Sincronizar con Quote (Legacy) si existe
    const updatedEvent = await db.event.findUnique({ 
      where: { id },
      include: { location: true, package: true, bookingRequest: true, client: { include: { user: true } } }
    })

    // Sincronizar con ClientProfile si existe para mantener el dato maestro actualizado
    // (Eliminado: No debemos sobreescribir el nombre del cliente con data.customName que es el nombre del show)


    if (updatedEvent?.quoteId) {
      try {
        await db.quote.updateMany({
          where: { id: updatedEvent.quoteId },
          data: { 
            status: (data.status as string) || "scheduled"
          }
        })
      } catch (quoteErr) {
        console.warn("Could not sync legacy quote:", quoteErr)
      }
    }

    // Sincronizar con BookingRequest (Nuevo Funnel)
    const existingBooking = await db.bookingRequest.findUnique({ where: { eventId: id } })
    
    if (existingBooking) {
      const addressVal = updatedEvent?.location?.address || updatedEvent?.location?.name || (data.locationFree as string) || "Dirección manual"
      
      // Parsear dirección para mantener en sincronía calle, número y colonia
      let calle = ""
      let numero = ""
      let colonia = ""
      const parts = addressVal.split(",").map((p: string) => p.trim())
      if (parts.length > 0) {
        const firstPart = parts[0]
        const match = firstPart.match(/^(.*?)\s+(\d+[-a-zA-Z0-9]*)$/)
        if (match) {
          calle = match[1]
          numero = match[2]
        } else {
          calle = firstPart
          numero = ""
        }
      }
      if (parts.length > 1) {
        colonia = parts[1]
      }

      const parsedViaticos = (data.viaticosAmount !== undefined && data.viaticosAmount !== "")
        ? parseFloat(data.viaticosAmount as string || "0")
        : (existingBooking.viaticosAmount ?? 0)

      const parsedBase = (data.baseAmount !== undefined && data.baseAmount !== "")
        ? parseFloat(data.baseAmount as string || "0")
        : Math.max(0, amount - parsedViaticos)

      await db.bookingRequest.update({
        where: { eventId: id },
        data: {
          status: (data.status as string) || "scheduled",
          requestedDate: dateValue,
          startTime: (data.performanceStart as string) || "21:00",
          endTime: (data.performanceEnd as string) || "23:00",
          baseAmount: parsedBase,
          depositAmount: deposit,
          venueType: (data.ceremonyType as string) || "salon",
          clientName: (data.clientName as string) || (data.customName as string) || undefined,
          clientPhone: (data.clientPhone as string) || undefined,
          clientEmail: (data.clientEmail as string) || undefined,
          bandHours: data.bandHours ? parseInt(data.bandHours as string) : undefined,
          djHours: data.djHours ? parseInt(data.djHours as string) : undefined,
          isDjWithTvs: data.isDjWithTvs === "on" || data.isDjWithTvs === "true",
          hasTemplete: data.hasTemplete === "on" || data.hasTemplete === "true",
          hasPista: data.hasPista === "on" || data.hasPista === "true",
          hasRobot: data.hasRobot === "on" || data.hasRobot === "true",
          clientProvidesAudio: data.clientProvidesAudio === "on" || data.clientProvidesAudio === "true",
          clientProvidesContract: data.clientProvidesContract === "on" || data.clientProvidesContract === "true",
          originalPrice: data.originalPrice ? parseFloat(data.originalPrice as string) : undefined,
          discountAmount: data.discountAmount ? parseFloat(data.discountAmount as string) : undefined,
          isPublic: data.isPublic === "on" || data.isPublic === "true",
          adminNote: (data.musicianNotes as string) || undefined,
          address: addressVal,
          calle,
          numero,
          colonia,
          municipio: updatedEvent?.location?.city || "CDMX",
          city: updatedEvent?.location?.city || "CDMX",
          state: updatedEvent?.location?.state || "México",
          mapsLink: updatedEvent?.location?.mapsLink || (data.mapsLink as string) || null,
          viaticosAmount: parsedViaticos,
          distanceKm: data.distanceKm !== undefined ? (parseFloat(data.distanceKm as string || "0") || null) : existingBooking.distanceKm,
          durationSec: data.durationSec !== undefined ? (parseInt(data.durationSec as string || "0") || null) : existingBooking.durationSec,
          tollCost: data.tollCost !== undefined ? (parseFloat(data.tollCost as string || "0") || null) : existingBooking.tollCost,
          fuelCost: data.fuelCost !== undefined ? (parseFloat(data.fuelCost as string || "0") || null) : existingBooking.fuelCost,
          requiresManualQuote: data.requiresManualQuote !== undefined ? (data.requiresManualQuote === "true") : existingBooking.requiresManualQuote,
          arrivalTime: (data.arrivalTime as string) || null,
          setupTime: (data.setupTime as string) || null,
          dressCode: (data.dressCode as string) || null,
          musicianNotes: (data.musicianNotes as string) || null,
          ...(data.status === "completado" ? { paymentStatus: "paid" } : {})
        }
      })
    } else {
      // Si no existe, lo creamos (Self-healing)
      const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase()
      const shortId = `VND-${randomHex}`
      
      const evt = await db.event.findUnique({ 
        where: { id },
        include: { location: true, package: true, client: { include: { user: true } } }
      })

      if (evt) {
        const healViaticos = parseFloat(data.viaticosAmount as string || "0")
        const healBase = (data.baseAmount !== undefined && data.baseAmount !== "")
          ? parseFloat(data.baseAmount as string || "0")
          : Math.max(0, evt.amount - healViaticos)

        await db.bookingRequest.create({
          data: {
            shortId,
            eventId: id,
            clientId: evt.clientId,
            clientName: evt.customName || evt.client?.user?.name || "Sin Nombre",
            clientPhone: evt.client?.whatsapp || "",
            clientEmail: evt.client?.user?.email || "",
            requestedDate: evt.date,
            startTime: evt.performanceStart || "21:00",
            endTime: evt.performanceEnd || "23:00",
            packageName: evt.package?.name || "Paquete Personalizado",
            packageId: evt.packageId,
            baseAmount: healBase,
            viaticosAmount: healViaticos,
            depositAmount: evt.deposit,
            paymentMethod: evt.paymentMethod || "transfer",
            status: evt.status,
            source: "manual",
            venueType: evt.ceremonyType || "salon",
            address: evt.location?.name || "Dirección manual",
            city: evt.location?.city || "CDMX",
            arrivalTime: evt.arrivalTime,
            setupTime: evt.setupTime,
            dressCode: evt.dressCode,
            musicianNotes: evt.musicianNotes,
          }
        })
      }
    }

    // 3. Gestionar Músicos (Si se proporcionan IDs)
    const musicianIds = formData.getAll("musicianIds") as string[]
    if (musicianIds.length > 0) {
      // Borrar anteriores para reemplazarlos
      await db.eventMusician.deleteMany({ where: { eventId: id } })
      for (const mId of musicianIds) {
        await db.eventMusician.create({
          data: {
            id: `${id}-${mId}`,
            eventId: id,
            musicianId: mId,
            status: "pending"
          }
        })
      }
    }

    revalidateEventRoutes({
      bookingId: existingBooking?.id,
      shortId: existingBooking?.shortId,
      eventId: id,
    })

    // Notificación automática
    const shouldNotify = (data.sendNotification === "on" || data.sendNotification === "true")

    if (shouldNotify && updatedEvent) {
      // ASEGURAR QUE HAYA MÚSICOS: Si no hay músicos asignados, intentar asignar los titulares por default
      const currentMusicians = await db.eventMusician.count({ where: { eventId: id } })
      if (currentMusicians === 0) {
        console.log(`🤖 updateEventAction: No se encontraron músicos para el evento ${id}. Asignando titulares por default...`)
        await assignDefaultMusicians(id, db).catch(e => console.error("Error auto-assigning musicians in updateEventAction:", e))
      }

      const gigDetails = {
        clientName: updatedEvent.client?.user?.name || updatedEvent.bookingRequest?.clientName || "Sin Nombre",
        eventName: updatedEvent.customName || "Evento Vendetta",
        date: dateValue || updatedEvent.date,
        ceremonyType: updatedEvent.ceremonyType,
        guestCount: updatedEvent.guestCount || 0,
        locationName: updatedEvent.location?.name || locationFree || updatedEvent.bookingRequest?.address || "Por definir",
        mapsLink: updatedEvent.location?.mapsLink || updatedEvent.mapsLink || "",
        address: updatedEvent.location?.address || locationFree || updatedEvent.bookingRequest?.address || "",
        locationAddress: updatedEvent.location?.address || locationFree || updatedEvent.bookingRequest?.address || "",
        performanceStart: updatedEvent.performanceStart,
        performanceEnd: updatedEvent.performanceEnd,
        arrivalTime: (data.arrivalTime as string) || updatedEvent.arrivalTime,
        setupTime: (data.setupTime as string) || updatedEvent.setupTime,
        dressCode: (data.dressCode as string) || updatedEvent.dressCode,
        musicianNotes: updatedEvent.musicianNotes,
        isPublic: updatedEvent.isPublic,
        packageName: updatedEvent.package?.name || "Paquete Personalizado"
      }
      // LOG DE INTENTO (Breadcrumb)
      await db.notification.create({
        data: {
          type: "SYSTEM_DEBUG",
          channel: "log",
          message: `Intentando notificar evento ${id}. Músicos encontrados en count: ${currentMusicians}`,
          status: "info"
        }
      }).catch(() => {})

      const notifyMusicianIds = formData.getAll("notifyMusicianIds") as string[]
      // Añadir ingeniero de audio si está seleccionado en el formulario
      const engineerId = data.audioEngineer as string
      if (engineerId) notifyMusicianIds.push(engineerId)
      await notifyMusicians(id, gigDetails, db, notifyMusicianIds)
    }

    if ((data.status as string) === "cancelado") {
      console.log(`⚠️ updateEventAction: Detectada cancelación para evento ${id}. Notificando...`)
      await notifyEventCancellation(id, db).catch(e => console.error("Error sending cancellation notifications:", e))
    }

    // Sincronizar con Google Calendar de forma asíncrona
    const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
    syncEventToGoogleCalendar(id).catch(e => console.error("Error syncing to Google Calendar:", e))

    return { 
      success: true, 
      message: "Evento actualizado correctamente",
      gigMessage: shouldNotify ? "Mensaje de convocatoria enviado por WhatsApp." : undefined
    }
  } catch (error: unknown) {
    console.error("Error updating event:", error)
    const msg = error instanceof Error ? error.message : "Error desconocido"
    return { success: false, message: `Error al actualizar: ${msg}` }
  }
}

export async function deleteEventAction(id: string) {
  try {
    const event = await db.event.findUnique({ where: { id } })
    if (event?.googleCalendarId) {
      const { deleteFromGoogleCalendar } = await import("@/lib/google-calendar")
      await deleteFromGoogleCalendar(event.googleCalendarId).catch(e => console.error("Error deleting from Google Calendar:", e))
    }
    await db.event.delete({
      where: { id }
    })
    revalidatePath("/admin/eventos")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    console.error("Error deleting event:", error)
    return { success: false, error: "Error al eliminar el evento" }
  }
}

export async function createEventAction(_prev: unknown, formData: FormData) {
  try {
    const data = Object.fromEntries(formData.entries())
    const amount = parseFloat(data.amount as string || "0")
    const deposit = parseFloat(data.deposit as string || "0")
    const invoiceCreate = data.invoice === "on" || data.invoice === "true"
    
    let finalLocationId = data.locationId as string

    // Automación de catálogo de ubicaciones con nueva utilidad
    const locationFreeName = data.locationFreeName as string
    const locationFree = data.locationFree as string
    const locationFreeCity = data.locationFreeCity as string
    if (locationFree || locationFreeName) {
      const { findOrCreateLocation } = await import("@/lib/locations")
      const locId = await findOrCreateLocation({
        name: locationFreeName || locationFree,
        address: locationFree || locationFreeName,
        city: locationFreeCity || null,
        mapsLink: data.mapsLink as string || null
      })
      if (locId) finalLocationId = locId
    }

    const normalizedEventDate = parseMexicoNoonDate(data.date as string)
    if (!normalizedEventDate) {
      return { success: false, message: "Fecha inválida proporcionada" }
    }

    const quoteId = crypto.randomUUID()
    const targetClientId = (data.clientId as string)
    
    if (targetClientId) {
      await db.quote.create({
        data: {
          id: quoteId,
          clientId: targetClientId,
          status: (data.status as string) || "scheduled",
          totalEstimated: amount,
          guestCount: parseInt(data.guestCount as string || "0"),
          ceremonyType: (data.ceremonyType as string) || "show",
          notes: (data.adminNote as string) || (data.musicianNotes as string) || "",
          eventDate: normalizedEventDate,
          items: {
            create: [
              {
                description: `Evento Manual: ${data.customName || "Sin Nombre"}`,
                quantity: 1,
                unitCost: amount
              }
            ]
          }
        }
      })
    }

    const ivaAmount = invoiceCreate ? Math.round(amount * 0.16 * 100) / 100 : 0
    const totalWithTax = amount + ivaAmount
    const totalIncome = parseFloat(data.totalIncome as string || "0") || totalWithTax
    const balance = Math.max(0, totalWithTax - deposit)

    const event = await db.event.create({
      data: {
        quoteId: targetClientId ? quoteId : null,
        clientId: targetClientId || null,
        date: normalizedEventDate,
        amount,
        deposit,
        balance,
        ivaAmount,
        totalWithTax,
        totalIncome,
        paymentMethod: (data.paymentMethod as string) || (data.depositMethod as string) || null,
        paymentRef: (data.paymentRef as string) || null,
        ceremonyType: (data.ceremonyType as string) || "show",
        guestCount: parseInt(data.guestCount as string || "0"),
        locationId: finalLocationId || null,
        performanceStart: (data.performanceStart as string) || null,
        startTime: (data.performanceStart as string) || null,
        performanceEnd: (data.performanceEnd as string) || null,
        arrivalTime: (data.arrivalTime as string) || null,
        setupTime: (data.setupTime as string) || null,
        dressCode: (data.dressCode as string) || null,
        status: (data.status as string) === "scheduled" ? "agendado" : (data.status as string) || "agendado",
        musicianNotes: (data.musicianNotes as string) || null,
        invoice: invoiceCreate,
        depositMethod: (data.depositMethod as string) || null,
        customName: (data.customName as string) || null,
        isPublic: data.isPublic === "on" || data.isPublic === "true",
        clientProvidesAudio: data.clientProvidesAudio === "on" || data.clientProvidesAudio === "true",
        clientProvidesContract: data.clientProvidesContract === "on" || data.clientProvidesContract === "true",
        mapsLink: (data.mapsLink as string) || null,
        source: (data.source as string) || "manual",
        bitacora: (data.bitacora as string) || null,
        audioEngineer: (data.audioEngineer as string) || null,
      },
      include: {
        client: { include: { user: true } },
        location: true,
      }
    })

    // [NUEVO] Crear BookingRequest para que aparezca en el Centro de Ventas
    const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase()
    const shortId = `VND-${randomHex}`
    
    // Obtener nombre del paquete
    let packageName = "Paquete Personalizado"
    if (data.packageId) {
      const pkg = await db.package.findUnique({ where: { id: data.packageId as string } })
      if (pkg) packageName = pkg.name
    }

    // Obtener info del cliente para el booking
    let clientName = (data.clientName as string) || (data.customName as string) || "Sin Nombre"
    let clientPhone = (data.clientPhone as string) || ""
    let clientEmail = (data.clientEmail as string) || ""
    
    if (targetClientId && !data.clientName) {
      const fullClient = await db.clientProfile.findUnique({ 
        where: { id: targetClientId },
        include: { user: true }
      })
      if (fullClient) {
        clientName = fullClient.user.name || clientName
        clientPhone = fullClient.whatsapp || ""
        clientEmail = fullClient.user.email || ""
      }
    }

    const bookingRequestId = data.bookingRequestId as string
    const addressVal = (data.locationFree as string) || event.location?.address || "Dirección manual"
    
    // Parsear dirección para mantener en sincronía calle, número y colonia
    let calle = ""
    let numero = ""
    let colonia = ""
    const parts = addressVal.split(",").map((p: string) => p.trim())
    if (parts.length > 0) {
      const firstPart = parts[0]
      const match = firstPart.match(/^(.*?)\s+(\d+[-a-zA-Z0-9]*)$/)
      if (match) {
        calle = match[1]
        numero = match[2]
      } else {
        calle = firstPart
        numero = ""
      }
    }
    if (parts.length > 1) {
      colonia = parts[1]
    }

    if (bookingRequestId) {
      await db.bookingRequest.update({
        where: { id: bookingRequestId },
        data: {
          eventId: event.id,
          clientId: targetClientId || null,
          clientName,
          clientPhone,
          clientEmail,
          requestedDate: event.date,
          startTime: event.performanceStart || "21:00",
          endTime: event.performanceEnd || "23:00",
          packageName,
          packageId: (data.packageId as string) || null,
          baseAmount: amount,
          depositAmount: deposit,
          paymentMethod: (data.paymentMethod as string) || "transfer",
          status: event.status === "scheduled" ? "agendado" : event.status,
          adminNote: (data.musicianNotes as string) || "",
          venueType: (data.ceremonyType as string) || "salon",
          address: addressVal,
          calle,
          numero,
          colonia,
          municipio: event.location?.city || "CDMX",
          city: event.location?.city || "CDMX",
          state: event.location?.state || "México",
          mapsLink: event.location?.mapsLink || (data.mapsLink as string) || null,
          isPublic: event.isPublic,
          viaticosAmount: parseFloat(data.viaticosAmount as string || "0"),
          distanceKm: parseFloat(data.distanceKm as string || "0") || null,
          durationSec: parseInt(data.durationSec as string || "0") || null,
          tollCost: parseFloat(data.tollCost as string || "0") || null,
          fuelCost: parseFloat(data.fuelCost as string || "0") || null,
          requiresManualQuote: data.requiresManualQuote === "true",
          bandHours: data.bandHours ? parseInt(data.bandHours as string) : 0,
          djHours: data.djHours ? parseInt(data.djHours as string) : 0,
          isDjWithTvs: data.isDjWithTvs === "on" || data.isDjWithTvs === "true",
          hasTemplete: data.hasTemplete === "on" || data.hasTemplete === "true",
          hasPista: data.hasPista === "on" || data.hasPista === "true",
          hasRobot: data.hasRobot === "on" || data.hasRobot === "true",
          clientProvidesAudio: data.clientProvidesAudio === "on" || data.clientProvidesAudio === "true",
          clientProvidesContract: data.clientProvidesContract === "on" || data.clientProvidesContract === "true",
          originalPrice: data.originalPrice ? parseFloat(data.originalPrice as string) : 0,
          discountAmount: data.discountAmount ? parseFloat(data.discountAmount as string) : 0,
          arrivalTime: (data.arrivalTime as string) || null,
          setupTime: (data.setupTime as string) || null,
          dressCode: (data.dressCode as string) || null,
          musicianNotes: (data.musicianNotes as string) || null,
        }
      })
    } else {
      await db.bookingRequest.create({
        data: {
          shortId,
          eventId: event.id,
          clientId: targetClientId || null,
          clientName,
          clientPhone,
          clientEmail,
          requestedDate: event.date,
          startTime: event.performanceStart || "21:00",
          endTime: event.performanceEnd || "23:00",
          packageName,
          packageId: (data.packageId as string) || null,
          baseAmount: amount,
          depositAmount: deposit,
          paymentMethod: (data.paymentMethod as string) || "transfer",
          status: event.status === "scheduled" ? "agendado" : event.status,
          source: "manual",
          adminNote: (data.musicianNotes as string) || "",
          venueType: (data.ceremonyType as string) || "salon",
          address: addressVal,
          calle,
          numero,
          colonia,
          municipio: event.location?.city || "CDMX",
          city: event.location?.city || "CDMX",
          state: event.location?.state || "México",
          isPublic: event.isPublic,
          viaticosAmount: parseFloat(data.viaticosAmount as string || "0"),
          distanceKm: parseFloat(data.distanceKm as string || "0") || null,
          durationSec: parseInt(data.durationSec as string || "0") || null,
          tollCost: parseFloat(data.tollCost as string || "0") || null,
          fuelCost: parseFloat(data.fuelCost as string || "0") || null,
          requiresManualQuote: data.requiresManualQuote === "true",
          bandHours: data.bandHours ? parseInt(data.bandHours as string) : 0,
          djHours: data.djHours ? parseInt(data.djHours as string) : 0,
          isDjWithTvs: data.isDjWithTvs === "on" || data.isDjWithTvs === "true",
          hasTemplete: data.hasTemplete === "on" || data.hasTemplete === "true",
          hasPista: data.hasPista === "on" || data.hasPista === "true",
          hasRobot: data.hasRobot === "on" || data.hasRobot === "true",
          clientProvidesAudio: data.clientProvidesAudio === "on" || data.clientProvidesAudio === "true",
          clientProvidesContract: data.clientProvidesContract === "on" || data.clientProvidesContract === "true",
          originalPrice: data.originalPrice ? parseFloat(data.originalPrice as string) : 0,
          discountAmount: data.discountAmount ? parseFloat(data.discountAmount as string) : 0,
          arrivalTime: (data.arrivalTime as string) || null,
          setupTime: (data.setupTime as string) || null,
          dressCode: (data.dressCode as string) || null,
          musicianNotes: (data.musicianNotes as string) || null,
        }
      })
    }

    // Gestionar Músicos (Si se proporcionan IDs)
    const musicianIds = formData.getAll("musicianIds") as string[]
    if (musicianIds.length > 0) {
      for (const mId of musicianIds) {
        await db.eventMusician.create({
          data: {
            id: `${event.id}-${mId}`,
            eventId: event.id,
            musicianId: mId,
            status: "pending"
          }
        })
      }
    } else {
      // Asignar automáticamente los músicos titulares al evento si no se pasaron IDs
      await assignDefaultMusicians(event.id, db)
    }

    // Sincronizar con Quote (Legacy) si existe
    if (event.quoteId) {
      await db.quote.update({
        where: { id: event.quoteId },
        data: { 
          status: (data.status as string) || "scheduled"
        }
      })
    }

    // Sincronizar con BookingRequest (Nuevo Funnel)
    await db.bookingRequest.updateMany({
      where: { eventId: event.id },
      data: {
        status: (data.status as string) || "scheduled",
        ...(data.status === "completado" ? { paymentStatus: "paid" } : {})
      }
    })

    revalidateEventRoutes({
      bookingId: bookingRequestId,
      eventId: event.id,
    })

    // Notificación automática
    const shouldNotify = (data.sendNotification === "on" || data.sendNotification === "true")

    if (shouldNotify) {
      // ASEGURAR QUE HAYA MÚSICOS
      await assignDefaultMusicians(event.id, db).catch(e => console.error("Error auto-assigning musicians in createEventAction:", e))
      
      const gigDetails = {
        clientName: event.client?.user?.name || clientName || "Sin Nombre",
        eventName: event.customName || "Evento Vendetta",
        date: event.date,
        ceremonyType: event.ceremonyType,
        guestCount: event.guestCount || 0,
        locationName: event.location?.name || locationFree || "Por definir",
        mapsLink: event.location?.mapsLink || event.mapsLink || "",
        address: event.location?.address || locationFree || "",
        locationAddress: event.location?.address || locationFree || "",
        performanceStart: event.performanceStart,
        performanceEnd: event.performanceEnd,
        arrivalTime: event.arrivalTime,
        setupTime: event.setupTime,
        dressCode: event.dressCode,
        musicianNotes: event.musicianNotes,
        isPublic: event.isPublic,
        packageName: packageName
      }
      // Construir lista de IDs a notificar (ingeniero + músicos explícitos)
      const targetIds: string[] = []
      const engineerId = data.audioEngineer as string
      if (engineerId) targetIds.push(engineerId)
      const extraNotifyIds = formData.getAll("notifyMusicianIds") as string[]
      if (extraNotifyIds.length) targetIds.push(...extraNotifyIds)
      await notifyMusicians(event.id, gigDetails, db, targetIds.length ? targetIds : undefined)
    }

    // Sincronizar con Google Calendar de forma asíncrona
    const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
    syncEventToGoogleCalendar(event.id).catch(e => console.error("Error syncing to Google Calendar:", e))

    return { 
      success: true, 
      message: "Evento creado exitosamente", 
      eventId: event.id,
      gigMessage: shouldNotify ? "Mensaje de convocatoria enviado por WhatsApp." : undefined
    }
  } catch (error: unknown) {
    console.error("Error creating event:", error)
    const msg = error instanceof Error ? error.message : "Error desconocido"
    return { success: false, message: `Error al crear el evento: ${msg}` }
  }
}

export async function notifyEventAction(id: string) {
  try {
    const event = await db.event.findUnique({
      where: { id },
      include: { location: true, package: true, bookingRequest: true, client: { include: { user: true } } }
    })

    if (!event) return { success: false, error: "Evento no encontrado" }

    const gigDetails = {
      clientName: event.client?.user?.name || event.bookingRequest?.clientName || "Sin Nombre",
      eventName: event.customName || "Evento Vendetta",
      date: event.date,
      ceremonyType: event.ceremonyType,
      guestCount: event.guestCount || 0,
      locationName: event.location?.name || event.bookingRequest?.address || "Por definir",
      mapsLink: event.location?.mapsLink || event.mapsLink || "",
      address: event.location?.address || event.bookingRequest?.address || "",
      locationAddress: event.location?.address || event.bookingRequest?.address || "",
      performanceStart: event.performanceStart,
      performanceEnd: event.performanceEnd,
      arrivalTime: event.arrivalTime,
      setupTime: event.setupTime,
      dressCode: event.dressCode,
      musicianNotes: event.musicianNotes,
      isPublic: event.isPublic,
      packageName: event.package?.name || "Paquete Personalizado"
    }

    // Enviamos la notificación real
    await notifyMusicians(id, gigDetails, db)

    await db.event.update({
      where: { id },
      data: { notificationSent: true }
    })

    revalidatePath("/admin/eventos")
    revalidatePath("/admin/eventualidades")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    console.error("Error notifying event:", error)
    return { success: false }
  }
}

/**
 * Acción rápida para cambiar el estatus desde la tabla
 */
export async function updateEventStatusAction(id: string, newStatus: string) {
  try {
    const event = await db.event.update({
      where: { id },
      data: { 
        status: newStatus,
        ...(newStatus === "completado" ? { balance: 0 } : {})
      }
    })

    // Sincronizar con Quote (Legacy) si existe de forma segura
    if (event.quoteId) {
      try {
        await db.quote.updateMany({
          where: { id: event.quoteId },
          data: { status: newStatus }
        })
      } catch (quoteErr) {
        console.warn("Could not sync legacy quote status:", quoteErr)
      }
    }

    // Sincronizar con BookingRequest (Nuevo Funnel)
    try {
      const existingBooking = await db.bookingRequest.findUnique({ where: { eventId: id } })
      
      if (existingBooking) {
        await db.bookingRequest.update({
          where: { id: existingBooking.id },
          data: { 
            status: newStatus,
            ...(newStatus === "completado" ? { paymentStatus: "paid" } : {})
          }
        })
      } else {
        // Si no existe, comprobamos si podemos crear un BookingRequest vinculado (Self-healing)
        const evt = await db.event.findUnique({ 
          where: { id },
          include: { location: true, package: true, client: { include: { user: true } } }
        })

        if (evt) {
          const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase()
          const shortId = `VND-${randomHex}`
          
          let validClientId: string | null = null
          if (evt.clientId) {
            const clientExists = await db.clientProfile.findUnique({ where: { id: evt.clientId } })
            if (clientExists) validClientId = evt.clientId
          }

          await db.bookingRequest.create({
            data: {
              shortId,
              eventId: id,
              clientId: validClientId,
              clientName: evt.customName || evt.client?.user?.name || "Sin Nombre",
              clientPhone: evt.client?.whatsapp || "",
              clientEmail: evt.client?.user?.email || "",
              requestedDate: evt.date,
              startTime: evt.performanceStart || "21:00",
              endTime: evt.performanceEnd || "23:00",
              packageName: evt.package?.name || "Paquete Personalizado",
              packageId: evt.packageId,
              baseAmount: evt.amount,
              depositAmount: evt.deposit,
              paymentMethod: evt.paymentMethod || "transfer",
              paymentStatus: newStatus === "completado" ? "paid" : "pending",
              status: newStatus,
              source: "manual",
              venueType: evt.ceremonyType || "salon",
              address: evt.location?.name || "Dirección manual",
              city: evt.location?.city || "CDMX",
            }
          })
        }
      }
    } catch (bookingErr) {
      console.warn("Could not sync booking request status:", bookingErr)
    }

    if (newStatus === "agendado") {
      // 1. Asignar automáticamente los músicos titulares si es necesario
      await assignDefaultMusicians(id, db).catch(e => console.error("Error auto-assigning musicians:", e))
    }

    if (newStatus === "cancelado") {
      console.log(`⚠️ updateEventStatusAction: Detectada cancelación para evento ${id}. Notificando...`)
      await notifyEventCancellation(id, db).catch(e => console.error("Error sending cancellation notifications:", e))
    }

    revalidatePath("/admin/eventualidades")
    revalidatePath("/admin/eventos")
    revalidatePath("/admin/finanzas")
    revalidatePath("/admin/ventas")
    revalidatePath("/admin")
    revalidatePath("/agenda")
    revalidatePath("/")

    // Sincronizar con Google Calendar de forma asíncrona
    try {
      const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
      syncEventToGoogleCalendar(id).catch(e => console.error("Error syncing to Google Calendar:", e))
    } catch (calErr) {
      console.warn("Calendar sync trigger warning:", calErr)
    }
    
    return { success: true }
  } catch (error: any) {
    console.error("Error updating event status:", error)
    return { success: false, error: error?.message || "No se pudo actualizar el estatus" }
  }
}
export async function notifySingleMusicianAction(eventId: string, musicianId: string) {
  try {
    const event = await db.event.findUnique({
      where: { id: eventId },
      include: { location: true, package: true, bookingRequest: true, client: { include: { user: true } } }
    })

    if (!event) return { success: false, error: "Evento no encontrado" }

    const gigDetails = {
      clientName: event.client?.user?.name || event.bookingRequest?.clientName || "Sin Nombre",
      eventName: event.customName || "Evento Vendetta",
      date: event.date,
      ceremonyType: event.ceremonyType,
      guestCount: event.guestCount || 0,
      locationName: event.location?.name || event.bookingRequest?.address || "Por definir",
      mapsLink: event.location?.mapsLink || event.mapsLink || "",
      address: event.location?.address || event.bookingRequest?.address || "",
      locationAddress: event.location?.address || event.bookingRequest?.address || "",
      performanceStart: event.performanceStart,
      performanceEnd: event.performanceEnd,
      arrivalTime: event.arrivalTime,
      setupTime: event.setupTime,
      dressCode: event.dressCode,
      musicianNotes: event.musicianNotes,
      isPublic: event.isPublic,
      packageName: event.package?.name || "Paquete Personalizado"
    }

    await notifyMusicians(eventId, gigDetails, db, [musicianId])

    return { success: true }
  } catch (error) {
    console.error("Error notifying musician:", error)
    return { success: false, error: "Error al enviar notificación" }
  }
}

import { calculateQuoteTotals, calculateEventHours, AdditionalLineItem } from "@/lib/pricing"
import { normalizeClientEmail, normalizeClientPhone } from "@/lib/clients"
import { getValidMapsLink } from "@/lib/locations"
import { auth } from "@/lib/auth"
import { createUnifiedQuote, convertQuoteToEvent } from "@/lib/quote-service"
import { saveUnifiedEventQuoteSchema, type SaveUnifiedEventQuotePayload } from "@/lib/schemas/events"
import { normalizeTimeTo24h, addMinutesToTime } from "@/lib/inquiry-parser"

export async function saveUnifiedEventQuoteAction(rawPayload: unknown) {
  try {
    // 1. Autorización administrativa estricta
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado. Se requiere sesión de administrador." }
    }

    // 2. Validación en runtime con Zod
    const parsed = saveUnifiedEventQuoteSchema.safeParse(rawPayload)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]?.message || "Datos del formulario inválidos"
      return { success: false, error: issue }
    }

    const val = parsed.data
    const dateObj = parseMexicoNoonDate(val.eventDate)
    if (!dateObj) {
      return { success: false, error: "Fecha del evento inválida" }
    }

    // 3. Cálculo canónico y validación de anticipo solicitado
    const totals = calculateQuoteTotals({
      basePrice: val.basePrice,
      viaticosAmount: val.viaticosAmount,
      discountAmount: val.discountAmount,
      additionalItems: val.additionalItems as AdditionalLineItem[],
      invoice: val.invoice,
      depositAmount: val.depositAmount
    })

    if (totals.depositExceedsTotal) {
      return {
        success: false,
        error: totals.depositError || `El anticipo solicitado ($${totals.depositAmount}) no puede superar el total ($${totals.totalAmount})`
      }
    }

    // 4. Ejecución atómica mediante syncBookingLifecycle en modo edición (si existe BookingRequest) o createUnifiedQuote en creación
    if (val.mode === "edit" && val.targetId) {
      const targetBooking = await db.bookingRequest.findFirst({
        where: {
          OR: [
            { id: val.targetId },
            { shortId: val.targetId.toUpperCase() },
            { eventId: val.targetId },
          ],
        },
        select: { id: true },
      })

      if (targetBooking) {
        const normStart = val.startTime ? normalizeTimeTo24h(val.startTime) : "21:00"
        const normEnd = val.endTime ? normalizeTimeTo24h(val.endTime) : (normStart ? addMinutesToTime(normStart, 120) : "23:00")
        const finalArrival = val.arrivalTime?.trim() ? normalizeTimeTo24h(val.arrivalTime) : (normStart ? addMinutesToTime(normStart, -60) : "20:00")
        const finalSetup = val.setupTime?.trim() ? normalizeTimeTo24h(val.setupTime) : (normStart ? addMinutesToTime(normStart, -10) : "20:50")

        const syncRes = await syncBookingLifecycle(targetBooking.id, {
          clientId: val.clientId,
          clientName: val.clientName,
          clientPhone: val.clientPhone,
          clientEmail: val.clientEmail,
          clientCity: val.clientCity,
          customName: val.customName.trim(),
          isPublic: Boolean(val.isPublic),
          ceremonyType: val.ceremonyType || "boda",
          requestedDate: dateObj,
          startTime: normStart,
          endTime: normEnd,
          bandHours: val.bandHours !== undefined && val.bandHours !== null
            ? val.bandHours
            : (normStart && normEnd ? calculateEventHours(normStart, normEnd) : (val.packageId ? 2 : 0)),
          arrivalTime: finalArrival,
          setupTime: finalSetup,
          guestCount: val.guestCount || 0,
          dressCode: val.dressCode || "formal",
          musicianNotes: val.musicianNotes || null,
          audioEngineer: val.audioEngineer || null,
          locationId: val.locationId,
          venueName: val.venueName,
          venueAddress: val.venueAddress,
          venueCity: val.venueCity,
          venueState: val.venueState,
          mapsLink: val.mapsLink,
          packageId: val.packageId,
          packageName: val.packageName,
          baseShowPrice: val.basePrice,
          viaticosAmount: val.viaticosAmount ?? 0,
          discountAmount: val.discountAmount ?? 0,
          applyIva: Boolean(val.invoice),
          depositOverride: val.depositAmount,
          validateDepositMax: true,
          lineItems: val.additionalItems.map((item, idx) => ({
            description: item.description,
            quantity: item.quantity,
            unitCost: item.unitCost,
            lineTotal: item.quantity * item.unitCost,
            order: item.order ?? idx,
          })),
          clientProvidesAudio: Boolean(val.clientProvidesAudio),
          clientProvidesContract: Boolean(val.clientProvidesContract),
          status: val.status,
          ...(val.status === "completado" ? { paymentStatus: "paid" } : {}),
        })

        revalidatePath("/admin/prospectos")
        revalidatePath("/admin/clientes")

        return {
          success: true,
          id: val.targetId,
          bookingId: syncRes.bookingId,
          eventId: syncRes.eventId,
        }
      }
    }

    const result = await db.$transaction(async (tx) => {
      // A. Resolución / creación de Cliente dentro de la transacción
      let finalClientId = val.clientId
      if (!finalClientId && val.clientName) {
        const cleanEmail = normalizeClientEmail(val.clientEmail)
        const cleanPhone = normalizeClientPhone(val.clientPhone)

        if (cleanEmail) {
          const u = await tx.user.findUnique({
            where: { email: cleanEmail },
            include: { clientProfile: true }
          })
          if (u?.clientProfile) finalClientId = u.clientProfile.id
        }

        if (!finalClientId && cleanPhone) {
          const cp = await tx.clientProfile.findFirst({
            where: { whatsapp: { contains: cleanPhone } }
          })
          if (cp) finalClientId = cp.id
        }

        if (!finalClientId) {
          const newUser = await tx.user.create({
            data: {
              name: val.clientName,
              email: cleanEmail || null,
              role: "CLIENT",
              clientProfile: {
                create: {
                  whatsapp: cleanPhone || val.clientPhone || null,
                  city: val.clientCity || null,
                  state: "México",
                  type: "private"
                }
              }
            },
            include: { clientProfile: true }
          })
          finalClientId = newUser.clientProfile?.id || null
        }
      }

      // B. Resolución / creación de Locación dentro de la transacción
      let finalLocationId = val.locationId
      const cleanVenueName = val.venueName?.trim()
      const isPendingVenue = !cleanVenueName || cleanVenueName === "Lugar por confirmar" || cleanVenueName === "Por confirmar" || cleanVenueName === "No especificada" || cleanVenueName === "Lugar aún no definido"

      if (!finalLocationId && !isPendingVenue && cleanVenueName) {
        const existingLoc = await tx.location.findFirst({
          where: { name: { equals: cleanVenueName } }
        })

        if (existingLoc) {
          finalLocationId = existingLoc.id
        } else {
          const newLoc = await tx.location.create({
            data: {
              name: cleanVenueName,
              address: val.venueAddress?.trim() || cleanVenueName,
              city: val.venueCity?.trim() || null,
              state: val.venueState?.trim() || "México",
              mapsLink: getValidMapsLink(val.mapsLink, val.venueAddress)
            }
          })
          finalLocationId = newLoc.id
        }
      }

      // C. Modo Edición
      if (val.mode === "edit" && val.targetId) {
        const existingBooking = await tx.bookingRequest.findUnique({
          where: { id: val.targetId },
          include: { event: true, lineItems: true }
        })

        const existingEvent = !existingBooking
          ? await tx.event.findUnique({ where: { id: val.targetId }, include: { bookingRequest: true } })
          : null

        const bookingId = existingBooking?.id || existingEvent?.bookingRequest?.id
        const eventId = existingBooking?.eventId || existingEvent?.id

        const normStart = val.startTime ? normalizeTimeTo24h(val.startTime) : "21:00"
        const normEnd = val.endTime ? normalizeTimeTo24h(val.endTime) : (normStart ? addMinutesToTime(normStart, 120) : "23:00")
        const finalArrival = val.arrivalTime?.trim() ? normalizeTimeTo24h(val.arrivalTime) : (normStart ? addMinutesToTime(normStart, -60) : "20:00")
        const finalSetup = val.setupTime?.trim() ? normalizeTimeTo24h(val.setupTime) : (normStart ? addMinutesToTime(normStart, -10) : "20:50")

        if (bookingId) {
          // Actualizar BookingRequest
          await tx.bookingRequest.update({
            where: { id: bookingId },
            data: {
              clientName: val.clientName,
              clientPhone: val.clientPhone || "",
              clientEmail: val.clientEmail || null,
              clientId: finalClientId || null,
              customName: val.customName.trim(),
              isPublic: Boolean(val.isPublic),
              clientProvidesAudio: Boolean(val.clientProvidesAudio),
              clientProvidesContract: Boolean(val.clientProvidesContract),
              ceremonyType: val.ceremonyType || "boda",
              requestedDate: dateObj,
              startTime: normStart,
              endTime: normEnd,
              bandHours: val.bandHours !== undefined && val.bandHours !== null 
                ? val.bandHours 
                : (normStart && normEnd ? calculateEventHours(normStart, normEnd) : (val.packageId ? 2 : 0)),
              arrivalTime: finalArrival,
              setupTime: finalSetup,
              guestCount: val.guestCount || 0,
              dressCode: val.dressCode || "formal",
              musicianNotes: val.musicianNotes || null,
              packageId: val.packageId || null,
              packageName: val.packageName || "Paquete Personalizado",
              baseAmount: totals.basePrice,
              viaticosAmount: totals.viaticosAmount,
              discountAmount: totals.discountAmount,
              invoice: Boolean(val.invoice),
              depositAmount: totals.depositAmount,
              address: val.venueAddress || val.venueName || "Por confirmar",
              city: val.venueCity || "Toluca",
              state: val.venueState || "México",
              mapsLink: val.mapsLink || null,
              status: val.status,
              ...(val.status === "completado" ? { paymentStatus: "paid" } : {})
            }
          })

          // Sincronizar BookingLineItem
          await tx.bookingLineItem.deleteMany({ where: { bookingRequestId: bookingId } })
          if (val.additionalItems.length > 0) {
            await tx.bookingLineItem.createMany({
              data: val.additionalItems.map((item, idx) => ({
                bookingRequestId: bookingId,
                description: item.description,
                quantity: item.quantity,
                unitCost: item.unitCost,
                lineTotal: item.quantity * item.unitCost,
                order: item.order ?? idx
              }))
            })
          }
        }

        // Si ya existe un evento vinculado o el estatus cambia a agendado/completado
        const validPackage = val.packageId ? await tx.package.findUnique({ where: { id: val.packageId } }) : null
        const validLocation = finalLocationId ? await tx.location.findUnique({ where: { id: finalLocationId } }) : null
        const validClient = finalClientId ? await tx.clientProfile.findUnique({ where: { id: finalClientId } }) : null

        if (eventId) {
          await tx.event.update({
            where: { id: eventId },
            data: {
              customName: val.customName.trim(),
              isPublic: Boolean(val.isPublic),
              clientProvidesAudio: Boolean(val.clientProvidesAudio),
              clientProvidesContract: Boolean(val.clientProvidesContract),
              ceremonyType: val.ceremonyType || "boda",
              date: dateObj,
              startTime: normStart,
              performanceStart: normStart,
              performanceEnd: normEnd,
              arrivalTime: finalArrival,
              setupTime: finalSetup,
              guestCount: val.guestCount || 0,
              dressCode: val.dressCode || "formal",
              musicianNotes: val.musicianNotes || null,
              audioEngineer: val.audioEngineer || null,
              packageId: validPackage ? validPackage.id : null,
              locationId: validLocation ? validLocation.id : null,
              clientId: validClient ? validClient.id : null,
              amount: totals.subtotal,
              deposit: totals.depositAmount,
              balance: totals.balanceAmount,
              ivaAmount: totals.ivaAmount,
              totalWithTax: totals.totalAmount,
              totalIncome: totals.totalAmount,
              invoice: Boolean(val.invoice),
              status: val.status === "completado" ? "completado" : val.status === "cancelado" ? "cancelado" : "agendado",
              mapsLink: val.mapsLink || null
            }
          })
        } else if ((val.status === "agendado" || val.status === "completado") && bookingId) {
          // Crear el Event por primera vez al pasar de pendiente a agendado
          const createdEvt = await tx.event.create({
            data: {
              customName: val.customName.trim(),
              isPublic: Boolean(val.isPublic),
              clientProvidesAudio: Boolean(val.clientProvidesAudio),
              clientProvidesContract: Boolean(val.clientProvidesContract),
              ceremonyType: val.ceremonyType || "boda",
              date: dateObj,
              startTime: normStart,
              performanceStart: normStart,
              performanceEnd: normEnd,
              arrivalTime: finalArrival,
              setupTime: finalSetup,
              guestCount: val.guestCount || 0,
              dressCode: val.dressCode || "formal",
              musicianNotes: val.musicianNotes || null,
              audioEngineer: val.audioEngineer || null,
              packageId: validPackage ? validPackage.id : null,
              locationId: validLocation ? validLocation.id : null,
              clientId: validClient ? validClient.id : null,
              amount: totals.subtotal,
              deposit: totals.depositAmount,
              balance: totals.balanceAmount,
              ivaAmount: totals.ivaAmount,
              totalWithTax: totals.totalAmount,
              totalIncome: totals.totalAmount,
              invoice: Boolean(val.invoice),
              status: val.status === "completado" ? "completado" : "agendado",
              mapsLink: val.mapsLink || null,
              source: "admin"
            }
          })

          await tx.bookingRequest.update({
            where: { id: bookingId },
            data: { eventId: createdEvt.id }
          })
        }

        return { id: val.targetId, bookingId, eventId }
      } else {
        // D. Modo Creación: Delegar al servicio de dominio canónico
        const datesToCreate = [
          val.eventDate,
          ...(val.additionalDates || [])
        ].filter((d, idx, arr) => d && arr.indexOf(d) === idx)

        const createNormStart = val.startTime ? normalizeTimeTo24h(val.startTime) : ""
        const createNormEnd = val.endTime ? normalizeTimeTo24h(val.endTime) : (createNormStart ? addMinutesToTime(createNormStart, 120) : "")
        const createArrival = val.arrivalTime?.trim() ? normalizeTimeTo24h(val.arrivalTime) : (createNormStart ? addMinutesToTime(createNormStart, -60) : null)
        const createSetup = val.setupTime?.trim() ? normalizeTimeTo24h(val.setupTime) : (createNormStart ? addMinutesToTime(createNormStart, -10) : null)

        if (datesToCreate.length === 1) {
          return await createUnifiedQuote(tx, {
            clientId: finalClientId,
            clientName: val.clientName,
            clientPhone: val.clientPhone,
            clientEmail: val.clientEmail,
            clientCity: val.clientCity,
            customName: val.customName,
            isPublic: Boolean(val.isPublic),
            ceremonyType: val.ceremonyType,
            eventDate: val.eventDate,
            startTime: createNormStart,
            endTime: createNormEnd,
            bandHours: val.bandHours !== undefined && val.bandHours !== null 
              ? val.bandHours 
              : (createNormStart && createNormEnd ? calculateEventHours(createNormStart, createNormEnd) : (val.packageId ? 2 : 0)),
            arrivalTime: createArrival,
            setupTime: createSetup,
            guestCount: val.guestCount,
            dressCode: val.dressCode,
            status: val.status,
            musicianNotes: val.musicianNotes,
            audioEngineer: val.audioEngineer,
            locationId: finalLocationId,
            venueName: val.venueName,
            venueAddress: val.venueAddress,
            venueCity: val.venueCity,
            venueState: val.venueState,
            mapsLink: val.mapsLink,
            packageId: val.packageId,
            packageName: val.packageName,
            basePrice: val.basePrice,
            viaticosAmount: val.viaticosAmount,
            discountAmount: val.discountAmount,
            additionalItems: val.additionalItems,
            invoice: val.invoice,
            clientProvidesAudio: val.clientProvidesAudio,
            clientProvidesContract: val.clientProvidesContract,
            depositAmount: val.depositAmount,
            originInquiryId: val.originInquiryId,
          })
        }

        // Si se especificaron múltiples fechas (ej. temporada de bares)
        const createdResults = []
        for (let i = 0; i < datesToCreate.length; i++) {
          const d = datesToCreate[i]
          const quoteResult = await createUnifiedQuote(tx, {
            clientId: finalClientId,
            clientName: val.clientName,
            clientPhone: val.clientPhone,
            clientEmail: val.clientEmail,
            clientCity: val.clientCity,
            customName: val.customName,
            isPublic: Boolean(val.isPublic),
            ceremonyType: val.ceremonyType,
            eventDate: d,
            startTime: createNormStart,
            endTime: createNormEnd,
            bandHours: val.bandHours !== undefined && val.bandHours !== null 
              ? val.bandHours 
              : (createNormStart && createNormEnd ? calculateEventHours(createNormStart, createNormEnd) : (val.packageId ? 2 : 0)),
            arrivalTime: createArrival,
            setupTime: createSetup,
            guestCount: val.guestCount,
            dressCode: val.dressCode,
            status: val.status,
            musicianNotes: val.musicianNotes,
            audioEngineer: val.audioEngineer,
            locationId: finalLocationId,
            venueName: val.venueName,
            venueAddress: val.venueAddress,
            venueCity: val.venueCity,
            venueState: val.venueState,
            mapsLink: val.mapsLink,
            packageId: val.packageId,
            packageName: val.packageName,
            basePrice: val.basePrice,
            viaticosAmount: val.viaticosAmount,
            discountAmount: val.discountAmount,
            additionalItems: val.additionalItems,
            invoice: val.invoice,
            clientProvidesAudio: val.clientProvidesAudio,
            clientProvidesContract: val.clientProvidesContract,
            depositAmount: val.depositAmount,
            originInquiryId: i === 0 ? val.originInquiryId : null,
          })
          createdResults.push(quoteResult)
        }

        return {
          ...createdResults[0],
          createdCount: createdResults.length,
          allDates: datesToCreate,
          allEventIds: createdResults.map((r) => r.eventId).filter((id): id is string => Boolean(id)),
        }
      }
    })

    const bId = (result && typeof result === "object" && "bookingId" in result) ? (result as any).bookingId : null
    const allCreatedBookingIds: string[] = (result && typeof result === "object" && Array.isArray((result as any).allBookingIds))
      ? (result as any).allBookingIds
      : (bId ? [bId] : [])

    // Sincronizar ciclo de vida completo vía puente atómico único para cada registro recién creado
    for (const createdBId of allCreatedBookingIds) {
      await syncBookingLifecycle(createdBId, { skipCalendarSync: false }).catch((err) =>
        console.error(`Error in syncBookingLifecycle for new booking ${createdBId}:`, err)
      )
    }

    let sId: string | null = null
    if (bId) {
      const b = await db.bookingRequest.findUnique({
        where: { id: bId },
        select: { shortId: true }
      })
      sId = b?.shortId || null
    }
    const eId = (result && typeof result === "object" && "eventId" in result) ? (result as any).eventId : null
    const allEventIds: string[] = (result && typeof result === "object" && Array.isArray((result as any).allEventIds))
      ? (result as any).allEventIds
      : (eId ? [eId] : [])

    for (const evId of allEventIds) {
      if (!val.targetId) {
        await assignDefaultMusicians(evId, db).catch((err) =>
          console.error("Error auto-assigning default musicians in saveUnifiedEventQuoteAction:", err)
        )
      }
    }

    revalidateEventRoutes({
      bookingId: bId,
      shortId: sId,
      eventId: eId,
    })
    revalidatePath("/admin/prospectos")
    revalidatePath("/admin/clientes")

    return { success: true, ...result }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error al guardar el registro"
    return { success: false, error: msg }
  }
}

/**
 * Convierte explícitamente una cotización / reservación pendiente a Evento confirmado
 * Acción administrativa atómica e idempotente.
 */
export async function convertBookingToEventAction(bookingId: string) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado. Se requiere sesión de administrador." }
    }

    const result = await db.$transaction(async (tx) => {
      return await convertQuoteToEvent(tx, bookingId)
    })

    if (result.isNew && result.eventId) {
      await assignDefaultMusicians(result.eventId, db).catch((err) =>
        console.error("Error auto-assigning default musicians in convertBookingToEventAction:", err)
      )
    }
    await safeSyncGoogleCalendar(result.eventId)

    const b = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      select: { shortId: true }
    })

    revalidateEventRoutes({
      bookingId,
      shortId: b?.shortId || null,
      eventId: result.eventId,
    })

    return { success: true, eventId: result.eventId, alreadyConverted: !result.isNew }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al convertir cotización a evento"
    return { success: false, error: message }
  }
}

/**
 * Obtiene bajo demanda los catálogos necesarios para el formulario de Nuevo Evento / Edición.
 * Evita la sobrecarga de consultas en el SSR de páginas como /admin.
 */
export async function getEventFormCatalogsAction() {
  const session = await auth()
  if (!session) {
    throw new Error("No autenticado")
  }

  const [allClients, allLocations, allPackages, musicianProfiles] = await Promise.all([
    db.clientProfile.findMany({
      select: {
        id: true,
        whatsapp: true,
        city: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { user: { name: "asc" } },
    }),
    db.location.findMany({
      select: {
        id: true,
        name: true,
        address: true,
        city: true,
        state: true,
        mapsLink: true,
        phone: true,
      },
      orderBy: { name: "asc" },
    }),
    db.package.findMany({
      select: {
        id: true,
        name: true,
        baseCostPerHour: true,
        minDuration: true,
      },
      orderBy: { name: "asc" },
    }),
    db.musicianProfile.findMany({
      where: { status: "active" },
      select: {
        id: true,
        instrument: true,
        isTitular: true,
        user: { select: { name: true } },
      },
      orderBy: { user: { name: "asc" } },
    }),
  ])

  const staffMapped = musicianProfiles
    .filter(p =>
      p.instrument?.toLowerCase().includes("ingeniero") ||
      p.instrument?.toLowerCase().includes("staff")
    )
    .map(p => ({ id: p.id, name: p.user?.name || "Sin nombre" }))

  const allMusiciansMapped = musicianProfiles.map(p => ({
    id: p.id,
    name: p.user?.name ?? "Sin nombre",
    instrument: p.instrument || "Músico",
    isTitular: p.isTitular,
  }))

  const clientsMapped = allClients.map(c => ({
    id: c.id,
    name: c.user?.name || "Sin nombre",
    phone: c.whatsapp || null,
    email: c.user?.email || null,
    city: c.city || null,
  }))

  return {
    clients: clientsMapped,
    locations: allLocations,
    packages: allPackages,
    staff: staffMapped,
    allMusicians: allMusiciansMapped,
  }
}

/**
 * Registra un Show Pasado (Post-Evento) en estado completado bajo regla Zero-Contact:
 * - Crea atómicamente BookingRequest + Event + Payment (+ EventMusician / BookingLineItem opcionales).
 * - Nunca dispara notificaciones WhatsApp/Email ni sincroniza Google Calendar.
 */
export async function createPastShowAction(rawPayload: unknown) {
  return executeCreatePastShow(rawPayload, {
    prisma: db,
    isAuthorized: async () => {
      try {
        return await isAdminOrAgent()
      } catch {
        return false
      }
    },
    revalidate: ({ bookingId, shortId, eventId }) => {
      revalidateEventRoutes({ bookingId, shortId, eventId })
      revalidatePath("/admin/clientes")
    },
  })
}

