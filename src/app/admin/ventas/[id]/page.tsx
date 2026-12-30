export const dynamic = "force-dynamic"

import { db } from "@/lib/db"
import { notFound } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { BookingActions } from "@/components/admin/BookingActions"
import { AdminManagementTools } from "@/components/admin/AdminManagementTools"
import { BookingStatusSwitcher } from "@/components/admin/BookingStatusSwitcher"
import { ContractStatusSwitcher } from "@/components/admin/ContractStatusSwitcher"
import { BookingIdentityLogisticsCard } from "@/components/admin/BookingIdentityLogisticsCard"
import { CommercialClosingCard } from "@/components/admin/CommercialClosingCard"
import { CancelBookingButton } from "@/components/admin/CancelBookingButton"
import { MusicianStatusList } from "@/components/admin/MusicianStatusList"
import {
  ChevronRight,
  Users,
  FileText,
  FilePlus2,
  TrendingDown,
  LayoutList
} from "lucide-react"
import Link from "next/link"
import { formatDateMX } from "@/lib/utils"
import { calculateEventHours, calculateShowPackageBasePrice } from "@/lib/pricing"
import { countActiveBandMusicians } from "@/lib/musicians"
import { isGenericLocationText, resolveVenueLocationFields } from "@/lib/locations-shared"
import { deriveOperationalScheduleTimes, sanitizeMusicianNotes } from "@/lib/notifications/musician-gig-payload"
import { calculateViaticos, getViaticosParamsFromDb } from "@/lib/viaticos/googleMaps"

