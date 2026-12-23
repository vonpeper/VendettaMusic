"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { notifyMusicians, dispatchNotification, notifyEventCancellation } from "@/lib/notifications"
import { formatDateMX } from "@/lib/utils"
import { computeCanonicalFinancials, revalidateEventRoutes, safeSyncGoogleCalendar, syncBookingLifecycle } from "@/lib/events-sync"
import { formatCleanWhatsappLocation } from "@/lib/locations-shared"
import { convertQuoteToEvent } from "@/lib/quote-service"
import { computeQuoteSLA } from "@/lib/quote-followup"
import { requireAdminErr } from "@/lib/auth-guards"
import { operationalCostsSchema } from "@/lib/operational-costs-validation"

export async function markBookingAsCompleted(bookingId: string) {
  try {
    await db.$transaction(async (tx) => {
      const br = await tx.bookingRequest.update({
        where: { id: bookingId },
        data: { 
          status: "completado",
          paymentStatus: "paid"
        }
      })
      
      // Sincronizar con Event de forma atómica
      if (br.eventId) {
        await tx.event.updateMany({
          where: { id: br.eventId },
          data: { 
            status: "completado",
            balance: 0
          }
        })
      }
    })

    revalidatePath("/admin/ventas")
    revalidatePath("/admin/eventos")
    revalidatePath("/admin/eventualidades")
    revalidatePath("/admin")
    revalidatePath("/agenda")
    return { success: true }
  } catch (error: any) {
    console.error("Error marking booking as completed:", error)
    return { success: false, error: error?.message || "Error al completar el contrato." }
  }
}

