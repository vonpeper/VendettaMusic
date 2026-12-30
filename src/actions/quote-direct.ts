"use server"

import { db } from "@/lib/db"
import { sendWhatsApp } from "@/lib/notifications/whatsapp"
import { generateUniqueShortId } from "@/lib/folios"
import { parseTemplate, TEMPLATE_INQUIRY_RECEIPT } from "@/lib/notifications/templates"
import { calculateViaticos, resolveZoneClassification } from "@/lib/viaticos/googleMaps"
import {
  findExistingActiveBookingForPhoneAndDate,
  findRecentDraftInquiry,
  normalizePhone10,
  parseExactGuestCount,
} from "@/lib/quote-dedup"
import { deriveOperationalScheduleTimes } from "@/lib/notifications/musician-gig-payload"
import { getMexicoTodayBounds, parseMexicoNoonDate } from "@/lib/financial-helpers"
import { stripUrlsFromText } from "@/lib/locations-shared"

export interface SubmitPublicQuoteInput {
  nombre: string
  telefono: string
  tipoEvento: string
  fecha: string // YYYY-MM-DD
  horaInicio?: string
  horaFin?: string
  horasShow?: number
  invitados: number
  estado?: string
  municipio: string
  lugarEvento?: string
  paquete?: string
  notas?: string
  inquiryId?: string
  produccionAdicional?: string[]
  viaticos?: unknown
  mapsLink?: string
  repertoireAccepted?: boolean
}

export interface SaveQuoteDraftInput {
  nombre: string
  telefono: string
  fecha?: string
  municipio?: string
  estado?: string
  invitados?: number
  tipoEvento?: string
  inquiryId?: string
}

export type SaveQuoteDraftResult = {
  success: boolean
  inquiryId?: string
  error?: string
}

export async function saveQuoteDraftAction(
  input: SaveQuoteDraftInput
): Promise<SaveQuoteDraftResult> {
  try {
    const nombre = (input.nombre || "").trim()
    const telefono = (input.telefono || "").trim()
    const cleanPhone = telefono.replace(/\D/g, "")

    if (!nombre) {
      return { success: false, error: "El nombre completo es obligatorio." }
    }
    if (cleanPhone.length < 10) {
      return { success: false, error: "El número de WhatsApp debe contener al menos 10 dígitos." }
    }

    let parsedDate: Date | null = null
    if (input.fecha) {
      parsedDate = parseMexicoNoonDate(input.fecha)
    }

    const aforo = parseExactGuestCount(input.invitados) ?? 0
    const municipio = (input.municipio || "").trim()
    const estado = (input.estado || "Estado de México").trim()
    const tipoEvento = input.tipoEvento || "Evento Privado"
    const message = `[Borrador Cualificación]${aforo > 0 ? ` Aforo: ${aforo} pax |` : ""} Ubicación: ${municipio || "Pendiente"}, ${estado}`

    const targetInquiryId =
      input.inquiryId ||
      (await findRecentDraftInquiry(db, cleanPhone.slice(-10)))?.id

    if (targetInquiryId) {
      const existing = await db.contactInquiry.findUnique({ where: { id: targetInquiryId } })
      if (existing) {
        const updated = await db.contactInquiry.update({
          where: { id: targetInquiryId },
          data: {
            name: nombre,
            phone: cleanPhone,
            requestedDate: parsedDate ?? existing.requestedDate,
            eventType: `${tipoEvento} (Borrador)`,
            message: message,
            status: existing.status === "converted" ? "converted" : "prospecto_cotizando"
          }
        })
        return { success: true, inquiryId: updated.id }
      }
    }

    const fallbackEmail = `cliente_${cleanPhone.slice(-10)}@prospectos.vendetta.mx`
    const inquiry = await db.contactInquiry.create({
      data: {
        name: nombre,
        phone: cleanPhone,
        email: fallbackEmail,
        requestedDate: parsedDate,
        eventType: `${tipoEvento} (Borrador)`,
        message: message,
        status: "prospecto_cotizando"
      }
    })

    return { success: true, inquiryId: inquiry.id }
  } catch (err: unknown) {
    console.error("Error al registrar borrador de prospecto:", err)
    return { success: false, error: "Error interno al registrar borrador." }
  }
}