export default async function DetalleSolicitudPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const rawId = id?.trim() || ""

  let booking = await db.bookingRequest.findFirst({
    where: {
      OR: [
        { id: rawId },
        { shortId: rawId.toUpperCase() }
      ]
    },
    include: {
      client: { include: { user: true } },
      lineItems: { orderBy: { order: "asc" } },
      payments: { orderBy: { createdAt: "desc" } },
      sourceInquiry: { select: { message: true } },
      event: {
        include: {
          bookingRequest: true,
          location: true,
          contracts: true,
          musicians: {
            include: {
              musician: {
                include: { user: true }
              }
            }
          }
        }
      }
    }
  })

  if (!booking) {
    const quote = await db.quote.findFirst({
      where: { id: rawId },
      include: {
        client: { include: { user: true } },
        event: {
          include: {
            bookingRequest: true,
            location: true,
            contracts: true,
            musicians: {
              include: {
                musician: {
                  include: { user: true }
                }
              }
            }
          }
        }
      }
    })

    if (quote) {
      booking = {
        id: quote.id,
        shortId: (quote as any).shortId || `LEG-${quote.id.slice(0, 5).toUpperCase()}`,
        clientName: quote.client?.user?.name || "Cliente Legacy",
        clientEmail: (quote as any).clientEmail || quote.client?.user?.email || "",
        clientPhone: (quote as any).clientPhone || quote.client?.whatsapp || "",
        status: quote.status,
        packageName: (quote as any).packageId || "Paquete Personalizado",
        requestedDate: quote.event?.date || quote.eventDate || new Date(),
        startTime: quote.event?.startTime || quote.event?.performanceStart || (quote as any).startTime || "21:00",
        endTime: quote.event?.performanceEnd || (quote as any).endTime || "23:00",
        address: quote.event?.location?.address || (quote as any).location || "Por definir",
        city: quote.event?.location?.city || "",
        state: quote.event?.location?.state || "Estado de México",
        baseAmount: quote.totalEstimated,
        depositAmount: quote.event?.deposit || 0,
        paymentStatus: quote.status === "completado" ? "paid" : "pendiente",
        createdAt: quote.createdAt,
        source: "legacy",
        event: quote.event || null,
        clientId: quote.clientId,
        client: quote.client || null,
        venueType: quote.event?.venueType || quote.ceremonyType || "privado",
        customMusicianPay: quote.event?.customMusicianPay ?? null,
        customStaffPay: quote.event?.customStaffPay ?? null,
        customMusiciansCount: quote.event?.customMusiciansCount ?? null,
      } as any
    }
  }

  if (!booking) notFound()

  const [musicianProfiles, packages, activeSongs] = await Promise.all([
    db.musicianProfile.findMany({
      where: {
        whatsapp: { not: null },
        status: "active"
      },
      include: { user: true },
      orderBy: { instrument: "asc" }
    }),
    db.package.findMany({ orderBy: { name: "asc" } }),
    db.song.findMany({
      where: { status: "active" },
      select: { id: true, title: true, artist: true },
    }),
  ])

  const phoneClean10 = booking.clientPhone ? booking.clientPhone.replace(/\D/g, "").slice(-10) : ""
  let otherBookings: Array<{ id: string; shortId: string | null; packageName: string | null; requestedDate: Date | null; status: string; baseAmount: number }> = []

  if (booking.clientId || (phoneClean10 && phoneClean10.length === 10)) {
    otherBookings = await db.bookingRequest.findMany({
      where: {
        id: { not: booking.id },
        OR: [
          ...(booking.clientId ? [{ clientId: booking.clientId }] : []),
          ...(phoneClean10.length === 10 ? [{ clientPhone: { contains: phoneClean10 } }] : [])
        ]
      },
      select: {
        id: true,
        shortId: true,
        packageName: true,
        requestedDate: true,
        status: true,
        baseAmount: true
      },
      orderBy: { requestedDate: "desc" },
      take: 5
    })
  }

  const musicians = musicianProfiles.map(m => ({
    id: m.id,
    name: m.user?.name || "Músico",
    instrument: m.instrument || null,
    whatsapp: m.whatsapp,
    isTitular: m.isTitular,
    status: m.status,
  }))

  const notifications = await db.notification.findMany({
    where: {
      OR: [
        { bookingRequestId: booking.id },
        ...(booking.event?.id ? [{ eventId: booking.event.id }] : [])
      ]
    },
    orderBy: { createdAt: "desc" }
  })

  const missingFields: string[] = []
  if (!booking.address || booking.address === "Dirección no especificada" || booking.address.trim() === "") {
    missingFields.push("Dirección del evento")
  }
  if (!booking.startTime || booking.startTime === "00:00") missingFields.push("Hora de inicio")
  if (!booking.endTime || booking.endTime === "00:00") missingFields.push("Hora de fin")
  if (!booking.clientPhone || booking.clientPhone.trim() === "") missingFields.push("Teléfono del cliente")

  const profileName = booking.client?.user?.name?.trim()
  const bookingName = booking.clientName?.trim()
  let finalClientName = "Sin nombre"
  if (profileName && bookingName) {
    finalClientName = profileName.split(/\s+/).length >= bookingName.split(/\s+/).length ? profileName : bookingName
  } else {
    finalClientName = bookingName || profileName || "Sin nombre"
  }

  const lineItems = (booking.lineItems || []).map((it: any) => ({
    id: it.id,
    description: it.description,
    quantity: it.quantity,
    unitCost: it.unitCost,
    lineTotal: Number(it.lineTotal || (it.quantity * it.unitCost) || 0)
  }))
  const lineItemsTotal = lineItems.reduce((acc: number, it: any) => acc + it.lineTotal, 0)

  const targetPkg = packages.find(p =>
    p.id === booking.packageId ||
    (booking.packageName && p.name.toLowerCase() === booking.packageName.toLowerCase()) ||
    (booking.packageName && p.name.toLowerCase().includes(booking.packageName.toLowerCase())) ||
    (booking.packageName && booking.packageName.toLowerCase().includes(p.name.toLowerCase()))
  )

  const resolvedViaticos = Number(booking.viaticosAmount) || 0
  const resolvedIsOutsideZone =
    booking.isOutsideZone ||
    resolvedViaticos > 0 ||
    (booking.distanceKm !== null && booking.distanceKm !== undefined && booking.distanceKm > 25)
      ? true
      : booking.isOutsideZone === false
        ? false
        : undefined
  const resolvedDiscount = Math.abs(Number(booking.discountAmount) || 0)

  const effectiveStartTime = booking.event?.performanceStart || (booking.event as any)?.startTime || booking.startTime || "21:00"
  const effectiveEndTime = booking.event?.performanceEnd || (booking.event as any)?.endTime || booking.endTime || "23:00"
  const dynamicHours = calculateEventHours(effectiveStartTime, effectiveEndTime)
  const defaultPkgBase = targetPkg ? calculateShowPackageBasePrice(targetPkg.name, dynamicHours) : 0

  const resolvedBase = Number(booking.baseAmount) > 0
    ? Number(booking.baseAmount)
    : (Number(booking.event?.amount) > 0
        ? Math.max(0, Number(booking.event?.amount) + resolvedDiscount - resolvedViaticos - lineItemsTotal)
        : defaultPkgBase)

  const resolvedGuestCount = (() => {
    if (Number(booking.guestCount) > 0) return Number(booking.guestCount)
    if (Number(booking.event?.guestCount) > 0) return Number(booking.event?.guestCount)
    const fallbackText = `${booking.adminNote || ""} ${(booking as any).sourceInquiry?.message || ""}`
    const match = fallbackText.match(/Aforo:\s*(\d+)|(\d+)\s*(?:pax|invitados|personas)/i)
    const parsed = match ? Number(match[1] || match[2]) : 0
    return parsed > 0 ? parsed : 0
  })()

  const { arrivalTime: effectiveArrivalTime, setupTime: effectiveSetupTime } = deriveOperationalScheduleTimes({
    startTime: effectiveStartTime,
    arrivalTime: booking.event?.arrivalTime || booking.arrivalTime,
    setupTime: booking.event?.setupTime || booking.setupTime,
  })
  const effectiveDressCode = booking.event?.dressCode || booking.dressCode || ""
  const cleanMusicianNote = sanitizeMusicianNotes(booking.event?.musicianNotes, booking.musicianNotes)
  const effectiveMusicianNotes = cleanMusicianNote !== "Ninguna" ? cleanMusicianNote : ""

  const resolvedCity = booking.event?.location?.city || booking.city || ""
  const resolvedState = booking.event?.location?.state || booking.state || "Estado de México"
  const inquiryMessage = (booking as any).sourceInquiry?.message || ""
  const resolvedVenue = resolveVenueLocationFields({
    venueName: booking.event?.location?.name,
    address:
      !isGenericLocationText(booking.address, resolvedCity, resolvedState)
        ? booking.address
        : booking.event?.location?.address || booking.address,
    calle: (booking as any).calle,
    numero: (booking as any).numero,
    colonia: (booking as any).colonia,
    municipio: (booking as any).municipio,
    city: resolvedCity,
    state: resolvedState,
    zipCode: (booking as any).zipCode,
    clientName: finalClientName,
    shortId: booking.shortId,
    inquiryMessage,
  })
  const resolvedDisplayAddress =
    !isGenericLocationText(booking.event?.location?.address, resolvedCity, resolvedState)
      ? booking.event?.location?.address || resolvedVenue.locationAddress
      : resolvedVenue.locationAddress

  const packagesMappedForModal = packages.map(p => ({
    id: p.id,
    name: p.name,
    baseCostPerHour: p.baseCostPerHour,
    minDuration: p.minDuration
  }))

  const effectiveMapsLink = booking.mapsLink || booking.event?.mapsLink || undefined
  const viaticosLookupTarget =
    (effectiveMapsLink && effectiveMapsLink.startsWith("http") ? effectiveMapsLink : "") ||
    [resolvedCity, resolvedState].filter(Boolean).join(", ")
  const [{ params: viaticosParams }, initialViaticosCalc] = await Promise.all([
    getViaticosParamsFromDb(db).catch(() => ({ params: { vehicleCount: 2 } as any, apiKey: "" })),
    viaticosLookupTarget
      ? calculateViaticos(viaticosLookupTarget, "escape_2014").catch(() => null)
      : Promise.resolve(null),
  ])

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-background min-h-screen min-w-0 max-w-full overflow-x-hidden">
      <div className="max-w-5xl mx-auto space-y-6 min-w-0 max-w-full">
        {/* Breadcrumb + Atajos superiores (sin wizard modal duplicado) */}
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0 max-w-full">
          <nav className="flex flex-wrap items-center gap-1 text-xs sm:text-sm text-muted-foreground font-medium min-w-0">
            <Link href="/admin" className="hover:text-foreground transition-colors">Inicio</Link>
            <ChevronRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
            <Link href="/admin/ventas" className="hover:text-foreground transition-colors break-words">Ventas</Link>
            <ChevronRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
            <span className="text-foreground font-black break-words">{booking.shortId}</span>
          </nav>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
            <BookingStatusSwitcher
              bookingId={booking.id}
              currentStatus={booking.status}
              missingFields={missingFields}
              hasLinkedEvent={Boolean(booking.eventId)}
            />
            <Link
              href="/admin/eventos"
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] h-auto px-3 py-2 rounded-xl bg-blue-600/10 border border-blue-600/20 text-blue-600 text-xs font-bold hover:bg-blue-600/20 transition-colors whitespace-normal leading-tight"
            >
              <LayoutList className="w-3.5 h-3.5 shrink-0" />
              <span>Agenda</span>
            </Link>
            <CancelBookingButton
              bookingId={booking.id}
              shortId={booking.shortId || ""}
              hasEvent={!!booking.event}
              redirectOnSuccess={true}
              variant="outline"
              label=""
              className="inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-xl bg-red-600/10 border border-red-600/20 text-red-600 hover:bg-red-600/20 p-0"
            />
          </div>
        </div>

        {/* TARJETA 1: IDENTIDAD & LOGÍSTICA (CABECERA EDITABLE IN-SITU) */}
        <BookingIdentityLogisticsCard
          key={`identity-card-${booking.id}`}
          bookingId={booking.id}
          shortId={booking.shortId || ""}
          status={booking.status}
          clientName={finalClientName}
          clientPhone={booking.clientPhone}
          clientEmail={booking.clientEmail}
          requestedDate={booking.requestedDate}
          startTime={effectiveStartTime}
          endTime={effectiveEndTime}
          arrivalTime={effectiveArrivalTime}
          setupTime={effectiveSetupTime}
          dressCode={effectiveDressCode}
          musicianNotes={effectiveMusicianNotes}
          venueType={booking.venueType || booking.ceremonyType || "privado"}
          guestCount={resolvedGuestCount}
          address={resolvedDisplayAddress}
          city={resolvedCity}
          state={resolvedState}
          mapsLink={booking.mapsLink || booking.event?.mapsLink || booking.event?.location?.mapsLink}
          expiresAt={booking.expiresAt}
          quoteSentAt={booking.quoteSentAt}
          followUpCount={booking.followUpCount}
          clientProvidesAudio={Boolean(booking.clientProvidesAudio || booking.event?.clientProvidesAudio)}
          clientProvidesContract={Boolean(booking.clientProvidesContract || booking.event?.clientProvidesContract)}
          preferredGenres={booking.preferredGenres || booking.event?.preferredGenres || null}
          mustPlaySongIds={booking.mustPlaySongIds || booking.event?.mustPlaySongIds || null}
          doNotPlaySongIds={booking.doNotPlaySongIds || booking.event?.doNotPlaySongIds || null}
          songsLookup={activeSongs}
          durationHours={dynamicHours}
        />

        {/* COLUMNAS INFERIORES: TARJETA 2 + TARJETA 3 (Izquierda Principal) & OPERACIONES (Derecha) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0">
          <div className="lg:col-span-2 space-y-6 min-w-0">
            <CommercialClosingCard
              key={`closing-card-${booking.id}-${resolvedBase}-${resolvedViaticos}-${resolvedDiscount}-${booking.depositAmount || 0}-${Boolean(booking.isOutsideZone)}-${Boolean(booking.invoice || booking.event?.invoice)}-${effectiveStartTime}-${effectiveEndTime}-${resolvedCity}-${resolvedDisplayAddress}-${lineItemsTotal}-${(booking.lineItems || []).length}`}
              bookingId={booking.id}
              shortId={booking.shortId || ""}
              clientName={finalClientName}
              clientPhone={booking.clientPhone}
              clientEmail={booking.clientEmail || undefined}
              currentStatus={booking.status}
              eventDate={booking.requestedDate}
              startTime={effectiveStartTime}
              endTime={effectiveEndTime}
              city={resolvedCity}
              state={resolvedState}
              address={resolvedDisplayAddress}
              mapsLink={booking.mapsLink || booking.event?.mapsLink || undefined}
              venueType={booking.venueType || booking.ceremonyType}
              guestCount={resolvedGuestCount > 0 ? resolvedGuestCount : undefined}
              isOutsideZone={resolvedIsOutsideZone}
              distanceKm={booking.distanceKm || undefined}
              initialTollCost={booking.tollCost}
              initialFuelCost={booking.fuelCost}
              initialViaticosBreakdown={initialViaticosCalc?.breakdown || null}
              initialVehicleCount={viaticosParams.vehicleCount || 2}
              initialPackage={booking.packageName || targetPkg?.name || "Show Vendetta (Por definir)"}
              initialBase={resolvedBase}
              initialViaticos={resolvedViaticos}
              initialDiscount={resolvedDiscount}
              initialDeposit={booking.depositAmount || 0}
              initialLineItemsTotal={lineItemsTotal}
              initialLineItems={booking.lineItems}
              packagesList={packagesMappedForModal}
              initialCustomMusicianPay={booking.customMusicianPay ?? booking.event?.customMusicianPay}
              initialStaffPay={booking.customStaffPay ?? booking.event?.customStaffPay}
              musiciansCount={
                booking.customMusiciansCount ??
                booking.event?.customMusiciansCount ??
                countActiveBandMusicians(booking.event?.musicians)
              }
              hasCustomMusiciansCount={
                booking.customMusiciansCount != null ||
                booking.event?.customMusiciansCount != null
              }
              initialInvoice={Boolean(booking.invoice || booking.event?.invoice)}
              isContractSigned={Boolean(
                booking.signedAt ||
                  booking.clientSignature ||
                  booking.event?.contracts?.some((c: any) => c.status === "signed" || c.status === "firmado" || c.signedAt)
              )}
            />
          </div>

          <div className="space-y-6 min-w-0">
            {/* Contrato & Acciones de Agenda */}
            <Card className="bg-card border-border shadow-xs rounded-2xl min-w-0">
              <CardHeader className="py-3.5 px-5 border-b border-border/40 flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Operación &amp; Staff
                </CardTitle>
                {!booking.clientProvidesContract && (
                  <ContractStatusSwitcher
                    bookingId={booking.id}
                    status={booking.event?.contracts?.[0]?.status || "pending"}
                  />
                )}
              </CardHeader>
              <CardContent className="p-5 space-y-4 min-w-0">
                <BookingActions
                  bookingId={booking.id}
                  clientName={finalClientName}
                  musicians={musicians}
                  isAlreadyScheduled={!!booking.eventId}
                  currentMusicianIds={booking.event?.musicians?.map((m: any) => m.musicianId) || []}
                  eventMusicians={booking.event?.musicians || []}
                  notifications={notifications}
                />

                <Button
                  asChild
                  variant="outline"
                  className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] border-primary/30 text-primary hover:bg-primary/10 font-bold text-xs gap-2 rounded-xl"
                >
                  <Link
                    href={`/admin/ventas/manual?${new URLSearchParams({
                      ...(booking.clientId ? { clientId: booking.clientId } : {}),
                      clientName: finalClientName || booking.clientName || "",
                      clientPhone: booking.clientPhone || "",
                      clientEmail: booking.clientEmail || "",
                      city: booking.city || ""
                    }).toString()}`}
                  >
                    <FilePlus2 className="w-4 h-4 shrink-0" />
                    <span>Nueva Cotización</span>
                  </Link>
                </Button>
              </CardContent>
            </Card>

            {/* Estatus del Staff */}
            {booking.event?.id && booking.event.musicians && booking.event.musicians.length > 0 && (
              <Card className="bg-card border-border shadow-xs rounded-2xl overflow-hidden min-w-0">
                <CardHeader className="py-3 px-5 bg-muted/20 border-b border-border/40">
                  <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" /> Estatus del Staff
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-5">
                  {(() => {
                    const eventDate = new Date(booking.event.date)
                    const now = new Date()
                    const eventIsToday =
                      eventDate.getFullYear() === now.getFullYear() &&
                      eventDate.getMonth() === now.getMonth() &&
                      eventDate.getDate() === now.getDate()
                    return (
                      <MusicianStatusList
                        musicians={booking.event.musicians}
                        eventId={booking.event.id}
                        bookingId={booking.id}
                        isToday={eventIsToday}
                      />
                    )
                  })()}
                </CardContent>
              </Card>
            )}

            {/* Otras cotizaciones del mismo cliente */}
            {otherBookings.length > 0 && (
              <Card className="bg-card border-border shadow-xs rounded-2xl min-w-0">
                <CardHeader className="py-3 px-5 border-b border-border/40">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Historial Cliente ({otherBookings.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-2 min-w-0">
                  {otherBookings.map(ob => (
                    <Link
                      key={ob.id}
                      href={`/admin/ventas/${ob.id}`}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/30 hover:bg-muted text-xs border border-border/40 transition-colors min-w-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-foreground truncate">
                          {ob.shortId || ob.id.slice(0, 8)} · {ob.packageName}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {ob.requestedDate ? formatDateMX(ob.requestedDate) : "Sin fecha"}
                        </div>
                      </div>
                      <Badge variant="outline" className="text-[9px] uppercase shrink-0">
                        {ob.status}
                      </Badge>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Notas del expediente */}
            {(booking.adminNote || booking.musicianNotes || inquiryMessage) && (
              <Card className="bg-card border-border shadow-xs rounded-2xl overflow-hidden min-w-0">
                <CardHeader className="py-3 px-5 border-b border-border/40 bg-muted/20">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" /> Bitácora
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-3 min-w-0">
                  {booking.adminNote && (
                    <p className="text-xs text-foreground/80 leading-relaxed bg-muted/30 p-3 rounded-xl border border-border/30 break-words whitespace-pre-line">
                      {booking.adminNote}
                    </p>
                  )}
                  {booking.musicianNotes && (
                    <p className="text-xs text-foreground/80 leading-relaxed bg-amber-500/5 p-3 rounded-xl border border-amber-500/20 break-words whitespace-pre-line">
                      {booking.musicianNotes}
                    </p>
                  )}
                  {inquiryMessage && (
                    <div className="bg-blue-500/5 p-3 rounded-xl border border-blue-500/20 space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                        Solicitud original recibida
                      </span>
                      <p className="text-xs text-foreground/80 leading-relaxed break-words">
                        {inquiryMessage}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {booking.status === "EXPIRED" && (
              <Card className="bg-red-500/5 border-red-500/20 shadow-xs rounded-2xl">
                <CardContent className="p-4 flex items-start gap-3 text-red-500">
                  <TrendingDown className="w-5 h-5 shrink-0" />
                  <div className="text-xs">
                    <div className="font-bold uppercase">Solicitud Expirada</div>
                    <p className="text-muted-foreground mt-0.5">Superó la vigencia sin concretarse.</p>
                  </div>
                </CardContent>
              </Card>
            )}

            {!!(booking.event?.contracts?.length || booking.signedAt || booking.clientSignature) && (
              <Card className="bg-card border-border shadow-xs rounded-2xl">
                <CardHeader className="py-3 px-5 border-b border-border/40">
                  <CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Gestión Legal</CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  <AdminManagementTools booking={booking} />
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