export async function updateBookingStatusAction(bookingId: string, newStatus: string) {
  try {
    const trimmedId = bookingId?.trim()
    if (!trimmedId) return { success: false, error: "ID de solicitud no proporcionado." }

    let brCheck = await db.bookingRequest.findFirst({
      where: {
        OR: [
          { id: trimmedId },
          { shortId: trimmedId.toUpperCase() }
        ]
      },
      include: {
        sourceInquiry: { select: { message: true } },
        event: {
          include: {
            client: true,
            location: true,
          }
        }
      }
    })

    if (!brCheck) {
      // Compatibilidad con cotizaciones legacy (Quote)
      const quote = await db.quote.findFirst({
        where: {
          OR: [
            { id: trimmedId }
          ]
        },
        include: {
          client: { include: { user: true } },
          event: true
        }
      })

      if (quote) {
        await db.quote.update({
          where: { id: quote.id },
          data: { status: newStatus }
        })

        const linkedEvent = quote.event || await db.event.findFirst({
          where: { quoteId: quote.id }
        })

        if (linkedEvent) {
          await db.event.update({
            where: { id: linkedEvent.id },
            data: { 
              status: newStatus,
              ...(newStatus === "completado" ? { balance: 0 } : {})
            }
          })

          if (newStatus === "cancelado") {
            console.log(`⚠️ updateBookingStatusAction: Detectada cancelación para cotización ${quote.id}. Notificando...`)
            await notifyEventCancellation(linkedEvent.id, db).catch(e => console.error("Error sending cancellation notifications:", e))
          }

          const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
          syncEventToGoogleCalendar(linkedEvent.id).catch(e => console.error("Error syncing to Google Calendar:", e))
        }

        revalidatePath("/admin/ventas")
        revalidatePath(`/admin/ventas/${quote.id}`)
        revalidatePath(`/admin/ventas/${trimmedId}`)
        revalidatePath("/admin/ventas/[id]", "page")
        revalidatePath("/admin/eventos")
        revalidatePath("/admin/eventualidades")
        revalidatePath("/admin")
        revalidatePath("/agenda")

        return { success: true }
      }

      return { success: false, error: "Solicitud o cotización no encontrada." }
    }

    const canonicalBookingId = brCheck.id

    if (newStatus === "agendado") {
      // 1. Validadores estrictos
      if (!brCheck.requestedDate) return { success: false, error: "Falta definir la fecha del evento." }
      if (!brCheck.packageId && !brCheck.packageName) return { success: false, error: "Falta asignar un paquete." }
      if (!brCheck.clientName || !brCheck.clientPhone) return { success: false, error: "Falta asignar información del cliente." }

      // 2. Crear o actualizar ClientProfile (Fuente de la verdad)
      let clientId = brCheck.clientId || brCheck.event?.clientId
      
      // Si no hay clientId pero tenemos correo, intentamos buscar el usuario
      let userId = brCheck.clientUserId
      const cleanEmail = brCheck.clientEmail?.trim() || null

      if (!userId && cleanEmail) {
        const user = await db.user.upsert({
          where: { email: cleanEmail },
          create: {
            email: cleanEmail,
            name: brCheck.clientName,
            role: "CLIENT",
          },
          update: {
            name: brCheck.clientName,
          }
        })
        userId = user.id
      } else if (!userId && !clientId) {
        // Fallback: Si no hay correo ni clientId, creamos un usuario placeholder sin email
        const user = await db.user.create({
          data: {
            name: brCheck.clientName,
            role: "CLIENT",
          }
        })
        userId = user.id
      }

      if (userId && !clientId) {
        const clientProfile = await db.clientProfile.upsert({
          where: { userId: userId },
          create: {
            userId: userId,
            whatsapp: brCheck.clientPhone,
            city: brCheck.city || "Toluca",
            state: brCheck.state || "México",
          },
          update: {
            whatsapp: brCheck.clientPhone,
            city: brCheck.city || "Toluca",
            state: brCheck.state || "México",
          }
        })
        clientId = clientProfile.id
      }

      // 3. Crear o actualizar Location
      let locationId = brCheck.event?.locationId
      if (brCheck.address || brCheck.venueType || brCheck.city) {
        const { resolveVenueLocationFields } = await import("@/lib/locations")
        const resolvedLoc = resolveVenueLocationFields({
          address: brCheck.address,
          calle: brCheck.calle,
          numero: brCheck.numero,
          colonia: brCheck.colonia,
          municipio: brCheck.municipio,
          city: brCheck.city,
          state: brCheck.state,
          zipCode: brCheck.zipCode,
          clientName: brCheck.clientName,
          shortId: brCheck.shortId,
          inquiryMessage: (brCheck as any).sourceInquiry?.message,
        })
        const locationName = resolvedLoc.locationName
        const locationAddress = resolvedLoc.locationAddress

        if (locationId) {
          const sharedCount = await db.event.count({
            where: { locationId, ...(brCheck.eventId ? { id: { not: brCheck.eventId } } : {}) },
          })
          if (sharedCount > 0) {
            const { findOrCreateLocation } = await import("@/lib/locations")
            locationId = await findOrCreateLocation({
              name: locationName,
              address: locationAddress,
              mapsLink: brCheck.mapsLink,
              city: brCheck.city,
              state: brCheck.state,
            })
          } else {
            await db.location.update({
              where: { id: locationId },
              data: {
                name: locationName,
                address: locationAddress,
                mapsLink: brCheck.mapsLink,
                city: brCheck.city,
                state: brCheck.state,
              }
            })
          }
        } else {
          const { findOrCreateLocation } = await import("@/lib/locations")
          locationId = await findOrCreateLocation({
            name: locationName,
            address: locationAddress,
            mapsLink: brCheck.mapsLink,
            city: brCheck.city,
            state: brCheck.state,
          })
        }
      }

      // 4. Crear o actualizar Evento con idempotencia estricta por BookingRequest
      let eventId = brCheck.eventId
      if (!eventId) {
        const linkedByBooking = await db.event.findFirst({
          where: { bookingRequest: { id: canonicalBookingId } },
          select: { id: true },
        })
        if (linkedByBooking) {
          eventId = linkedByBooking.id
          await db.bookingRequest.update({
            where: { id: canonicalBookingId },
            data: { eventId },
          })
        }
      }
      if (!eventId) {
        const crypto = await import("crypto")
        const quoteId = crypto.randomUUID()
        const { deriveOperationalScheduleTimes, sanitizeMusicianNotes } = await import("@/lib/notifications/musician-gig-payload")
        const { parseMexicoNoonDate } = await import("@/lib/financial-helpers")
        const normalizedEventDate = parseMexicoNoonDate(brCheck.requestedDate) || brCheck.requestedDate
        const derivedTimes = deriveOperationalScheduleTimes({
          startTime: brCheck.startTime,
          arrivalTime: brCheck.arrivalTime,
          setupTime: brCheck.setupTime,
        })
        const cleanMusicianNote = sanitizeMusicianNotes(brCheck.musicianNotes)
        
        // Crear Cotización para compatibilidad legacy
        if (clientId) {
          await db.quote.create({
            data: {
              id: quoteId,
              clientId: clientId,
              status: "agendado",
              totalEstimated: brCheck.baseAmount,
              guestCount: brCheck.guestCount,
              ceremonyType: brCheck.ceremonyType || brCheck.venueType,
              notes: brCheck.adminNote || "",
              eventDate: normalizedEventDate,
              items: {
                create: [
                  {
                    description: `Confirmación Web: ${brCheck.packageName}`,
                    quantity: 1,
                    unitCost: brCheck.baseAmount
                  }
                ]
              }
            }
          })
        }

        const lineItems = await db.bookingLineItem.findMany({ where: { bookingRequestId: canonicalBookingId } })
        const lineItemsTotal = lineItems.reduce((acc, it) => acc + (it.lineTotal || (it.quantity * it.unitCost) || 0), 0)
        const financials = computeCanonicalFinancials({
          baseAmount: Number(brCheck.baseAmount || 0),
          viaticosAmount: Number(brCheck.viaticosAmount || 0),
          additionalItemsTotal: lineItemsTotal,
          discountAmount: Number(brCheck.discountAmount || 0),
          invoice: Boolean(brCheck.invoice),
          depositAmount: Number(brCheck.depositAmount || 0) > 0
            ? Number(brCheck.depositAmount)
            : undefined,
        })
        const deposit = Number(brCheck.depositAmount || 0) > 0
          ? financials.deposit
          : Math.round(financials.totalWithTax * 0.5)
        const balance = Math.max(0, financials.totalWithTax - deposit)

        // Crear Evento de forma idempotente dentro de transacción
        eventId = await db.$transaction(async (tx) => {
          const existingInsideTx = await tx.event.findFirst({
            where: { bookingRequest: { id: canonicalBookingId } },
            select: { id: true },
          })
          if (existingInsideTx) {
            await tx.bookingRequest.update({
              where: { id: canonicalBookingId },
              data: { eventId: existingInsideTx.id },
            })
            return existingInsideTx.id
          }

          const createdEvt = await tx.event.create({
            data: {
              quoteId:          clientId ? quoteId : null,
              clientId:         clientId || null,
              date:             normalizedEventDate,
              guestCount:       brCheck.guestCount,
              performanceStart: brCheck.startTime,
              startTime:        brCheck.startTime,
              performanceEnd:   brCheck.endTime,
              amount:           financials.subtotal,
              deposit:          deposit,
              balance:          balance,
              ivaAmount:        financials.ivaAmount,
              totalWithTax:     financials.totalWithTax,
              totalIncome:      financials.totalWithTax,
              invoice:          financials.invoice,
              depositMethod:    brCheck.paymentMethod,
              status:           "agendado",
              venueType:        brCheck.venueType,
              mapsLink:         brCheck.mapsLink,
              ceremonyType:     brCheck.ceremonyType || brCheck.venueType || "show",
              locationId:       locationId || null,
              isPublic:         brCheck.isPublic,
              clientProvidesAudio: brCheck.clientProvidesAudio,
              clientProvidesContract: brCheck.clientProvidesContract,
              setupTime:        derivedTimes.setupTime || null,
              arrivalTime:      derivedTimes.arrivalTime || null,
              dressCode:        brCheck.dressCode || "",
              customName:       brCheck.customName || null,
              musicianNotes:    cleanMusicianNote !== "Ninguna" ? cleanMusicianNote : null,
              source:           "funnel"
            }
          })

          await tx.bookingRequest.update({
            where: { id: canonicalBookingId },
            data:  { eventId: createdEvt.id }
          })

          return createdEvt.id
        })

        // Si el contrato ya había sido firmado previamente (cuando aún no había Event), enlazar el registro Contract
        if (brCheck.signedAt || brCheck.clientSignature) {
          const existingContract = await db.contract.findFirst({ where: { eventId } })
          if (!existingContract) {
            await db.contract.create({
              data: { eventId, status: "signed" }
            }).catch(() => {})
          }
        }

        // Asignar automáticamente los músicos titulares al evento
        const { assignDefaultMusicians } = await import("@/lib/musicians")
        await assignDefaultMusicians(eventId, db).catch(e => console.error("Error auto-assigning default musicians:", e))

        // Sincronizar con Google Calendar si la integración está activa
        try {
          const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
          await syncEventToGoogleCalendar(eventId)
        } catch (calErr) {
          console.error("⚠️ Error syncing confirmed funnel event to Google Calendar:", calErr)
        }
      } else {
        const lineItems = await db.bookingLineItem.findMany({ where: { bookingRequestId: canonicalBookingId } })
        const lineItemsTotal = lineItems.reduce((acc, it) => acc + (it.lineTotal || (it.quantity * it.unitCost) || 0), 0)
        const financials = computeCanonicalFinancials({
          baseAmount: Number(brCheck.baseAmount || 0),
          viaticosAmount: Number(brCheck.viaticosAmount || 0),
          additionalItemsTotal: lineItemsTotal,
          discountAmount: Number(brCheck.discountAmount || 0),
          invoice: Boolean(brCheck.invoice),
          depositAmount: Number(brCheck.depositAmount || 0) > 0
            ? Number(brCheck.depositAmount)
            : undefined,
        })
        const deposit = Number(brCheck.depositAmount || 0) > 0
          ? financials.deposit
          : Math.round(financials.totalWithTax * 0.5)
        const balance = Math.max(0, financials.totalWithTax - deposit)

        await db.event.update({
          where: { id: eventId },
          data: {
            clientId: clientId,
            locationId: locationId,
            status: newStatus,
            amount: financials.subtotal,
            deposit: deposit,
            balance: balance,
            ivaAmount: financials.ivaAmount,
            totalWithTax: financials.totalWithTax,
            totalIncome: financials.totalWithTax,
            invoice: financials.invoice,
          }
        })
      }
      
      // 5. Actualizar el BookingRequest con el clientId
      await db.bookingRequest.update({
        where: { id: canonicalBookingId },
        data: {
          clientId: clientId,
          clientUserId: userId,
        }
      })
    }

    await db.bookingRequest.update({
      where: { id: canonicalBookingId },
      data: { 
        status: newStatus,
        ...(newStatus === "completado" ? { paymentStatus: "paid" } : {})
      }
    })

    // Sincronizar con Event
    const br = await db.bookingRequest.findUnique({ 
      where: { id: canonicalBookingId },
      include: { 
        event: { 
          include: { 
            location: true,
            package: true,
            client: { include: { user: true } }
          } 
        } 
      }
    })

    if (br?.eventId) {
      if (newStatus !== "agendado") {
        await db.event.updateMany({
          where: { id: br.eventId },
          data: { 
            status: newStatus,
            ...(newStatus === "completado" ? { balance: 0 } : {})
          }
        })
      }

      if (newStatus === "agendado") {
        const existingClientNotif = await db.notification.findFirst({
          where: {
            bookingRequestId: br.id,
            type: { in: ["CLIENT_CONFIRMED", "client_confirmed"] }
          }
        })

        if (!existingClientNotif) {
          await dispatchNotification({
            type: "CLIENT_CONFIRMED",
            bookingId: br.id
          }).catch(e => console.error("Error sending client confirmation notification:", e))
        }
      }

      if (newStatus === "cancelado") {
        console.log(`⚠️ updateBookingStatusAction: Detectada cancelación para contrato ${canonicalBookingId}. Notificando...`)
        await notifyEventCancellation(br.eventId, db).catch(e => console.error("Error sending cancellation notifications:", e))
      }
    }

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${trimmedId}`)
    revalidatePath(`/admin/ventas/${canonicalBookingId}`)
    if (brCheck.shortId) {
      revalidatePath(`/admin/ventas/${brCheck.shortId}`)
      revalidatePath(`/status/${brCheck.shortId}`)
      revalidatePath(`/propuesta/${brCheck.shortId}`)
    }
    revalidatePath("/admin/ventas/[id]", "page")
    revalidatePath("/admin/eventos")
    revalidatePath("/admin/eventualidades")
    revalidatePath("/admin")
    revalidatePath("/agenda")

    if (br?.eventId) {
      const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
      syncEventToGoogleCalendar(br.eventId).catch(e => console.error("Error syncing to Google Calendar:", e))
    }

    return { success: true }
  } catch (error: any) {
    console.error("Error updating booking status:", error)
    return { success: false, error: error?.message || "Error al actualizar el estado." }
  }
}

export async function markBookingAsPaidAction(bookingId: string) {
  try {
    const booking = await db.$transaction(async (tx) => {
      const b = await tx.bookingRequest.update({
        where: { id: bookingId },
        data: { paymentStatus: "paid", status: "completado" },
        include: { lineItems: true }
      })

      if (b.eventId) {
        const event = await tx.event.findUnique({
          where: { id: b.eventId },
          include: { payments: true }
        })
        
        const lineItemsTotal = (b.lineItems || []).reduce(
          (acc, it) => acc + Number(it.lineTotal || (it.quantity * it.unitCost) || 0),
          0
        )
        const financials = computeCanonicalFinancials({
          baseAmount: b.baseAmount,
          viaticosAmount: b.viaticosAmount || 0,
          additionalItemsTotal: lineItemsTotal,
          discountAmount: b.discountAmount || 0,
          invoice: Boolean(b.invoice || event?.invoice),
          depositAmount: b.depositAmount ?? event?.deposit ?? 0,
        })
        const paid = (event?.payments || [])
          .filter(p => p.status === "completed" || p.status === "paid")
          .reduce((sum, p) => sum + Number(p.amount), 0)
        const remaining = Math.max(0, financials.totalWithTax - paid)
        
        if (remaining > 0) {
          await tx.payment.create({
            data: {
              eventId: b.eventId,
              bookingRequestId: b.id,
              amount: remaining,
              method: "TRANSFER",
              status: "completed",
              reference: "Liquidación Manual"
            }
          })
        }

        await tx.event.update({
          where: { id: b.eventId },
          data: { 
            amount: financials.subtotal,
            ivaAmount: financials.ivaAmount,
            totalWithTax: financials.totalWithTax,
            totalIncome: financials.totalWithTax,
            invoice: financials.invoice,
            balance: 0,
            status: "completado"
          }
        })
      }
      return b
    })

    // Alerta al Admin
    const { dispatchAdminAlert } = await import("@/lib/notifications")
    await dispatchAdminAlert(`💰 *PAGO RECIBIDO*\nEl cliente *${booking.clientName}* ha liquidado su evento.\n\nFolio: ${booking.shortId}`)

    revalidateEventRoutes({
      bookingId,
      shortId: booking.shortId,
      eventId: booking.eventId,
    })
    return { success: true }
  } catch (error) {
    console.error("Error marking booking as paid:", error)
    return { success: false, error: "Error al liquidar el pago." }
  }
}
export async function markContractAsSignedAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { 
        event: { 
          include: { 
            contracts: true,
            location: true,
            package: true
          } 
        } 
      }
    })

    if (!booking || !booking.eventId) {
      return { success: false, error: "No se encontró un evento vinculado." }
    }

    // Si tiene contrato, marcar el primero como firmado
    if (booking.event?.contracts && booking.event.contracts.length > 0) {
      await db.contract.update({
        where: { id: booking.event.contracts[0].id },
        data: { status: "signed" }
      })
    } else {
      // Si no tiene, crear uno firmado (fallback)
      await db.contract.create({
        data: {
          eventId: booking.eventId,
          status: "signed",
        }
      })
    }

    // Notificar a músicos automáticamente al firmar contrato
    if (booking.event && booking.event.status === "agendado") {
      const existingClientNotif = await db.notification.findFirst({
        where: {
          bookingRequestId: booking.id,
          type: { in: ["CLIENT_CONFIRMED", "client_confirmed"] }
        }
      })

      if (!existingClientNotif) {
        await dispatchNotification({
          type: "CLIENT_CONFIRMED",
          bookingId: booking.id
        })
      }
      // No notificar automáticamente al staff al firmar. El admin lo hará manualmente.
    }

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${bookingId}`)
    revalidatePath("/admin")
    return { success: true }
  } catch (error) {
    console.error("Error marking contract as signed:", error)
    return { success: false, error: "Error al firmar el contrato." }
  }
}

