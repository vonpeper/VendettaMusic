"use client"

import React, { useState, useEffect, useMemo, useTransition } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  Clock,
  X,
  ShieldCheck,
  BellOff,
  Calendar,
  MapPin,
  Wallet,
  Users,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { createPastShowAction, getEventFormCatalogsAction } from "@/actions/events"
import {
  PAST_SHOW_CITIES,
  PAST_SHOW_DURATIONS,
  calculatePastShowBreakdown,
  calculatePastShowDefaultMusicianPay,
  calculatePastShowDefaultStaffPay,
} from "@/lib/past-show-shared"

export interface PastShowMusicianOption {
  id: string
  name: string
  instrument?: string | null
  isTitular?: boolean | null
}

interface PastShowModalProps {
  onClose: () => void
  musicians?: PastShowMusicianOption[]
  onSuccess?: () => void
}

const MXN = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(v)

const PAYMENT_METHODS = [
  { value: "TRANSFER", label: "Transferencia" },
  { value: "CASH", label: "Efectivo" },
  { value: "CARD", label: "Tarjeta" },
  { value: "OTHER", label: "Otro" },
]

function getMexicoTodayStr(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  } catch {
    return new Date().toISOString().split("T")[0]
  }
}

export function PastShowModal({ onClose, musicians = [], onSuccess }: PastShowModalProps) {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [isPending, startTransition] = useTransition()

  const todayMX = useMemo(() => getMexicoTodayStr(), [])

  // 1. Identificación rápida
  const [clientName, setClientName] = useState("")
  const [clientPhone, setClientPhone] = useState("")

  // 2. Fecha, duración y ubicación
  const [eventDate, setEventDate] = useState("")
  const [durationHours, setDurationHours] = useState<number>(2)
  const [city, setCity] = useState<string>("Metepec")
  const [customLocation, setCustomLocation] = useState("")

  // 3. Finanzas y reparto operativo
  const [clientChargedInput, setClientChargedInput] = useState<string>("")
  const [viaticosInput, setViaticosInput] = useState<string>("0")
  const [providerCostInput, setProviderCostInput] = useState<string>("0")
  const [hasPendingBalance, setHasPendingBalance] = useState<boolean>(false)
  const [pendingBalanceInput, setPendingBalanceInput] = useState<string>("0")
  const [applyIva, setApplyIva] = useState<boolean>(false)
  const [paymentMethod, setPaymentMethod] = useState<string>("TRANSFER")

  // Nómina (autocalculada a $1,200 base por 2h, editable manualmente)
  const [musicianPayOverride, setMusicianPayOverride] = useState<string | null>(null)
  const [staffPayOverride, setStaffPayOverride] = useState<string | null>(null)
  const [selectedMusicianIds, setSelectedMusicianIds] = useState<string[]>([])
  const [showMusicianPicker, setShowMusicianPicker] = useState<boolean>(false)

  // Nota interna
  const [notes, setNotes] = useState("")

  useEffect(() => {
    setMounted(true)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) {
        onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onClose, isPending])

  const defaultMusicianPay = useMemo(() => calculatePastShowDefaultMusicianPay(durationHours), [durationHours])
  const defaultStaffPay = useMemo(() => calculatePastShowDefaultStaffPay(durationHours), [durationHours])

  const musicianPayDisplay = musicianPayOverride !== null ? musicianPayOverride : String(defaultMusicianPay)
  const staffPayDisplay = staffPayOverride !== null ? staffPayOverride : String(defaultStaffPay)

  const parsedMusicianPay = useMemo(() => {
    const n = parseFloat(musicianPayDisplay)
    return !isNaN(n) && n >= 0 ? Math.round(n) : defaultMusicianPay
  }, [musicianPayDisplay, defaultMusicianPay])

  const parsedStaffPay = useMemo(() => {
    const n = parseFloat(staffPayDisplay)
    return !isNaN(n) && n >= 0 ? Math.round(n) : defaultStaffPay
  }, [staffPayDisplay, defaultStaffPay])

  const effectiveMusiciansCount = selectedMusicianIds.length > 0 ? selectedMusicianIds.length : 4

  const breakdown = useMemo(() => {
    const charged = Math.max(0, parseFloat(clientChargedInput) || 0)
    const viaticos = Math.max(0, parseFloat(viaticosInput) || 0)
    const provider = Math.max(0, parseFloat(providerCostInput) || 0)
    const pending = Math.max(0, parseFloat(pendingBalanceInput) || 0)
    const resolvedCity = city === "Otro" ? (customLocation.trim() || "Otro") : city
    const isOutside = resolvedCity !== "Metepec" && resolvedCity !== "Toluca"

    return calculatePastShowBreakdown({
      clientChargedAmount: charged,
      viaticosAmount: viaticos,
      externalProviderCost: provider,
      applyIva,
      hasPendingBalance,
      pendingBalance: pending,
      durationHours,
      musicianPayEach: parsedMusicianPay,
      musiciansCount: effectiveMusiciansCount,
      staffPay: parsedStaffPay,
      isOutsideZone: isOutside,
    })
  }, [
    clientChargedInput,
    viaticosInput,
    providerCostInput,
    applyIva,
    hasPendingBalance,
    pendingBalanceInput,
    durationHours,
    parsedMusicianPay,
    effectiveMusiciansCount,
    parsedStaffPay,
    city,
    customLocation,
  ])

  const toggleMusician = (id: string) => {
    setSelectedMusicianIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    )
  }

  const selectTitulares = () => {
    const titularIds = musicians.filter((m) => m.isTitular).map((m) => m.id)
    if (titularIds.length > 0) {
      setSelectedMusicianIds(titularIds)
    } else {
      setSelectedMusicianIds(musicians.slice(0, 4).map((m) => m.id))
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (clientName.trim().length < 2) {
      toast.error("Ingresa el nombre del cliente, festejo o sede")
      return
    }
    if (!eventDate) {
      toast.error("Selecciona la fecha en que se realizó el show")
      return
    }
    if (eventDate > todayMX) {
      toast.error("La fecha de un show pasado no puede ser posterior a hoy")
      return
    }
    const chargedNum = parseFloat(clientChargedInput)
    if (isNaN(chargedNum) || chargedNum < 0) {
      toast.error("Ingresa un monto cobrado válido ($0 o mayor)")
      return
    }

    startTransition(async () => {
      try {
        const res = await createPastShowAction({
          clientName: clientName.trim(),
          clientPhone: clientPhone.trim() || null,
          eventDate,
          durationHours,
          city,
          customLocation: customLocation.trim() || null,
          eventType: "show",
          clientChargedAmount: chargedNum,
          hasPendingBalance,
          pendingBalance: hasPendingBalance ? Math.max(0, parseFloat(pendingBalanceInput) || 0) : 0,
          viaticosAmount: Math.max(0, parseFloat(viaticosInput) || 0),
          externalProviderCost: Math.max(0, parseFloat(providerCostInput) || 0),
          applyIva,
          musicianPayEach: parsedMusicianPay,
          staffPay: parsedStaffPay,
          musicianIds: selectedMusicianIds,
          paymentMethod,
          notes: notes.trim() || null,
        })

        if (res.success) {
          toast.success(`Show histórico guardado (${res.shortId}) — Sin notificaciones ni calendario`)
          router.refresh()
          onSuccess?.()
          onClose()
        } else {
          toast.error(res.error || "No se pudo registrar el show pasado")
        }
      } catch {
        toast.error("Error de comunicación al guardar el show pasado")
      }
    })
  }

  if (!mounted) return null

  return createPortal(
    <div
      className="admin-theme fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={() => !isPending && onClose()}
    >
      <div
        className="relative w-full max-w-2xl bg-background border border-border rounded-3xl shadow-2xl my-6 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="sticky top-0 z-10 bg-background/95 backdrop-blur-md px-6 py-5 border-b border-border/50 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge
                variant="outline"
                className="text-[10px] font-black uppercase tracking-wider border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 gap-1"
              >
                <BellOff className="w-3 h-3" />
                Zero-Contact · Cero Mensajes
              </Badge>
              <Badge
                variant="outline"
                className="text-[10px] font-bold uppercase tracking-wider border-border/60 text-muted-foreground"
              >
                Sin Google Calendar
              </Badge>
            </div>
            <h2 className="text-xl sm:text-2xl font-heading font-black text-foreground tracking-tight flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-600 shrink-0" />
              Registrar Show Pasado
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Captura histórica ultra-rápida para Eventualidades, Registro Maestro y Finanzas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            aria-label="Cerrar"
            className="p-2 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* 1. IDENTIFICACIÓN RÁPIDA */}
          <div className="space-y-3">
            <div className="text-[11px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
              1. Identificación Rápida
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="past-clientName" className="text-xs font-bold text-foreground">
                  Nombre del Cliente / Festejo / Sede *
                </Label>
                <Input
                  id="past-clientName"
                  autoFocus
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ej. Boda Carlos - Jardín Metepec"
                  className="bg-card border-border/60 text-foreground h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="past-clientPhone" className="text-xs font-bold text-muted-foreground">
                  Teléfono / WhatsApp (Opcional)
                </Label>
                <Input
                  id="past-clientPhone"
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="Opcional"
                  className="bg-card border-border/60 text-foreground h-10"
                />
              </div>
            </div>
          </div>

          {/* 2. FECHA, DURACIÓN Y UBICACIÓN */}
          <div className="space-y-3 pt-2 border-t border-border/40">
            <div className="text-[11px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-600" />
              2. Fecha, Duración y Ubicación
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="past-eventDate" className="text-xs font-bold text-foreground">
                  Fecha del Show *
                </Label>
                <Input
                  id="past-eventDate"
                  type="date"
                  required
                  max={todayMX}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="bg-card border-border/60 text-foreground h-10"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-foreground">Duración del Show</Label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAST_SHOW_DURATIONS.map((h) => {
                    const active = durationHours === h
                    return (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setDurationHours(h)}
                        className={`h-10 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                          active
                            ? "bg-primary text-primary-foreground border-primary shadow-sm"
                            : "bg-card text-foreground border-border/60 hover:bg-muted/60"
                        }`}
                      >
                        {h}h
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                Ubicación / Municipio
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {PAST_SHOW_CITIES.map((c) => {
                  const active = city === c
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCity(c)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? "bg-foreground text-background border-foreground"
                          : "bg-card text-foreground border-border/60 hover:bg-muted/60"
                      }`}
                    >
                      {c}
                    </button>
                  )
                })}
              </div>
              <Input
                value={customLocation}
                onChange={(e) => setCustomLocation(e.target.value)}
                placeholder={
                  city === "Otro"
                    ? "Escribe el municipio / ciudad y sede del evento..."
                    : "Sede / salón (opcional, ej. Hacienda San José)"
                }
                className="bg-card border-border/60 text-foreground h-9 text-xs"
              />
            </div>
          </div>

          {/* 3. FINANZAS Y REPARTO OPERATIVO */}
          <div className="space-y-3 pt-2 border-t border-border/40">
            <div className="text-[11px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              3. Finanzas y Reparto Operativo
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="past-charged" className="text-xs font-bold text-foreground">
                  Monto Cobrado ($ MXN) *
                </Label>
                <Input
                  id="past-charged"
                  type="number"
                  min={0}
                  step="100"
                  required
                  value={clientChargedInput}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setClientChargedInput(e.target.value)}
                  placeholder="Ej. 15000"
                  className="bg-card border-border/60 text-foreground font-mono font-bold h-10"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="past-viaticos" className="text-xs font-bold text-muted-foreground">
                  Viáticos / Fletes ($ MXN)
                </Label>
                <Input
                  id="past-viaticos"
                  type="number"
                  min={0}
                  step="100"
                  value={viaticosInput}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setViaticosInput(e.target.value)}
                  className="bg-card border-border/60 text-foreground font-mono h-10"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="past-provider" className="text-xs font-bold text-muted-foreground">
                  Proveedores Externos ($)
                </Label>
                <Input
                  id="past-provider"
                  type="number"
                  min={0}
                  step="100"
                  value={providerCostInput}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setProviderCostInput(e.target.value)}
                  placeholder="Templete / audio"
                  className="bg-card border-border/60 text-foreground font-mono h-10"
                />
              </div>
            </div>

            {/* Estatus de liquidación, IVA y método */}
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-muted/30 border border-border/40 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-bold text-foreground">
                <input
                  type="checkbox"
                  checked={!hasPendingBalance}
                  onChange={(e) => setHasPendingBalance(!e.target.checked)}
                  className="rounded border-border accent-emerald-600 w-4 h-4"
                />
                <span>Liquidado al 100%</span>
              </label>

              {hasPendingBalance && (
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground font-semibold">Saldo pendiente $:</span>
                  <Input
                    type="number"
                    min={0}
                    max={breakdown.totalAmount}
                    step="100"
                    value={pendingBalanceInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setPendingBalanceInput(e.target.value)}
                    className="w-28 h-8 text-xs font-mono bg-card"
                  />
                </div>
              )}

              <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground ml-auto">
                <input
                  type="checkbox"
                  checked={applyIva}
                  onChange={(e) => setApplyIva(e.target.checked)}
                  className="rounded border-border accent-primary w-3.5 h-3.5"
                />
                <span className="font-semibold">+16% IVA</span>
              </label>

              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                aria-label="Método de pago"
                className="h-8 rounded-lg border border-border/60 bg-card px-2 text-xs font-semibold text-foreground"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Nómina Músicos y Staff */}
            <div className="p-3.5 rounded-2xl bg-card border border-border/60 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="past-musician-pay" className="text-xs font-bold text-foreground">
                      Pago por Músico ($ MXN)
                    </Label>
                    {musicianPayOverride !== null ? (
                      <button
                        type="button"
                        onClick={() => setMusicianPayOverride(null)}
                        className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" /> Auto ({MXN(defaultMusicianPay)})
                      </button>
                    ) : (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        Auto {durationHours}h ($1,200/2h)
                      </span>
                    )}
                  </div>
                  <Input
                    id="past-musician-pay"
                    type="number"
                    min={0}
                    step="50"
                    value={musicianPayDisplay}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setMusicianPayOverride(e.target.value)}
                    className="bg-background border-border/60 font-mono text-sm h-9"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="past-staff-pay" className="text-xs font-bold text-foreground">
                      Pago Staff Audio ($ MXN)
                    </Label>
                    {staffPayOverride !== null ? (
                      <button
                        type="button"
                        onClick={() => setStaffPayOverride(null)}
                        className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" /> Auto ({MXN(defaultStaffPay)})
                      </button>
                    ) : (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        Auto {durationHours}h ($300/hr)
                      </span>
                    )}
                  </div>
                  <Input
                    id="past-staff-pay"
                    type="number"
                    min={0}
                    step="50"
                    value={staffPayDisplay}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setStaffPayOverride(e.target.value)}
                    className="bg-background border-border/60 font-mono text-sm h-9"
                  />
                </div>
              </div>

              {/* Selección opcional de músicos */}
              {musicians.length > 0 && (
                <div className="pt-2 border-t border-border/40">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMusicianPicker((v) => !v)}
                      className="text-xs font-bold text-foreground hover:text-primary flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-primary" />
                      <span>
                        Músicos participantes (opcional:{" "}
                        {selectedMusicianIds.length > 0
                          ? `${selectedMusicianIds.length} seleccionados`
                          : "4 base por default"}
                        )
                      </span>
                      {showMusicianPicker ? (
                        <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={selectTitulares}
                      className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                    >
                      Marcar titulares
                    </button>
                  </div>

                  {showMusicianPicker && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {musicians.map((m) => {
                        const checked = selectedMusicianIds.includes(m.id)
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleMusician(m.id)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                              checked
                                ? "bg-emerald-600/15 border-emerald-600/50 text-emerald-700 dark:text-emerald-300"
                                : "bg-muted/30 border-border/50 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {m.name}
                            {m.instrument ? ` · ${m.instrument}` : ""}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Resumen Operativo En Vivo */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Cliente
                </div>
                <div className="text-sm font-mono font-black text-foreground">
                  {MXN(breakdown.totalAmount)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {breakdown.isFullyPaid ? "Liquidado 100%" : `Saldo: ${MXN(breakdown.pendingBalance)}`}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Base Gravable
                </div>
                <div className="text-sm font-mono font-black text-foreground">
                  {MXN(breakdown.baseGravableShow)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Sin viáticos ni prov.
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Nómina ({breakdown.musiciansCount}m + staff)
                </div>
                <div className="text-sm font-mono font-black text-foreground">
                  {MXN(breakdown.totalPayroll)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {MXN(breakdown.musiciansTotal)} + {MXN(breakdown.staffPay)}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Utilidad Oficina
                </div>
                <div
                  className={`text-base font-mono font-black ${
                    breakdown.realOfficeProfit < 0
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {MXN(breakdown.realOfficeProfit)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Margen: {breakdown.profitMarginPercent}%
                </div>
              </div>
            </div>
          </div>

          {/* 4. NOTA INTERNA BREVE */}
          <div className="space-y-1.5">
            <Label htmlFor="past-notes" className="text-xs font-bold text-muted-foreground">
              Nota interna breve (opcional)
            </Label>
            <textarea
              id="past-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Incidencias, extras en sitio o detalles del acuerdo..."
              className="flex w-full rounded-xl border border-border/60 bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {/* ACCIONES */}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-border/40">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isPending}
              className="h-10 px-5 rounded-xl font-bold text-xs cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="h-10 px-6 rounded-xl font-bold text-xs bg-foreground text-background hover:bg-foreground/90 gap-2 cursor-pointer"
            >
              {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Guardando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Guardar Show Pasado
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export function PastShowButton({
  musicians,
  className,
}: {
  musicians?: PastShowMusicianOption[]
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadedMusicians, setLoadedMusicians] = useState<PastShowMusicianOption[]>(musicians || [])

  const handleOpen = async () => {
    if (loadedMusicians.length > 0 || musicians) {
      if (musicians && loadedMusicians.length === 0) {
        setLoadedMusicians(musicians)
      }
      setOpen(true)
      return
    }
    setLoading(true)
    try {
      const catalogs = await getEventFormCatalogsAction()
      setLoadedMusicians(catalogs.allMusicians || [])
      setOpen(true)
    } catch {
      setOpen(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {open && (
        <PastShowModal
          musicians={musicians || loadedMusicians}
          onClose={() => setOpen(false)}
        />
      )}
      <Button
        type="button"
        variant="outline"
        onClick={handleOpen}
        disabled={loading}
        className={
          className ||
          "border-border/50 bg-card hover:bg-muted/80 text-foreground gap-2 h-11 px-4 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
        }
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <span aria-hidden="true">🕒</span>
        )}
        <span>Registrar Show Pasado</span>
      </Button>
    </>
  )
}