export type SubmitPublicQuoteResult = {
  success: boolean
  mode?: "auto_quote" | "needs_review" | "lead_captured"
  shortId?: string
  bookingId?: string
  inquiryId?: string
  proposalUrl?: string
  clientName?: string
  fecha?: string
  municipio?: string
  motivo?: string
  error?: string
}

function formatFechaEspanol(fechaStr: string): string {
  if (!fechaStr) return ""
  try {
    const [year, month, day] = fechaStr.split("-").map(Number)
    if (!year || !month || !day) return fechaStr
    const fechaObj = new Date(year, month - 1, day, 12, 0, 0)
    const fechaFormateada = new Intl.DateTimeFormat("es-MX", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(fechaObj)
    return fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1)
  } catch {
    return fechaStr
  }
}

export interface SubmitPublicQuoteDeps {
  prismaClient?: typeof db
  skipWhatsapp?: boolean
}

export async function submitPublicQuoteAction(
  input: SubmitPublicQuoteInput,
  deps?: SubmitPublicQuoteDeps
): Promise<SubmitPublicQuoteResult> {
  const prisma = deps?.prismaClient || db
  try {
    // 1. Validaciones
    const nombre = (input.nombre || "").trim()
    if (!nombre) {
      return { success: false, error: "El nombre completo es obligatorio." }
    }

    const rawPhone = (input.telefono || "").replace(/\D/g, "")
    if (rawPhone.length < 10) {
      return { success: false, error: "Ingresa un número de WhatsApp válido de 10 dígitos." }
    }
    const cleanPhone = rawPhone.slice(-10)
    if (input.repertoireAccepted !== true) {
      return {
        success: false,
        error: "Debes confirmar que entiendes nuestro formato 100% Pop & Rock en vivo antes de enviar.",
      }
    }

    if (!input.fecha) {
      return { success: false, error: "La fecha del evento es obligatoria." }
    }

    const eventDate = parseMexicoNoonDate(input.fecha)
    const { startOfTodayMX } = getMexicoTodayBounds()

    if (!eventDate) {
      return { success: false, error: "La fecha proporcionada no es válida." }
    }
    if (eventDate < startOfTodayMX) {
      return { success: false, error: "La fecha del evento debe ser a futuro." }
    }

    const municipio = (input.municipio || "").trim()
    if (!municipio) {
      return { success: false, error: "El municipio o zona del evento es obligatorio." }
    }

    const estado = (input.estado || "Estado de México").trim()
    const tipoEvento = (input.tipoEvento || "Evento Privado").trim()
    const aforo = parseExactGuestCount(input.invitados)
    if (!aforo) {
      return { success: false, error: "Ingresa un número válido de invitados (mínimo 1)." }
    }
    const horaInicio = (input.horaInicio || "21:00").trim()
    const horaFin = (input.horaFin || "23:00").trim()

    // Calcular duración y validar regla oficial de 2 a 4 horas de show en vivo
    let duracionCalculada = 2
    if (horaInicio && horaFin) {
      const [h1, m1] = horaInicio.split(":").map(Number)
      const [h2, m2] = horaFin.split(":").map(Number)
      if (!isNaN(h1) && !isNaN(h2)) {
        let diffMins = (h2 * 60 + (m2 || 0)) - (h1 * 60 + (m1 || 0))
        if (diffMins <= 0) diffMins += 24 * 60
        duracionCalculada = Math.round((diffMins / 60) * 10) / 10
      }
    }

    const horasShow = Number(input.horasShow) || duracionCalculada || 2

    if (horasShow < 2) {
      return {
        success: false,
        error: "Regla oficial de show: La banda no realiza presentaciones menores a 2 horas (mínimo 2 horas de show en vivo)."
      }
    }

    if (horasShow > 4) {
      return {
        success: false,
        error: "Regla oficial de show: La banda no tocará más de 4 horas de show en vivo (máximo 4 horas por evento)."
      }
    }

    const horario = `${horaInicio} a ${horaFin}`
    const fechaFormateada = formatFechaEspanol(input.fecha) || input.fecha

    // 1.5. Deduplicación idempotente por teléfono + fecha para evitar folios repetidos por doble envío o recarga
    const existingActiveBooking = await findExistingActiveBookingForPhoneAndDate(
      prisma,
      normalizePhone10(cleanPhone),
      input.fecha
    )

    if (existingActiveBooking) {
      if (input.inquiryId && input.inquiryId !== existingActiveBooking.sourceInquiryId) {
        await prisma.contactInquiry
          .updateMany({
            where: {
              id: input.inquiryId,
              convertedBooking: null,
              status: "prospecto_cotizando",
            },
            data: { status: "closed" },
          })
          .catch(() => null)
      }

      return {
        success: true,
        mode: "needs_review",
        shortId: existingActiveBooking.shortId || undefined,
        bookingId: existingActiveBooking.id,
        inquiryId: existingActiveBooking.sourceInquiryId || input.inquiryId,
        clientName: existingActiveBooking.clientName || nombre,
        fecha: fechaFormateada,
        municipio,
        motivo: tipoEvento,
      }
    }

    // 2. Generar Folio Único Oficial VND-XXXX
    const shortId = await generateUniqueShortId(prisma)

    // 3. Crear / actualizar ContactInquiry (reutilizando borrador reciente si aplica)
    const inqMsg = `[Solicitud Cotizador Web] Folio: ${shortId} | Motivo: ${tipoEvento} | Fecha: ${input.fecha} | Horario: ${horario} (${horasShow} Horas Show) | Aforo: ${aforo} pax | Ubicación: ${municipio}, ${estado}${input.lugarEvento?.trim() ? ` (${input.lugarEvento.trim()})` : ""}${input.paquete ? ` | Formato de interés: ${input.paquete}` : ""}${input.notas?.trim() ? ` | Notas: ${input.notas.trim()}` : ""}`
    const fallbackEmail = `cliente_${cleanPhone}@cotizacion.vendetta.mx`

    let inquiryId =
      input.inquiryId ||
      (await findRecentDraftInquiry(prisma, cleanPhone))?.id
    if (inquiryId) {
      try {
        const updated = await prisma.contactInquiry.update({
          where: { id: inquiryId },
          data: {
            name: nombre,
            phone: cleanPhone,
            requestedDate: eventDate,
            eventType: tipoEvento,
            message: inqMsg,
            status: "pendiente_aprobacion"
          }
        })
        inquiryId = updated.id
      } catch {
        inquiryId = undefined
      }
    }

    if (!inquiryId) {
      const createdInq = await prisma.contactInquiry.create({
        data: {
          name: nombre,
          phone: cleanPhone,
          email: fallbackEmail,
          requestedDate: eventDate,
          eventType: tipoEvento,
          message: inqMsg,
          status: "pendiente_aprobacion"
        }
      })
      inquiryId = createdInq.id
    }

    // 4. Resolver logística y zona de cobertura usando el motor canónico único
    let finalViaticosAmount = 0
    let finalDistanceKm: number | null = null
    let finalTollCost: number | null = null
    let finalFuelCost: number | null = null
    let finalRequiresManualQuote = false

    const rawMapsLink =
      input.mapsLink?.trim() ||
      (input.lugarEvento?.trim().includes("http") ? input.lugarEvento.trim() : null)

    const rawViaticos = input.viaticos as any
    if (rawViaticos && typeof rawViaticos.amount === "number") {
      finalViaticosAmount = rawViaticos.amount
      finalDistanceKm = Number(rawViaticos.distanceKm) > 0 ? Number(rawViaticos.distanceKm) : null
      finalTollCost = Number(rawViaticos.tollCost) >= 0 ? Number(rawViaticos.tollCost) : 0
      finalFuelCost = Number(rawViaticos.fuelCost) >= 0 ? Number(rawViaticos.fuelCost) : 0
      finalRequiresManualQuote = Boolean(rawViaticos.requiresManualQuote)
    } else {
      const destinationQuery = rawMapsLink || [municipio, estado].filter(Boolean).join(", ")
      const viaticosRes = await calculateViaticos(destinationQuery, "escape_2014", {
        prismaClient: prisma,
      }).catch(() => null)
      if (viaticosRes && !viaticosRes.routeNotResolved) {
        finalViaticosAmount = viaticosRes.viaticosAmount || 0
        finalDistanceKm = viaticosRes.distanceKm > 0 ? viaticosRes.distanceKm : null
        finalTollCost = Number(viaticosRes.tollCost) >= 0 ? Number(viaticosRes.tollCost) : 0
        finalFuelCost = Number(viaticosRes.fuelCost) >= 0 ? Number(viaticosRes.fuelCost) : 0
        finalRequiresManualQuote = Boolean(viaticosRes.requiresManualQuote)
      }
    }

    const zoneEval = resolveZoneClassification({
      city: municipio,
      state: estado,
      distanceKm: finalDistanceKm,
      viaticosAmount: finalViaticosAmount,
      requiresManualQuote: finalRequiresManualQuote,
    })

    const finalIsOutside = Boolean(zoneEval.status === "foraneo")
    const finalLabel =
      zoneEval.status === "foraneo"
        ? (finalRequiresManualQuote
            ? "Logística Extendida (>250 km)"
            : finalDistanceKm
              ? `Foráneo (${finalDistanceKm.toFixed(0)} km - Google Maps)`
              : "Foráneo (Por confirmar ruta)")
        : zoneEval.status === "local"
          ? "Zona Local Base ($0 viáticos)"
          : "Por definir (Pendiente GPS/ruta)"

    // 5. Crear BookingRequest en estado pendiente_aprobacion con horarios operativos derivados (-60m / -10m)
    const { arrivalTime: derivedArrival, setupTime: derivedSetup } = deriveOperationalScheduleTimes({
      startTime: horaInicio,
    })
    const pkgLabel = input.paquete ? `Show Vendetta - ${input.paquete}` : "Show Vendetta (Por definir)"
    const booking = await prisma.bookingRequest.create({
      data: {
        shortId,
        sourceInquiryId: inquiryId,
        clientName: nombre,
        clientPhone: cleanPhone,
        clientEmail: fallbackEmail,
        packageName: pkgLabel,
        guestCount: aforo,
        venueType: tipoEvento,
        ceremonyType: tipoEvento,
        requestedDate: eventDate,
        startTime: horaInicio,
        endTime: horaFin,
        arrivalTime: derivedArrival || null,
        setupTime: derivedSetup || null,
        bandHours: horasShow,
        city: municipio,
        municipio: municipio,
        state: estado,
        address: stripUrlsFromText(input.lugarEvento) || municipio,
        mapsLink: rawMapsLink,
        isOutsideZone: finalIsOutside,
        distanceKm: finalDistanceKm,
        tollCost: finalTollCost,
        fuelCost: finalFuelCost,
        requiresManualQuote: finalRequiresManualQuote,
        baseAmount: 0,
        depositAmount: 0,
        viaticosAmount: finalViaticosAmount,
        discountAmount: 0,
        paymentMethod: "transferencia",
        paymentStatus: "pending",
        adminNote: `🚨 Nueva solicitud de cotización [${shortId}]. Pendiente de aprobación técnica y definición de precio por el administrador.${zoneEval.status === "foraneo" ? `\n🚗 Logística: ${finalLabel} con viáticos calculados de $${finalViaticosAmount.toLocaleString("es-MX")} MXN (2 camionetas: casetas $${finalTollCost || 0} + gasolina $${finalFuelCost || 0}).` : zoneEval.status === "local" ? "\n✅ Logística: Zona local base ($0 viáticos)." : "\n🟡 Logística: Zona por definir (pendiente GPS/ruta)."}${input.paquete ? ` Formato solicitado: ${input.paquete}.` : ""}${input.notas?.trim() ? ` Notas: ${input.notas.trim()}` : ""}`,
        musicianNotes: input.notas?.trim() || null,
        status: "pendiente_aprobacion",
        source: "cotizador_web",
        repertoireAcceptedAt: new Date(),
      }
    })

    // 5 y 6. Disparos silenciosos y asíncronos a Evolution API (sin bloquear la interfaz)
    if (!deps?.skipWhatsapp) {
      const { runAsyncBackground } = await import("@/lib/async-background")
      runAsyncBackground(async () => {
        try {
          const clientMsg = parseTemplate(TEMPLATE_INQUIRY_RECEIPT, {
            fullName: nombre,
            motive: tipoEvento,
            eventDate: fechaFormateada,
            location: municipio
          })
          await sendWhatsApp(cleanPhone, clientMsg, `Confirmación Cotización - ${nombre}`).catch(err =>
            console.warn("Error enviando WhatsApp al cliente:", err)
          )
        } catch (clientErr) {
          console.warn("Excepción al enviar WhatsApp a cliente:", clientErr)
        }

        try {
          const config = await prisma.globalConfig.findUnique({ where: { id: "vendetta_config" } })
          const adminPhone =
            config?.adminWhatsapp ||
            process.env.ADMIN_WHATSAPP_NUMBER ||
            process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ||
            "527222417045"

          const adminMsg =
`🚨 *NUEVA SOLICITUD DE COTIZACIÓN* 🚨
*Folio:* ${shortId}
*Cliente:* ${nombre}
*WhatsApp:* ${cleanPhone}
*Fecha:* ${fechaFormateada} (${horario})
*Lugar:* ${municipio}, ${estado}${stripUrlsFromText(input.lugarEvento) ? ` (${stripUrlsFromText(input.lugarEvento)})` : ""}
*Logística:* ${zoneEval.status === "foraneo" ? `🚗 Foráneo / ${finalLabel} (Viáticos est: $${finalViaticosAmount.toLocaleString("es-MX")} MXN)` : zoneEval.status === "local" ? "✅ Zona Local Base ($0 viáticos)" : "🟡 Zona por definir (Pendiente GPS/ruta)"}
*Aforo:* ${aforo} pax
*Motivo:* ${tipoEvento}${input.paquete ? `\n*Formato:* ${input.paquete}` : ""}${input.notas?.trim() ? `\n*Notas:* ${input.notas.trim()}` : ""}
👉 *Revisar y Aprobar:* https://vendetta.mx/admin/ventas/${booking.id}${booking.mapsLink ? `\n📍 *Maps:* ${booking.mapsLink}` : ""}`

          await sendWhatsApp(adminPhone, adminMsg, `🚨 Nueva Solicitud [${shortId}] - ${nombre}`).catch(err =>
            console.warn("Error enviando WhatsApp a admin:", err)
          )
        } catch (adminErr) {
          console.warn("Excepción al enviar WhatsApp a admin:", adminErr)
        }
      }, "submitPublicQuoteAction")
    }

    return {
      success: true,
      mode: "needs_review",
      shortId: shortId,
      bookingId: booking.id,
      inquiryId: inquiryId,
      clientName: nombre,
      fecha: fechaFormateada,
      municipio: municipio,
      motivo: tipoEvento
    }
  } catch (err: unknown) {
    console.error("Error en submitPublicQuoteAction:", err)
    const message = err instanceof Error ? err.message : "Error al procesar la cotización"
    return {
      success: false,
      mode: "needs_review",
      error: message
    }
  }
}
