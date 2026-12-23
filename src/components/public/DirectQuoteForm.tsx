"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon"
import { submitPublicQuoteAction, saveQuoteDraftAction } from "@/actions/quote-direct"
import { trackGoogleEvent } from "@/components/public/GoogleAnalytics"
import { ESTADOS_MUNICIPIOS } from "@/lib/municipios"
import { toast } from "sonner"
import {
  User,
  Phone,
  Calendar,
  MapPin,
  Users,
  CheckCircle2,
  Loader2,
  Copy,
  Check,
  ArrowRight,
  ArrowLeft,
  PartyPopper,
  Clock,
  AlertCircle,
  Car,
  ShieldCheck,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"

interface DirectQuoteFormProps {
  adminWhatsapp?: string | null
  initialPackage?: string | null
  initialDate?: string | null
  initialMotivo?: string | null
  initialEstado?: string | null
  initialMunicipio?: string | null
}

const MOTIVOS_FESTEJO = [
  "Boda",
  "Corporativo",
  "Cumpleaños",
  "Fiesta Privada",
  "Happening",
  "XV Años",
  "Otro",
]

const AFORO_OPCIONES = [
  { label: "Íntimo 50-80", value: 80 },
  { label: "Salón 120-180", value: 120 },
  { label: "Masivo +300", value: 350 },
]

const DURACION_OPCIONES = [
  { label: "2 hrs Base", hours: 2 },
  { label: "3 hrs", hours: 3 },
  { label: "4 hrs Máx.", hours: 4 },
]

const ESTADOS_DISPONIBLES = [
  "Ciudad de México",
  "Estado de México",
  "Morelos",
  "Querétaro",
  "Guanajuato",
  "Puebla",
  "Hidalgo",
  "Michoacán",
  "Guerrero",
  "Tlaxcala",
  "Otro",
]

const MXN = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(v)

function addHoursToTime(startTime: string, hours: number): string {
  const [hRaw, mRaw] = startTime.split(":").map(Number)
  const h = isNaN(hRaw) ? 21 : hRaw
  const m = isNaN(mRaw) ? 0 : mRaw
  const totalMins = (h * 60 + m + Math.round(hours * 60)) % (24 * 60)
  const endH = String(Math.floor(totalMins / 60)).padStart(2, "0")
  const endM = String(totalMins % 60).padStart(2, "0")
  return `${endH}:${endM}`
}

export function DirectQuoteForm({
  adminWhatsapp,
  initialPackage,
  initialDate,
  initialMotivo,
  initialEstado,
  initialMunicipio,
}: DirectQuoteFormProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const hasTrackedView = useRef(false)
  const hasTrackedStart = useRef(false)

  // Paso 1: Fecha y Ubicación (principales CDMX y EdoMéx/Metepec/Toluca/Valle)
  const [fecha, setFecha] = useState(initialDate || "")
  const [selectedEstado, setSelectedEstado] = useState<string>(() => {
    if (initialEstado) {
      const match = ESTADOS_DISPONIBLES.find((e) => e.toLowerCase() === initialEstado.toLowerCase())
      if (match) return match
    }
    return "Estado de México"
  })
  const [selectedMunicipio, setSelectedMunicipio] = useState<string>(() => {
    if (initialMunicipio) {
      const muniList = ESTADOS_MUNICIPIOS[initialEstado || "Estado de México"] || []
      const match = muniList.find((m) => m.toLowerCase() === initialMunicipio.toLowerCase())
      return match || initialMunicipio
    }
    return "Metepec"
  })
  const [customMunicipio, setCustomMunicipio] = useState<string>("")
  const [lugarReferencia, setLugarReferencia] = useState<string>("")

  // Paso 2: Evento, Aforo y Duración
  const [motivo, setMotivo] = useState<string>(() => {
    if (initialMotivo) {
      const match = MOTIVOS_FESTEJO.find((m) => m.toLowerCase() === initialMotivo.toLowerCase())
      if (match) return match
      return initialMotivo
    }
    return ""
  })
  const [aforoLabel, setAforoLabel] = useState<string>("")
  const [aforo, setAforo] = useState<string>("")
  const [duracionHoras, setDuracionHoras] = useState<number>(2)
  const [showCustomTime, setShowCustomTime] = useState(false)
  const [horaInicio, setHoraInicio] = useState("21:00")
  const horaFin = useMemo(() => addHoursToTime(horaInicio, duracionHoras), [horaInicio, duracionHoras])

  // Paso 3: Datos de Contacto y Aceptación de Identidad Musical
  const [nombre, setNombre] = useState("")
  const [telefono, setTelefono] = useState("")
  const [repertoireAccepted, setRepertoireAccepted] = useState(false)

  // Tracking de vista y primer foco
  useEffect(() => {
    if (!hasTrackedView.current) {
      hasTrackedView.current = true
      trackGoogleEvent("quote_form_view", {
        initial_package: initialPackage || "none",
        initial_motivo: initialMotivo || "none",
      })
    }
  }, [initialPackage, initialMotivo])

  const markFormStarted = () => {
    if (!hasTrackedStart.current) {
      hasTrackedStart.current = true
      trackGoogleEvent("quote_form_start", { step })
    }
  }

  useEffect(() => {
    if (initialMotivo) {
      const match = MOTIVOS_FESTEJO.find((m) => m.toLowerCase() === initialMotivo.toLowerCase())
      if (match) setMotivo(match)
    }
  }, [initialMotivo])

  useEffect(() => {
    if (initialEstado) {
      const match = ESTADOS_DISPONIBLES.find((e) => e.toLowerCase() === initialEstado.toLowerCase())
      if (match) setSelectedEstado(match)
    }
  }, [initialEstado])

  useEffect(() => {
    if (initialMunicipio) {
      const muniList = ESTADOS_MUNICIPIOS[selectedEstado] || []
      const match = muniList.find((m) => m.toLowerCase() === initialMunicipio.toLowerCase())
      setSelectedMunicipio(match || initialMunicipio)
    }
  }, [initialMunicipio, selectedEstado])

  const [inquiryId, setInquiryId] = useState<string | undefined>(undefined)
  const inquiryIdRef = useRef<string | undefined>(undefined)
  const isSubmittingRef = useRef(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submittedData, setSubmittedData] = useState<{
    shortId: string
    nombre: string
    motivo: string
    fecha: string
    horario?: string
    municipio: string
  } | null>(null)
  const [copiedFolio, setCopiedFolio] = useState(false)

  const cleanPhone = telefono.replace(/\D/g, "")
  const isPhoneValid = cleanPhone.length === 10
  const isCustomMuni = selectedMunicipio === "Otro municipio / cotización manual" || selectedEstado === "Otro"

  const [viaticos, setViaticos] = useState<{
    amount: number
    tollCost: number
    fuelCost: number
    isOutsideZone: boolean
    distanceKm: number
    requiresManualQuote: boolean
    description?: string
  } | null>(null)
  const [loadingViaticos, setLoadingViaticos] = useState(false)

  useEffect(() => {
    const cleanRefUrl = lugarReferencia.trim().startsWith("http") ? lugarReferencia.trim() : ""
    const finalMunicipio = isCustomMuni ? customMunicipio.trim() : selectedMunicipio.trim()
    if (!cleanRefUrl && (!finalMunicipio || finalMunicipio.length < 2 || finalMunicipio.includes("cotización manual"))) {
      setViaticos(null)
      return
    }

    let isMounted = true
    const fetchViaticos = async () => {
      setLoadingViaticos(true)
      try {
        const destination = cleanRefUrl || `${finalMunicipio}, ${selectedEstado}`
        const url = cleanRefUrl
          ? `/api/viaticos?destination=${encodeURIComponent(destination)}&mapsLink=${encodeURIComponent(cleanRefUrl)}`
          : `/api/viaticos?destination=${encodeURIComponent(destination)}`
        const resp = await fetch(url)
        const data = await resp.json()
        if (!isMounted) return

        if (resp.ok && !data.error) {
          setViaticos({
            amount: data.viaticosAmount || 0,
            tollCost: data.tollCost || 0,
            fuelCost: data.fuelCost || 0,
            isOutsideZone: data.isOutsideZone ?? (data.viaticosAmount > 0 || data.distanceKm > 25 || !!data.requiresManualQuote),
            distanceKm: data.distanceKm || 0,
            requiresManualQuote: !!data.requiresManualQuote,
            description: data.description,
          })
        } else {
          setViaticos(null)
        }
      } catch {
        if (isMounted) setViaticos(null)
      } finally {
        if (isMounted) setLoadingViaticos(false)
      }
    }

    const timer = setTimeout(fetchViaticos, 350)
    return () => {
      isMounted = false
      clearTimeout(timer)
    }
  }, [selectedMunicipio, customMunicipio, selectedEstado, isCustomMuni, lugarReferencia])

  const handleEstadoChange = (newEstado: string) => {
    markFormStarted()
    setSelectedEstado(newEstado)
    if (newEstado === "Otro") {
      setSelectedMunicipio("Otro municipio / cotización manual")
    } else {
      const muniList = ESTADOS_MUNICIPIOS[newEstado] || []
      setSelectedMunicipio(muniList[0] || "Otro municipio / cotización manual")
    }
  }

  const minDate = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d.toISOString().split("T")[0]
  }, [])

  // Auto-guardado de borrador silencioso al ingresar nombre + teléfono en paso 3
  const draftTimer = useRef<NodeJS.Timeout | null>(null)
  useEffect(() => {
    if (isSubmittingRef.current || submittedData) return
    if (nombre.trim().length >= 3 && isPhoneValid) {
      if (draftTimer.current) clearTimeout(draftTimer.current)
      draftTimer.current = setTimeout(async () => {
        if (isSubmittingRef.current) return
        try {
          const finalMuni = isCustomMuni ? customMunicipio.trim() || undefined : selectedMunicipio
          const res = await saveQuoteDraftAction({
            nombre: nombre.trim(),
            telefono: cleanPhone,
            fecha: fecha || undefined,
            municipio: finalMuni,
            estado: selectedEstado,
            invitados: Number(aforo) > 0 ? Number(aforo) : undefined,
            tipoEvento: motivo || "Evento Privado",
            inquiryId: inquiryIdRef.current,
          })
          if (res.success && res.inquiryId) {
            inquiryIdRef.current = res.inquiryId
            setInquiryId(res.inquiryId)
          }
        } catch {
          // Silencioso
        }
      }, 1200)
    }
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current)
    }
  }, [nombre, cleanPhone, isPhoneValid, fecha, selectedEstado, selectedMunicipio, customMunicipio, isCustomMuni, aforo, motivo, submittedData])

  const handleNextStep1 = () => {
    markFormStarted()
    if (!fecha) {
      trackGoogleEvent("quote_field_error", { field: "fecha", step: 1 })
      toast.error("Selecciona la fecha tentativa de tu evento para verificar disponibilidad.")
      return
    }
    if (isCustomMuni && !customMunicipio.trim()) {
      trackGoogleEvent("quote_field_error", { field: "customMunicipio", step: 1 })
      toast.error("Especifica tu ciudad, municipio o hacienda.")
      return
    }
    trackGoogleEvent("quote_step_complete", { step: 1, estado: selectedEstado, municipio: isCustomMuni ? customMunicipio : selectedMunicipio })
    setStep(2)
  }

  const handleNextStep2 = () => {
    if (!motivo) {
      trackGoogleEvent("quote_field_error", { field: "motivo", step: 2 })
      toast.error("Elige el tipo de evento (Boda, Corporativo, Cumpleaños...).")
      return
    }
    const exactGuests = parseInt(aforo, 10)
    if (isNaN(exactGuests) || exactGuests < 1) {
      trackGoogleEvent("quote_field_error", { field: "invitados", step: 2 })
      toast.error("Indica el número aproximado de invitados.")
      return
    }
    trackGoogleEvent("quote_step_complete", { step: 2, motivo, aforo: exactGuests, horasShow: duracionHoras })
    setStep(3)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmittingRef.current) return

    if (!nombre.trim()) {
      trackGoogleEvent("quote_field_error", { field: "nombre", step: 3 })
      toast.error("Por favor ingresa tu nombre completo.")
      return
    }
    if (!isPhoneValid) {
      trackGoogleEvent("quote_field_error", { field: "telefono", step: 3 })
      toast.error("Ingresa un número de WhatsApp válido de 10 dígitos.")
      return
    }
    if (!repertoireAccepted) {
      trackGoogleEvent("quote_field_error", { field: "repertoire_accepted", step: 3 })
      toast.error("Confirma que entiendes nuestro formato 100% Pop & Rock en vivo antes de enviar.")
      return
    }

    if (draftTimer.current) {
      clearTimeout(draftTimer.current)
      draftTimer.current = null
    }
    isSubmittingRef.current = true
    setIsSubmitting(true)
    try {
      const finalMunicipio = isCustomMuni ? customMunicipio.trim() : selectedMunicipio
      const finalEstado = selectedEstado
      const isUrl =
        lugarReferencia.trim().startsWith("http://") ||
        lugarReferencia.trim().startsWith("https://") ||
        lugarReferencia.trim().includes("maps.app.goo.gl") ||
        lugarReferencia.trim().includes("goo.gl/maps")

      const mapsLink = isUrl ? lugarReferencia.trim() : undefined
      const lugarEvento = lugarReferencia.trim() || undefined

      let pkgLabel: string | undefined = undefined
      if (initialPackage) {
        const p = initialPackage.toLowerCase()
        if (p.includes("essential")) pkgLabel = "Essential"
        else if (p.includes("festival")) pkgLabel = "Festival"
        else pkgLabel = "Experience"
      }

      const res = await submitPublicQuoteAction({
        nombre: nombre.trim(),
        telefono: cleanPhone,
        tipoEvento: motivo || "Evento Privado",
        fecha,
        horaInicio,
        horaFin,
        horasShow: duracionHoras,
        invitados: Math.max(1, parseInt(aforo, 10) || 0),
        estado: finalEstado,
        municipio: finalMunicipio,
        lugarEvento,
        mapsLink,
        paquete: pkgLabel,
        inquiryId: inquiryIdRef.current || inquiryId,
        repertoireAccepted: true,
        viaticos: viaticos
          ? {
              amount: viaticos.amount,
              tollCost: viaticos.tollCost,
              fuelCost: viaticos.fuelCost,
              distanceKm: viaticos.distanceKm,
              requiresManualQuote: viaticos.requiresManualQuote,
            }
          : undefined,
      })

      if (res.success && res.shortId) {
        trackGoogleEvent("generate_lead", {
          form: "quote_direct",
          short_id: res.shortId,
          motivo: motivo || "Evento Privado",
          aforo: Math.max(1, parseInt(aforo, 10) || 0),
          horas_show: duracionHoras,
          is_outside_zone: Boolean(viaticos?.isOutsideZone),
          estado: finalEstado,
        })
        setSubmittedData({
          shortId: res.shortId,
          nombre: res.clientName || nombre.trim(),
          motivo: res.motivo || motivo || "Evento Privado",
          fecha: res.fecha || fecha,
          horario: `${horaInicio} a ${horaFin}`,
          municipio: `${finalMunicipio}, ${finalEstado}`,
        })
        toast.success(`¡Solicitud enviada con éxito! Folio: ${res.shortId}`)
      } else {
        toast.error(res.error || "No se pudo registrar la solicitud. Intenta nuevamente.")
      }
    } catch {
      toast.error("Ocurrió un error inesperado al enviar la solicitud.")
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  const handleCopyFolio = () => {
    if (submittedData?.shortId) {
      navigator.clipboard.writeText(submittedData.shortId)
      setCopiedFolio(true)
      toast.success("Folio copiado")
      setTimeout(() => setCopiedFolio(false), 2500)
    }
  }

  const finalMunicipioLabel = isCustomMuni ? customMunicipio.trim() || "Por definir" : selectedMunicipio

  return (
    <>
      <div className="relative bg-zinc-950/85 border border-white/10 backdrop-blur-2xl rounded-3xl p-4 sm:p-8 shadow-2xl overflow-hidden min-w-0 max-w-full">
        <div className="absolute -top-12 -right-12 w-72 h-72 bg-[#e11d48]/15 blur-[90px] pointer-events-none rounded-full" />
        <div className="absolute -bottom-12 -left-12 w-72 h-72 bg-[#f59e0b]/10 blur-[90px] pointer-events-none rounded-full" />

        {/* Indicador de Progreso 3 Pasos */}
        <div className="relative z-10 mb-6 pb-5 border-b border-white/10 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold mb-2.5 min-w-0">
            <span className="text-[#FF5A5F] uppercase tracking-wider shrink-0">Paso {step} de 3</span>
            <span className="text-gray-400 break-words">
              {step === 1
                ? "Fecha y Zona"
                : step === 2
                  ? "Formato del Show"
                  : "WhatsApp de Envío"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  s <= step ? "bg-gradient-to-r from-[#be123c] to-[#f59e0b]" : "bg-white/10"
                }`}
              />
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="relative z-10 space-y-5">
          {/* PASO 1: FECHA Y UBICACIÓN */}
          {step === 1 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="space-y-2">
                <Label htmlFor="fecha" className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#f59e0b]" /> ¿Cuándo es tu evento? *
                </Label>
                <Input
                  id="fecha"
                  type="date"
                  required
                  min={minDate}
                  value={fecha}
                  onChange={(e) => {
                    markFormStarted()
                    setFecha(e.target.value)
                  }}
                  className="bg-black/50 border-white/15 text-white rounded-xl h-12 focus:border-[#f59e0b] text-sm [color-scheme:dark]"
                />
              </div>

              {/* Accesos rápidos a Zonas Principales */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">
                  Zonas Principales (clic rápido):
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "CDMX", estado: "Ciudad de México", muni: "Miguel Hidalgo" },
                    { label: "Metepec", estado: "Estado de México", muni: "Metepec" },
                    { label: "Toluca", estado: "Estado de México", muni: "Toluca" },
                    { label: "Valle de Bravo", estado: "Estado de México", muni: "Valle de Bravo" },
                    { label: "Cuernavaca", estado: "Morelos", muni: "Cuernavaca" },
                    { label: "Querétaro", estado: "Querétaro", muni: "Querétaro" },
                    { label: "San Miguel de Allende", estado: "Guanajuato", muni: "San Miguel de Allende" },
                  ].map((z) => {
                    const active = selectedEstado === z.estado && selectedMunicipio === z.muni
                    return (
                      <button
                        key={z.label}
                        type="button"
                        onClick={() => {
                          markFormStarted()
                          setSelectedEstado(z.estado)
                          setSelectedMunicipio(z.muni)
                        }}
                        className={`px-3 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer min-w-0 whitespace-normal text-center leading-tight ${
                          active
                            ? "bg-[#FF5A5F] text-white border-[#FF5A5F]"
                            : "bg-white/5 text-gray-300 border-white/15 hover:bg-white/10"
                        }`}
                      >
                        {z.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="estado" className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#f59e0b]" /> Estado *
                  </Label>
                  <select
                    id="estado"
                    value={selectedEstado}
                    onChange={(e) => handleEstadoChange(e.target.value)}
                    className="w-full bg-black/50 border border-white/15 text-white rounded-xl h-12 px-3 text-sm focus:border-[#f59e0b] [color-scheme:dark] outline-none cursor-pointer"
                  >
                    {ESTADOS_DISPONIBLES.map((est) => (
                      <option key={est} value={est} className="bg-zinc-900 text-white">
                        {est}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="municipio" className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#f59e0b]" /> Municipio o Alcaldía *
                  </Label>
                  <select
                    id="municipio"
                    value={selectedMunicipio}
                    onChange={(e) => {
                      markFormStarted()
                      setSelectedMunicipio(e.target.value)
                    }}
                    className="w-full bg-black/50 border border-white/15 text-white rounded-xl h-12 px-3 text-sm focus:border-[#f59e0b] [color-scheme:dark] outline-none cursor-pointer"
                  >
                    {(ESTADOS_MUNICIPIOS[selectedEstado] || ["Otro municipio / cotización manual"]).map((mun) => (
                      <option key={mun} value={mun} className="bg-zinc-900 text-white">
                        {mun}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isCustomMuni && (
                <div className="space-y-1.5">
                  <Label htmlFor="customMunicipio" className="text-[11px] font-bold uppercase tracking-wider text-[#f59e0b]">
                    Especifica tu Ciudad, Municipio o Hacienda *
                  </Label>
                  <Input
                    id="customMunicipio"
                    type="text"
                    required
                    placeholder="Ej. Tepotzotlán, Oaxaca, Acapulco..."
                    value={customMunicipio}
                    onChange={(e) => setCustomMunicipio(e.target.value)}
                    className="bg-black/50 border-white/15 text-white placeholder:text-gray-500 rounded-xl h-12 text-sm"
                  />
                </div>
              )}

              {/* Feedback Inmediato de Cobertura y Viáticos */}
              <div>
                {loadingViaticos ? (
                  <div className="flex items-center gap-2 p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-300">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF5A5F]" />
                    <span>Calculando cobertura y logística para {finalMunicipioLabel}...</span>
                  </div>
                ) : viaticos ? (
                  <div
                    className={`p-4 rounded-xl border transition-all ${
                      !viaticos.isOutsideZone || viaticos.amount === 0
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                        : viaticos.requiresManualQuote
                          ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                          : "bg-[#6F0D2B]/20 border-[#FF5A5F]/40 text-gray-200"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <Car className="w-4 h-4 text-[#FF5A5F] shrink-0 mt-0.5" />
                      <div className="w-full space-y-1">
                        {!viaticos.isOutsideZone || viaticos.amount === 0 ? (
                          <>
                            <span className="font-bold text-sm text-emerald-200 block">
                              ✅ Zona Local — Sin costo de viáticos ($0 MXN)
                            </span>
                            <p className="text-xs text-emerald-300/80">
                              Tu evento está dentro de nuestra cobertura base Toluca / Metepec.
                            </p>
                          </>
                        ) : viaticos.requiresManualQuote ? (
                          <>
                            <span className="font-bold text-sm text-amber-200 block">
                              📍 Gira Foránea (&gt;250 km) — Cobertura en Todo México
                            </span>
                            <p className="text-xs text-amber-300/90">
                              Viáticos estimados de ruta calculados en tu propuesta formal según logística del destino.
                            </p>
                          </>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-xs sm:text-sm text-white">
                                Traslado a {finalMunicipioLabel} (Ida y Vuelta):
                              </span>
                              <span className="font-black text-sm sm:text-base text-[#FF5A5F]">
                                {MXN(viaticos.amount)} MXN
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-300">
                              Cubre casetas ({MXN(viaticos.tollCost)}) y combustible ({MXN(viaticos.fuelCost)}) para unidades de equipo y staff.
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1.5 min-w-0">
                <Button
                  type="button"
                  onClick={handleNextStep1}
                  className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[48px] rounded-2xl bg-gradient-to-r from-[#be123c] via-[#e11d48] to-[#f59e0b] text-white font-black uppercase tracking-wider text-sm hover:opacity-95 shadow-xl shadow-[#e11d48]/25 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Continuar</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Button>
                <p className="text-[11px] text-center text-gray-400">
                  Siguiente: tipo de evento, invitados y duración
                </p>
              </div>
            </div>
          )}

          {/* PASO 2: MOTIVO, AFORO Y DURACIÓN */}
          {step === 2 && (
            <div className="space-y-5 animate-fadeIn min-w-0">
              <div className="space-y-2 min-w-0">
                <Label className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                  <PartyPopper className="w-3.5 h-3.5 text-[#f59e0b] shrink-0" /> ¿Qué tipo de evento celebras? *
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
                  {MOTIVOS_FESTEJO.map((item) => {
                    const isSelected = motivo === item
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setMotivo(item)}
                        className={`min-h-[44px] h-auto px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center text-center leading-tight whitespace-normal min-w-0 transition-all cursor-pointer ${
                          isSelected
                            ? "bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-black border-[#f59e0b] shadow-lg font-black"
                            : "bg-black/40 border-white/10 text-gray-300 hover:bg-white/5 hover:border-white/25"
                        }`}
                      >
                        {item}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2.5 min-w-0">
                <Label htmlFor="invitadosExactos" className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#e11d48] shrink-0" /> Número de Invitados *
                </Label>
                <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2 min-w-0">
                  {AFORO_OPCIONES.map((op) => {
                    const isSelected = aforoLabel === op.label && Number(aforo) === op.value
                    return (
                      <button
                        key={op.label}
                        type="button"
                        onClick={() => {
                          setAforoLabel(op.label)
                          setAforo(String(op.value))
                        }}
                        className={`min-h-[44px] h-auto px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center text-center leading-tight whitespace-normal min-w-0 transition-all cursor-pointer ${
                          isSelected
                            ? "bg-gradient-to-r from-[#e11d48] to-[#be123c] text-white border-[#e11d48] shadow-lg"
                            : "bg-black/40 border-white/10 text-gray-300 hover:bg-white/5"
                        }`}
                      >
                        {op.label}
                      </button>
                    )
                  })}
                </div>
                <Input
                  id="invitadosExactos"
                  type="number"
                  min={1}
                  max={5000}
                  step={1}
                  required
                  placeholder="Invitados aproximados (ej. 80, 120)"
                  value={aforo}
                  onChange={(e) => {
                    setAforoLabel("")
                    setAforo(e.target.value)
                  }}
                  className="bg-black/50 border-white/15 text-white placeholder:text-gray-500 rounded-xl h-11 font-mono text-sm min-w-0"
                />
              </div>

              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <Label className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#f59e0b] shrink-0" /> Duración del Show *
                  </Label>
                  <button
                    type="button"
                    onClick={() => setShowCustomTime((v) => !v)}
                    className="text-[11px] font-bold text-[#FF5A5F] hover:underline cursor-pointer whitespace-normal text-right leading-tight py-1"
                  >
                    {showCustomTime ? "Ocultar hora" : "Hora de inicio"}
                  </button>
                </div>
                <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2 min-w-0">
                  {DURACION_OPCIONES.map((op) => {
                    const isSelected = duracionHoras === op.hours
                    return (
                      <button
                        key={op.hours}
                        type="button"
                        onClick={() => setDuracionHoras(op.hours)}
                        className={`min-h-[44px] h-auto px-2.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center text-center leading-tight whitespace-normal min-w-0 transition-all cursor-pointer ${
                          isSelected
                            ? "bg-white text-black border-white font-black shadow"
                            : "bg-black/40 border-white/10 text-gray-300 hover:bg-white/5"
                        }`}
                      >
                        {op.label}
                      </button>
                    )
                  })}
                </div>

                {showCustomTime && (
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="space-y-1">
                      <Label htmlFor="horaInicio" className="text-[11px] text-gray-400">
                        Hora tentativa de inicio
                      </Label>
                      <Input
                        id="horaInicio"
                        type="time"
                        value={horaInicio}
                        onChange={(e) => setHoraInicio(e.target.value)}
                        className="bg-black/50 border-white/15 text-white rounded-xl h-11 font-mono text-sm [color-scheme:dark]"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] text-gray-400 block">Fin estimado</span>
                      <div className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 flex items-center font-mono text-sm text-emerald-400 font-bold">
                        {horaFin} hrs ({duracionHoras}h)
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="lugarReferencia" className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-gray-400" /> Hacienda, Salón o Link Google Maps
                  </Label>
                  <span className="text-[10px] text-gray-400">Opcional</span>
                </div>
                <Input
                  id="lugarReferencia"
                  type="text"
                  placeholder="Ej. Hacienda San Gabriel o link de Maps"
                  value={lugarReferencia}
                  onChange={(e) => setLugarReferencia(e.target.value)}
                  className="bg-black/50 border-white/15 text-white placeholder:text-gray-500 rounded-xl h-11 text-sm"
                />
              </div>

              <div className="space-y-1.5 pt-2 min-w-0">
                <div className="flex flex-col-reverse sm:flex-row gap-2.5 min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(1)}
                    className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-4 py-2.5 h-auto min-h-[44px] rounded-xl border-white/15 text-gray-300 hover:bg-white/5 font-bold text-xs gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Atrás</span>
                  </Button>
                  <Button
                    type="button"
                    onClick={handleNextStep2}
                    className="w-full sm:w-auto sm:flex-1 min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[48px] rounded-2xl bg-gradient-to-r from-[#be123c] via-[#e11d48] to-[#f59e0b] text-white font-black uppercase tracking-wider text-sm hover:opacity-95 shadow-xl shadow-[#e11d48]/25 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Siguiente</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </Button>
                </div>
                <p className="text-[11px] text-center text-gray-400">
                  Último paso: te enviamos tu propuesta formal por WhatsApp
                </p>
              </div>
            </div>
          )}

          {/* PASO 3: NOMBRE Y WHATSAPP (CIERRE) */}
          {step === 3 && (
            <div className="space-y-5 animate-fadeIn min-w-0">
              {/* Resumen Visual Compacto */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5 text-xs min-w-0 max-w-full">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#FF5A5F]">
                    Resumen de Tu Solicitud
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-[11px] font-bold text-gray-400 hover:text-white underline cursor-pointer py-1 px-1"
                  >
                    Editar
                  </button>
                </div>
                <div className="text-white font-bold break-words">
                  {motivo} · {fecha} · {duracionHoras} hrs en vivo ({aforo ? `${aforo} invitados` : aforoLabel})
                </div>
                <div className="text-gray-400 break-words">
                  Zona: <strong className="text-gray-200">{finalMunicipioLabel}, {selectedEstado}</strong>
                  {viaticos ? (
                    viaticos.amount === 0 ? " • $0 viáticos" : ` • Traslado est. ${MXN(viaticos.amount)}`
                  ) : ""}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="nombre" className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#e11d48]" /> Nombre Completo *
                  </Label>
                  <Input
                    id="nombre"
                    type="text"
                    autoComplete="name"
                    required
                    placeholder="Ej. Mariana González"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    className="bg-black/50 border-white/15 text-white placeholder:text-gray-500 rounded-xl h-12 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="telefono" className="text-xs font-bold uppercase tracking-wider text-gray-200 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#e11d48]" /> WhatsApp (10 dígitos) *
                    </Label>
                    {isPhoneValid && (
                      <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Válido
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-mono text-xs pointer-events-none">
                      <span className="font-bold text-[#e11d48]">+52</span>
                    </div>
                    <Input
                      id="telefono"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      required
                      maxLength={10}
                      placeholder="7221234567"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      className="bg-black/50 border-white/15 text-white placeholder:text-gray-500 rounded-xl h-12 pl-14 font-mono text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  En minutos recibirás tu <strong>propuesta formal con precios y disponibilidad exacta</strong> vía WhatsApp. Cero spam ni compromiso.
                </span>
              </div>

              <label
                htmlFor="repertoireAcceptedCheck"
                className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.04] border border-white/15 hover:border-[#e11d48]/50 transition-colors cursor-pointer min-h-[44px]"
              >
                <input
                  id="repertoireAcceptedCheck"
                  type="checkbox"
                  required
                  checked={repertoireAccepted}
                  onChange={(e) => setRepertoireAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 shrink-0 rounded accent-[#e11d48] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f59e0b]"
                />
                <span className="text-xs text-gray-200 leading-relaxed select-none">
                  Entiendo que Vendetta es una banda <strong>100% Pop &amp; Rock en vivo</strong> (no somos grupo versátil).
                </span>
              </label>

              <div className="space-y-1.5 pt-1 min-w-0">
                <div className="flex flex-col-reverse sm:flex-row gap-2.5 min-w-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(2)}
                    className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-4 py-2.5 h-auto min-h-[44px] rounded-xl border-white/15 text-gray-300 hover:bg-white/5 font-bold text-xs gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Atrás</span>
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full sm:w-auto sm:flex-1 min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[52px] rounded-2xl bg-gradient-to-r from-[#be123c] via-[#e11d48] to-[#f59e0b] text-white font-black uppercase tracking-wider text-sm hover:opacity-95 transition-all shadow-xl shadow-[#e11d48]/25 flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-60 border border-white/20"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                        <span>Generando Folio...</span>
                      </>
                    ) : (
                      <>
                        <span>Recibir Propuesta</span>
                        <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform" />
                      </>
                    )}
                  </Button>
                </div>
                <p className="text-[11px] text-center text-gray-400">
                  Recibirás tu cotización formal y disponibilidad por WhatsApp
                </p>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* MODAL DE CONFIRMACIÓN CON ACCIÓN ACTIVA */}
      <Dialog open={!!submittedData} onOpenChange={() => setSubmittedData(null)}>
        <DialogContent className="bg-zinc-950 border border-white/15 text-white w-[calc(100%-1.5rem)] max-w-lg min-w-0 rounded-3xl p-5 sm:p-8 backdrop-blur-2xl shadow-2xl">
          <DialogHeader className="text-center sm:text-center space-y-3 min-w-0">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-2">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="inline-flex items-center gap-2 mx-auto px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-[#f59e0b] font-black max-w-full">
              <span className="break-words">Folio: {submittedData?.shortId}</span>
              <button
                type="button"
                onClick={handleCopyFolio}
                className="hover:text-white transition-colors cursor-pointer shrink-0 p-1"
                title="Copiar Folio"
                aria-label="Copiar Folio"
              >
                {copiedFolio ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>

            <DialogTitle className="text-2xl sm:text-3xl font-heading font-black uppercase tracking-tight text-white break-words">
              ¡Solicitud Recibida!
            </DialogTitle>

            <DialogDescription className="text-gray-300 text-sm leading-relaxed max-w-sm mx-auto break-words">
              Un productor de Vendetta está confirmando tu fecha y enviará tu propuesta oficial a tu WhatsApp.
            </DialogDescription>
          </DialogHeader>

          <div className="my-5 p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2 text-xs min-w-0">
            <div className="flex justify-between items-center gap-2 text-gray-400 min-w-0">
              <span className="shrink-0">Cliente:</span>
              <span className="text-white font-bold text-right break-words min-w-0">{submittedData?.nombre}</span>
            </div>
            <div className="flex justify-between items-center gap-2 text-gray-400 min-w-0">
              <span className="shrink-0">Evento:</span>
              <span className="text-white font-bold text-right break-words min-w-0">{submittedData?.motivo}</span>
            </div>
            <div className="flex justify-between items-center gap-2 text-gray-400 min-w-0">
              <span className="shrink-0">Fecha:</span>
              <span className="text-white font-bold text-right break-words min-w-0">{submittedData?.fecha}</span>
            </div>
            {submittedData?.horario && (
              <div className="flex justify-between items-center gap-2 text-gray-400 min-w-0">
                <span className="shrink-0">Horario est.:</span>
                <span className="text-white font-mono font-bold text-right break-words min-w-0">{submittedData.horario}</span>
              </div>
            )}
            <div className="flex justify-between items-center gap-2 text-gray-400 min-w-0">
              <span className="shrink-0">Ubicación:</span>
              <span className="text-white font-bold text-right break-words min-w-0">{submittedData?.municipio}</span>
            </div>
          </div>

          <div className="space-y-3 min-w-0">
            {adminWhatsapp && (
              <div className="space-y-1 min-w-0">
                <Button
                  asChild
                  className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black uppercase text-xs tracking-wider gap-2 cursor-pointer shadow-lg shadow-emerald-600/25"
                >
                  <a
                    href={`https://wa.me/${adminWhatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
                      `Hola Vendetta 👋 Acabo de solicitar mi propuesta con Folio ${submittedData?.shortId} para ${submittedData?.motivo} (${submittedData?.fecha} en ${submittedData?.municipio}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                    <span>Abrir WhatsApp</span>
                  </a>
                </Button>
                <p className="text-[11px] text-center text-gray-400">
                  Se abrirá un chat con tu folio {submittedData?.shortId} prellenado
                </p>
              </div>
            )}

            <Button
              type="button"
              variant="ghost"
              onClick={() => setSubmittedData(null)}
              className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl text-gray-400 hover:text-white font-bold text-xs cursor-pointer"
            >
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
