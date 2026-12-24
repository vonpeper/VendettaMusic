"use client"

import { useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Calendar, CheckCircle2, XCircle, Clock, Info, Filter, Loader2, MapPin, Package, Users } from "lucide-react"
import { NotifyEventButton, EditEventoButton, DeleteEventoButton } from "./EventActions"
import { formatDateMX, cn } from "@/lib/utils"
import { getMexicoCalendarParts } from "@/lib/financial-helpers"
import Link from "next/link"
import { MapsStatusBadge } from "./MapsStatusBadge"
import { getMapsStatus } from "@/lib/viaticos/maps-status"
import { resolveVenueLocationFields } from "@/lib/locations-shared"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { updateEventStatusAction } from "@/actions/events"
import { toast } from "sonner"
import { useRouter } from "next/navigation"

const MXN = (v: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(v)

const DRESS_LABELS: Record<string, string> = {
  formal:        "🎩 Formal",
  formal_casual: "👔 Formal Casual",
  rock:          "🎸 Rock",
  nocturno:      "🌙 Nocturno",
}

function normalizeMasterEventStatus(status?: string | null): string {
  const s = String(status || "").toLowerCase().trim()
  if (s === "scheduled" || s === "confirmado" || s === "confirmed") return "agendado"
  if (s === "completed") return "completado"
  if (s === "cancelled") return "cancelado"
  return s || "pendiente"
}

export function MasterEventsTable({ events, clients, locations, packages, staff, allMusicians = [] }: any) {
  const [activeTab, setActiveTab] = useState("todos")
  const [showCurrentMonth, setShowCurrentMonth] = useState(false)
  const [onlyMissingMaps, setOnlyMissingMaps] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const router = useRouter()
  const now = new Date()

  const resolveEventMaps = (evt: any) =>
    evt?.mapsLink || evt?.location?.mapsLink || evt?.bookingRequest?.mapsLink || null

  const missingMapsCount = (events || []).filter((evt: any) => {
    if (!evt) return false
    const normStatus = normalizeMasterEventStatus(evt.status)
    if (normStatus === "cancelado") return false
    return getMapsStatus(resolveEventMaps(evt), evt.location?.lat, evt.location?.lng).status !== "verified"
  }).length

  const filteredEvents = (events || []).filter((evt: any) => {
    if (!evt) return false
    const eventDate = new Date(evt.date)
    const isValidDate = !isNaN(eventDate.getTime())
    
    // Status Filter (normaliza "scheduled"/"confirmado"/"confirmed" a "agendado")
    const normStatus = normalizeMasterEventStatus(evt.status)
    if (activeTab !== "todos" && normStatus !== activeTab) return false
    
    // Month Filter
    if (showCurrentMonth && isValidDate) {
      const isCurrentMonth = eventDate.getUTCMonth() === now.getMonth() && 
                            eventDate.getUTCFullYear() === now.getFullYear()
      if (!isCurrentMonth) return false
    }

    if (onlyMissingMaps) {
      const st = getMapsStatus(resolveEventMaps(evt), evt.location?.lat, evt.location?.lng).status
      if (st === "verified") return false
    }
    
    return true
  })

  const handleStatusChange = async (id: string, newStatus: string) => {
    setUpdatingId(id)
    try {
      const result = await updateEventStatusAction(id, newStatus)
      if (result.success) {
        toast.success("Estado actualizado")
        router.refresh()
      } else {
        toast.error("Error: " + result.error)
      }
    } catch (error) {
      toast.error("Error de red")
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full md:w-auto">
          <TabsList className="flex w-full bg-card border border-border/40 !h-auto p-1.5 rounded-2xl gap-2 justify-start overflow-x-auto overflow-y-hidden no-scrollbar">
            <TabsTrigger value="todos" className="!h-auto shrink-0 snap-center rounded-xl px-5 py-2.5 data-[state=active]:bg-blue-500/20 data-[state=active]:text-blue-400 font-bold transition-all">
              Todos
            </TabsTrigger>
            <TabsTrigger value="agendado" className="!h-auto shrink-0 snap-center rounded-xl px-5 py-2.5 data-[state=active]:bg-green-500/20 data-[state=active]:text-green-400 font-bold transition-all">
              Agendados
            </TabsTrigger>
            <TabsTrigger value="completado" className="!h-auto shrink-0 snap-center rounded-xl px-5 py-2.5 data-[state=active]:bg-blue-500/20 data-[state=active]:text-blue-400 font-bold transition-all">
              Completados
            </TabsTrigger>
            <TabsTrigger value="cancelado" className="!h-auto shrink-0 snap-center rounded-xl px-5 py-2.5 data-[state=active]:bg-red-500/20 data-[state=active]:text-red-400 font-bold transition-all">
              Cancelados
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto mt-2 md:mt-0">
          <Button
            type="button"
            variant={onlyMissingMaps ? "default" : "outline"}
            onClick={() => setOnlyMissingMaps((v) => !v)}
            className={cn(
              "gap-2 h-11 px-4 rounded-xl font-bold text-xs transition-all",
              onlyMissingMaps
                ? "bg-amber-600 hover:bg-amber-700 text-white shadow-lg shadow-amber-600/20"
                : "border-border/40 text-muted-foreground"
            )}
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span>Sin Maps</span>
            <span className="font-mono text-[11px] opacity-85">({missingMapsCount})</span>
          </Button>
          <Button
            variant={showCurrentMonth ? "default" : "outline"}
            onClick={() => setShowCurrentMonth(!showCurrentMonth)}
            className={`flex-1 md:flex-none gap-2 h-11 px-5 rounded-xl font-bold text-xs transition-all ${
              showCurrentMonth ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20" : "border-border/40 text-muted-foreground"
            }`}
          >
            <Calendar className="w-4 h-4" />
            {showCurrentMonth ? "Viendo Mes Actual" : "Filtrar por Mes Actual"}
          </Button>
        </div>
      </div>

      <div className="border border-border/40 rounded-xl bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto custom-scrollbar">
          <Table className="w-full block lg:table">
            <TableHeader className="hidden lg:table-header-group">
              <tr className="bg-blue-600/10 border-b border-border/40">
                <TableHead className="text-blue-600 font-bold w-24 py-5 pl-8">Fecha</TableHead>
                <TableHead className="font-bold py-5">Evento, Identidad y Estatus</TableHead>
                <TableHead className="font-bold py-5">Horario y Logística</TableHead>
                <TableHead className="font-bold text-center py-5">Staff</TableHead>
                <TableHead className="font-bold py-5">Finanzas</TableHead>
                <TableHead className="text-right pr-8 font-bold py-5">Acciones</TableHead>
              </tr>
            </TableHeader>
            <TableBody className="block lg:table-row-group p-4 lg:p-0 space-y-4 lg:space-y-0">
              {filteredEvents.length === 0 ? (
                <TableRow className="block lg:table-row">
                  <TableCell colSpan={8} className="block lg:table-cell text-center py-20 text-muted-foreground">
                    <div className="flex flex-col items-center gap-2 opacity-50">
                      <Filter className="w-12 h-12 mb-2" />
                      <p className="text-lg font-medium">No se encontraron eventos con estos filtros.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : filteredEvents.map((evt: any) => {
                const eventDate = new Date(evt.date)
                const isValidDate = !isNaN(eventDate.getTime())
                const mxParts = isValidDate ? getMexicoCalendarParts(eventDate) : null
                const nowParts = getMexicoCalendarParts(now)
                const isCurrentMonth = Boolean(mxParts && mxParts.monthIndex === nowParts.monthIndex && mxParts.year === nowParts.year)
                const monthShort = isValidDate ? eventDate.toLocaleString("es-MX", { month: "short", timeZone: "America/Mexico_City" }) : "---"
                const dayNum = mxParts ? mxParts.day : "--"
                const resolvedVenue = resolveVenueLocationFields({
                  venueName: evt.location?.name,
                  address: evt.bookingRequest?.address || evt.location?.address,
                  calle: evt.bookingRequest?.calle,
                  numero: evt.bookingRequest?.numero,
                  colonia: evt.bookingRequest?.colonia,
                  municipio: evt.bookingRequest?.municipio,
                  city: evt.location?.city || evt.bookingRequest?.city || evt.client?.city,
                  state: evt.location?.state || evt.bookingRequest?.state,
                  zipCode: evt.bookingRequest?.zipCode,
                  clientName: evt.customName || evt.client?.user?.name,
                  shortId: evt.bookingRequest?.shortId,
                  inquiryMessage: evt.bookingRequest?.sourceInquiry?.message,
                })
                const displayVenueName = resolvedVenue.locationName
                const displayVenueAddress =
                  resolvedVenue.locationAddress &&
                  resolvedVenue.locationAddress !== displayVenueName &&
                  resolvedVenue.locationAddress !== "Dirección no especificada"
                    ? resolvedVenue.locationAddress
                    : evt.location?.city
                      ? [evt.location.city, evt.location.state].filter(Boolean).join(", ")
                      : null
                const folioBadge = evt.bookingRequest?.shortId
                
                return (
                  <TableRow key={evt.id} className="flex flex-col lg:table-row bg-card lg:bg-transparent border border-border/40 lg:border-b lg:border-t-0 lg:border-x-0 rounded-2xl lg:rounded-none mb-6 lg:mb-0 align-top hover:bg-blue-600/5 transition-colors relative shadow-sm lg:shadow-none overflow-hidden">
                    {/* VISTA MÓVIL Y TABLET (<1024px) (Tarjeta Premium Rediseñada) */}
                    <TableCell className="lg:hidden p-0 block border-none min-w-0 w-full">
                      <div className="flex flex-col h-full min-w-0">
                        {/* Cabecera del Evento */}
                        <div className="p-4 sm:p-5 flex items-start gap-3 sm:gap-4 min-w-0">
                          <div className={`w-14 h-14 rounded-2xl flex flex-col justify-center items-center shadow-sm shrink-0 ${isCurrentMonth ? "bg-blue-600 text-white shadow-blue-600/20" : "bg-muted/50 border border-border/50 text-foreground"}`}>
                            <span className="text-[10px] font-bold uppercase tracking-widest opacity-80">{monthShort}</span>
                            <span className="text-xl font-black mt-0.5">{dayNum}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-black text-foreground text-lg leading-tight truncate">
                              {evt.bookingRequest ? (
                                <Link href={`/admin/ventas/${evt.bookingRequest.id}`} className="hover:text-blue-600 flex flex-wrap items-center gap-1.5 transition-colors">
                                  <span className="truncate">{evt.customName || evt.client?.user?.name || "Sin nombre"}</span>
                                  {folioBadge && (
                                    <Badge variant="outline" className="text-[10px] font-mono font-bold px-1.5 py-0 border-primary/30 text-primary shrink-0">
                                      {folioBadge}
                                    </Badge>
                                  )}
                                  <Info className="w-4 h-4 text-blue-500/50 shrink-0" />
                                </Link>
                              ) : (
                                <span className="truncate">{evt.customName || evt.client?.user?.name || "Sin nombre"}</span>
                              )}
                            </div>
                            <div className="mt-2 space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                {(displayVenueName || evt.location) && (
                                  <div className="text-sm text-muted-foreground flex items-center gap-1.5 truncate max-w-full">
                                    <MapPin className="w-3.5 h-3.5 opacity-50 shrink-0" />
                                    <span className="truncate font-medium text-foreground/90">{displayVenueName || evt.location?.name}</span>
                                    {displayVenueAddress && (
                                      <span className="text-xs text-muted-foreground truncate">· {displayVenueAddress}</span>
                                    )}
                                  </div>
                                )}
                                <MapsStatusBadge
                                  mapsLink={resolveEventMaps(evt)}
                                  lat={evt.location?.lat}
                                  lng={evt.location?.lng}
                                  compact
                                />
                              </div>
                              {evt.package && (
                                <div className="text-xs text-blue-600 font-bold uppercase flex items-center gap-1.5 truncate">
                                  <Package className="w-3.5 h-3.5 opacity-70 shrink-0" /> 
                                  <span className="truncate">{evt.package.name}</span>
                                </div>
                              )}
                              {evt.guestCount > 0 && (
                                <div className="text-[11px] font-bold text-violet-700 dark:text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-full inline-flex items-center gap-1 w-fit mt-1 mr-1">
                                  <Users className="w-3 h-3 shrink-0" /> {evt.guestCount} invitados
                                </div>
                              )}
                              {evt.isPublic && (
                                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full inline-flex items-center gap-1 w-fit mt-1">
                                  🌐 Show Público
                                </div>
                              )}
                              {(evt.source === "post_show" || evt.bookingRequest?.source === "post_show") && (
                                <div className="text-[10px] font-bold tracking-wider text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full inline-flex items-center gap-1 w-fit mt-1">
                                  🕒 Registro Histórico · Post-Show
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        
                        {/* Detalles: Horario y Staff */}
                        <div className="px-5 pb-5 grid grid-cols-2 gap-3">
                          <div className="bg-muted/30 rounded-xl p-3 border border-border/20">
                            <div className="text-[10px] uppercase font-black tracking-widest text-muted-foreground mb-1.5 flex items-center gap-1"><Clock className="w-3 h-3" /> Horario</div>
                            {evt.performanceStart ? (
                              <div className="text-sm font-bold text-foreground">
                                {evt.performanceStart}{evt.performanceEnd ? ` - ${evt.performanceEnd}` : ""}
                              </div>
                            ) : <span className="text-xs text-muted-foreground italic">Por confirmar</span>}
                          </div>
                          <div className="bg-muted/30 rounded-xl p-3 border border-border/20">
                            <div className="text-[10px] uppercase font-black tracking-widest text-muted-foreground mb-1.5 flex items-center gap-1"><Users className="w-3 h-3" /> Staff</div>
                            {evt.musicians && evt.musicians.length > 0 ? (
                              <div className="text-sm font-bold text-foreground">
                                <span className="text-blue-600">{evt.musicians.filter((m: any) => m.status === 'confirmed').length}</span><span className="text-muted-foreground">/{evt.musicians.length} Conf.</span>
                              </div>
                            ) : <span className="text-xs text-muted-foreground italic">Sin asignar</span>}
                          </div>
                        </div>

                        {/* Estatus y Finanzas */}
                        <div className="px-5 py-4 bg-muted/10 border-y border-border/10 flex justify-between items-center">
                          <StatusSwitcher status={evt.status} id={evt.id} onStatusChange={handleStatusChange} isUpdating={updatingId === evt.id} />
                          <div className="text-right">
                            <div className="text-[10px] text-muted-foreground font-black uppercase tracking-widest mb-0.5">Saldo Pendiente</div>
                            <div className={`text-base font-black ${evt.balance > 0 ? "text-red-500" : "text-emerald-500"}`}>
                              {evt.balance > 0 ? MXN(evt.balance) : "PAGADO ✅"}
                            </div>
                          </div>
                        </div>

                        {/* Acciones */}
                        <div className="p-4 flex justify-end gap-2 bg-muted/5">
                          {evt.source !== "post_show" && evt.bookingRequest?.source !== "post_show" && (
                            <NotifyEventButton
                              eventId={evt.id}
                              alreadySent={evt.notifications?.some((n: any) => n.type === "OFFICIAL" && n.status === "SENT")}
                            />
                          )}
                          <EditEventoButton 
                            eventId={evt.id}
                            initialData={evt}
                            clients={clients} 
                            locations={locations} 
                            packages={packages} 
                            staff={staff}
                            allMusicians={allMusicians} 
                          />
                          <DeleteEventoButton eventId={evt.id} />
                        </div>
                      </div>
                    </TableCell>

                    {/* VISTA DESKTOP (>=1024px) */}
                    {/* Fecha */}
                    <TableCell className="hidden lg:table-cell lg:py-6 lg:pl-8 lg:border-none items-start lg:bg-transparent">
                      <div className={`w-14 h-14 rounded-xl flex flex-col justify-center items-center shadow-sm shrink-0 ${
                        isCurrentMonth ? "bg-blue-600 text-white ring-2 ring-blue-600/20" : "bg-card border border-border text-foreground"
                      }`}>
                        <span className="text-[10px] font-bold uppercase leading-none tracking-wider">
                          {monthShort}
                        </span>
                        <span className="text-xl font-black leading-none mt-1">{dayNum}</span>
                      </div>
                    </TableCell>

                    {/* Identidad y Detalles Consolidados */}
                    <TableCell className="hidden lg:table-cell lg:py-6 lg:min-w-[300px] lg:border-none">
                      <div className="font-bold text-foreground text-lg md:text-base leading-tight">
                        {evt.bookingRequest ? (
                          <Link 
                            href={`/admin/ventas/${evt.bookingRequest.id}`}
                            className="hover:text-blue-600 transition-colors flex flex-wrap items-center gap-2"
                          >
                            <span>{evt.customName || evt.client?.user?.name || "Sin nombre"}</span>
                            {folioBadge && (
                              <Badge variant="outline" className="text-[10px] font-mono font-bold px-1.5 py-0 border-primary/30 text-primary shrink-0">
                                {folioBadge}
                              </Badge>
                            )}
                            <Info className="w-3.5 h-3.5 opacity-30" />
                          </Link>
                        ) : (
                          evt.customName || evt.client?.user?.name || "Sin nombre"
                        )}
                      </div>
                      
                      <div className="flex flex-wrap gap-2 mt-2">
                        {evt.guestCount > 0 && (
                          <div className="text-[10px] text-muted-foreground flex items-center gap-1 bg-muted/30 px-2 py-0.5 rounded border border-border/20">
                            👥 {evt.guestCount}
                          </div>
                        )}
                        {!!evt.ceremonyType && (
                          <div className="text-[10px] font-bold text-blue-600 uppercase tracking-tighter bg-blue-600/15 px-2 py-0.5 rounded border border-blue-600/20">
                            {evt.ceremonyType.replace("_", " ")}
                          </div>
                        )}
                        {!!evt.dressCode && (
                          <div className="text-[10px] text-muted-foreground bg-muted/30 px-2 py-0.5 rounded border border-border/20">
                            {DRESS_LABELS[evt.dressCode] ?? evt.dressCode}
                          </div>
                        )}
                        {evt.isPublic && (
                          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded border inline-flex items-center gap-1">
                            🌐 Show Público
                          </div>
                        )}
                        {(evt.source === "post_show" || evt.bookingRequest?.source === "post_show") && (
                          <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded inline-flex items-center gap-1">
                            🕒 Registro Histórico
                          </div>
                        )}
                      </div>

                      <div className="mt-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(displayVenueName || evt.location) && (
                            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1 font-medium">
                              <span className="opacity-60">📍</span>
                              <span className="text-foreground/90 font-semibold">{displayVenueName || evt.location?.name}</span>
                              {displayVenueAddress && (
                                <span className="text-muted-foreground">({displayVenueAddress})</span>
                              )}
                            </div>
                          )}
                          <MapsStatusBadge
                            mapsLink={resolveEventMaps(evt)}
                            lat={evt.location?.lat}
                            lng={evt.location?.lng}
                            compact
                          />
                        </div>
                        {evt.package && (
                          <div className="text-[10px] text-blue-600 font-black uppercase tracking-wider flex items-center gap-1.5">
                            <span className="opacity-60 text-xs">📦</span> {evt.package.name}
                          </div>
                        )}
                      </div>

                      {/* Estatus Consolidado e Interactivo */}
                      <div className="mt-4 md:mt-3">
                        <StatusSwitcher 
                          status={evt.status} 
                          id={evt.id} 
                          onStatusChange={handleStatusChange}
                          isUpdating={updatingId === evt.id}
                        />
                      </div>
                    </TableCell>

                    {/* Horario y Logística */}
                    <TableCell className="hidden lg:table-cell lg:py-6 lg:border-none">
                      <div className="flex flex-row lg:flex-col items-center lg:items-start flex-wrap gap-2 lg:gap-2">
                        {evt.arrivalTime && (
                          <div className="text-[10px] font-bold text-muted-foreground flex items-center gap-1.5 bg-muted/20 px-2 py-1 rounded w-fit">
                            <Clock className="w-3 h-3 opacity-60" /> {evt.arrivalTime} (Llegada)
                          </div>
                        )}
                        {evt.performanceStart && (
                          <div className="text-foreground font-black text-sm bg-blue-600/10 border border-blue-600/20 px-3 py-1.5 rounded-lg w-fit shadow-sm">
                            ⚡️ {evt.performanceStart}{evt.performanceEnd ? ` — ${evt.performanceEnd}` : ""}
                          </div>
                        )}
                        {!evt.performanceStart && !evt.arrivalTime && (
                          <span className="text-xs text-muted-foreground italic opacity-50 italic">Por confirmar horario</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Staff y Confirmaciones */}
                    <TableCell className="hidden lg:table-cell lg:py-6 lg:border-none">
                      {evt.musicians && evt.musicians.length > 0 ? (
                        <div className="space-y-1.5">
                          <div className="flex flex-col items-center gap-1.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-foreground">
                                {evt.musicians.filter((m: any) => m.status === 'confirmed').length}/{evt.musicians.length}
                              </span>
                              <div className="flex-1 h-1.5 w-20 bg-muted rounded-full overflow-hidden">
                                <div 
                                  className={`h-full transition-all ${
                                    evt.musicians.filter((m: any) => m.status === 'confirmed').length === evt.musicians.length 
                                    ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.3)]" 
                                    : "bg-blue-600"
                                  }`}
                                  style={{ width: `${(evt.musicians.filter((m: any) => m.status === 'confirmed').length / evt.musicians.length) * 100}%` }}
                                />
                              </div>
                            </div>
                            <div className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Confirmados</div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <span className="text-[10px] text-muted-foreground italic">Sin músicos</span>
                          <span className="text-[8px] text-primary font-bold uppercase tracking-tighter">Asignar en editar</span>
                        </div>
                      )}
                    </TableCell>

                    {/* Finanzas */}
                    <TableCell className="hidden lg:table-cell lg:py-6 lg:border-none">
                      <div className="bg-white p-3 rounded-xl border border-border/40 w-48 shadow-sm space-y-2">
                        <div className="flex justify-between items-center text-[10px]">
                          <span className="text-muted-foreground font-bold uppercase tracking-tight">Subtotal:</span>
                          <span className="font-black text-foreground">{MXN(evt.amount)}</span>
                        </div>
                        
                        {evt.deposit > 0 && (
                          <div className="flex justify-between items-center text-[10px]">
                            <span className="text-muted-foreground font-bold uppercase tracking-tight">Anticipo:</span>
                            <span className="text-green-600 font-bold">{MXN(evt.deposit)}</span>
                          </div>
                        )}

                        <div className="flex justify-between items-center pt-2 border-t border-border/20">
                          <span className="text-[10px] text-muted-foreground font-black uppercase tracking-tight">Saldo:</span>
                          <span className={`text-xs font-black ${evt.balance > 0 ? "text-red-600" : "text-green-600"}`}>
                            {evt.balance > 0 ? MXN(evt.balance) : "PAGADO ✅"}
                          </span>
                        </div>

                        {/* Facturación: Solo si es true y existe monto con tax */}
                        {evt.invoice && (
                          <div className="mt-3 pt-2 border-t border-dashed border-blue-200 bg-blue-50/50 -mx-3 -mb-3 p-3 rounded-b-xl">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-[9px] font-black text-blue-700 uppercase tracking-widest">🧾 Facturar</span>
                              <div className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                            </div>
                            {evt.totalWithTax ? (
                              <div className="text-[11px] font-black text-blue-900 text-right leading-none">
                                {MXN(evt.totalWithTax)}
                                <span className="block text-[7px] opacity-60 mt-0.5">Total c/ IVA</span>
                              </div>
                            ) : (
                              <div className="text-[8px] font-bold text-blue-600 text-right italic">
                                IVA pendiente
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </TableCell>

                    {/* Acciones */}
                    <TableCell className="hidden lg:table-cell lg:py-6 text-right lg:pr-8 lg:bg-transparent">
                      <div className="flex items-center justify-end gap-1.5">
                        {evt.source !== "post_show" && evt.bookingRequest?.source !== "post_show" && (
                          <NotifyEventButton
                            eventId={evt.id}
                            alreadySent={evt.notificationSent}
                          />
                        )}
                        <EditEventoButton
                          eventId={evt.id}
                          initialData={evt}
                          clients={clients}
                          locations={locations}
                          packages={packages}
                          staff={staff}
                          allMusicians={allMusicians}
                          showText={false}
                        />
                        <DeleteEventoButton
                          eventId={evt.id}
                          showText={false}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

function StatusSwitcher({ status, id, onStatusChange, isUpdating }: { 
  status: string, 
  id: string, 
  onStatusChange: (id: string, s: string) => void,
  isUpdating: boolean
}) {
  const configs: any = {
    pendiente:  { color: "text-yellow-600 border-yellow-500/40 bg-yellow-500/10 hover:bg-yellow-500/20", label: "Pendiente" },
    agendado:   { color: "text-green-600 border-green-500/40 bg-green-500/10 hover:bg-green-500/20", label: "Confirmado" },
    completado: { color: "text-blue-600 border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20", label: "Completado" },
    cancelado:  { color: "text-red-600 border-red-500/40 bg-red-500/10 hover:bg-red-500/20", label: "Cancelado" },
  }
  
  const normalizedKey = normalizeMasterEventStatus(status)
  const cfg = configs[normalizedKey] || configs.pendiente

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button 
          disabled={isUpdating}
          className={`${cfg.color} border px-2 py-1 text-[9px] rounded-md font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 disabled:opacity-50`}
        >
          {isUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
          {cfg.label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="bg-card border-border/40 backdrop-blur-xl min-w-[140px]">
        {Object.entries(configs).map(([key, value]: [string, any]) => (
          <DropdownMenuItem 
            key={key}
            onClick={() => onStatusChange(id, key)}
            className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest cursor-pointer hover:bg-blue-600/10"
          >
            <div className={`w-2 h-2 rounded-full ${value.color.split(' ')[0].replace('text-', 'bg-')}`} />
            {value.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