export async function updateVenueTypeAction(bookingId: string, newType: string) {
  try {
    await db.bookingRequest.update({
      where: { id: bookingId },
      data: { venueType: newType }
    })
    revalidatePath(`/admin/ventas/${bookingId}`)
    return { success: true }
  } catch (error) {
    console.error("Error updating venueType:", error)
    return { success: false, error: "Error al actualizar tipo de evento." }
  }
}


export async function updateContractStatusAction(bookingId: string, newStatus: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { 
        event: { 
          include: { 
            contracts: true,
            location: true,
            package: true
          } 
        } 
      }
    })

    if (!booking || !booking.eventId) {
      return { success: false, error: "No se encontró un evento vinculado." }
    }

    if (booking.event?.contracts && booking.event.contracts.length > 0) {
      await db.contract.update({
        where: { id: booking.event.contracts[0].id },
        data: { 
          status: newStatus,
          signedAt: newStatus === "signed" ? new Date() : null
        }
      })
    } else {
      await db.contract.create({
        data: {
          eventId: booking.eventId,
          status: newStatus,
          signedAt: newStatus === "signed" ? new Date() : null
        }
      })
    }

    // Si se firma y el evento está agendado, podemos disparar notificaciones si no se habían enviado
    if (newStatus === "signed" && booking.event && booking.event.status === "agendado") {
      // Opcional: solo si queremos re-enviar o asegurar envío
      // await dispatchNotification(...)
    }

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${bookingId}`)
    return { success: true }
  } catch (error) {
    console.error("Error updating contract status:", error)
    return { success: false, error: "Error al actualizar contrato." }
  }
}

export async function sendAutoFollowUpAction(id: string, type: "booking" | "quote", phone: string, clientName: string) {
  try {
    // 1. Send WhatsApp Push
    await dispatchNotification({
      type: "CLIENT_FOLLOWUP",
      bookingId: id
    })

    // 2. Increment counter
    if (type === "booking") {
      await db.bookingRequest.update({
        where: { id },
        data: { followUpCount: { increment: 1 } }
      })
    } else {
      await db.quote.update({
        where: { id },
        data: { followUpCount: { increment: 1 } }
      })
    }

    revalidatePath("/admin/ventas")
    return { success: true }
  } catch (error) {
    console.error("Error in sendAutoFollowUpAction:", error)
    return { success: false, error: "Error al enviar el seguimiento automático" }
  }
}

export async function reactivateBookingAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({ 
      where: { id: bookingId } 
    })
    if (!booking) return { success: false, error: "No se encontró la reserva." }

    await db.bookingRequest.update({
      where: { id: bookingId },
      data: { 
        status: "pendiente",
        createdAt: new Date(), // Reiniciar el contador de 15 días
        followUpCount: 0      // Reiniciar seguimiento
      }
    })

    // SI TIENE EVENTO, TAMBIÉN RE-ACTIVARLO
    if (booking.eventId) {
      await db.event.update({
        where: { id: booking.eventId },
        data: { status: "scheduled" } // o "pendiente" si prefieres
      })
    }

    revalidatePath("/admin/ventas")
    revalidatePath("/admin/eventos")
    return { success: true }
  } catch (error) {
    console.error("Error reactivating booking:", error)
    return { success: false, error: "Error al reactivar el contrato." }
  }
}

export async function confirmDepositPaidAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { lineItems: true, event: true }
    })

    if (!booking) return { success: false, error: "Reserva no encontrada" }
    if (!booking.requestedDate) return { success: false, error: "Falta definir la fecha del evento." }
    if (!booking.packageId && !booking.packageName) return { success: false, error: "Falta asignar un paquete." }
    if (!booking.clientName || !booking.clientPhone) return { success: false, error: "Falta asignar información del cliente." }

    const syncRes = await syncBookingLifecycle(bookingId, {
      status: "agendado",
      paymentStatus: "paid",
      depositOverride: (booking.depositAmount && booking.depositAmount > 0) ? booking.depositAmount : undefined,
      recordPaidPaymentIfMissing: true,
      paymentReferenceLabel: "Anticipo Confirmado",
    })

    if (syncRes.isNewEvent) {
      const { runAsyncBackground } = await import("@/lib/async-background")
      runAsyncBackground(async () => {
        const existingClientNotif = await db.notification.findFirst({
          where: {
            bookingRequestId: bookingId,
            type: { in: ["CLIENT_CONFIRMED", "client_confirmed"] }
          }
        })
        if (!existingClientNotif) {
          await dispatchNotification({
            type: "CLIENT_CONFIRMED",
            bookingId
          }).catch((e) => console.error("Error sending CLIENT_CONFIRMED notification:", e))
        }
      }, "confirmDepositPaidAction")
    }

    return { success: true }
  } catch (error) {
    console.error("Error confirming deposit:", error)
    return { success: false, error: "Error al confirmar el anticipo." }
  }
}

export async function deleteContractAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { event: { include: { contracts: true } } }
    })

    if (!booking) return { success: false, error: "Reserva no encontrada." }

    // 1. Borrar los registros de Contract vinculados al evento
    if (booking.eventId && booking.event?.contracts?.length) {
      await db.contract.deleteMany({ where: { eventId: booking.eventId } })
    }

    // 2. Limpiar firmas y fecha de firma en BookingRequest
    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        clientSignature: null,
        adminSignature: null,
        signedAt: null,
      }
    })

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${bookingId}`)
    return { success: true }
  } catch (error) {
    console.error("Error deleting contract:", error)
    return { success: false, error: "Error al eliminar el contrato." }
  }
}

