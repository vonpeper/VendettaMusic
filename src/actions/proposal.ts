"use server"

import { db } from "@/lib/db"
import { dispatchAdminAlert } from "@/lib/notifications/admin"
import { revalidatePath } from "next/cache"
import { OFFICIAL_GENRES, sanitizeMusicPreferencesInput } from "@/lib/repertoire"

const BASE_VENDETTA = 35000
const BASE_PRODUCCION = 43770
const OPTIONAL_PANTALLA = 36250
const OPTIONAL_TEMPLETE = 18390

export interface LegalData {
  rfc?: string
  fiscalAddress?: string
  legalRepName?: string
  legalRepRole?: string
  legalRepPower?: string
  notificationAddress?: string
  billingData?: string
  clientEmail?: string
  clientPhone?: string
}

/**
 * Recalcula precios en el servidor y actualiza la cotización
 */
export async function updateProposalSelectionsAction(
  bookingId: string,
  hasPantalla: boolean,
  hasTemplete: boolean,
  hasAudio: boolean = true
) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId }
    })

    if (!booking) {
      return { success: false, error: "Cotización no encontrada" }
    }

    if (booking.status === "agendado" || booking.status === "completado") {
      return { success: false, error: "Esta versión está aprobada y bloqueada. Solicita cambios para editarla." }
    }

    // Recalcular montos en servidor
    const pantallaPrice = hasPantalla ? OPTIONAL_PANTALLA : 0
    const templetePrice = hasTemplete ? OPTIONAL_TEMPLETE : 0
    const audioPrice = hasAudio ? BASE_PRODUCCION : 0
    const subtotal = BASE_VENDETTA + audioPrice + pantallaPrice + templetePrice
    
    // Tasa IVA 16%
    const ivaAmount = Math.round(subtotal * 0.16 * 100) / 100
    const total = subtotal + ivaAmount
    const depositAmount = Math.round(total * 0.50 * 100) / 100

    // Guardar selección
    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        hasPantalla,
        hasTemplete,
        clientProvidesAudio: !hasAudio,
        baseAmount: subtotal,
        depositAmount
      }
    })

    // Alerta administrador
    await dispatchAdminAlert(
      `🔔 El cliente de la propuesta ${booking.shortId} (${booking.clientName}) modificó sus opciones. Opcionales seleccionados: Producción Técnica: ${hasAudio ? "SÍ" : "NO"}, Pantalla LED: ${hasPantalla ? "SÍ" : "NO"}, Templete: ${hasTemplete ? "SÍ" : "NO"}. Nuevo Total: $${total.toLocaleString("es-MX")} MXN.`
    )

    revalidatePath(`/propuesta/${booking.shortId}`)
    revalidatePath(`/status/${booking.shortId}`)
    return { success: true }
  } catch (error: any) {
    console.error("Error updating selections:", error)
    return { success: false, error: error.message || "Error al actualizar la selección" }
  }
}

/**
 * Guarda los datos fiscales y legales del cliente
 */
export async function saveClientLegalDataAction(bookingId: string, data: LegalData) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { client: true }
    })

    if (!booking) {
      return { success: false, error: "Propuesta no encontrada" }
    }

    const {
      rfc,
      fiscalAddress,
      legalRepName,
      legalRepRole,
      legalRepPower,
      notificationAddress,
      billingData,
      clientEmail,
      clientPhone
    } = data

    // Si tiene ClientProfile, lo actualizamos
    if (booking.clientId) {
      await db.clientProfile.update({
        where: { id: booking.clientId },
        data: {
          rfc: rfc || null,
          fiscalAddress: fiscalAddress || null,
          legalRepName: legalRepName || null,
          legalRepRole: legalRepRole || null,
          legalRepPower: legalRepPower || null,
          notificationAddress: notificationAddress || null,
          billingData: billingData || null,
          whatsapp: clientPhone || undefined
        }
      })
    }

    // Actualizar datos en el BookingRequest
    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        clientEmail: clientEmail || undefined,
        clientPhone: clientPhone || undefined
      }
    })

    // Alerta al admin
    await dispatchAdminAlert(
      `📝 El cliente de la propuesta ${booking.shortId} (${booking.clientName}) completó/actualizó sus datos fiscales y legales.`
    )

    revalidatePath(`/propuesta/${booking.shortId}`)
    return { success: true }
  } catch (error: any) {
    console.error("Error saving legal data:", error)
    return { success: false, error: error.message || "Error al guardar los datos legales" }
  }
}

/**
 * Acepta formalmente la cotización, la bloquea y genera el contrato
 */
