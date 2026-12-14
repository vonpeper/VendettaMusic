export const dynamic = "force-dynamic"
import { db } from "@/lib/db"
import { BandEventsClient } from "@/components/admin/BandEventsClient"
import { PastShowButton } from "@/components/admin/PastShowModal"
import { Button } from "@/components/ui/button"
import { autoCompleteConcludedEvents } from "@/lib/events-automation"
import {
  getMexicoCalendarParts,
  getMexicoTodayBounds,
  isConfirmedOrScheduledEventStatus,
  resolveEventFinancialSummary,
} from "@/lib/financial-helpers"
import { Download } from "lucide-react"

export default async function EventualidadesPage() {
  // Reconciliar eventos pasados de forma transparente
  await autoCompleteConcludedEvents()

  // Fetch de eventos maestros + solicitudes con anticipo pagado que aún no tengan Event vinculado
  const [newEvents, paidUnlinkedBookings, legacyEvents, musicianProfiles] = await Promise.all([
    db.event.findMany({
      orderBy: { date: "desc" },
      include: { 
        location: true, 
        client: { include: { user: true } },
        payments: true,
        bookingRequest: {
          include: {
            lineItems: true,
            payments: true,
          }
        }
      }
    }),
    db.bookingRequest.findMany({
      where: {
        eventId: null,
        status: { notIn: ["cancelado", "cancelled", "discarded", "EXPIRED", "expirado"] },
        OR: [
          { paymentStatus: "paid", depositAmount: { gt: 0 } },
          { payments: { some: { status: { in: ["completed", "paid"] } } } }
        ]
      },
      orderBy: { requestedDate: "desc" },
      include: {
        client: { include: { user: true } },
        lineItems: true,
        payments: true,
      }
    }),
    db.bandEvent.findMany({
      orderBy: [{ eventYear: "desc" }, { eventDate: "desc" }]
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

  const allMusiciansMapped = musicianProfiles.map(m => ({
    id: m.id,
    name: m.user?.name ?? "Sin nombre",
    instrument: m.instrument || "Músico",
    isTitular: m.isTitular,
  }))

  const mappedNew = newEvents.map(e => {
    const fin = resolveEventFinancialSummary(e)
    const cal = getMexicoCalendarParts(e.date)

    return {
      id: e.id,
      bookingId: e.bookingRequest?.id || null,
      shortId: e.bookingRequest?.shortId || null,
      eventDate: e.date,
      eventMonth: cal.monthName,
      eventYear: cal.year,
      clientName: (e.customName || e.bookingRequest?.clientName || e.client?.user?.name || "Sin Nombre").trim(),
      baseIncome: fin.baseIncome,
      viaticos: fin.viaticos,
      ivaAmount: fin.ivaAmount,
      totalIncome: fin.totalIncome,
      deposit: fin.deposit,
      balance: fin.balance,
      eventType: e.ceremonyType || "show",
      status: e.status,
      location: e.location?.name || e.bookingRequest?.address || e.mapsLink || null,
      paymentMethod: e.paymentMethod || e.depositMethod || e.bookingRequest?.paymentMethod || null,
      paymentRef: e.paymentRef || e.bookingRequest?.paymentRef || null,
      invoice: fin.invoice,
      notes: e.musicianNotes || e.bookingRequest?.adminNote || null,
      source: e.source || "manual",
      isNewModel: true
    }
  })

  // Solicitudes con anticipo cobrado cuyo estatus aún no generó Event en agenda
  const mappedPaidBookings = paidUnlinkedBookings.map(b => {
    const fin = resolveEventFinancialSummary({
      amount: b.baseAmount,
      invoice: b.invoice,
      status: b.status,
      payments: b.payments,
      bookingRequest: b,
    })
    const cal = getMexicoCalendarParts(b.requestedDate)

    return {
      id: `booking-${b.id}`,
      bookingId: b.id,
      shortId: b.shortId || null,
      eventDate: b.requestedDate,
      eventMonth: cal.monthName,
      eventYear: cal.year,
      clientName: (b.customName || b.clientName || b.client?.user?.name || "Sin Nombre").trim(),
      baseIncome: fin.baseIncome,
      viaticos: fin.viaticos,
      ivaAmount: fin.ivaAmount,
      totalIncome: fin.totalIncome,
      deposit: fin.deposit,
      balance: fin.balance,
      eventType: b.ceremonyType || b.venueType || "show",
      status: "agendado",
      location: b.address || b.city || null,
      paymentMethod: b.paymentMethod || null,
      paymentRef: b.paymentRef || null,
      invoice: fin.invoice,
      notes: b.adminNote || null,
      source: b.source || "manual",
      isNewModel: false,
      isUnlinkedBooking: true,
    }
  })

  const mappedLegacy = legacyEvents.map(e => ({
    id: e.id,
    bookingId: null,
    shortId: null,
    eventDate: e.eventDate,
    eventMonth: e.eventMonth.trim(),
    eventYear: e.eventYear,
    clientName: e.clientName.trim(),
    baseIncome: e.baseIncome,
    viaticos: 0,
    ivaAmount: e.ivaAmount,
    totalIncome: e.totalIncome,
    deposit: 0,
    balance: 0,
    eventType: e.eventType,
    status: e.status,
    location: e.location,
    paymentMethod: e.paymentMethod,
    paymentRef: e.paymentRef,
    invoice: e.invoice,
    notes: e.notes,
    source: e.source || "excel_import",
    isNewModel: false
  }))

  const allEventsRaw = [...mappedNew, ...mappedPaidBookings, ...mappedLegacy].sort((a,b) => {
    return new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime()
  })

  // 🛡️ SERIALIZACIÓN SEGURA: Convertir a POJOs puros para evitar errores de hidratación/Turbopack con objetos Date
  const allEvents = JSON.parse(JSON.stringify(allEventsRaw))

  // Calcular anticipos bancarios reales en hora de México (eventos próximos aún no concluidos)
  const { startOfTodayMX } = getMexicoTodayBounds()
  const upcomingAnticiposCandidates = [...mappedNew, ...mappedPaidBookings].filter(e => {
    if (!isConfirmedOrScheduledEventStatus(e.status)) return false
    if (e.deposit <= 0) return false
    return new Date(e.eventDate) >= startOfTodayMX
  })
  const currentAnticipos = upcomingAnticiposCandidates.reduce((acc, e) => acc + e.deposit, 0)

  const anticiposList = upcomingAnticiposCandidates
    .map(e => ({
      id: e.id,
      bookingId: e.bookingId,
      clientName: e.clientName || "Sin nombre",
      date: e.eventDate,
      amount: e.deposit
    }))

  return (
    <div className="p-8 bg-background min-h-full">
      <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center mb-10">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground tracking-tight">
            Eventualidades e Ingresos
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Control unificado de shows, eventualidades e ingresos de Vendetta.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PastShowButton musicians={allMusiciansMapped} />
          <Button
            variant="outline"
            asChild
            className="border-border/40 hover:bg-muted gap-2 h-11 px-6 rounded-xl font-bold transition-all shadow-sm"
          >
            <a href="/api/admin/export?type=events" download>
              <Download className="w-5 h-5" /> Exportar a Excel
            </a>
          </Button>
        </div>
      </div>

      <BandEventsClient 
        events={allEvents as any} 
        currentAnticipos={currentAnticipos} 
        anticiposList={anticiposList} 
      />
    </div>
  )
}