export async function updateDepositAmountAction(
  bookingId: string,
  amount: number,
  options?: { markAsPaid?: boolean }
) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { event: true, lineItems: true }
    })
    if (!booking) return { success: false, error: "Reserva no encontrada" }

    const cleanAmount = Math.max(0, Number(amount) || 0)
    const markAsPaid = Boolean(options?.markAsPaid)
    const willBePaid = markAsPaid && cleanAmount > 0

    if (willBePaid && (!booking.requestedDate || (!booking.packageId && !booking.packageName) || !booking.clientName)) {
      return { success: false, error: "Faltan fecha, paquete o cliente para registrar pago y agendar el evento." }
    }

    const discount = Number(booking.discountAmount || 0)
    const lineItemsTotal = (booking.lineItems || []).reduce((acc: number, it: any) => acc + Number(it.lineTotal || (it.quantity * it.unitCost) || 0), 0)
    const financials = computeCanonicalFinancials({
      baseAmount: Number(booking.baseAmount || 0),
      viaticosAmount: Number(booking.viaticosAmount || 0),
      additionalItemsTotal: lineItemsTotal,
      discountAmount: discount,
      invoice: Boolean(booking.invoice || booking.event?.invoice),
      depositAmount: cleanAmount,
    })

    const txResult = await db.$transaction(async (tx) => {
      let targetEventId: string | null = booking.eventId || null
      let isNewEvent = false

      // Si se registra un pago real recibido (o si ya estaba 'agendado' huérfano), garantizar Event atómicamente
      if (willBePaid || (booking.status === "agendado" && !targetEventId)) {
        const converted = await convertQuoteToEvent(tx, bookingId)
        targetEventId = converted.eventId
        isNewEvent = converted.isNew
      }

      // 1. Actualizar BookingRequest: separar 'anticipo requerido' de 'pago real recibido'
      await tx.bookingRequest.update({
        where: { id: bookingId },
        data: {
          depositAmount: cleanAmount,
          ...(markAsPaid
            ? {
                paymentStatus: cleanAmount > 0 ? "paid" : "pending",
                ...(cleanAmount > 0 ? { status: "agendado" } : {}),
              }
            : {}),
        }
      })

      // 2. Si existe Event vinculado, sincronizar cifras canónicas
      if (targetEventId) {
        const isCompleted = booking.event?.status === "completado" || booking.status === "completado"
        await tx.event.update({
          where: { id: targetEventId },
          data: {
            amount: financials.subtotal,
            ivaAmount: financials.ivaAmount,
            totalWithTax: financials.totalWithTax,
            totalIncome: financials.totalWithTax,
            invoice: financials.invoice,
            deposit: financials.deposit,
            balance: isCompleted ? 0 : financials.balance,
            ...(willBePaid && !isCompleted ? { status: "agendado" } : {}),
          }
        })
      }

      // 3. Sincronizar tabla de pagos únicamente cuando se registra o revierte un pago real
      if (markAsPaid) {
        const existingPayment = await tx.payment.findFirst({
          where: { bookingRequestId: bookingId }
        })

        if (existingPayment) {
          if (cleanAmount > 0) {
            await tx.payment.update({
              where: { id: existingPayment.id },
              data: {
                amount: cleanAmount,
                ...(targetEventId ? { eventId: targetEventId } : {}),
              }
            })
          } else {
            await tx.payment.delete({
              where: { id: existingPayment.id }
            })
          }
        } else if (cleanAmount > 0) {
          await tx.payment.create({
            data: {
              eventId: targetEventId,
              bookingRequestId: bookingId,
              amount: cleanAmount,
              method: "TRANSFER",
              status: "completed",
              reference: "Anticipo Manual"
            }
          })
        }
      }

      return { targetEventId, isNewEvent }
    })

    if (txResult.isNewEvent && txResult.targetEventId) {
      const { assignDefaultMusicians } = await import("@/lib/musicians")
      await assignDefaultMusicians(txResult.targetEventId, db).catch((e) =>
        console.error("Error auto-assigning musicians in updateDepositAmountAction:", e)
      )
    }

    revalidateEventRoutes({
      bookingId,
      shortId: booking.shortId,
      eventId: txResult.targetEventId,
    })

    await safeSyncGoogleCalendar(txResult.targetEventId)

    return { success: true }
  } catch (error) {
    console.error("Error updating deposit amount:", error)
    return { success: false, error: "Error al actualizar el anticipo." }
  }
}

export async function markLeadContactedAction(bookingId: string) {
  try {
    const booking = await db.bookingRequest.findUnique({ where: { id: bookingId } })
    if (!booking) return { success: false, error: "Registro no encontrado" }

    const now = new Date()
    const currentStatus = (booking.status || "").toLowerCase().trim()
    const keepCurrentStatus = [
      "propuesta_enviada",
      "cotizado",
      "llamada_agendada",
      "agendado",
      "confirmado",
      "completado",
    ].includes(currentStatus)
    const nextStatus = keepCurrentStatus ? booking.status : "contactado"
    const alreadyHasContactNote = booking.adminNote?.includes("Contactado por WhatsApp")
    const nextNote = alreadyHasContactNote
      ? booking.adminNote
      : booking.adminNote
        ? `${booking.adminNote} | Contactado por WhatsApp`
        : "Contactado por WhatsApp"

    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        status: nextStatus,
        lastContactedAt: now,
        adminNote: nextNote,
      },
    })

    if (booking.sourceInquiryId) {
      await db.contactInquiry.update({
        where: { id: booking.sourceInquiryId },
        data: { status: keepCurrentStatus ? booking.status : "contactado" }
      }).catch(() => {})
    }

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${bookingId}`)
    if (booking.shortId) revalidatePath(`/admin/ventas/${booking.shortId}`)
    return { success: true, lastContactedAt: now.toISOString(), status: nextStatus }
  } catch (error) {
    console.error("Error marking lead as contacted:", error)
    return { success: false, error: "Error al actualizar prospecto" }
  }
}

export async function scheduleLeadCallAction(bookingId: string, notes?: string) {
  try {
    const booking = await db.bookingRequest.findUnique({ where: { id: bookingId } })
    if (!booking) return { success: false, error: "Registro no encontrado" }

    const updatedNote = notes?.trim()
      ? (booking.adminNote ? `${booking.adminNote} | Llamada: ${notes.trim()}` : `Llamada: ${notes.trim()}`)
      : (booking.adminNote ? `${booking.adminNote} | Llamada técnica agendada` : "Llamada técnica agendada")

    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        status: "llamada_agendada",
        adminNote: updatedNote
      }
    })

    if (booking.sourceInquiryId) {
      await db.contactInquiry.update({
        where: { id: booking.sourceInquiryId },
        data: { status: "llamada_agendada" }
      }).catch(() => {})
    }

    revalidatePath("/admin/ventas")
    return { success: true }
  } catch (error) {
    console.error("Error scheduling lead call:", error)
    return { success: false, error: "Error al agendar llamada" }
  }
}

export async function updateTotalAmountAction(
  bookingId: string, 
  baseAmount: number, 
  viaticosAmount?: number,
  discountAmount?: number,
  depositAmount?: number
) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { event: true, lineItems: true, payments: true }
    })
    if (!booking) return { success: false, error: "Reserva no encontrada" }

    const finalBase = Math.max(0, baseAmount)
    const finalViaticos = viaticosAmount !== undefined ? Math.max(0, viaticosAmount) : Number(booking.viaticosAmount || 0)
    const finalDiscount = discountAmount !== undefined ? Math.max(0, discountAmount) : Number(booking.discountAmount || 0)
    const lineItemsTotal = (booking.lineItems || []).reduce((acc: number, it: any) => acc + Number(it.lineTotal || (it.quantity * it.unitCost) || 0), 0)
    
    const hasInvoice = Boolean(booking.invoice || booking.event?.invoice)

    // Preservar estrictamente el anticipo existente a menos que se pase uno explícito
    const explicitDeposit = (depositAmount !== undefined && depositAmount !== null && !isNaN(Number(depositAmount)))
      ? Number(depositAmount)
      : (booking.depositAmount !== null && booking.depositAmount !== undefined)
      ? Number(booking.depositAmount)
      : undefined

    const financials = computeCanonicalFinancials({
      baseAmount: finalBase,
      viaticosAmount: finalViaticos,
      discountAmount: finalDiscount,
      additionalItemsTotal: lineItemsTotal,
      invoice: hasInvoice,
      depositAmount: explicitDeposit
    })

    const isPaid = booking.paymentStatus === "paid" || booking.event?.status === "completado"
    const balance = isPaid ? 0 : financials.balance

    await db.$transaction(async (tx) => {
      // 1. Actualizar BookingRequest
      await tx.bookingRequest.update({
        where: { id: bookingId },
        data: {
          baseAmount: financials.baseAmount,
          viaticosAmount: financials.viaticosAmount,
          discountAmount: financials.discountAmount,
          depositAmount: financials.deposit,
        }
      })

      // 2. Si tiene evento sincronizado, actualizarlo también
      if (booking.eventId) {
        await tx.event.update({
          where: { id: booking.eventId },
          data: {
            amount: financials.subtotal,
            deposit: financials.deposit,
            ivaAmount: financials.ivaAmount,
            totalWithTax: financials.totalWithTax,
            totalIncome: financials.totalWithTax,
            balance: balance
          }
        })

        if (booking.event?.quoteId) {
          await tx.quote.update({
            where: { id: booking.event.quoteId },
            data: { totalEstimated: financials.totalWithTax }
          }).catch(() => {})
          await tx.quoteItem.updateMany({
            where: { quoteId: booking.event.quoteId },
            data: { unitCost: financials.baseAmount }
          }).catch(() => {})
        }
      }
    })

    if (booking.eventId) {
      const { syncEventToGoogleCalendar } = await import("@/lib/google-calendar")
      syncEventToGoogleCalendar(booking.eventId).catch(e => console.error("Error syncing to Google Calendar:", e))
    }

    revalidateEventRoutes({
      bookingId,
      shortId: booking.shortId,
      eventId: booking.eventId
    })

    return { success: true }
  } catch (error) {
    console.error("Error updating total amount:", error)
    return { success: false, error: "Error al actualizar el total del evento." }
  }
}

export async function reportDepositAction(bookingId: string, paymentRef: string) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: bookingId }
    })
    if (!booking) return { success: false, error: "Reserva no encontrada" }

    await db.bookingRequest.update({
      where: { id: bookingId },
      data: {
        paymentStatus: "review",
        paymentRef: paymentRef || "Reportado por Cliente"
      }
    })

    // 1. Alerta inmediata al Administrador por WhatsApp
    try {
      const { dispatchAdminAlert } = await import("@/lib/notifications")
      const { getAppUrl } = await import("@/lib/url")
      const { formatDateMX } = await import("@/lib/utils")
      const baseUrl = getAppUrl()
      const dateStr = formatDateMX(booking.requestedDate, "d 'de' MMMM")
      
      await dispatchAdminAlert(
        `🎉 *COTIZACIÓN APROBADA — VENDETTA*\n\n` +
        `El cliente *${booking.clientName}* ha aprobado su cotización y reportó su anticipo.\n\n` +
        `📋 *Folio:* ${booking.shortId}\n` +
        `📅 *Fecha:* ${dateStr}\n` +
        `💰 *Monto Anticipo:* $${(booking.depositAmount || 0).toLocaleString("es-MX")}\n` +
        `🔢 *Referencia:* ${paymentRef || "Reportado en web"}\n` +
        `📞 *Teléfono:* ${booking.clientPhone || "No registrado"}\n\n` +
        `👉 *Revisar y Validar en:* ${baseUrl}/admin/ventas/${booking.id}`
      )
    } catch (alertErr) {
      console.error("Error sending admin alert on quote approval:", alertErr)
    }

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${bookingId}`)
    revalidatePath(`/status/${booking.shortId}`)
    
    return { success: true }
  } catch (error) {
    console.error("Error reporting deposit:", error)
    return { success: false, error: "Error al reportar el depósito." }
  }
}