export async function acceptProposalAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { event: true, client: true }
    })

    if (!booking) {
      return { success: false, error: "Propuesta no encontrada" }
    }

    if (booking.status === "agendado" && booking.eventId) {
      return { success: false, error: "Esta propuesta ya fue aceptada previamente" }
    }
    if (booking.status === "completado") {
      return { success: false, error: "Esta propuesta ya fue aceptada previamente" }
    }

    // Aceptar la cotización delegando al flujo canónico (crea Event, Location, Client, asigna músicos y sincroniza Google Calendar)
    const { updateBookingStatusAction } = await import("@/actions/ventas")
    const statusRes = await updateBookingStatusAction(bookingId, "agendado")
    if (!statusRes.success) {
      return { success: false, error: statusRes.error || "No se pudo confirmar el evento al aceptar la propuesta" }
    }

    const refreshed = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      select: { eventId: true }
    })
    const eventId = refreshed?.eventId || booking.eventId

    // Crear Contrato si no existe
    if (eventId) {
      const existingContract = await db.contract.findFirst({
        where: { eventId }
      })

      if (!existingContract) {
        await db.contract.create({
          data: {
            eventId,
            status: booking.signedAt || booking.clientSignature ? "signed" : "pending"
          }
        })
      }
    }

    // Alerta al admin
    await dispatchAdminAlert(
      `✅ ¡Propuesta Aceptada! El cliente ${booking.clientName} ha aceptado formalmente la propuesta ${booking.shortId} v${booking.quoteVersion}. Monto total: $${booking.baseAmount.toLocaleString("es-MX")} MXN. Anticipo requerido: $${booking.depositAmount.toLocaleString("es-MX")} MXN.`
    )

    revalidatePath(`/propuesta/${booking.shortId}`)
    revalidatePath(`/status/${booking.shortId}`)
    revalidatePath("/agenda")
    return { success: true }
  } catch (error: any) {
    console.error("Error accepting proposal:", error)
    return { success: false, error: error.message || "Error al aceptar la propuesta" }
  }
}

/**
 * Solicita cambios sobre una cotización aceptada.
 * Clona el estado actual como versión histórica (ej. VND-1234-V1) y habilita la edición incrementando la versión actual.
 */
export async function requestChangesAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { event: true }
    })

    if (!booking) {
      return { success: false, error: "Propuesta no encontrada" }
    }

    // Clonar versión histórica antes de modificar
    const historicalShortId = `${booking.shortId}-V${booking.quoteVersion}`
    
    // Verificar si ya existe este folio histórico para evitar colisiones
    const exists = await db.bookingRequest.findUnique({
      where: { shortId: historicalShortId }
    })

    if (!exists) {
      const { id, shortId, createdAt, updatedAt, event, ...cloneData } = booking
      await db.bookingRequest.create({
        data: {
          ...cloneData,
          shortId: historicalShortId,
          status: "cancelado", // Marcamos la histórica como desactiva/cancelada
          adminNote: `Historial: Versión ${booking.quoteVersion} archivada tras solicitud de cambios.`
        }
      })
    }

    // Actualizar la cotización actual a 'pendiente' e incrementar versión
    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        status: "pendiente",
        quoteVersion: booking.quoteVersion + 1,
        clientSignature: null, // Reset firma
        signedAt: null, // Reset fecha de firma
        signedIp: null // Reset IP de firma
      }
    })

    // Alerta admin
    await dispatchAdminAlert(
      `🔄 El cliente ${booking.clientName} solicitó cambios en la propuesta ${booking.shortId}. Se ha generado la Versión ${booking.quoteVersion + 1} para revisión.`
    )

    revalidatePath(`/propuesta/${booking.shortId}`)
    revalidatePath(`/status/${booking.shortId}`)
    return { success: true }
  } catch (error: any) {
    console.error("Error requesting changes:", error)
    return { success: false, error: error.message || "Error al solicitar cambios" }
  }
}

export async function saveClientMusicPreferencesAction(input: {
  bookingId: string
  preferredGenres: string[]
  mustPlaySongIds: string[]
  doNotPlaySongIds: string[]
}) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: input.bookingId },
      include: {
        event: {
          select: {
            id: true,
            contracts: { select: { status: true, signedAt: true } },
          },
        },
      },
    })

    if (!booking) {
      return { success: false, error: "Propuesta no encontrada." }
    }

    const isSigned = Boolean(
      booking.signedAt ||
        booking.clientSignature ||
        booking.event?.contracts?.some(
          (c) => c.status === "signed" || c.status === "firmado" || Boolean(c.signedAt)
        )
    )
    if (!isSigned) {
      return {
        success: false,
        error: "Debes firmar primero tu contrato digital para guardar preferencias musicales.",
      }
    }

    const activeSongs = await db.song.findMany({
      where: {
        status: "active",
        genre: { in: [...OFFICIAL_GENRES] },
      },
      select: { id: true, title: true, artist: true, genre: true, status: true },
    })

    const sanitized = sanitizeMusicPreferencesInput(input, activeSongs)
    const updatedAt = new Date()

    const payload = {
      preferredGenres: JSON.stringify(sanitized.preferredGenres),
      mustPlaySongIds: JSON.stringify(sanitized.mustPlaySongIds),
      doNotPlaySongIds: JSON.stringify(sanitized.doNotPlaySongIds),
      musicPreferencesUpdatedAt: updatedAt,
    }

    await db.$transaction(async (tx) => {
      await tx.bookingRequest.update({
        where: { id: booking.id },
        data: payload,
      })

      if (booking.eventId) {
        await tx.event.update({
          where: { id: booking.eventId },
          data: payload,
        })
      }
    })

    if (booking.shortId) {
      revalidatePath(`/propuesta/${booking.shortId}`)
      revalidatePath(`/status/${booking.shortId}`)
    }
    revalidatePath(`/admin/ventas/${booking.id}`)
    if (booking.eventId) {
      revalidatePath(`/confirmar`)
    }

    return {
      success: true,
      preferences: sanitized,
      updatedAt: updatedAt.toISOString(),
    }
  } catch (error: unknown) {
    console.error("Error saving client music preferences:", error)
    return { success: false, error: "No se pudieron guardar tus preferencias musicales." }
  }
}
