"use server"

import { db } from "@/lib/db"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { revalidatePath } from "next/cache"

import { contactSchema } from "@/lib/schemas/contact"
import { sendWhatsApp } from "@/lib/notifications/whatsapp"
import { parseMexicoNoonDate } from "@/lib/financial-helpers"

/**
 * Registra una consulta de contacto pública exclusivamente como ContactInquiry (lead).
 * No crea User, ClientProfile, BookingRequest ni Event.
 */
export async function submitContactInquiry(formData: FormData) {
  try {
    const raw = {
      nombre: (formData.get("nombre") as string || "").trim(),
      telefono: (formData.get("telefono") as string || "").trim(),
      email: (formData.get("email") as string || "").trim().toLowerCase(),
      fecha: (formData.get("fecha") as string || "").trim() || undefined,
      tipo: (formData.get("tipo") as string || "").trim() || undefined,
      mensaje: (formData.get("mensaje") as string || "").trim() || undefined,
    }

    const val = contactSchema.parse(raw)
    const cleanPhone = val.telefono.replace(/\D/g, "")
    const last10 = cleanPhone.slice(-10)

    // Anti-spam: Evitar duplicados idénticos en los últimos 5 minutos
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)
    const recentDuplicate = await db.contactInquiry.findFirst({
      where: {
        email: val.email,
        createdAt: { gte: fiveMinutesAgo }
      }
    })

    if (recentDuplicate) {
      return { success: true, inquiryId: recentDuplicate.id }
    }

    // Detectar si coincide con un cliente existente (solo guardar la referencia, sin crear nada)
    let matchedClientId: string | null = null
    if (last10.length === 10) {
      const matchByPhone = await db.clientProfile.findFirst({
        where: { whatsapp: { contains: last10 } }
      })
      if (matchByPhone) {
        matchedClientId = matchByPhone.id
      }
    }

    if (!matchedClientId && val.email) {
      const matchByUser = await db.user.findUnique({
        where: { email: val.email },
        include: { clientProfile: true }
      })
      if (matchByUser?.clientProfile) {
        matchedClientId = matchByUser.clientProfile.id
      }
    }

    let parsedDate: Date | null = null
    if (val.fecha) {
      parsedDate = parseMexicoNoonDate(val.fecha)
    }

    const inquiry = await db.contactInquiry.create({
      data: {
        name: val.nombre,
        phone: val.telefono,
        email: val.email,
        requestedDate: parsedDate,
        eventType: val.tipo || null,
        message: val.mensaje || null,
        status: "new",
        matchedClientId
      }
    })

    // Notificar al administrador por WhatsApp
    try {
      const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })
      const adminPhone =
        config?.adminWhatsapp ||
        process.env.ADMIN_WHATSAPP_NUMBER ||
        process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ||
        "527222417045"

      const fechaTxt = val.fecha || (parsedDate ? parsedDate.toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" }) : "No especificada")
      const avisoAdmin = 
`🔔 *NUEVO PROSPECTO REGISTRADO EN WEB*

• *Nombre:* ${val.nombre.trim()}
• *Teléfono:* ${val.telefono.trim()}
${val.email && val.email !== "contacto@vendetta.mx" ? `• *Correo:* ${val.email.trim()}\n` : ""}• *Tipo / Paquete:* ${val.tipo || "General"}
• *Fecha Tentativa:* ${fechaTxt}
${val.mensaje ? `• *Detalles:* ${val.mensaje.trim()}\n` : ""}
👉 *Ver y convertir en panel:*
https://vendetta.mx/admin/ventas`

      if (adminPhone) {
        const { runAsyncBackground } = await import("@/lib/async-background")
        runAsyncBackground(async () => {
          await sendWhatsApp(adminPhone, avisoAdmin, `Aviso Admin - Nuevo Prospecto ${val.nombre.trim()}`).catch(
            (err) => console.warn("Aviso WhatsApp admin nuevo prospecto no enviado:", err)
          )
        }, "submitContactForm")
      }
    } catch (waErr) {
      console.warn("Error al enviar alerta WhatsApp de prospecto al admin:", waErr)
    }

    return { success: true, inquiryId: inquiry.id }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al procesar el mensaje de contacto"
    return { success: false, error: message }
  }
}

/**
 * Consulta y valida un ContactInquiry para su conversión en cotización formal.
 * No crea registros dummy; retorna la URL de redirección al formulario administrativo unificado
 * o el ID de la cotización si ya fue convertida previamente.
 */
export async function convertInquiryToBookingAction(inquiryId: string) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado. Se requiere sesión de administrador." }
    }

    const inquiry = await db.contactInquiry.findUnique({
      where: { id: inquiryId },
      include: { convertedBooking: true }
    })

    if (!inquiry) {
      return { success: false, error: "Prospecto no encontrado" }
    }

    // Idempotencia: Si ya fue convertido, retornar el ID existente
    if (inquiry.convertedBooking) {
      return {
        success: true,
        bookingId: inquiry.convertedBooking.id,
        shortId: inquiry.convertedBooking.shortId,
        alreadyConverted: true,
        redirectUrl: `/admin/ventas/${inquiry.convertedBooking.id}`
      }
    }

    // Si aún no ha sido convertido, retornar la ruta al formulario administrativo de cotización con prellenado
    return {
      success: true,
      alreadyConverted: false,
      redirectUrl: `/admin/ventas/manual?inquiryId=${inquiry.id}`
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al procesar la conversión del prospecto"
    return { success: false, error: message }
  }
}

/**
 * Actualiza el estado administrativo de un ContactInquiry (new, reviewing, contacted, converted, discarded).
 */
export async function updateInquiryStatusAction(inquiryId: string, status: string) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado. Se requiere sesión de administrador." }
    }

    const validStatuses = ["new", "reviewing", "contacted", "converted", "discarded"]
    if (!validStatuses.includes(status)) {
      return { success: false, error: "Estado inválido" }
    }

    await db.contactInquiry.update({
      where: { id: inquiryId },
      data: { status }
    })

    revalidatePath("/admin/prospectos")
    revalidatePath("/admin/ventas")
    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al actualizar estado del prospecto"
    return { success: false, error: message }
  }
}

/**
 * Elimina un ContactInquiry (acción de administración).
 */
export async function deleteInquiryAction(inquiryId: string) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado. Se requiere sesión de administrador." }
    }

    await db.contactInquiry.delete({
      where: { id: inquiryId }
    })

    revalidatePath("/admin/prospectos")
    revalidatePath("/admin/ventas")
    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al eliminar prospecto"
    return { success: false, error: message }
  }
}