export async function updateEventOperationalCostsAction(
  bookingId: string,
  customMusicianPay: number | null,
  customStaffPay: number | null,
  customMusiciansCount?: number | null
) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  try {
    const parsed = operationalCostsSchema.safeParse({
      bookingId,
      customMusicianPay,
      customStaffPay,
      customMusiciansCount,
    })

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || "Datos inválidos de nómina",
      }
    }

    const trimmedId = parsed.data.bookingId
    const cleanMusicianPay =
      parsed.data.customMusicianPay !== null ? Math.max(0, parsed.data.customMusicianPay) : null
    const cleanStaffPay =
      parsed.data.customStaffPay !== null ? Math.max(0, parsed.data.customStaffPay) : null
    const hasCustomCountParam = parsed.data.customMusiciansCount !== undefined
    const cleanMusiciansCount =
      parsed.data.customMusiciansCount !== null && parsed.data.customMusiciansCount !== undefined
        ? Math.max(1, Math.min(30, Math.round(parsed.data.customMusiciansCount)))
        : null

    // 1. Buscar BookingRequest
    const booking = await db.bookingRequest.findFirst({
      where: {
        OR: [
          { id: trimmedId },
          { shortId: trimmedId.toUpperCase() }
        ]
      },
      include: { event: true }
    })

    if (booking) {
      await db.$transaction(async (tx) => {
        await tx.bookingRequest.update({
          where: { id: booking.id },
          data: {
            customMusicianPay: cleanMusicianPay,
            customStaffPay: cleanStaffPay,
            ...(hasCustomCountParam ? { customMusiciansCount: cleanMusiciansCount } : {}),
          }
        })

        const eventMatches: Array<{ id?: string; bookingRequestId?: string }> = [
          { bookingRequestId: booking.id },
        ]
        if (booking.eventId) {
          eventMatches.push({ id: booking.eventId })
        }

        await tx.event.updateMany({
          where: { OR: eventMatches },
          data: {
            customMusicianPay: cleanMusicianPay,
            customStaffPay: cleanStaffPay,
            ...(hasCustomCountParam ? { customMusiciansCount: cleanMusiciansCount } : {}),
          }
        })
      })

      revalidatePath("/admin/ventas")
      revalidatePath(`/admin/ventas/${booking.id}`)
      if (booking.shortId) revalidatePath(`/admin/ventas/${booking.shortId}`)
      revalidatePath("/admin/eventos")
      revalidatePath("/admin/eventualidades")
      revalidatePath("/admin")

      return { success: true }
    }

    // 2. Soporte para cotizaciones legacy (Quote)
    const quote = await db.quote.findFirst({
      where: { id: trimmedId },
      include: { event: true }
    })

    if (quote && quote.event) {
      await db.event.updateMany({
        where: { id: quote.event.id },
        data: {
          customMusicianPay: cleanMusicianPay,
          customStaffPay: cleanStaffPay,
          ...(hasCustomCountParam ? { customMusiciansCount: cleanMusiciansCount } : {}),
        }
      })

      revalidatePath("/admin/ventas")
      revalidatePath(`/admin/ventas/${quote.id}`)
      revalidatePath("/admin/eventos")
      revalidatePath("/admin")

      return { success: true }
    }

    return { success: false, error: "Reserva o evento no encontrado" }
  } catch (error: any) {
    console.error("Error updating operational costs:", error)
    return { success: false, error: error?.message || "Error al actualizar los costos operativos." }
  }
}

/**
 * Descarte comercial rápido de un lead o cotización:
 * Actualiza el status a 'cancelado', registra el motivo y la fecha de cierre.
 */
