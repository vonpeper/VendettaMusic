"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Calendar,
  Clock,
  MapPin,
  Phone,
  Mail,
  ExternalLink,
  Pencil,
  Check,
  X,
  Loader2,
  MessageCircle,
  FileText,
  User,
  Users,
  Copy,
  Clock4,
  ArchiveX,
  Volume2
} from "lucide-react"
import { formatDateMX, cn } from "@/lib/utils"
import { formatMexicoDateKey } from "@/lib/financial-helpers"
import { getValidWhatsappPhone, toWaLink } from "@/lib/phone"
import {
  updateBookingIdentityAction,
  toggleBookingClientAudioAction,
  extendBookingProposalAction,
  markBookingNotClosedAction,
} from "@/actions/ventas"
import { MapsStatusBadge } from "./MapsStatusBadge"
import { getMapsStatus, getPinRequestWhatsAppUrl } from "@/lib/viaticos/maps-status"
import { sanitizeMapsUrlInput, toShortGoogleMapsUrl } from "@/lib/locations-shared"
import {
  DRESS_CODE_LABELS_MAP,
  EVENT_TYPE_PRESETS,
  MUSICIAN_GIG_DEFAULT_TEMPLATE,
  deriveOperationalScheduleTimes,
  formatDressCodeLabel,
  formatEventWeekdayDateMX,
  resolveMusicianGigTemplateData,
} from "@/lib/notifications/musician-gig-payload"
import { toast } from "sonner"
import Link from "next/link"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface BookingIdentityLogisticsCardProps {
  bookingId: string
  shortId: string
  status: string
  clientName: string
  clientPhone: string
  clientEmail?: string | null
  requestedDate: Date | string
  startTime: string
  endTime: string
  arrivalTime?: string | null
  setupTime?: string | null
  dressCode?: string | null
  musicianNotes?: string | null
  venueType: string
  guestCount?: number | null
  address: string
  city: string
  state: string
  mapsLink?: string | null
  lat?: number | null
  lng?: number | null
  expiresAt?: Date | string | null
  quoteSentAt?: Date | string | null
  followUpCount?: number
  clientProvidesAudio?: boolean
  clientProvidesContract?: boolean
  preferredGenres?: string | null
  mustPlaySongIds?: string | null
  doNotPlaySongIds?: string | null
  songsLookup?: Array<{ id: string; title: string; artist: string }>
  durationHours: number
}

function getStageMeta(status?: string | null): {
  label: "Por Cotizar" | "Cotizado" | "Confirmado" | "Archivo"
  badgeClass: string
} {
  const s = (status || "").toLowerCase().trim()
  if (["agendado", "confirmado", "confirmed", "completado", "completed"].includes(s)) {
    return {
      label: "Confirmado",
      badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    }
  }
  if (["propuesta_enviada", "cotizado"].includes(s)) {
    return {
      label: "Cotizado",
      badgeClass: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30",
    }
  }
  if (["cancelado", "expirado", "expired", "no_interesado", "no_cerrado"].includes(s)) {
    return {
      label: "Archivo",
      badgeClass: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-500/30",
    }
  }
  return {
    label: "Por Cotizar",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  }
}

function resolveExpiryLabel(
  expiresAt?: Date | string | null,
  quoteSentAt?: Date | string | null,
  stageLabel?: string
): { text: string; toneClass: string; isExpired: boolean } | null {
  if (stageLabel === "Confirmado") return null
  const anchor = expiresAt
    ? new Date(expiresAt)
    : quoteSentAt
      ? new Date(new Date(quoteSentAt).getTime() + 7 * 24 * 60 * 60 * 1000)
      : null
  if (!anchor || isNaN(anchor.getTime())) return null

  const diffMs = anchor.getTime() - Date.now()
  if (diffMs <= 0) {
    const expiredHours = Math.max(1, Math.round(Math.abs(diffMs) / (1000 * 60 * 60)))
    const text = expiredHours >= 24 ? `Vencida (${Math.round(expiredHours / 24)}d)` : `Vencida (${expiredHours}h)`
    return {
      text,
      toneClass: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30",
      isExpired: true,
    }
  }

  const diffHours = diffMs / (1000 * 60 * 60)
  if (diffHours < 24) {
    return {
      text: `Vence en ${Math.max(1, Math.ceil(diffHours))}h`,
      toneClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
      isExpired: false,
    }
  }
  const diffDays = Math.ceil(diffHours / 24)
  return {
    text: `Vence en ${diffDays} ${diffDays === 1 ? "día" : "días"}`,
    toneClass:
      diffDays <= 2
        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
        : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
    isExpired: false,
  }
}

