import type { PrismaClient } from "@prisma/client"
import { findOrCreateClient, normalizeClientPhone } from "./clients"
import { findOrCreateLocation } from "./locations"
import { generateUniqueShortId } from "./folios"
import { getMexicoTodayBounds, parseMexicoNoonDate } from "./financial-helpers"
import { resolveZoneClassification } from "./viaticos/zone"
import {
  PAST_SHOW_SOURCE,
  createPastShowSchema,
  calculatePastShowBreakdown,
  type PastShowFinancialBreakdown,
} from "./past-show-shared"

export * from "./past-show-shared"

export interface CreatePastShowResult {
  success: true
  bookingId: string
  eventId: string
  shortId: string
  paymentId: string | null
  assignedMusiciansCount: number
  breakdown: PastShowFinancialBreakdown
}

export interface CreatePastShowErrorResult {
  success: false
  error: string
}

export interface ExecuteCreatePastShowDeps {
  prisma: PrismaClient
  isAuthorized: () => Promise<boolean>
  revalidate?: (ids: { bookingId: string; shortId: string; eventId: string }) => void
}

function resolveScheduleHours(durationHours: number): { startTime: string; endTime: string } {
  const startHour = 20
  const endHour = (startHour + Math.max(1, Math.round(durationHours))) % 24
  return {
    startTime: `${String(startHour).padStart(2, "0")}:00`,
    endTime: `${String(endHour).padStart(2, "0")}:00`,
  }
}

/**
 * Ejecuta el registro atómico de un Show Pasado (Post-Evento) bajo silencio absoluto:
 * - Crea BookingRequest + Event + Payment (+ BookingLineItem / EventMusician opcionales) en una única `db.$transaction`.
 * - CERO notificaciones WhatsApp/Email al cliente o músicos.
 * - CERO sincronización a Google Calendar.
 */