export async function discardLeadAction({ 
  bookingId, 
  reason 
}: { 
  bookingId: string
  reason: string 
}) {
  try {
    const trimmedId = bookingId?.trim()
    const trimmedReason = reason?.trim() || "Descarte comercial manual"
    if (!trimmedId) return { success: false, error: "ID de lead no proporcionado." }

    const booking = await db.bookingRequest.findFirst({
      where: {
        OR: [
          { id: trimmedId },
          { shortId: trimmedId.toUpperCase() }
        ]
      }
    })

    if (!booking) {
      // Soporte para cotizaciones legacy (Quote)
      const quote = await db.quote.findFirst({
        where: { id: trimmedId }
      })

      if (quote) {
        await db.quote.update({
          where: { id: quote.id },
          data: { status: "cancelado" }
        })
        revalidatePath("/admin/ventas")
        revalidatePath("/admin")
        return { success: true }
      }

      return { success: false, error: "Lead o solicitud no encontrada." }
    }

    const now = new Date()

    // 1. Actualizar BookingRequest
    await db.bookingRequest.update({
      where: { id: booking.id },
      data: {
        status: "cancelado",
        cancellationReason: trimmedReason,
        closedAt: now
      }
    })

    // 2. Si tiene ContactInquiry asociado, sincronizar a cancelado
    if (booking.sourceInquiryId) {
      await db.contactInquiry.update({
        where: { id: booking.sourceInquiryId },
        data: {
          status: "cancelado"
        }
      }).catch(e => console.warn("Could not cancel linked inquiry:", e))
    }

    // 3. Si tiene Event asociado, cancelar
    if (booking.eventId) {
      await db.event.updateMany({
        where: { id: booking.eventId },
        data: {
          status: "cancelado"
        }
      }).catch(e => console.warn("Could not cancel linked event:", e))
    }

    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${booking.id}`)
    revalidatePath("/admin/eventos")
    revalidatePath("/admin")
    return { success: true }
  } catch (error: any) {
    console.error("Error in discardLeadAction:", error)
    return { success: false, error: error?.message || "Error al descartar el prospecto." }
  }
}

export interface ApproveProposalLineItemInput {
  description: string
  quantity: number
  unitCost: number
  lineTotal: number
}

export interface ApproveProposalInput {
  bookingId: string
  baseAmount: number
  viaticosAmount?: number
  discountAmount?: number
  depositAmount?: number
  invoice?: boolean
  packageName?: string
  isOutsideZone?: boolean
  lineItems?: ApproveProposalLineItemInput[]
  mapsLink?: string
  customMusicianPay?: number | null
  saveOnly?: boolean
}

export async function updateBookingLocationAction(params: {
  bookingId: string
  city?: string
  state?: string
  address?: string
  mapsLink?: string
}) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: params.bookingId }
    })
    if (!booking) return { success: false, error: "Solicitud no encontrada" }

    await db.$transaction(async (tx) => {
      await tx.bookingRequest.update({
        where: { id: params.bookingId },
        data: {
          ...(params.city !== undefined ? { city: params.city.trim(), municipio: params.city.trim() } : {}),
          ...(params.state !== undefined ? { state: params.state.trim() } : {}),
          ...(params.address !== undefined ? { address: params.address.trim() } : {}),
          ...(params.mapsLink !== undefined ? { mapsLink: params.mapsLink.trim() || null } : {}),
        }
      })

      if (booking.eventId) {
        await tx.event.update({
          where: { id: booking.eventId },
          data: {
            ...(params.mapsLink !== undefined ? { mapsLink: params.mapsLink.trim() || null } : {}),
          }
        })
      }
    })

    const { revalidatePath } = await import("next/cache")
    revalidatePath(`/admin/ventas/${params.bookingId}`)
    revalidatePath("/admin/ventas")
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error al actualizar ubicación"
    return { success: false, error: msg }
  }
}

export async function updateBookingIdentityAction(params: {
  bookingId: string
  clientName: string
  clientPhone: string
  clientEmail?: string | null
  requestedDate?: string | Date
  startTime?: string
  endTime?: string
  arrivalTime?: string | null
  setupTime?: string | null
  dressCode?: string | null
  musicianNotes?: string | null
  address?: string
  city?: string
  state?: string
  mapsLink?: string | null
  guestCount?: number
  venueType?: string
  locationChanged?: boolean
  clientProvidesAudio?: boolean
  recalculateConfirmedPricing?: boolean
}) {
  try {
    const booking = await db.bookingRequest.findUnique({
      where: { id: params.bookingId },
      include: {
        lineItems: true,
        event: { include: { location: true } },
      },
    })
    if (!booking) return { success: false, error: "Solicitud no encontrada" }

    const normText = (v?: string | null) => (v || "").trim().toLowerCase()

    const incomingAddress = params.address !== undefined ? params.address.trim() : (booking.address || "")
    const incomingCity = params.city !== undefined ? params.city.trim() : (booking.city || "")
    const incomingState = params.state !== undefined ? params.state.trim() : (booking.state || "")
    let resolvedMapsLink = params.mapsLink !== undefined ? (params.mapsLink?.trim() || null) : booking.mapsLink

    const addressChanged =
      params.address !== undefined &&
      normText(incomingAddress) !== normText(booking.address) &&
      normText(incomingAddress) !== normText(booking.event?.location?.address) &&
      normText(incomingAddress) !== normText(booking.event?.location?.name)
    const cityChanged =
      params.city !== undefined &&
      normText(incomingCity) !== normText(booking.city) &&
      normText(incomingCity) !== normText(booking.event?.location?.city)
    const stateChanged =
      params.state !== undefined &&
      normText(incomingState) !== normText(booking.state) &&
      normText(incomingState) !== normText(booking.event?.location?.state)
    const mapsChanged =
      params.mapsLink !== undefined &&
      normText(resolvedMapsLink) !== normText(booking.mapsLink) &&
      normText(resolvedMapsLink) !== normText(booking.event?.mapsLink) &&
      normText(resolvedMapsLink) !== normText(booking.event?.location?.mapsLink)

    const locationChanged = Boolean(
      params.locationChanged || addressChanged || cityChanged || stateChanged || mapsChanged
    )

    let gpsOutsideZone: boolean | undefined = undefined
    if (resolvedMapsLink && /^https?:\/\//i.test(resolvedMapsLink)) {
      try {
        const { evaluateMapsCoordinatesZone } = await import("@/lib/viaticos/googleMaps")
        const gpsCheck = await evaluateMapsCoordinatesZone(resolvedMapsLink, 25.0)
        if (gpsCheck.resolvedUrl) {
          resolvedMapsLink = gpsCheck.resolvedUrl
        }
        if (gpsCheck.hasCoordinates && gpsCheck.isOutsideZone !== null) {
          gpsOutsideZone = gpsCheck.isOutsideZone
        }
      } catch (geoErr) {
        console.warn("[updateBookingIdentityAction] GPS lookup fallback:", geoErr)
      }
    }

    let nextViaticos: number | undefined = undefined
    let nextIsOutsideZone: boolean =
      gpsOutsideZone !== undefined ? gpsOutsideZone : Boolean(booking.isOutsideZone)
    let nextDistanceKm: number | undefined = undefined
    let nextDurationSec: number | undefined = undefined
    let nextTollCost: number | undefined = undefined
    let nextFuelCost: number | undefined = undefined
    let nextRequiresManualQuote: boolean | undefined = undefined
    let viaticosUpdated = false

    if (locationChanged) {
      const destParts = [
        incomingAddress && !["por definir", "dirección no especificada"].includes(normText(incomingAddress))
          ? incomingAddress
          : "",
        incomingCity,
        incomingState,
      ].filter(Boolean)
      const destination =
        resolvedMapsLink && /^https?:\/\//i.test(resolvedMapsLink)
          ? resolvedMapsLink
          : destParts.join(", ")

      if (destination) {
        try {
          const { calculateViaticos, resolveZoneClassification } = await import("@/lib/viaticos/googleMaps")
          const viaticosResult = await calculateViaticos(destination, "escape_2014")
          nextViaticos = viaticosResult.viaticosAmount
          const zoneEval = resolveZoneClassification({
            city: incomingCity,
            state: incomingState,
            distanceKm: !viaticosResult.routeNotResolved ? viaticosResult.distanceKm : null,
            viaticosAmount: viaticosResult.viaticosAmount,
            requiresManualQuote: viaticosResult.requiresManualQuote,
            explicitIsOutsideZone: gpsOutsideZone !== undefined ? gpsOutsideZone : booking.isOutsideZone,
          })
          nextIsOutsideZone =
            gpsOutsideZone !== undefined
              ? gpsOutsideZone
              : Boolean(zoneEval.status === "foraneo")
          nextDistanceKm = viaticosResult.distanceKm
          nextDurationSec = viaticosResult.durationSec
          nextTollCost = viaticosResult.tollCost
          nextFuelCost = viaticosResult.fuelCost
          nextRequiresManualQuote = Boolean(viaticosResult.requiresManualQuote)
          viaticosUpdated = nextViaticos !== (booking.viaticosAmount || 0)
        } catch (vErr) {
          console.warn("[updateBookingIdentityAction] calculateViaticos fallback:", vErr)
          if (gpsOutsideZone === undefined && incomingCity) {
            const { resolveZoneClassification } = await import("@/lib/viaticos/googleMaps")
            nextIsOutsideZone =
              resolveZoneClassification({
                city: incomingCity,
                state: incomingState,
                viaticosAmount: nextViaticos,
                explicitIsOutsideZone: booking.isOutsideZone,
              }).status === "foraneo"
          }
        }
      }
    }

    const {
      calculateEventHours,
      calculateShowPackageBasePrice,
      computeEventFinancials,
      detectCanonicalPackageKind,
      evaluateConfirmedBookingPricingGuard,
      getCanonicalCatalogName,
      recalculateBasePriceForScheduleOrZoneChange,
    } = await import("@/lib/pricing")

    const effectiveOldStart = booking.event?.performanceStart || booking.startTime || "21:00"
    const effectiveOldEnd = booking.event?.performanceEnd || booking.endTime || "23:00"
    const scheduleHoursBefore =
      effectiveOldStart && effectiveOldEnd
        ? calculateEventHours(effectiveOldStart, effectiveOldEnd)
        : booking.bandHours || 2
    const storedHours = Number(booking.bandHours || 0) > 0 ? Number(booking.bandHours) : scheduleHoursBefore

    const effectiveNewStart = params.startTime !== undefined ? params.startTime : effectiveOldStart
    const effectiveNewEnd = params.endTime !== undefined ? params.endTime : effectiveOldEnd
    const newHours =
      effectiveNewStart && effectiveNewEnd
        ? calculateEventHours(effectiveNewStart, effectiveNewEnd)
        : scheduleHoursBefore

    const oldIsForaneo = Boolean(booking.isOutsideZone)
    const currentBaseNum = Number(booking.baseAmount || 0)
    const currentLocalBase = oldIsForaneo ? Math.round(currentBaseNum / 1.2) : currentBaseNum
    const detectedKind = detectCanonicalPackageKind(booking.packageName, currentLocalBase)

    // Detectar tarifa rezagada de 2h si el horario ya tenía >= 3h guardado antes de este fix o si bandHours quedó desfasado
    let effectiveOldHours = scheduleHoursBefore
    if (newHours === scheduleHoursBefore) {
      if (storedHours !== newHours) {
        effectiveOldHours = storedHours
      } else if (newHours > 2 && detectedKind !== "custom") {
        const twoHourBase = calculateShowPackageBasePrice(getCanonicalCatalogName(detectedKind), 2)
        if (Math.abs(currentLocalBase - twoHourBase) <= 5) {
          effectiveOldHours = 2
        }
      }
    }

    const scheduleOrZoneChanged = newHours !== effectiveOldHours || nextIsOutsideZone !== oldIsForaneo

    let candidateBaseAmount: number | undefined = undefined
    let candidateTariffUpdated = false

    if (scheduleOrZoneChanged && currentBaseNum > 0) {
      const recalc = recalculateBasePriceForScheduleOrZoneChange({
        packageName: booking.packageName,
        currentShowBasePrice: currentBaseNum,
        oldHours: effectiveOldHours,
        newHours,
        oldIsForaneo,
        newIsForaneo: nextIsOutsideZone,
      })
      candidateBaseAmount = recalc.newShowBasePrice
      candidateTariffUpdated = recalc.tariffChanged || nextIsOutsideZone !== oldIsForaneo
    }

    const statusLower = normText(booking.status)
    const isConfirmedStatus = ["agendado", "confirmado", "confirmed", "completado", "completed"].includes(statusLower)
    const isConfirmedOrSigned = isConfirmedStatus || Boolean(booking.signedAt || booking.clientSignature)

    const applyIvaFlag = Boolean(booking.invoice || booking.event?.invoice)
    const prevFinancials = computeEventFinancials({
      baseShowPrice: Number(booking.baseAmount || 0),
      isForaneo: oldIsForaneo,
      viaticosAmount: Number(booking.viaticosAmount || 0),
      discountAmount: Number(booking.discountAmount || 0),
      lineItems: booking.lineItems || [],
      applyIva: applyIvaFlag,
    })

    const proposedBaseVal = candidateBaseAmount !== undefined ? candidateBaseAmount : Number(booking.baseAmount || 0)
    const proposedViaticosVal = nextViaticos !== undefined ? nextViaticos : Number(booking.viaticosAmount || 0)
    const proposedForaneo = candidateBaseAmount !== undefined ? nextIsOutsideZone : oldIsForaneo
    const proposedFinancials = computeEventFinancials({
      baseShowPrice: proposedBaseVal,
      isForaneo: proposedForaneo,
      viaticosAmount: proposedViaticosVal,
      discountAmount: Number(booking.discountAmount || 0),
      lineItems: booking.lineItems || [],
      applyIva: applyIvaFlag,
    })

    const guard = evaluateConfirmedBookingPricingGuard({
      isConfirmedStatus,
      recalculateConfirmedPricing: params.recalculateConfirmedPricing,
      current: {
        showBase: prevFinancials.showFinalPrice,
        viaticos: prevFinancials.viaticosAmount,
        clientTotal: prevFinancials.clientTotal,
        isOutsideZone: oldIsForaneo,
        hours: effectiveOldHours,
      },
      proposed: {
        showBase: proposedFinancials.showFinalPrice,
        viaticos: proposedFinancials.viaticosAmount,
        clientTotal: proposedFinancials.clientTotal,
        isOutsideZone: nextIsOutsideZone,
        hours: newHours,
      },
    })

    if (guard.action === "require_confirmation") {
      return {
        success: false,
        requiresPricingConfirmation: true,
        currentFinancials: guard.currentFinancials,
        proposedFinancials: guard.proposedFinancials,
      }
    }

    let nextBaseAmount: number | undefined = guard.applyRecalculation ? candidateBaseAmount : undefined
    let tariffUpdated = guard.applyRecalculation ? candidateTariffUpdated : false
    let effectiveViaticosToSave: number | undefined = guard.applyRecalculation ? nextViaticos : undefined
    let effectiveIsOutsideZone = guard.applyRecalculation ? nextIsOutsideZone : oldIsForaneo
    if (!guard.applyRecalculation) {
      viaticosUpdated = false
    }

    // Preservar anticipo si el evento ya está confirmado o tenía monto manual/cero; escalar 50% solo si estaba en auto-50% pendiente
    let depositOverride: number | undefined = booking.depositAmount
    if (tariffUpdated || viaticosUpdated) {
      const wasAuto50 =
        !isConfirmedOrSigned &&
        Number(booking.depositAmount || 0) > 0 &&
        Math.abs(Number(booking.depositAmount || 0) - prevFinancials.requiredDeposit) <= 2

      if (wasAuto50) {
        depositOverride = undefined
      }
    }

    const syncRes = await syncBookingLifecycle(booking.id, {
      clientName: params.clientName,
      clientPhone: params.clientPhone,
      clientEmail: params.clientEmail,
      requestedDate: params.requestedDate,
      startTime: params.startTime,
      endTime: params.endTime,
      bandHours: newHours,
      arrivalTime: params.arrivalTime,
      setupTime: params.setupTime,
      dressCode: params.dressCode,
      musicianNotes: params.musicianNotes,
      venueName: params.address,
      venueAddress: params.address,
      venueCity: params.city,
      venueState: params.state,
      mapsLink: resolvedMapsLink,
      guestCount: params.guestCount,
      venueType: params.venueType,
      ceremonyType: params.venueType,
      isOutsideZone: effectiveIsOutsideZone,
      ...(params.clientProvidesAudio !== undefined ? { clientProvidesAudio: params.clientProvidesAudio } : {}),
      ...(nextBaseAmount !== undefined ? { baseShowPrice: nextBaseAmount } : {}),
      ...(effectiveViaticosToSave !== undefined ? { viaticosAmount: effectiveViaticosToSave } : {}),
      ...(nextDistanceKm !== undefined ? { distanceKm: nextDistanceKm } : {}),
      ...(nextDurationSec !== undefined ? { durationSec: nextDurationSec } : {}),
      ...(nextTollCost !== undefined ? { tollCost: nextTollCost } : {}),
      ...(nextFuelCost !== undefined ? { fuelCost: nextFuelCost } : {}),
      ...(nextRequiresManualQuote !== undefined ? { requiresManualQuote: nextRequiresManualQuote } : {}),
      depositOverride,
    })

    return {
      success: true,
      tariffUpdated,
      viaticosUpdated,
      preservedConfirmedAgreement: isConfirmedStatus && !guard.applyRecalculation,
      newHours,
      newBaseAmount: syncRes.financials.showFinalPrice,
      newViaticosAmount: syncRes.financials.viaticosAmount,
      isOutsideZone: syncRes.financials.isForaneo,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error al actualizar identidad y logística"
    return { success: false, error: msg }
  }
}

export async function toggleBookingClientAudioAction(bookingId: string, clientProvidesAudio: boolean) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  try {
    await syncBookingLifecycle(bookingId, {
      clientProvidesAudio: Boolean(clientProvidesAudio),
    })
    revalidatePath("/admin/ventas")
    revalidatePath(`/admin/ventas/${bookingId}`)
    revalidatePath("/admin/eventos")
    return { success: true, clientProvidesAudio: Boolean(clientProvidesAudio) }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "No se pudo actualizar la modalidad de audio."
    return { success: false, error: msg }
  }
}

export async function approveAndSendProposalAction(params: ApproveProposalInput) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  try {
    const trimmedId = params.bookingId?.trim()
    if (!trimmedId) return { success: false, error: "ID de solicitud no proporcionado." }

    const base = Number(params.baseAmount) || 0
    const viaticos = Number(params.viaticosAmount) || 0
    const discount = Number(params.discountAmount) || 0

    if (base <= 0) {
      return {
        success: false,
        error: "Debes definir un precio base mayor a 0 para aprobar y enviar la propuesta oficial."
      }
    }

    const booking = await db.bookingRequest.findFirst({
      where: {
        OR: [
          { id: trimmedId },
          { shortId: trimmedId.toUpperCase() }
        ]
      },
      include: {
        client: true,
        lineItems: true,
        event: {
          include: { location: true }
        },
      }
    })

    if (!booking) {
      return { success: false, error: "Solicitud de cotización no encontrada." }
    }

    const hasExplicitDeposit = params.depositAmount !== undefined && params.depositAmount !== null && !isNaN(Number(params.depositAmount))
    const hasInvoice = params.invoice !== undefined ? params.invoice : Boolean(booking.invoice)

    const syncRes = await syncBookingLifecycle(booking.id, {
      baseShowPrice: base,
      viaticosAmount: viaticos,
      discountAmount: discount,
      applyIva: hasInvoice,
      depositOverride: hasExplicitDeposit ? Math.max(0, Number(params.depositAmount)) : undefined,
      packageName: params.packageName?.trim() || booking.packageName || "Show Vendetta",
      isOutsideZone: params.isOutsideZone ?? booking.isOutsideZone,
      lineItems: params.lineItems !== undefined
        ? params.lineItems.map((item, idx) => ({
            description: item.description,
            quantity: item.quantity || 1,
            unitCost: item.unitCost,
            lineTotal: item.lineTotal,
            order: idx,
          }))
        : undefined,
      mapsLink: params.mapsLink !== undefined ? (params.mapsLink.trim() || null) : undefined,
      customMusicianPay: params.customMusicianPay !== undefined ? params.customMusicianPay : undefined,
      status: params.saveOnly ? undefined : "propuesta_enviada",
      sourceInquiryStatus: params.saveOnly ? undefined : "propuesta_enviada",
    })

    if (params.saveOnly) {
      return {
        success: true,
        message: "✅ Guardado y sincronizado en BD"
      }
    }

    // 4.5. Registrar ventana comercial dinámica según cercanía a la fecha del evento
    const sentNow = new Date()
    const dynamicSla = computeQuoteSLA(booking.requestedDate, sentNow)
    await db.bookingRequest.update({
      where: { id: booking.id },
      data: {
        quoteSentAt: booking.quoteSentAt ?? sentNow,
        expiresAt:
          booking.expiresAt && new Date(booking.expiresAt).getTime() > sentNow.getTime()
            ? booking.expiresAt
            : dynamicSla.expiresAt,
        closedAt: null,
        cancellationReason: null,
      },
    })

    // 5. Despachar WhatsApp oficial validando resultado real de Evolution API
    const { toWhatsAppNumber } = await import("@/lib/phone")
    const rawPhone = (booking.clientPhone || booking.client?.whatsapp || "").trim()
    const normalizedPhone = toWhatsAppNumber(rawPhone)
    revalidateEventRoutes({
      bookingId: booking.id,
      shortId: booking.shortId,
      eventId: syncRes.eventId,
    })

    if (!normalizedPhone) {
      return {
        success: true,
        waSent: false,
        warning:
          "Propuesta aprobada, pero el cliente no tiene un teléfono de WhatsApp válido de 10 dígitos para enviar la notificación automática.",
      }
    }

    const fechaFormateada = booking.requestedDate ? formatDateMX(booking.requestedDate, "dd 'de' MMMM 'de' yyyy") : "tu fecha elegida"
    const proposalLink = `https://vendetta.mx/propuesta/${booking.shortId}`

    const locationStr = formatCleanWhatsappLocation({
      venueName: booking.event?.location?.name,
      address: booking.address,
      city: booking.city,
      municipio: booking.municipio,
      state: booking.state,
      fallback: "tu locación",
    })
    const durationHours = booking.bandHours || 2
    const guestCount = booking.guestCount || 100

    const { parseTemplate, TEMPLATE_CLIENT_QUOTE } = await import("@/lib/notifications/templates")
    const clientMsg = parseTemplate(TEMPLATE_CLIENT_QUOTE, {
      fullName: booking.clientName.trim(),
      location: locationStr,
      eventDate: fechaFormateada,
      durationHours,
      guestCount,
      proposalLink
    })

    const { sendWhatsApp } = await import("@/lib/notifications/whatsapp")
    const { messageId, error: waError } = await sendWhatsApp(
      normalizedPhone,
      clientMsg,
      `Propuesta Aprobada [${booking.shortId}] - ${booking.clientName}`
    )

    await db.notification.create({
      data: {
        bookingRequestId: booking.id,
        type: "client_quote",
        channel: "whatsapp",
        recipient: normalizedPhone,
        status: messageId ? "sent" : "failed",
        message: clientMsg,
        template: "client_quote",
        messageId: messageId || undefined,
        errorDetails: waError || null,
        category: "quote_approved"
      }
    }).catch(e => console.warn("Could not log notification:", e))

    revalidatePath("/admin/notificaciones")

    if (!messageId) {
      return {
        success: true,
        waSent: false,
        warning: `Propuesta aprobada, pero NO se pudo enviar por WhatsApp: ${waError || "Evolution API no respondió. Verifica la conexión en Configuración."}`,
      }
    }

    return {
      success: true,
      waSent: true,
      message: `Propuesta aprobada y enviada por WhatsApp (/propuesta/${booking.shortId}) a ${booking.clientName}.`
    }
  } catch (error: any) {
    console.error("Error in approveAndSendProposalAction:", error)
    return { success: false, error: error?.message || "Error al aprobar y enviar la propuesta." }
  }
}