function toDateInputValue(d: Date | string): string {
  return formatMexicoDateKey(d)
}

function buildInitialFormState(props: {
  clientName: string
  clientPhone: string
  clientEmail?: string | null
  requestedDate: Date | string
  startTime: string
  endTime: string
  arrivalTime?: string | null
  setupTime?: string | null
  dressCode?: string | null
  musicianNotes?: string | null
  address: string
  city: string
  state: string
  mapsLink?: string | null
  guestCount?: number | null
  venueType: string
  clientProvidesAudio?: boolean
}) {
  const derived = deriveOperationalScheduleTimes({
    startTime: props.startTime || "21:00",
    arrivalTime: props.arrivalTime,
    setupTime: props.setupTime,
  })
  return {
    clientName: props.clientName || "",
    clientPhone: props.clientPhone || "",
    clientEmail: props.clientEmail || "",
    requestedDate: toDateInputValue(props.requestedDate),
    startTime: props.startTime || "21:00",
    endTime: props.endTime || "23:00",
    arrivalTime: derived.arrivalTime || "",
    setupTime: derived.setupTime || "",
    dressCode: props.dressCode || "",
    musicianNotes: props.musicianNotes || "",
    address: props.address || "",
    city: props.city || "",
    state: props.state || "Estado de México",
    mapsLink: props.mapsLink || "",
    guestCount: props.guestCount ? String(props.guestCount) : "",
    venueType: props.venueType || "privado",
    clientProvidesAudio: Boolean(props.clientProvidesAudio),
  }
}

