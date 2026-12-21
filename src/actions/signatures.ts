
"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { syncBookingLifecycle } from "@/lib/events-sync"

export async function signContractAction(
  bookingId: string,
  signatureBase64: string,
  options?: { repertoireAccepted?: boolean; audioLiabilityAccepted?: boolean }
) {
  try {
    if (options && options.repertoireAccepted === false) {
      return {
        success: false,
        error: "Debes aceptar la cláusula de Identidad Musical, Géneros y Repertorio para firmar.",
      }
    }

    // 0. Verificar si ya fue firmado para evitar duplicados y múltiples alertas
    const existingBooking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      select: {
        clientSignature: true,
        status: true,
        eventId: true,
        shortId: true,
        clientProvidesAudio: true,
        repertoireAcceptedAt: true,
      }
    })

    if (existingBooking?.clientProvidesAudio && options && options.audioLiabilityAccepted === false) {
      return {
        success: false,
        error: "Debes aceptar la responsabilidad técnica del sistema de audio provisto por el cliente.",
      }
    }

    if (existingBooking?.clientSignature) {
      // Reparar si quedó sin Event vinculado o fuera de sincronía
      if (!existingBooking.eventId) {
        await syncBookingLifecycle(bookingId).catch((err) =>
          console.error("[signContractAction] Error repairing signed booking without event:", err)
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

    // 2. Puente atómico único: guarda firmas, crea/actualiza Event + Contract y sincroniza Google Calendar
    const now = new Date()
    const syncRes = await syncBookingLifecycle(bookingId, {
      clientSignature: signatureBase64,
      adminSignature: config?.adminSignature || null,
      signedAt: now,
      signedIp: ip,
      repertoireAcceptedAt: existingBooking?.repertoireAcceptedAt ?? now,
    })

    const updatedBooking = await db.bookingRequest.findUnique({
      where: { id: syncRes.bookingId },
      select: { id: true, clientName: true, requestedDate: true, shortId: true }
    })

    // Alerta asíncrona al Admin (no bloquea respuesta de firma digital)
    if (updatedBooking) {
      const { runAsyncBackground } = await import("@/lib/async-background")
      runAsyncBackground(async () => {
        const { dispatchAdminAlert } = await import("@/lib/notifications")
        const { getAppUrl } = await import("@/lib/url")
        const appUrl = getAppUrl()
        await dispatchAdminAlert(`✅ *CONTRATO FIRMADO*\nEl cliente *${updatedBooking.clientName}* ha firmado el contrato para el evento del *${updatedBooking.requestedDate.toLocaleDateString("es-MX", { day: 'numeric', month: 'long' })}*.\n\nEl evento ya quedó registrado en Agenda. Revisa el detalle aquí:\n${appUrl}/admin/ventas/${updatedBooking.id}\n\nFolio: ${updatedBooking.shortId}`)
      }, "signContractAction")
    }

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
