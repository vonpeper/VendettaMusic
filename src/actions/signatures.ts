
"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { revalidateEventRoutes, safeSyncGoogleCalendar } from "@/lib/events-sync"

export async function signContractAction(bookingId: string, signatureBase64: string) {
  try {
    // 0. Verificar si ya fue firmado para evitar duplicados y múltiples alertas
    const existingBooking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      select: { clientSignature: true, status: true, eventId: true, shortId: true }
    })

    if (existingBooking?.clientSignature) {
      // Reparar si quedó agendado previamente sin Event vinculado
      if (existingBooking.status === "agendado" && !existingBooking.eventId) {
        const { updateBookingStatusAction } = await import("@/actions/ventas")
        await updateBookingStatusAction(bookingId, "agendado").catch((err) =>
          console.error("[signContractAction] Error repairing orphan agendado booking:", err)
        )
      }
      console.log(`[signContractAction] Booking ${bookingId} already signed. Skipping to prevent duplicate alerts.`)
      return { success: true, message: "Contrato firmado digitalmente con éxito." }
    }

    const headersList = await headers()
    const ip = headersList.get("x-forwarded-for") || "unknown"

    // 1. Obtener la firma del administrador (Vendetta) desde la configuración global
    const config = await db.globalConfig.findUnique({
      where: { id: "vendetta_config" }
    })

    // 2. Guardar ambas firmas y metadatos sin dejar un estatus 'agendado' huérfano sin Event
    const updatedBooking = await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        clientSignature: signatureBase64,
        adminSignature: config?.adminSignature || null,
        signedAt: new Date(),
        signedIp: ip,
      },
      include: {
        event: true
      }
    })

    let targetEventId = updatedBooking.eventId
    if (updatedBooking.status === "agendado" && !targetEventId) {
      const { updateBookingStatusAction } = await import("@/actions/ventas")
      const syncRes = await updateBookingStatusAction(bookingId, "agendado")
      if (syncRes.success) {
        const refreshed = await db.bookingRequest.findUnique({
          where: { id: bookingId },
          select: { eventId: true }
        })
        targetEventId = refreshed?.eventId || null
      }
    }

    // Sincronizar con el modelo de Contrato si existe evento vinculado
    if (targetEventId) {
      const existingContract = await db.contract.findFirst({
        where: { eventId: targetEventId }
      })

      if (existingContract) {
        await db.contract.update({
          where: { id: existingContract.id },
          data: { status: "signed" }
        })
      } else {
        await db.contract.create({
          data: {
            eventId: targetEventId,
            status: "signed"
          }
        })
      }

      await safeSyncGoogleCalendar(targetEventId)
    }

    // Alerta al Admin
    const { dispatchAdminAlert } = await import("@/lib/notifications")
    const { getAppUrl } = await import("@/lib/url")
    const appUrl = getAppUrl()
    await dispatchAdminAlert(`✅ *CONTRATO FIRMADO*\nEl cliente *${updatedBooking.clientName}* ha firmado el contrato para el evento del *${updatedBooking.requestedDate.toLocaleDateString("es-MX", { day: 'numeric', month: 'long' })}*.\n\nEl evento ya puede pasar a Confirmado. Revisa y cambia el estatus aquí:\n${appUrl}/admin/ventas/${updatedBooking.id}\n\nFolio: ${updatedBooking.shortId}`)

    revalidateEventRoutes({
      bookingId,
      shortId: updatedBooking.shortId,
      eventId: targetEventId,
    })

    return { success: true, message: "Contrato firmado digitalmente con éxito." }
  } catch (error) {
    console.error("Error signing contract:", error)
    return { success: false, error: "Hubo un error al procesar tu firma. Intenta de nuevo." }
  }
}

export async function saveAdminSignatureAction(signatureBase64: string) {
  try {
    console.log(`[Signature Action] Saving admin signature. Length: ${signatureBase64.length}`)
    if (signatureBase64.length < 100) {
      console.warn("[Signature Action] Signature data seems too short or empty")
    }

    await db.globalConfig.upsert({
      where: { id: "vendetta_config" },
      update: { adminSignature: signatureBase64 },
      create: { id: "vendetta_config", adminSignature: signatureBase64 }
    })
    
    revalidatePath("/admin/configuracion")
    return { success: true, message: "Firma de Vendetta actualizada correctamente." }
  } catch (error) {
    console.error("Error saving admin signature:", error)
    return { success: false, error: "Error al guardar la firma administrativa." }
  }
}