export function BookingIdentityLogisticsCard({
  bookingId,
  shortId,
  status,
  clientName,
  clientPhone,
  clientEmail,
  requestedDate,
  startTime,
  endTime,
  arrivalTime = "",
  setupTime = "",
  dressCode = "",
  musicianNotes = "",
  venueType,
  guestCount,
  address,
  city,
  state,
  mapsLink,
  lat,
  lng,
  expiresAt,
  quoteSentAt,
  followUpCount = 0,
  clientProvidesAudio = false,
  clientProvidesContract = false,
  preferredGenres = null,
  mustPlaySongIds = null,
  doNotPlaySongIds = null,
  songsLookup = [],
  durationHours,
}: BookingIdentityLogisticsCardProps) {
  const router = useRouter()
  const [isEditing, setIsEditing] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [lifecycleLoading, setLifecycleLoading] = useState<"extend" | "close" | null>(null)
  const [confirmNotClosed, setConfirmNotClosed] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [showMusicianPreview, setShowMusicianPreview] = useState(false)
  const [pricingConfirmModal, setPricingConfirmModal] = useState<{
    payload: Parameters<typeof updateBookingIdentityAction>[0]
    currentFinancials: {
      showBase: number
      viaticos: number
      clientTotal: number
      isOutsideZone: boolean
      hours: number
    }
    proposedFinancials: {
      showBase: number
      viaticos: number
      clientTotal: number
      isOutsideZone: boolean
      hours: number
    }
  } | null>(null)

  const buildPropsForm = () =>
    buildInitialFormState({
      clientName,
      clientPhone,
      clientEmail,
      requestedDate,
      startTime,
      endTime,
      arrivalTime,
      setupTime,
      dressCode,
      musicianNotes,
      address,
      city,
      state,
      mapsLink,
      guestCount,
      venueType,
      clientProvidesAudio,
    })

  const [form, setForm] = useState(buildPropsForm)

  // Mantener sincronizados los datos cuando cambia el folio o tras router.refresh() sin pisar edición activa
  useEffect(() => {
    if (!isEditing) {
      setForm(buildPropsForm())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bookingId,
    clientName,
    clientPhone,
    clientEmail,
    requestedDate,
    startTime,
    endTime,
    arrivalTime,
    setupTime,
    dressCode,
    musicianNotes,
    address,
    city,
    state,
    mapsLink,
    guestCount,
    venueType,
  ])

  const handleStartTimeChange = (newStart: string) => {
    setForm((f) => {
      const prevAuto = deriveOperationalScheduleTimes({ startTime: f.startTime })
      const nextAuto = deriveOperationalScheduleTimes({ startTime: newStart })
      const keepAutoArrival = !f.arrivalTime || f.arrivalTime === prevAuto.arrivalTime
      const keepAutoSetup = !f.setupTime || f.setupTime === prevAuto.setupTime
      return {
        ...f,
        startTime: newStart,
        arrivalTime: keepAutoArrival ? nextAuto.arrivalTime : f.arrivalTime,
        setupTime: keepAutoSetup ? nextAuto.setupTime : f.setupTime,
      }
    })
  }

  const stage = getStageMeta(status)
  const validPhone = getValidWhatsappPhone(form.clientPhone) || form.clientPhone
  const waHref = toWaLink(form.clientPhone) || (form.clientPhone.replace(/\D/g, "").length >= 10 ? `https://wa.me/52${form.clientPhone.replace(/\D/g, "").slice(-10)}` : null)
  const mapsStatus = getMapsStatus(form.mapsLink, lat, lng)
  const pinRequestWaUrl = getPinRequestWhatsAppUrl(form.clientPhone, form.clientName, shortId)
  const expiryMeta = resolveExpiryLabel(expiresAt, quoteSentAt, stage.label)
  const proposalUrl = `https://vendetta.mx/propuesta/${shortId}`

  const [audioToggling, setAudioToggling] = useState(false)

  const handleToggleClientAudio = async () => {
    const nextVal = !form.clientProvidesAudio
    setAudioToggling(true)
    try {
      const res = await toggleBookingClientAudioAction(bookingId, nextVal)
      if (res.success) {
        setForm((f) => ({ ...f, clientProvidesAudio: nextVal }))
        toast.success(
          nextVal
            ? "Audio marcado: Provisto por el Cliente (sincronizado con Evento)"
            : "Audio marcado: Equipo Vendetta incluido (sincronizado con Evento)"
        )
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo actualizar el audio")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setAudioToggling(false)
    }
  }

  const handleExtend48h = async () => {
    setLifecycleLoading("extend")
    try {
      const res = await extendBookingProposalAction(bookingId)
      if (res.success) {
        toast.success("⏳ Prórroga (+48h) aplicada", {
          description: "Vigencia extendida y ventana de cierre automático reiniciada.",
        })
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo otorgar la prórroga")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setLifecycleLoading(null)
    }
  }

  const handleMarkNotClosed = async () => {
    setLifecycleLoading("close")
    try {
      const res = await markBookingNotClosedAction(bookingId)
      if (res.success) {
        toast.success("Folio movido a Archivo (No Cerrado)")
        setConfirmNotClosed(false)
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo cerrar el folio")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setLifecycleLoading(null)
    }
  }

  const effectiveMapsUrl = (() => {
    const resolved = toShortGoogleMapsUrl(
      form.mapsLink,
      form.address && form.address.startsWith("http")
        ? form.address
        : form.city
          ? `${form.address && form.address !== form.city ? `${form.address}, ` : ""}${form.city}, ${form.state || "México"}`
          : form.address
    )
    return resolved || null
  })()

  const submitIdentityUpdate = (
    payload: Parameters<typeof updateBookingIdentityAction>[0]
  ) => {
    startTransition(async () => {
      const res = await updateBookingIdentityAction(payload)
      if (
        res &&
        "requiresPricingConfirmation" in res &&
        res.requiresPricingConfirmation &&
        res.currentFinancials &&
        res.proposedFinancials
      ) {
        setPricingConfirmModal({
          payload,
          currentFinancials: res.currentFinancials,
          proposedFinancials: res.proposedFinancials,
        })
        return
      }

      if (res.success) {
        setPricingConfirmModal(null)
        if ("preservedConfirmedAgreement" in res && res.preservedConfirmedAgreement) {
          toast.success("✅ Guardado conservando intacto el monto comercial aprobado")
        } else if ("tariffUpdated" in res && (res.tariffUpdated || res.viaticosUpdated)) {
          const extras: string[] = []
          if (res.tariffUpdated && typeof res.newBaseAmount === "number") {
            extras.push(`Show ${res.newHours}h: $${res.newBaseAmount.toLocaleString("es-MX")}${res.isOutsideZone ? " (Foráneo +20%)" : ""}`)
          }
          if (res.viaticosUpdated && typeof res.newViaticosAmount === "number") {
            extras.push(`Viáticos: $${res.newViaticosAmount.toLocaleString("es-MX")}`)
          }
          toast.success(`✅ Guardado y tarifas recalculadas (${extras.join(" · ")})`)
        } else {
          toast.success("✅ Guardado y sincronizado en BD")
        }
        setIsEditing(false)
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo guardar los datos")
      }
    })
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.clientName.trim()) {
      toast.error("El nombre del cliente es obligatorio")
      return
    }
    const hasLocationChanged =
      form.address.trim() !== (address || "").trim() ||
      form.city.trim() !== (city || "").trim() ||
      form.state.trim() !== (state || "").trim() ||
      form.mapsLink.trim() !== (mapsLink || "").trim()

    submitIdentityUpdate({
      bookingId,
      clientName: form.clientName.trim(),
      clientPhone: form.clientPhone.trim(),
      clientEmail: form.clientEmail.trim() || null,
      requestedDate: form.requestedDate,
      startTime: form.startTime,
      endTime: form.endTime,
      arrivalTime: form.arrivalTime.trim() || null,
      setupTime: form.setupTime.trim() || null,
      dressCode: form.dressCode.trim() || null,
      musicianNotes: form.musicianNotes.trim() || null,
      address: form.address.trim() || form.city.trim() || "Por definir",
      city: form.city.trim() || "Toluca",
      state: form.state.trim() || "Estado de México",
      mapsLink: sanitizeMapsUrlInput(form.mapsLink) || null,
      guestCount: form.guestCount ? Number(form.guestCount) : 0,
      venueType: form.venueType.trim() || "privado",
      clientProvidesAudio: form.clientProvidesAudio,
      locationChanged: hasLocationChanged,
    })
  }

  const handleCopyProposal = () => {
    navigator.clipboard.writeText(proposalUrl)
    setCopiedLink(true)
    toast.success("Enlace copiado")
    setTimeout(() => setCopiedLink(false), 2000)
  }

  return (
    <Card className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden min-w-0 max-w-full">
      <CardContent className="p-4 sm:p-6 space-y-4 min-w-0 max-w-full">
        {/* Fila superior: Folio + Nombre + Badge de Etapa + Acciones rápidas */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/50 min-w-0 max-w-full">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                <span className="font-mono font-black text-xs sm:text-sm tracking-wider px-2.5 py-0.5 rounded-lg bg-[#6F0D2B]/10 text-[#6F0D2B] dark:text-rose-400 border border-[#6F0D2B]/20">
                  {shortId}
                </span>
                <Badge variant="outline" className={cn("text-[10px] font-black uppercase tracking-wider", stage.badgeClass)}>
                  {stage.label}
                </Badge>
                {expiryMeta && (
                  <Badge variant="outline" className={cn("text-[10px] font-bold", expiryMeta.toneClass)}>
                    <Clock4 className="w-3 h-3 mr-1 shrink-0" />
                    {expiryMeta.text}
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] font-bold",
                    Number(form.guestCount) > 0
                      ? "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30"
                      : "bg-muted text-muted-foreground border-border/60"
                  )}
                >
                  <Users className="w-3 h-3 mr-1 shrink-0" />
                  {Number(form.guestCount) > 0 ? `${form.guestCount} pax` : "Sin aforo"}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] font-bold",
                    form.clientProvidesAudio
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35"
                      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                  )}
                >
                  <Volume2 className="w-3 h-3 mr-1 shrink-0" />
                  {form.clientProvidesAudio ? "Audio Cliente" : "Audio Vendetta"}
                </Badge>
                {followUpCount > 0 && stage.label !== "Confirmado" && (
                  <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted border border-border/50">
                    Toque {Math.min(followUpCount, 2)}/2
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight break-words mt-1">
                {form.clientName}
              </h1>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto min-w-0">
            {waHref && (
              <Button
                size="sm"
                asChild
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-2"
              >
                <a href={waHref} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>WhatsApp</span>
                </a>
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              asChild
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[38px] rounded-xl text-xs font-bold gap-2 border-border"
            >
              <Link href={`/propuesta/${shortId}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Propuesta</span>
              </Link>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyProposal}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[38px] rounded-xl border-border text-xs font-bold gap-2"
              title="Copiar enlace público"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
              <span>{copiedLink ? "Copiado" : "Copiar Link"}</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              asChild
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[38px] rounded-xl text-xs font-bold gap-2 border-red-500/30 text-red-600 hover:bg-red-500/10"
            >
              <a href={`/api/admin/contract/${bookingId}?t=${Date.now()}${(clientProvidesContract || ["pendiente", "pendiente_aprobacion", "propuesta_enviada", "cotizado", "requiere_llamada", "llamada_agendada", "no_cerrado"].includes((status || "").toLowerCase())) ? "&type=quote" : ""}`}>
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>PDF</span>
              </a>
            </Button>

            {!isEditing && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsEditing(true)}
                className="col-span-2 sm:col-span-1 w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[38px] rounded-xl text-xs font-bold gap-2 border-primary/30 text-primary hover:bg-primary/10"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <span>Editar</span>
              </Button>
            )}
          </div>
        </div>

        {/* Vista Edición In-Situ o Lectura Limpia */}
        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-4 animate-in fade-in duration-150 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Nombre del Cliente *</Label>
                <Input
                  value={form.clientName}
                  onChange={(e) => setForm(f => ({ ...f, clientName: e.target.value }))}
                  className="h-9 text-xs rounded-xl"
                  required
                />
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">WhatsApp (10 dígitos) *</Label>
                <Input
                  value={form.clientPhone}
                  onChange={(e) => setForm(f => ({ ...f, clientPhone: e.target.value }))}
                  className="h-9 text-xs font-mono rounded-xl"
                  required
                />
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Email (Opcional)</Label>
                <Input
                  type="email"
                  value={form.clientEmail}
                  onChange={(e) => setForm(f => ({ ...f, clientEmail: e.target.value }))}
                  className="h-9 text-xs rounded-xl"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Fecha del Show *</Label>
                <Input
                  type="date"
                  value={form.requestedDate}
                  onChange={(e) => setForm(f => ({ ...f, requestedDate: e.target.value }))}
                  className="h-9 text-xs font-mono rounded-xl"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2 min-w-0">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-muted-foreground">Inicio Show</Label>
                  <Input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                    className="h-9 text-xs font-mono rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-muted-foreground">Fin Show</Label>
                  <Input
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm(f => ({ ...f, endTime: e.target.value }))}
                    className="h-9 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 min-w-0">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-muted-foreground">Cita y Montaje</Label>
                  <Input
                    type="time"
                    value={form.arrivalTime}
                    onChange={(e) => setForm(f => ({ ...f, arrivalTime: e.target.value }))}
                    className="h-9 text-xs font-mono rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-muted-foreground">Soundcheck</Label>
                  <Input
                    type="time"
                    value={form.setupTime}
                    onChange={(e) => setForm(f => ({ ...f, setupTime: e.target.value }))}
                    className="h-9 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Vestimenta (Músicos)</Label>
                <Input
                  list={`dress-code-presets-${bookingId}`}
                  value={form.dressCode}
                  onChange={(e) => setForm(f => ({ ...f, dressCode: e.target.value }))}
                  placeholder="Formal Negro, Semi-formal, Temática 80s..."
                  className="h-9 text-xs rounded-xl"
                />
                <datalist id={`dress-code-presets-${bookingId}`}>
                  <option value="Formal Negro" />
                  <option value="Semi-formal" />
                  <option value="Temática 80s" />
                  <option value="Formal" />
                  <option value="Formal Casual" />
                  <option value="Rock / Casual" />
                  <option value="Concierto Nocturno" />
                  {Object.keys(DRESS_CODE_LABELS_MAP).map((k) => (
                    <option key={k} value={k} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1 sm:col-span-2 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Notas para Músicos (se envían por WhatsApp)</Label>
                <Input
                  value={form.musicianNotes}
                  onChange={(e) => setForm(f => ({ ...f, musicianNotes: e.target.value }))}
                  placeholder="Ej. Acceso por puerta de servicio, código de vestimenta negro..."
                  className="h-9 text-xs rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 min-w-0">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-muted-foreground">Tipo Evento</Label>
                  <Input
                    list={`event-type-presets-${bookingId}`}
                    value={form.venueType}
                    onChange={(e) => setForm(f => ({ ...f, venueType: e.target.value }))}
                    placeholder="Boda, XV Años, Cumpleaños, Empresarial..."
                    className="h-9 text-xs rounded-xl"
                  />
                  <datalist id={`event-type-presets-${bookingId}`}>
                    {EVENT_TYPE_PRESETS.map((preset) => (
                      <option key={preset} value={preset} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-muted-foreground">Aforo (pax)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={form.guestCount}
                    onChange={(e) => setForm(f => ({ ...f, guestCount: e.target.value }))}
                    className="h-9 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Recinto / Dirección</Label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm(f => ({ ...f, address: e.target.value }))}
                  placeholder="Nombre del salón o dirección"
                  className="h-9 text-xs rounded-xl"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Municipio / Ciudad</Label>
                <Input
                  value={form.city}
                  onChange={(e) => setForm(f => ({ ...f, city: e.target.value }))}
                  placeholder="Metepec, Toluca..."
                  className="h-9 text-xs rounded-xl"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">Estado</Label>
                <Input
                  value={form.state}
                  onChange={(e) => setForm(f => ({ ...f, state: e.target.value }))}
                  placeholder="Estado de México"
                  className="h-9 text-xs rounded-xl"
                />
              </div>

              <div className="space-y-1 sm:col-span-2 lg:col-span-3 min-w-0">
                <Label className="text-[11px] font-bold text-muted-foreground">
                  {stage.label === "Confirmado"
                    ? "Link Google Maps (Evento confirmado: el monto aprobado no cambiará sin tu confirmación)"
                    : "Link Google Maps (Las coordenadas GPS definen automáticamente Local ≤25km vs Foráneo)"}
                </Label>
                <Input
                  value={form.mapsLink}
                  onChange={(e) => setForm(f => ({ ...f, mapsLink: e.target.value }))}
                  placeholder="https://maps.app.goo.gl/... o https://www.google.com/maps/@19.25,-99.60..."
                  className="h-9 text-xs font-mono rounded-xl"
                />
              </div>

              <label className="sm:col-span-2 lg:col-span-3 flex items-center gap-2.5 p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs font-semibold text-foreground cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={form.clientProvidesAudio}
                  onChange={(e) => setForm((f) => ({ ...f, clientProvidesAudio: e.target.checked }))}
                  className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                />
                <span>
                  <strong>Audio PA provisto por el cliente (`clientProvidesAudio`):</strong> Vendetta lleva solo backline; el cliente asume calidad sonora, PA, monitoreo, ingeniero y electricidad.
                </span>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-border/40 min-w-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() => {
                  setForm(buildPropsForm())
                  setIsEditing(false)
                }}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl text-xs gap-2"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Cancelar</span>
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPending}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-4 py-2.5 h-auto rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white gap-2"
              >
                {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{isPending ? "Guardando..." : "Guardar"}</span>
              </Button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs min-w-0 max-w-full">
            <div className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-1 min-w-0 max-w-full">
              <span className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                <Phone className="w-3 h-3 text-primary shrink-0" /> Contacto
              </span>
              <div className="font-mono font-bold text-foreground break-words">{validPhone || "Sin teléfono"}</div>
              {form.clientEmail && (
                <div className="flex items-center gap-1 text-[11px] text-muted-foreground min-w-0">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span className="break-all">{form.clientEmail}</span>
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-1 min-w-0 max-w-full">
              <span className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                <Calendar className="w-3 h-3 text-primary shrink-0" /> Fecha, Horario &amp; Aforo
              </span>
              <div className="font-bold text-foreground capitalize break-words">
                {requestedDate ? formatDateMX(requestedDate, "EEE d MMM yyyy") : "Por definir"}
              </div>
              <div className="font-mono text-[11px] text-muted-foreground flex items-center gap-1 min-w-0">
                <Clock className="w-3 h-3 shrink-0" />
                <span className="break-words">Show: {form.startTime} — {form.endTime} ({durationHours}h)</span>
              </div>
              <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold break-words">
                Cita/Montaje: {form.arrivalTime || "Por definir"} · Soundcheck: {form.setupTime || "Por definir"}
              </div>
              <div className="text-[11px] font-bold text-foreground flex items-center gap-1 pt-0.5 min-w-0">
                <Users className="w-3 h-3 text-violet-500 shrink-0" />
                <span className="break-words">
                  {Number(form.guestCount) > 0
                    ? `${form.guestCount} invitados${form.venueType ? ` · ${form.venueType}` : ""}`
                    : `Sin aforo definido${form.venueType ? ` · ${form.venueType}` : ""}`}
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground break-words">
                Vestimenta: <span className="font-semibold text-foreground">{formatDressCodeLabel(form.dressCode)}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-1.5 min-w-0 max-w-full sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <span className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-amber-500 shrink-0" /> Recinto &amp; Ubicación
                </span>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <MapsStatusBadge mapsLink={form.mapsLink} lat={lat} lng={lng} />
                  {effectiveMapsUrl && (
                    <a
                      href={effectiveMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline shrink-0"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" /> Maps
                    </a>
                  )}
                </div>
              </div>
              <div className="font-bold text-foreground break-words">
                {form.address || "Recinto por definir"}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="text-[11px] text-muted-foreground break-words min-w-0">
                  {[form.city, form.state].filter(Boolean).join(", ") || "Por definir"}
                  {form.guestCount ? ` · ${form.guestCount} pax` : ""}
                  {form.venueType ? ` · ${form.venueType}` : ""}
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
                  <button
                    type="button"
                    disabled={audioToggling}
                    onClick={handleToggleClientAudio}
                    className={cn(
                      "w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight inline-flex items-center justify-center gap-2 px-3 py-2 h-auto rounded-lg border text-[11px] font-bold transition-colors cursor-pointer",
                      form.clientProvidesAudio
                        ? "bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25"
                        : "bg-muted/60 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                    title="Alternar si el cliente provee el audio PA y sincronizar con Evento"
                  >
                    {audioToggling ? <Loader2 className="w-3 h-3 animate-spin shrink-0" /> : <Volume2 className="w-3 h-3 shrink-0" />}
                    <span>{form.clientProvidesAudio ? "Audio: Cliente" : "Audio: Vendetta"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMusicianPreview((v) => !v)}
                    className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight inline-flex items-center justify-center gap-2 px-3 py-2 h-auto rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/20 transition-colors cursor-pointer"
                  >
                    <MessageCircle className="w-3 h-3 shrink-0" />
                    <span>{showMusicianPreview ? "Ocultar Banda" : "WhatsApp Banda"}</span>
                  </button>
                  {mapsStatus.status !== "verified" && pinRequestWaUrl && (
                    <a
                      href={pinRequestWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Pedir Pin por WhatsApp"
                      className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight inline-flex items-center justify-center gap-2 px-3 py-2 h-auto rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-bold hover:bg-amber-500/25 transition-colors"
                    >
                      <MessageCircle className="w-3 h-3 shrink-0" />
                      <span>Pedir Pin</span>
                    </a>
                  )}
                </div>
              </div>
              {form.musicianNotes && (
                <div className="text-[11px] text-foreground/85 bg-amber-500/5 border border-amber-500/20 rounded-lg px-2.5 py-1.5 break-words">
                  <span className="font-bold text-amber-700 dark:text-amber-300">Notas Banda:</span> {form.musicianNotes}
                </div>
              )}
            </div>
          </div>
        )}

        {!isEditing && showMusicianPreview && (
          <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Vista previa del WhatsApp que reciben los músicos convocados
            </div>
            <pre className="text-xs font-sans whitespace-pre-wrap break-words text-foreground/90 leading-relaxed">
              {(() => {
                const vars = resolveMusicianGigTemplateData({
                  musicianName: "[Nombre Músico]",
                  confirmLink: "https://vendetta.mx/c/[musico]-[evento]",
                  formattedDate: form.requestedDate
                    ? formatEventWeekdayDateMX(`${form.requestedDate}T12:00:00-06:00`)
                    : "Por confirmar",
                  booking: {
                    shortId,
                    clientName: form.clientName,
                    venueType: form.venueType,
                    startTime: form.startTime,
                    endTime: form.endTime,
                    arrivalTime: form.arrivalTime,
                    setupTime: form.setupTime,
                    dressCode: form.dressCode,
                    musicianNotes: form.musicianNotes,
                    clientProvidesAudio: form.clientProvidesAudio,
                    preferredGenres,
                    mustPlaySongIds,
                    doNotPlaySongIds,
                    address: form.address,
                    city: form.city,
                    state: form.state,
                    mapsLink: form.mapsLink || null,
                  },
                  songsById: new Map(songsLookup.map((s) => [s.id, { title: s.title, artist: s.artist }])),
                })
                let rendered = MUSICIAN_GIG_DEFAULT_TEMPLATE
                for (const [k, v] of Object.entries(vars)) {
                  rendered = rendered.replace(new RegExp(`{{\\s*${k}\\s*}}`, "g"), v ?? "")
                }
                return rendered
              })()}
            </pre>
          </div>
        )}

        {/* Controles rápidos de Prórroga (+48h) y No Cerrado */}
        {!isEditing && stage.label !== "Confirmado" && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/50 min-w-0 max-w-full">
            <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 min-w-0">
              <Clock4 className="w-3.5 h-3.5 shrink-0 text-primary" />
              <span className="break-words">
                {expiryMeta ? `Vigencia actual: ${expiryMeta.text}` : "Ventana comercial: 7 días al enviar"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={lifecycleLoading !== null}
                onClick={handleExtend48h}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl text-xs font-bold gap-2 border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
              >
                {lifecycleLoading === "extend" ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Clock4 className="w-3.5 h-3.5 shrink-0" />}
                <span>Prórroga +48h</span>
              </Button>

              {stage.label !== "Archivo" && !confirmNotClosed && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={lifecycleLoading !== null}
                  onClick={() => setConfirmNotClosed(true)}
                  className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl text-xs font-bold gap-2 border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                >
                  <ArchiveX className="w-3.5 h-3.5 shrink-0" />
                  <span>No Cerrado</span>
                </Button>
              )}

              {stage.label !== "Archivo" && confirmNotClosed && (
                <div className="flex flex-wrap items-center gap-2 bg-red-500/10 border border-red-500/30 px-2.5 py-2 rounded-xl w-full sm:w-auto min-w-0">
                  <span className="text-[11px] font-bold text-red-600 dark:text-red-400">¿Archivar?</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={lifecycleLoading !== null}
                    onClick={handleMarkNotClosed}
                    className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-[11px] font-bold rounded-lg"
                  >
                    {lifecycleLoading === "close" ? <Loader2 className="w-3 h-3 animate-spin shrink-0" /> : "Confirmar"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={lifecycleLoading !== null}
                    onClick={() => setConfirmNotClosed(false)}
                    className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-[11px] rounded-lg"
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>

      <Dialog
        open={Boolean(pricingConfirmModal)}
        onOpenChange={(open) => {
          if (!open && !isPending) setPricingConfirmModal(null)
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] sm:max-w-lg min-w-0">
          <DialogHeader>
            <DialogTitle className="text-base font-black uppercase tracking-tight break-words">
              Evento Confirmado: ¿Modificar monto?
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed break-words">
              Este evento ya está confirmado. El cambio en el mapa, zona o duración modificaría el acuerdo comercial actual:
            </DialogDescription>
          </DialogHeader>

          {pricingConfirmModal && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs min-w-0">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1 min-w-0">
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Acuerdo Aprobado Actual
                </div>
                <div>Show ({pricingConfirmModal.currentFinancials.hours}h{pricingConfirmModal.currentFinancials.isOutsideZone ? " Foráneo" : " Local"}): <strong>${pricingConfirmModal.currentFinancials.showBase.toLocaleString("es-MX")}</strong></div>
                <div>Viáticos: <strong>${pricingConfirmModal.currentFinancials.viaticos.toLocaleString("es-MX")}</strong></div>
                <div className="pt-1 border-t border-emerald-500/20 font-black text-sm text-foreground">
                  Total Actual: ${pricingConfirmModal.currentFinancials.clientTotal.toLocaleString("es-MX")}
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1 min-w-0">
                <div className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Nuevo Cálculo Detectado
                </div>
                <div>Show ({pricingConfirmModal.proposedFinancials.hours}h{pricingConfirmModal.proposedFinancials.isOutsideZone ? " Foráneo" : " Local"}): <strong>${pricingConfirmModal.proposedFinancials.showBase.toLocaleString("es-MX")}</strong></div>
                <div>Viáticos: <strong>${pricingConfirmModal.proposedFinancials.viaticos.toLocaleString("es-MX")}</strong></div>
                <div className="pt-1 border-t border-amber-500/20 font-black text-sm text-foreground">
                  Nuevo Total: ${pricingConfirmModal.proposedFinancials.clientTotal.toLocaleString("es-MX")}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2 min-w-0">
            <Button
              type="button"
              disabled={isPending || !pricingConfirmModal}
              onClick={() => {
                if (!pricingConfirmModal) return
                submitIdentityUpdate({
                  ...pricingConfirmModal.payload,
                  recalculateConfirmedPricing: false,
                })
              }}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Conservar Acuerdo
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isPending || !pricingConfirmModal}
              onClick={() => {
                if (!pricingConfirmModal) return
                submitIdentityUpdate({
                  ...pricingConfirmModal.payload,
                  recalculateConfirmedPricing: true,
                })
              }}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
            >
              Actualizar Monto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