/**
 * Extiende la vigencia de la propuesta por +48 horas adicionales
 * y reinicia la ventana de cierre automático.
 */
export async function extendBookingProposalAction(bookingId: string) {
  try {
    const { auth } = await import("@/lib/auth")
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado." }
    }
    const trimmedId = bookingId?.trim()
    if (!trimmedId) return { success: false, error: "ID de solicitud no proporcionado." }

    const booking = await db.bookingRequest.findFirst({
      where: { OR: [{ id: trimmedId }, { shortId: trimmedId.toUpperCase() }] },
    })
    if (!booking) return { success: false, error: "Solicitud no encontrada." }

    const now = new Date()
    const currentExpiry = booking.expiresAt ? new Date(booking.expiresAt) : now
    const anchor = currentExpiry.getTime() > now.getTime() ? currentExpiry : now
    const nextExpiresAt = new Date(anchor.getTime() + 48 * 60 * 60 * 1000)

    const wasArchived = ["expirado", "expired", "no_cerrado", "cancelado", "no_interesado"].includes(
      (booking.status || "").toLowerCase().trim()
    )

    await db.bookingRequest.update({
      where: { id: booking.id },
      data: {
        expiresAt: nextExpiresAt,
        quoteSentAt: booking.quoteSentAt ?? now,
        followUpCount: 1,
        lastFollowUpAt: now,
        ...(wasArchived
          ? {
              status: "propuesta_enviada",
              closedAt: null,
              cancellationReason: null,
            }
          : {}),
      },
    })

    revalidateEventRoutes({
      bookingId: booking.id,
      shortId: booking.shortId,
      eventId: booking.eventId,
    })

    return {
      success: true,
      expiresAt: nextExpiresAt.toISOString(),
      message: "Prórroga de +48h aplicada correctamente.",
    }
  } catch (error: any) {
    console.error("Error in extendBookingProposalAction:", error)
    return { success: false, error: error?.message || "No se pudo otorgar la prórroga." }
  }
}