export async function executeCreatePastShow(
  rawPayload: unknown,
  deps: ExecuteCreatePastShowDeps
): Promise<CreatePastShowResult | CreatePastShowErrorResult> {
  try {
    const allowed = await deps.isAuthorized()
    if (!allowed) {
      return { success: false, error: "No autorizado. Se requiere sesión administrativa." }
    }

    const parsed = createPastShowSchema.safeParse(rawPayload)
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Datos del formulario inválidos"
      return { success: false, error: msg }
    }

    const val = parsed.data
    const todayMX = getMexicoTodayBounds().dateStr
    if (val.eventDate > todayMX) {
      return {
        success: false,
        error: "Un show pasado no puede tener fecha futura. Para fechas próximas usa Nuevo Evento.",
      }
    }

    const dateObj = parseMexicoNoonDate(val.eventDate)
    if (!dateObj) {
      return { success: false, error: "Fecha del show inválida." }
    }

    const cleanCustomLoc = val.customLocation?.trim() || ""
    const resolvedCity = val.city === "Otro" ? (cleanCustomLoc || "Otro") : val.city
    const resolvedState = resolvedCity.toUpperCase() === "CDMX" ? "Ciudad de México" : "Estado de México"
    const resolvedVenueName = cleanCustomLoc || val.clientName
    const isOutsideZone =
      resolveZoneClassification({
        city: resolvedCity,
        state: resolvedState,
        viaticosAmount: val.viaticosAmount,
      }).status === "foraneo"

    const uniqueMusicianIds = Array.from(new Set(val.musicianIds.filter(Boolean)))
    const effectiveMusiciansCount = uniqueMusicianIds.length > 0 ? uniqueMusicianIds.length : 4

    const breakdown = calculatePastShowBreakdown({
      clientChargedAmount: val.clientChargedAmount,
      viaticosAmount: val.viaticosAmount,
      externalProviderCost: val.externalProviderCost,
      applyIva: val.applyIva,
      hasPendingBalance: val.hasPendingBalance,
      pendingBalance: val.pendingBalance,
      durationHours: val.durationHours,
      musicianPayEach: val.musicianPayEach,
      musiciansCount: effectiveMusiciansCount,
      staffPay: val.staffPay,
      isOutsideZone,
    })

    const { startTime, endTime } = resolveScheduleHours(val.durationHours)
    const rawPhone = val.clientPhone?.trim() || ""
    const normalizedPhone = normalizeClientPhone(rawPhone)
    const cleanMethod = val.paymentMethod?.trim() || "TRANSFER"
    const internalNote =
      val.notes?.trim() ||
      "Registro histórico / Show pasado capturado manualmente (sin notificaciones ni calendario)."

    const txResult = await deps.prisma.$transaction(async (tx) => {
      // 1. Cliente (teléfono estrictamente opcional)
      const clientId = await findOrCreateClient(
        {
          name: val.clientName,
          email: null,
          whatsapp: normalizedPhone,
          city: resolvedCity,
          state: resolvedState,
        },
        tx
      )

      // 2. Locación / Sede
      const locationId = await findOrCreateLocation(
        {
          name: resolvedVenueName,
          address: resolvedVenueName,
          city: resolvedCity,
          state: resolvedState,
        },
        tx
      )

      // 3. Folio único estándar (VND-XXXX)
      const shortId = await generateUniqueShortId(tx)

      // 4. Crear Event en estado 'completado' (sin Google Calendar ni notificación)
      const createdEvent = await tx.event.create({
        data: {
          customName: val.clientName,
          clientId,
          locationId,
          date: dateObj,
          startTime,
          performanceStart: startTime,
          performanceEnd: endTime,
          amount: breakdown.subtotal,
          deposit: breakdown.paidAmount,
          balance: breakdown.pendingBalance,
          ivaAmount: breakdown.ivaAmount,
          totalWithTax: breakdown.totalAmount,
          totalIncome: breakdown.totalAmount,
          depositMethod: cleanMethod,
          paymentMethod: cleanMethod,
          invoice: Boolean(val.applyIva),
          guestCount: 0,
          ceremonyType: val.eventType || "show",
          venueType: isOutsideZone ? "foraneo" : "local",
          musicianNotes: val.notes?.trim() || null,
          status: "completado",
          notificationSent: false,
          isPublic: false,
          source: PAST_SHOW_SOURCE,
          customMusicianPay: breakdown.musicianPayEach,
          customStaffPay: breakdown.staffPay,
        },
      })

      // 5. Crear BookingRequest vinculado (fuente única compartida con Ventas y Finanzas)
      const createdBooking = await tx.bookingRequest.create({
        data: {
          shortId,
          eventId: createdEvent.id,
          clientId,
          clientName: val.clientName,
          clientPhone: normalizedPhone || rawPhone,
          clientEmail: null,
          customName: val.clientName,
          packageName: "Show Histórico / Post-Show",
          guestCount: 0,
          venueType: val.eventType || "show",
          ceremonyType: val.eventType || "show",
          address: resolvedVenueName,
          city: resolvedCity,
          state: resolvedState,
          isOutsideZone,
          viaticosAmount: breakdown.viaticosAmount,
          discountAmount: breakdown.discountAmount,
          requestedDate: dateObj,
          startTime,
          endTime,
          bandHours: Math.round(val.durationHours),
          baseAmount: breakdown.baseShowAmount,
          depositAmount: breakdown.paidAmount,
          invoice: Boolean(val.applyIva),
          paymentMethod: cleanMethod,
          paymentStatus: breakdown.isFullyPaid ? "paid" : "pending",
          status: "completado",
          adminNote: internalNote,
          musicianNotes: val.notes?.trim() || null,
          notifiedAdmin: true,
          notifiedMusicians: true,
          customMusicianPay: breakdown.musicianPayEach,
          customStaffPay: breakdown.staffPay,
          closedAt: new Date(),
          source: PAST_SHOW_SOURCE,
        },
      })

      // 6. Concepto de Proveedores Externos (si aplica > $0)
      if (breakdown.externalProviderCost > 0) {
        await tx.bookingLineItem.create({
          data: {
            bookingRequestId: createdBooking.id,
            description: "Costos de Proveedores Externos (Producción)",
            quantity: 1,
            unitCost: breakdown.externalProviderCost,
            lineTotal: breakdown.externalProviderCost,
            order: 0,
          },
        })
      }

      // 7. Registro de Pago en Payment
      let paymentId: string | null = null
      if (breakdown.paidAmount > 0 || breakdown.isFullyPaid) {
        const payment = await tx.payment.create({
          data: {
            eventId: createdEvent.id,
            bookingRequestId: createdBooking.id,
            amount: breakdown.paidAmount,
            currency: "MXN",
            method: cleanMethod,
            status: "completed",
            reference: `Registro Histórico (${shortId})`,
          },
        })
        paymentId = payment.id
      }

      // 8. Asignación opcional de músicos para historial de nómina (estatus confirmed, cero alertas)
      let assignedMusiciansCount = 0
      if (uniqueMusicianIds.length > 0) {
        const validMusicians = await tx.musicianProfile.findMany({
          where: { id: { in: uniqueMusicianIds } },
          select: { id: true },
        })
        for (const m of validMusicians) {
          await tx.eventMusician.create({
            data: {
              id: `${createdEvent.id}-${m.id}`,
              eventId: createdEvent.id,
              musicianId: m.id,
              status: "confirmed",
            },
          })
          assignedMusiciansCount++
        }
      }

      return {
        bookingId: createdBooking.id,
        eventId: createdEvent.id,
        shortId,
        paymentId,
        assignedMusiciansCount,
      }
    })

    if (deps.revalidate) {
      deps.revalidate({
        bookingId: txResult.bookingId,
        shortId: txResult.shortId,
        eventId: txResult.eventId,
      })
    }

    return {
      success: true,
      ...txResult,
      breakdown,
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al registrar show pasado"
    return { success: false, error: message }
  }
}