/**
 * Marca el folio como 'no_cerrado' y lo envía inmediatamente a la pestaña Archivo.
 */
export async function markBookingNotClosedAction(bookingId: string, reason?: string) {
  try {
    const { auth } = await import("@/lib/auth")
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado." }
    }
    const trimmedId = bookingId?.trim()
    if (!trimmedId) return { success: false, error: "ID de solicitud no proporcionado." }

    const booking = await db.bookingRequest.findFirst({
      where: { OR: [{ id: trimmedId }, { shortId: trimmedId.toUpperCase() }] },
    })
    if (!booking) return { success: false, error: "Solicitud no encontrada." }

    const now = new Date()
    await db.bookingRequest.update({
      where: { id: booking.id },
      data: {
        status: "no_cerrado",
        closedAt: now,
        cancellationReason: reason?.trim() || "Marcado como No Cerrado desde Mesa de Control",
      },
    })

    if (booking.sourceInquiryId) {
      await db.contactInquiry
        .updateMany({
          where: { id: booking.sourceInquiryId },
          data: { status: "no_cerrado" },
        })
        .catch(() => {})
    }

    revalidateEventRoutes({
      bookingId: booking.id,
      shortId: booking.shortId,
      eventId: booking.eventId,
    })

    return {
      success: true,
      message: "Folio movido a Archivo (No Cerrado).",
    }
  } catch (error: any) {
    console.error("Error in markBookingNotClosedAction:", error)
    return { success: false, error: error?.message || "No se pudo marcar como No Cerrado." }
  }
}


