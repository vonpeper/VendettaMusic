"use client"

import React, { useState } from "react"
import { 
  Calendar, 
  Clock, 
  MapPin, 
  Users, 
  Music, 
  Speaker, 
  ShieldCheck, 
  FileText, 
  Download, 
  CheckCircle2, 
  Copy, 
  Check, 
  ExternalLink, 
  MessageCircle, 
  Sparkles, 
  CreditCard, 
  Lock,
  Flame,
  BadgeCheck,
  Loader2,
  Truck,
  Zap,
  Shield,
  Ticket,
  ChevronDown,
  Mic,
  Volume2,
  Radio,
  AlertCircle
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RockBackground } from "@/components/funnel/RockBackground"
import dynamic from "next/dynamic"
import { reportDepositAction } from "@/actions/ventas"
import { formatDateMX } from "@/lib/utils"
import { toast } from "sonner"

const ContractSigner = dynamic(
  () => import("@/components/funnel/ContractSigner").then((mod) => mod.ContractSigner),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center text-slate-500 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-red-600" />
        <span className="text-xs font-bold text-slate-600">Cargando módulo de firma digital...</span>
      </div>
    ),
  }
)

const CEREMONY_TITLE_MAP: Record<string, string> = {
  boda: "Boda Exclusiva",
  xv_anos: "Fiesta de XV Años",
  cumpleanos: "Fiesta de Cumpleaños",
  corporativo: "Evento Corporativo / Empresarial",
  festival: "Festival / Evento Masivo",
  happening: "Happening Musical",
  privado: "Concierto Privado",
  bar: "Presentación en Bar / Venue",
  otro: "Evento Especial",
}

interface LineItem {
  id: string
  description: string
  quantity: number
  unitCost: number
  lineTotal: number
}

interface PremiumClientQuoteViewProps {
  booking: any
  lineItems?: LineItem[]
  globalConfig?: any
  downloadQuoteUrl?: string
  downloadContractUrl?: string
}

export function PremiumClientQuoteView({
  booking,
  lineItems = [],
  globalConfig,
  downloadQuoteUrl,
  downloadContractUrl
}: PremiumClientQuoteViewProps) {
  const [copiedClabe, setCopiedClabe] = useState(false)
  const [copiedAccount, setCopiedAccount] = useState(false)
  const [paymentRefInput, setPaymentRefInput] = useState("")
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false)

  const isAgendado = booking.status === "agendado" || booking.status === "completado"
  const isCancelado = booking.status === "cancelado"
  const isPendiente = booking.status === "pendiente" || !booking.status
  const isClientAudio = Boolean(booking.clientProvidesAudio || booking.event?.clientProvidesAudio)
  const isClientContract = Boolean(booking.clientProvidesContract || booking.event?.clientProvidesContract)
  const isFestivalVenue =
    booking.venueType?.toLowerCase() === "festival" ||
    booking.ceremonyType?.toLowerCase() === "festival"
  const isSigned = !isClientContract && Boolean(
    booking.clientSignature ||
    booking.signedAt ||
    (booking.event?.contracts?.some((c: any) => c.status === "signed"))
  )
  const signedAt = booking.signedAt || (booking.event?.contracts?.find((c: any) => c.status === "signed")?.signedAt)

  const effectiveBandHours = (() => {
    const explicitHours = Number(booking.bandHours || booking.event?.bandHours || 0)
    if (explicitHours > 0) return explicitHours
    if (booking.startTime && booking.endTime) {
      const [sH, sM] = String(booking.startTime).split(":").map(Number)
      const [eH, eM] = String(booking.endTime).split(":").map(Number)
      if (!isNaN(sH) && !isNaN(eH)) {
        let diff = (eH * 60 + (eM || 0)) - (sH * 60 + (sM || 0))
        if (diff < 0) diff += 24 * 60
        if (diff > 0) return Math.round((diff / 60) * 10) / 10
      }
    }
    return 0
  })()
  const showDurationLabel = effectiveBandHours > 0
    ? `${effectiveBandHours} ${effectiveBandHours === 1 ? "hora" : "horas"} de música en vivo`
    : null

  const isReview = booking.paymentStatus === "review" || booking.paymentStatus === "revisar"
  const isPaid = booking.paymentStatus === "paid"

  // Cálculos económicos
  const hasInvoice = Boolean(booking.invoice || booking.event?.invoice)
  const viaticosAmount = Number(booking.viaticosAmount || 0)
  const baseAmount = Number(booking.baseAmount) > 0 
    ? Number(booking.baseAmount) 
    : Math.max(0, (Number(booking.event?.amount) || 0) - viaticosAmount)
  const discountAmount = Number(booking.discountAmount || 0)

  // Subtotal base + viáticos + lineItems - discount
  const lineItemsTotal = lineItems.reduce((acc, item) => acc + Number(item.lineTotal || 0), 0)
  const subtotal = Math.max(0, baseAmount + viaticosAmount + lineItemsTotal - discountAmount)
  const ivaAmount = hasInvoice ? Math.round(subtotal * 0.16 * 100) / 100 : 0
  const totalAmount = subtotal + ivaAmount

  // Anticipo requerido (50% por regla de negocio estricta, o explícito si fue personalizado)
  const explicitDeposit = Number(booking.depositAmount || 0)
  const depositAmount = explicitDeposit > 0 ? explicitDeposit : Math.round(totalAmount * 0.5)
  
  // Abonos completados y saldo pendiente exacto
  const completedPayments = (booking.payments || [])
    .filter((p: any) => p.status === "completed" || p.status === "paid")
    .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
  const remainingAmount = completedPayments > 0 
    ? Math.max(0, totalAmount - completedPayments)
    : Math.max(0, totalAmount - depositAmount)
  const depositPercent = totalAmount > 0 ? Math.round((depositAmount / totalAmount) * 100) : 30
  const remainingPercent = 100 - depositPercent

  const formatMXN = (val: number) => {
    return new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency: "MXN",
      maximumFractionDigits: 0
    }).format(val)
  }

  const handleCopy = (text: string, type: "clabe" | "account") => {
    if (!text) return
    navigator.clipboard.writeText(text)
    if (type === "clabe") {
      setCopiedClabe(true)
      setTimeout(() => setCopiedClabe(false), 2000)
    } else {
      setCopiedAccount(true)
      setTimeout(() => setCopiedAccount(false), 2000)
    }
    toast.success("Copiado al portapapeles")
  }

  const handleReportDeposit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!paymentRefInput.trim()) {
      toast.error("Ingresa la referencia de transferencia o nombre del titular.")
      return
    }

    setIsSubmittingDeposit(true)
    try {
      const res = await reportDepositAction(booking.id, paymentRefInput.trim())
      if (res.success) {
        toast.success("¡Comprobante reportado con éxito! El equipo de Vendetta validará tu anticipo.")
        window.location.reload()
      } else {
        toast.error(res.error || "No se pudo registrar la referencia.")
      }
    } catch {
      toast.error("Error de conexión al enviar el reporte.")
    } finally {
      setIsSubmittingDeposit(false)
    }
  }

  const scrollToPayment = () => {
    const el = document.getElementById("seccion-pago")
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }

  const occasionTitle = booking.customName 
    || CEREMONY_TITLE_MAP[booking.ceremonyType || booking.venueType] 
    || "Concierto de Rock en Vivo"

  const eventDateFormatted = booking.requestedDate
    ? formatDateMX(booking.requestedDate, "EEEE, d 'de' MMMM, yyyy")
    : "Fecha por confirmar"

  const cleanAddressParts = [
    [booking.calle, booking.numero].filter(Boolean).join(" "),
    [booking.colonia, booking.municipio, booking.state].filter(Boolean).join(", ")
  ].filter(p => Boolean(p && p !== "null" && p !== "undefined")).join(" • ")

  const fullAddress = cleanAddressParts 
    || (booking.address && booking.address !== "null" ? booking.address : "")
    || "Por definir con el cliente"

  const destinationCity = booking.city || booking.municipio || "Toluca / Metepec"

  const whatsappMessage = encodeURIComponent(
    `Hola, te contacto desde la cotización oficial con folio *${booking.shortId}* para el evento de *${booking.clientName}* el *${booking.requestedDate ? formatDateMX(booking.requestedDate, "d 'de' MMMM, yyyy") : ""}*. Deseo apartar la fecha.`
  )
  const whatsappUrl = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER 
    ? `https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_NUMBER.replace(/\D/g, "")}?text=${whatsappMessage}`
    : `https://wa.me/5217222417045?text=${whatsappMessage}`

  // -------------------------------------------------------------
  // MÚSICOS & ALINEACIÓN EN ESCENA
  // -------------------------------------------------------------
  const convokedMusicians = (booking.event?.musicians || [])
    .filter((em: any) => em.status !== "rejected" && em.musician?.instrument)
  
  const convokedInstruments = Array.from(new Set(
    convokedMusicians.map((em: any) => em.musician?.instrument?.trim()).filter(Boolean)
  )) as string[]

  const hasConvocation = convokedInstruments.length > 0

  const hasKeyboardConvoked = convokedInstruments.some(inst => 
    inst.toLowerCase().includes("piano") || inst.toLowerCase().includes("teclado")
  )
  const hasKeyboardInLines = lineItems.some(item => 
    item.description.toLowerCase().includes("teclado") || item.description.toLowerCase().includes("piano")
  )
  const includesKeyboard = hasKeyboardConvoked || hasKeyboardInLines

  let musiciansLineupText = ""
  if (hasConvocation) {
    musiciansLineupText = `Alineación confirmada en escena: ${convokedInstruments.join(", ")}.`
  } else if (includesKeyboard) {
    musiciansLineupText = "Alineación en escena: Formación profesional de rock en vivo (Voz líder, guitarras, bajo, batería acústica, teclados y coros)."
  } else {
    musiciansLineupText = "Alineación en escena: Formación profesional de rock en vivo según la convocatoria asignada al evento (Voz líder, guitarras, bajo, batería acústica y coros)."
  }

  // -------------------------------------------------------------
  // RIDER TÉCNICO & PRODUCCIÓN
  // -------------------------------------------------------------
  const isFestivalPkg = Boolean(
    booking.packageName?.toLowerCase().includes("festival") || 
    booking.packageName?.toLowerCase().includes("premium")
  )
  const hasLargeAudio = isFestivalPkg || 
                        (booking.guestCount && booking.guestCount > 300) || 
                        lineItems.some(i => i.description.toLowerCase().includes("line array") || i.description.toLowerCase().includes("audio masivo"))
  
  const hasRobotics = isFestivalPkg || 
                      Boolean(booking.hasRobot) || 
                      lineItems.some(i => i.description.toLowerCase().includes("robótica") || i.description.toLowerCase().includes("robotica"))

  const hasTemplete = Boolean(booking.hasTemplete) || lineItems.some(i => i.description.toLowerCase().includes("templete") || i.description.toLowerCase().includes("escenario"))
  const hasPantalla = Boolean(booking.hasPantalla) || lineItems.some(i => i.description.toLowerCase().includes("pantalla"))
  const hasPista = Boolean(booking.hasPista) || lineItems.some(i => i.description.toLowerCase().includes("pista"))
  const hasRobotLed = Boolean(booking.hasRobot) || lineItems.some(i => i.description.toLowerCase().includes("robot") || i.description.toLowerCase().includes("batucada"))

  const hasAudioIncluded = !isClientAudio
  const hasExtraVendors = lineItems.length > 0 || hasTemplete || hasPantalla || hasPista || hasRobotLed || Boolean(booking.isDjWithTvs)
  const hasAudioOrExtras = hasAudioIncluded || hasExtraVendors

  return (
    <div className="min-h-screen bg-transparent text-slate-950 relative overflow-hidden pb-28 sm:pb-20 font-sans selection:bg-red-600 selection:text-white">
      {/* Fondo Vectorial de Concierto con Malla Acústica Estática Ultra-Ligera */}
      <RockBackground intensity="medium" />

      {/* Contenedor principal con compensación para el navbar fijo (h-20 = 80px) */}
      <div className="container mx-auto px-4 sm:px-6 relative z-10 max-w-5xl pt-24 sm:pt-28 md:pt-32">
        
        {/* ============================================================ */}
        {/* HEADER INSTITUCIONAL: BRANDING, FOLIO & ESTATUS FORMAL */}
        {/* ============================================================ */}
        <header className="mb-6 md:mb-8">
          <div className="bg-white rounded-3xl p-6 sm:p-7 border-2 border-slate-200/90 shadow-lg shadow-slate-200/50 flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
            {/* Acento rojo superior sutil */}
            <div className="h-1 w-full bg-gradient-to-r from-red-600 via-red-500 to-amber-500 absolute top-0 left-0 right-0" />

            {/* Branding Vendetta & Título Formal */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="p-1.5 rounded-xl bg-[#07080D] flex items-center justify-center shrink-0">
                  <img 
                    src="/images/logo-vendetta-2026.webp" 
                    alt="Vendetta Live Music" 
                    width={380}
                    height={116}
                    className="h-10 sm:h-11 w-auto object-contain" 
                  />
                </div>
                <div className="h-7 w-px bg-slate-200 hidden sm:block" />
                <div className="hidden sm:block">
                  <span className="text-[11px] font-black uppercase tracking-[0.2em] text-red-600 block leading-tight">
                    VENDETTA LIVE MUSIC
                  </span>
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                    Producción Integral & Conciertos en Vivo
                  </span>
                </div>
              </div>

              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-slate-900 flex items-center gap-2 flex-wrap">
                  {isAgendado ? (
                    isClientContract ? (
                      <>Estatus de Fecha <span className="text-red-600">&</span> Ficha Técnica</>
                    ) : (
                      <>Contrato Digital <span className="text-red-600">&</span> Estatus de Fecha</>
                    )
                  ) : (
                    <>Cotización Oficial <span className="text-red-600">&</span> Propuesta de Show</>
                  )}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 font-medium max-w-xl leading-relaxed">
                  {isClientContract
                    ? "Propuesta formal con especificaciones técnicas y desglose de inversión. Formalización mediante contrato proporcionado por el cliente."
                    : "Propuesta formal con especificaciones técnicas, desglose de inversión y términos legales de presentación."}
                </p>
              </div>
            </div>

            {/* Credencial de Folio & Estatus Oficial */}
            <div className="flex flex-col md:items-end gap-2 shrink-0 bg-slate-50 p-4 sm:p-4.5 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2">
                {isAgendado ? (
                  <Badge className="bg-emerald-600 text-white border-0 px-3 py-1 text-xs font-black uppercase tracking-wider shadow-sm">
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> {depositAmount > 0 ? "Fecha Confirmada con Anticipo" : "Fecha Confirmada"}
                  </Badge>
                ) : isCancelado ? (
                  <Badge className="bg-red-600 text-white border-0 px-3 py-1 text-xs font-black uppercase tracking-wider">
                    Cancelada
                  </Badge>
                ) : (
                  <Badge className="bg-red-600 text-white border-0 px-3 py-1 text-xs font-black uppercase tracking-wider shadow-sm">
                    <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-300" /> Propuesta Exclusiva
                  </Badge>
                )}
              </div>

              {/* Folio Oficial */}
              <div className="flex items-center gap-2 text-right">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">FOLIO:</span>
                <span className="font-mono font-black text-red-600 text-sm tracking-widest bg-white px-2.5 py-0.5 rounded-lg border border-red-200 shadow-xs">
                  {booking.shortId}
                </span>
              </div>

              <div className="text-[11px] text-slate-500 font-medium">
                Emisión: <strong className="text-slate-800">{formatDateMX(booking.createdAt, "d 'de' MMMM, yyyy")}</strong>
              </div>
            </div>
          </div>

          {/* Banner de Estado para Fechas Confirmadas */}
          {isAgendado && (
            <div className="mt-4 p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-emerald-950 shadow-sm">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-xl bg-emerald-600 text-white shrink-0 shadow-sm">
                  <BadgeCheck className="w-6 h-6" />
                </div>
                <div className="text-xs sm:text-sm space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-emerald-950 font-black text-sm sm:text-base">
                      {depositAmount > 0 
                        ? "¡Evento Confirmado con Anticipo Acreditado!" 
                        : "¡Tu fecha está oficialmente confirmada en la gira de Vendetta!"}
                    </strong>
                    {depositAmount > 0 && (
                      <span className="bg-emerald-600 text-white font-mono font-bold text-xs px-2.5 py-0.5 rounded-md shadow-xs">
                        Anticipo: {formatMXN(depositAmount)} acreditado
                      </span>
                    )}
                  </div>
                  <p className="text-emerald-900 text-xs sm:text-sm leading-relaxed">
                    Tu fecha está oficialmente reservada en la agenda de Vendetta. 
                    {remainingAmount > 0 
                      ? ` Saldo restante a liquidar el día del show: ${formatMXN(remainingAmount)}.` 
                      : ` Monto total liquidado al 100%.`}
                    {" "}
                    {isClientContract
                      ? "A continuación puedes consultar todos los detalles acordados; la formalización legal se realizará mediante el contrato proporcionado por el cliente."
                      : "A continuación puedes consultar todos los detalles acordados y firmar digitalmente tu contrato con plena validez legal."}
                  </p>
                </div>
              </div>
              {!isClientContract && isSigned && downloadContractUrl && (
                <Button size="sm" asChild className="bg-emerald-700 hover:bg-emerald-600 text-white shrink-0 text-xs font-black h-10 rounded-xl px-4 shadow-sm">
                  <a href={downloadContractUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="w-3.5 h-3.5 mr-1.5" /> Descargar Contrato
                  </a>
                </Button>
              )}
            </div>
          )}

          {/* Banner si el comprobante está en revisión */}
          {isReview && !isAgendado && (
            <div className="mt-4 p-5 rounded-2xl bg-amber-50 border-2 border-amber-500/50 flex items-center gap-3.5 text-amber-950 shadow-sm">
              <div className="p-2.5 rounded-xl bg-amber-500 text-white shrink-0 animate-pulse shadow-sm">
                <Clock className="w-5 h-5" />
              </div>
              <div className="text-xs sm:text-sm">
                <strong className="block text-amber-950 font-black text-sm">Comprobante de anticipo en validación</strong>
                Hemos recibido tu referencia <span className="font-mono text-amber-950 font-black bg-white px-2 py-0.5 rounded border border-amber-400">{booking.paymentRef}</span>. Nuestro equipo está corroborando el depósito para confirmar tu fecha de inmediato.
              </div>
            </div>
          )}
        </header>

        {/* Banner Prioritario de Firma Digital de Contrato (Omitido cuando el cliente provee su propio contrato) */}
        <div className="mb-8">
          {isClientContract ? (
            <div className="p-5 rounded-3xl bg-slate-50 border-2 border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm text-slate-900">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-2xl bg-slate-900 text-white shrink-0 shadow-sm">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <Badge className="bg-slate-800 text-white border-0 text-[10px] font-black uppercase tracking-wider mb-1">
                    Contrato del Cliente
                  </Badge>
                  <p className="text-xs sm:text-sm text-slate-700 font-semibold">
                    La formalización legal de este evento se realizará mediante el contrato proporcionado directamente por el cliente (no se requiere firma de contrato digital de Vendetta).
                  </p>
                </div>
              </div>
            </div>
          ) : !isSigned ? (
            <div className="p-6 rounded-3xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 text-white shadow-xl shadow-red-600/20 flex flex-col sm:flex-row sm:items-center justify-between gap-5 relative overflow-hidden">
              <div className="space-y-1 relative z-10">
                <span className="text-[10px] uppercase tracking-widest font-black text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-200" /> Apartado Inmediato de Fecha
                </span>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Asegura y Bloquea tu Fecha en la Gira Vendetta
                </h3>
                <p className="text-xs sm:text-sm text-white/90 max-w-xl">
                  Formaliza la contratación firmando directamente en tu pantalla con plena validez legal.
                </p>
              </div>

              <Button
                type="button"
                size="lg"
                onClick={() => {
                  const el = document.getElementById("modulo-firma-contrato")
                  if (el) el.scrollIntoView({ behavior: "smooth" })
                }}
                className="h-12 px-6 sm:px-8 rounded-2xl bg-white text-black hover:bg-gray-100 font-bold text-xs sm:text-sm uppercase tracking-wider shrink-0 shadow-lg cursor-pointer transition-all hover:scale-[1.02] relative z-10"
              >
                ✍️ Firmar Contrato
              </Button>
            </div>
          ) : (
            <div className="p-5 rounded-3xl bg-emerald-50 border-2 border-emerald-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm text-emerald-950">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-2xl bg-emerald-600 text-white shrink-0 shadow-sm">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <Badge className="bg-emerald-600 text-white border-0 text-[10px] font-black uppercase tracking-wider mb-1">
                    ✅ Contrato Firmado {signedAt ? `el ${formatDateMX(signedAt, "PPP")}` : "Digitalmente"}
                  </Badge>
                  <p className="text-xs text-emerald-950 font-bold">
                    Acuerdo oficial formalizado con plena validez legal y fecha bloqueada en agenda.
                  </p>
                </div>
              </div>

              {downloadContractUrl && (
                <Button
                  asChild
                  className="bg-emerald-700 hover:bg-emerald-600 text-white font-black text-xs h-11 px-5 rounded-xl shadow-sm shrink-0 cursor-pointer"
                >
                  <a href={downloadContractUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="w-4 h-4 mr-1.5" /> Descargar Contrato
                  </a>
                </Button>
              )}
            </div>
          )}
        </div>

        {/* ============================================================ */}
        {/* SECCIÓN 1 (SOLICITADO 1°): DATOS DEL CLIENTE & FICHA DEL EVENTO */}
        {/* ============================================================ */}
        <section className="mb-8 rounded-3xl bg-white border-2 border-slate-200/90 shadow-xl shadow-slate-200/60 p-6 sm:p-8 relative overflow-hidden">
          {/* Acento rojo superior */}
          <div className="h-1.5 w-full bg-red-600 absolute top-0 left-0 right-0" />

          {/* Encabezado de la Ficha del Cliente */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b-2 border-slate-100 relative z-10">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.25em] text-red-600 mb-1">
                <Flame className="w-3.5 h-3.5 text-red-600" />
                1. Datos del Cliente & Ficha de Presentación
              </div>
              <h2 className="text-3xl sm:text-4xl font-black text-slate-950 tracking-tight">
                {booking.clientName}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <Badge className="bg-red-600 text-white border-0 text-xs font-black uppercase tracking-wider px-2.5 py-0.5">
                  {occasionTitle}
                </Badge>
                {booking.customName && booking.customName !== occasionTitle && (
                  <span className="text-xs text-slate-600 font-bold">
                    • <span className="text-slate-900">{booking.customName}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Acciones Rápidas */}
            <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
              {downloadQuoteUrl && (
                <Button size="sm" variant="outline" asChild className="border-2 border-slate-200 hover:bg-slate-100 text-slate-900 font-bold text-xs rounded-xl h-10 px-4">
                  <a href={downloadQuoteUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="w-3.5 h-3.5 mr-1.5 text-red-600" /> Descargar PDF
                  </a>
                </Button>
              )}
              <Button size="sm" asChild className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl h-10 px-4 shadow-md shadow-emerald-700/30">
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp
                </a>
              </Button>
            </div>
          </div>

          {/* Grid de 4 Bloques Principales del Evento (Concert Stage Schedule) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 pt-6 relative z-10">
            {/* 1. Fecha del Concierto */}
            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <Calendar className="w-4 h-4 text-red-600 shrink-0" />
                Fecha del Concierto
              </div>
              <div className="text-base font-black text-slate-950 capitalize leading-snug">
                {eventDateFormatted}
              </div>
              <div className="text-[11px] text-amber-700 font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-600" /> Bloqueo exclusivo de agenda
              </div>
            </div>

            {/* 2. Call Sheet & Horarios */}
            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <Clock className="w-4 h-4 text-red-600 shrink-0" />
                Call Sheet & Horarios
              </div>
              <div className="text-base font-black text-slate-950 leading-snug">
                {booking.startTime && booking.endTime ? `${booking.startTime} a ${booking.endTime} hrs` : "A convenir con cliente"}
              </div>
              <div className="text-[11px] text-slate-600 font-medium space-y-0.5">
                {showDurationLabel && (
                  <div className="font-bold text-slate-800">{showDurationLabel}</div>
                )}
                <div>
                  {isClientAudio
                    ? (booking.setupTime ? `Montaje de backline: ${booking.setupTime} hrs` : "Montaje previo de backline")
                    : (booking.setupTime ? `Soundcheck & montaje: ${booking.setupTime} hrs` : "Soundcheck previo el mismo día")}
                </div>
              </div>
            </div>

            {/* 3. Recinto & Locación */}
            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <MapPin className="w-4 h-4 text-red-600 shrink-0" />
                Recinto / Venue
              </div>
              <div className="text-sm font-bold text-slate-950 leading-snug line-clamp-2" title={fullAddress}>
                {booking.city ? `${booking.city}, ${booking.state}` : fullAddress}
              </div>
              {booking.mapsLink && !booking.mapsLink.includes("vendetta.mx") ? (
                <a 
                  href={booking.mapsLink} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="inline-flex items-center text-[11px] font-black text-red-600 hover:text-red-700 underline pt-0.5"
                >
                  Abrir en Google Maps <ExternalLink className="w-3 h-3 ml-1" />
                </a>
              ) : (
                <div className="text-[11px] text-amber-700 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-lg font-medium inline-block mt-0.5">
                  📍 Dirección exacta y Maps: Pendientes por definir
                </div>
              )}
            </div>

            {/* 4. Formato & Puesta en Escena */}
            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <Users className="w-4 h-4 text-red-600 shrink-0" />
                Puesta en Escena
              </div>
              <div className="text-base font-black text-slate-950 leading-snug">
                {booking.packageName || "Show Completo Vendetta"}
              </div>
              <div className="text-[11px] text-slate-600 font-medium space-y-0.5">
                {showDurationLabel && <div className="font-bold text-slate-800">{showDurationLabel}</div>}
                <div>
                  {booking.guestCount ? `Aforo estimado: ~${booking.guestCount} personas` : "Show de alto impacto"}
                  {isClientAudio ? " • Sin audio PA (cliente)" : ""}
                </div>
              </div>
            </div>
          </div>
        </section>


        {/* ============================================================ */}
        {/* SECCIÓN 2 (SOLICITADO 2°): COSTO, VIÁTICOS & CIERRE DE VENTA */}
        {/* ============================================================ */}
        <section id="seccion-pago" className="mb-8 rounded-3xl bg-white border-2 border-slate-200/90 shadow-xl shadow-slate-200/60 p-6 sm:p-8 relative overflow-hidden">
          {/* Acento rojo superior */}
          <div className="h-1.5 w-full bg-red-600 absolute top-0 left-0 right-0" />

          {/* Encabezado de Inversión */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b-2 border-slate-100 relative z-10">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.25em] text-red-600 mb-1">
                <CreditCard className="w-3.5 h-3.5 text-red-600" />
                2. Inversión Económica & Viáticos
              </div>
              <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-red-600">
                Presupuesto Formal & Desglose de Inversión
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                Precios netos en Moneda Nacional (MXN) • Cero cargos ocultos ni variaciones de última hora.
              </p>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right">
              {hasInvoice ? (
                <Badge variant="outline" className="border-2 border-amber-500 text-amber-800 bg-amber-50 font-black text-xs">
                  Facturación Fiscal (+16% IVA)
                </Badge>
              ) : (
                <span className="font-bold text-slate-700">Precios finales en MXN</span>
              )}
            </div>
          </div>

          {/* -------------------------------------------------------- */}
          {/* TABLA FORMAL / TARJETAS ITEMIZADAS RESPONSIVAS */}
          {/* -------------------------------------------------------- */}
          <div className="mt-6">
            {/* Vista Desktop / Tablet (Tabla de Alto Contraste) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-xs font-black uppercase tracking-wider text-slate-800 bg-slate-50/80">
                    <th className="py-3 px-4 rounded-l-xl">Concepto / Servicio</th>
                    <th className="py-3 px-4">Detalle Operativo</th>
                    <th className="py-3 px-4 text-right rounded-r-xl">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {/* Concepto 1: Show Base */}
                  <tr>
                    <td className="py-4 px-4 font-black text-slate-950">
                      <div className="flex items-center gap-2">
                        <Music className="w-4 h-4 text-red-600 shrink-0" />
                        <span>Presentación Musical en Vivo (Vendetta)</span>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-slate-700 font-medium">
                      {booking.packageName}{showDurationLabel ? ` • ${showDurationLabel}` : ""} • Formación completa de músicos profesionales en vivo{isClientAudio ? " • Sin obligación de audio PA (provisto por el cliente)" : ""}
                    </td>
                    <td className="py-4 px-4 text-right font-black text-slate-950 font-mono text-sm">
                      {formatMXN(baseAmount)}
                    </td>
                  </tr>

                  {/* Concepto 2: Viáticos y Traslado */}
                  <tr>
                    <td className="py-4 px-4 font-black text-slate-950">
                      <div className="flex items-center gap-2">
                        <Truck className="w-4 h-4 text-red-600 shrink-0" />
                        <span>Viáticos, Traslado & Logística Foránea</span>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-slate-700 font-medium">
                      {viaticosAmount > 0 ? (
                        <>Transporte de staff, backline y equipo técnico hacia <strong className="text-slate-950">{destinationCity}</strong></>
                      ) : (
                        <>Logística y traslado local cubiertos dentro de la zona de cobertura</>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right font-black text-slate-950 font-mono text-sm">
                      {viaticosAmount > 0 ? formatMXN(viaticosAmount) : <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded">Incluido</span>}
                    </td>
                  </tr>

                  {/* Conceptos adicionales (lineItems) */}
                  {lineItems.map((item) => (
                    <tr key={item.id}>
                      <td className="py-4 px-4 font-black text-slate-950">
                        <div className="flex items-center gap-2">
                          <Zap className="w-4 h-4 text-red-600 shrink-0" />
                          <span>
                            {item.description}
                            {item.quantity > 1 && (
                              <span className="ml-2 text-[10px] font-bold text-slate-500">
                                (x{item.quantity})
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-4 text-slate-700 font-medium">
                        Concepto adicional solicitado para montaje y producción
                      </td>
                      <td className="py-4 px-4 text-right font-black text-slate-950 font-mono text-sm">
                        {formatMXN(item.lineTotal)}
                      </td>
                    </tr>
                  ))}

                  {/* Descuento si aplica */}
                  {discountAmount > 0 && (
                    <tr className="text-emerald-800 bg-emerald-50/70 font-bold">
                      <td className="py-3 px-4 font-black">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Descuento Especial de Temporada / Cortesía</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-emerald-700">
                        Beneficio comercial aplicado a tu contratación
                      </td>
                      <td className="py-3 px-4 text-right font-black font-mono text-sm text-emerald-800">
                        -{formatMXN(discountAmount)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Vista Móvil: Tarjetas Itemizadas de Alto Contraste */}
            <div className="sm:hidden space-y-3">
              {/* Card 1: Show Base */}
              <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-950 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-red-600" /> Show Musical en Vivo
                  </span>
                  <span className="text-sm font-black font-mono text-slate-950">
                    {formatMXN(baseAmount)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                  {booking.packageName}{showDurationLabel ? ` • ${showDurationLabel}` : ""} • Formación completa de músicos profesionales en vivo{isClientAudio ? " • Sin obligación de audio PA (provisto por el cliente)" : ""}.
                </p>
              </div>

              {/* Card 2: Viáticos */}
              <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-950 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-red-600" /> Viáticos & Traslados
                  </span>
                  <span className="text-sm font-black font-mono text-slate-950">
                    {viaticosAmount > 0 ? formatMXN(viaticosAmount) : <span className="text-emerald-700 font-bold">Incluido</span>}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                  {viaticosAmount > 0 
                    ? `Transporte de staff, backline y equipo hacia ${destinationCity}.` 
                    : "Logística y traslados incluidos en la zona de cobertura."}
                </p>
              </div>

              {/* Adicionales móviles */}
              {lineItems.map((item) => (
                <div key={item.id} className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-950 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-red-600" /> {item.description}
                    </span>
                    <span className="text-sm font-black font-mono text-slate-950">
                      {formatMXN(item.lineTotal)}
                    </span>
                  </div>
                  {item.quantity > 1 && (
                    <p className="text-[11px] text-slate-500 font-bold">
                      Cantidad: {item.quantity} unidades
                    </p>
                  )}
                </div>
              ))}

              {/* Descuento móvil */}
              {discountAmount > 0 && (
                <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-500/40 space-y-1 text-emerald-900">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> Descuento de Cortesía
                    </span>
                    <span className="text-sm font-black font-mono">
                      -{formatMXN(discountAmount)}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800 font-medium">
                    Beneficio especial aplicado directamente a tu cotización.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Bloque de Totales Financieros */}
          <div className="mt-6 pt-6 border-t-2 border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div className="space-y-1.5 text-xs text-slate-600 font-medium max-w-md">
              <div className="flex items-center gap-1.5 text-red-600 font-black">
                <Sparkles className="w-3.5 h-3.5 text-red-600" /> Cotización vigente por 15 días naturales.
              </div>
              <div>• Disponibilidad de fecha sujeta a confirmación del anticipo correspondiente.</div>
              <div>
                {isClientContract
                  ? "• Sin costos sorpresa el día del evento: todo queda estipulado conforme a los términos acordados."
                  : "• Sin costos sorpresa el día del evento: todo queda estipulado formalmente por contrato."}
              </div>
              {hasAudioOrExtras && (
                <div className="pt-1.5">
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 text-[11px] leading-relaxed flex items-start gap-2 font-medium">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-bold text-amber-950">Aviso de Producción:</strong> Los costos y servicios de audio o proveedores adicionales seleccionados están sujetos a disponibilidad de nuestra producción al momento de confirmar con anticipo.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Caja de Inversión Total */}
            <div className="w-full md:w-96 space-y-2.5 bg-emerald-50/80 p-5 sm:p-6 rounded-2xl border-2 border-emerald-500 shadow-lg shadow-emerald-500/10">
              {discountAmount > 0 && (
                <div className="flex justify-between text-xs text-slate-600 font-medium">
                  <span>Precio de Lista:</span>
                  <span className="font-mono text-slate-700 line-through">{formatMXN(baseAmount + viaticosAmount + lineItemsTotal)}</span>
                </div>
              )}
              {discountAmount > 0 && (
                <div className="flex justify-between text-xs font-bold text-emerald-800 bg-emerald-100/90 px-2.5 py-1 rounded-lg">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Descuento Especial:
                  </span>
                  <span className="font-mono font-black">-{formatMXN(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-slate-700 font-medium">
                <span className="font-bold">Subtotal Neto:</span>
                <span className="font-mono text-slate-950 font-black">{formatMXN(subtotal)}</span>
              </div>
              {hasInvoice && (
                <div className="flex justify-between text-xs text-slate-700 font-medium">
                  <span className="font-bold">IVA (16% Fiscal):</span>
                  <span className="font-mono text-slate-950 font-black">{formatMXN(ivaAmount)}</span>
                </div>
              )}
              <div className="pt-3 border-t-2 border-emerald-200 flex justify-between items-baseline">
                <div>
                  <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-emerald-800 block">
                    Inversión Total
                  </span>
                  <span className="text-[10px] text-emerald-700/80 font-mono font-bold">Moneda Nacional (MXN)</span>
                </div>
                <span className="text-3xl sm:text-4xl font-black font-mono text-emerald-600 tracking-tight">
                  {formatMXN(totalAmount)}
                </span>
              </div>
            </div>
          </div>

          {/* -------------------------------------------------------- */}
          {/* ESQUEMA DE PAGO */}
          {/* -------------------------------------------------------- */}
          <div className="mt-8 pt-6 border-t-2 border-slate-100">
            <div className="text-xs font-black uppercase tracking-widest text-red-600 mb-4 flex items-center gap-2">
              <Shield className="w-4 h-4 text-red-600" /> Esquema de Pago Oficial para Bloqueo de Fecha ({depositPercent}% / {remainingPercent}%)
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              {/* Tarjeta 1: Anticipo para Apartar Fecha */}
              <div className="p-6 rounded-2xl bg-red-50/80 border-2 border-red-500 space-y-3 relative overflow-hidden shadow-lg shadow-red-500/10">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-black uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-red-600" /> 1. Anticipo para Congelar Fecha ({depositPercent}%)
                  </div>
                  <Badge className="text-[10px] bg-red-600 text-white font-black uppercase tracking-wider">
                    Paso Inicial
                  </Badge>
                </div>
                <div className="text-3xl sm:text-4xl font-black font-mono text-red-600 tracking-tight">
                  {formatMXN(depositAmount)}
                </div>
                <p className="text-xs text-slate-800 leading-relaxed font-medium">
                  Congela de inmediato tu fecha en nuestra agenda oficial y garantiza la exclusividad total de la banda. No aceptamos otros eventos el mismo día.
                </p>
                <div className="pt-2 text-xs font-black flex items-center gap-1.5">
                  {isPaid ? (
                    <span className="text-emerald-700 flex items-center gap-1 bg-emerald-100 px-2 py-0.5 rounded">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Anticipo Recibido y Confirmado
                    </span>
                  ) : isReview ? (
                    <span className="text-amber-800 flex items-center gap-1 bg-amber-100 px-2 py-0.5 rounded">
                      <Clock className="w-4 h-4 animate-spin text-amber-700" /> Anticipo en Proceso de Verificación
                    </span>
                  ) : (
                    <span className="text-red-700">⚠️ Requerido para apartar y congelar la fecha hoy</span>
                  )}
                </div>
              </div>

              {/* Tarjeta 2: Saldo Restante el Día del Evento */}
              <div className="p-6 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-black uppercase tracking-wider text-slate-700">
                    2. Finiquito el Día del Show ({remainingPercent}%)
                  </div>
                  <Badge variant="outline" className="text-[10px] border-2 border-slate-300 text-slate-700 font-bold">
                    El Día del Show
                  </Badge>
                </div>
                <div className="text-3xl sm:text-4xl font-black font-mono text-slate-900 tracking-tight">
                  {formatMXN(remainingAmount)}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed font-medium">
                  Se liquida el mismo día de la presentación al momento de arribo de la banda al recinto, o mediante transferencia bancaria verificada previa al show.
                </p>
                <div className="pt-2 text-xs text-slate-500 flex items-center gap-1 font-bold">
                  <Lock className="w-3.5 h-3.5 text-slate-600" /> {isClientContract ? "Monto congelado conforme a propuesta sin incrementos." : "Monto congelado por contrato sin incrementos."}
                </div>
              </div>
            </div>
          </div>

          {/* -------------------------------------------------------- */}
          {/* MÓDULO INTERACTIVO DE FORMALIZACIÓN Y FIRMA DE CONTRATO */}
          {/* -------------------------------------------------------- */}
          <div id="modulo-firma-contrato" className="mt-8 pt-6 border-t-2 border-slate-100 space-y-8">
            {isClientContract ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-slate-100 border-2 border-slate-300 text-slate-700">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-lg font-black uppercase tracking-tight text-slate-900">
                        Contrato Provisto por el Cliente
                      </h4>
                      <p className="text-xs text-slate-600 font-medium">
                        La formalización legal de este evento se realizará mediante el contrato proporcionado directamente por el cliente.
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-slate-800 text-white border-0 text-xs font-black uppercase px-3 py-1.5 self-start sm:self-auto">
                    Contrato del Cliente
                  </Badge>
                </div>

                <div className="bg-slate-50 p-5 rounded-2xl border-2 border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                  Para esta presentación, <strong className="text-slate-950">el cliente nos proporcionará su propio contrato</strong> de prestación de servicios. Vendetta no emite ni requiere la firma de un contrato digital propio en este portal.
                </div>
              </div>
            ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-red-50 border-2 border-red-500/30 text-red-600">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-lg font-black uppercase tracking-tight text-red-600">
                      {isSigned ? "Contrato de Prestación de Servicios Formalizado" : "Firma Digital de Contrato de Prestación de Servicios"}
                    </h4>
                    <p className="text-xs text-slate-600 font-medium">
                      {isSigned 
                        ? "Tu contrato fue firmado digitalmente y cuenta con plena validez legal."
                        : "Formaliza tu acuerdo y bloquea tu fecha firmando directamente en tu pantalla."}
                    </p>
                  </div>
                </div>

                {isSigned ? (
                  <Badge className="bg-emerald-600 text-white border-0 text-xs font-black uppercase px-3 py-1.5 self-start sm:self-auto flex items-center gap-1.5 shadow-sm">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Contrato Firmado {signedAt ? `el ${formatDateMX(signedAt, "PPP")}` : ""}
                  </Badge>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold self-start sm:self-auto">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Firma Requerida para Apartar
                  </div>
                )}
              </div>

              <div className="bg-slate-50 p-4 sm:p-6 rounded-2xl border-2 border-slate-200 shadow-sm">
                <ContractSigner 
                  bookingId={booking.id}
                  clientName={booking.clientName}
                  shortId={booking.shortId || ""}
                  isSigned={isSigned}
                  signedAt={signedAt}
                  clientSignature={booking.clientSignature}
                  adminSignature={booking.adminSignature}
                  contractLegalText={
                    (booking.event?.venueType?.toLowerCase() === "bar" || booking.venueType?.toLowerCase() === "bar") 
                      ? (globalConfig?.contractBarLegalText || undefined)
                      : (globalConfig?.contractLegalText || undefined)
                  }
                  eventDate={booking.requestedDate}
                  eventTime={booking.startTime}
                  eventEndTime={booking.endTime}
                  eventAmount={totalAmount}
                  depositAmount={depositAmount}
                  remainingAmount={remainingAmount}
                  bandHours={booking.bandHours || booking.event?.bandHours}
                  packageName={booking.packageName}
                  eventAddress={fullAddress}
                  downloadContractUrl={downloadContractUrl}
                  clientProvidesAudio={isClientAudio}
                />
              </div>
            </div>
            )}

            {/* Si no está pagado, mostramos los Datos Bancarios SPEI & Reporte de Anticipo */}
            {!isPaid && (
              <div className="pt-6 border-t-2 border-slate-200">
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-2.5 rounded-2xl bg-red-50 border-2 border-red-500/30 text-red-600">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-lg font-black uppercase tracking-tight text-red-600">
                      Apartar Fecha Mediante Transferencia SPEI
                    </h4>
                    <p className="text-xs text-slate-600 font-medium">
                      Realiza tu transferencia por el monto de anticipo ({formatMXN(depositAmount)}) y reporta tu comprobante para congelar tu fecha de inmediato.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Datos Bancarios SPEI */}
                  <div className="p-6 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-4 shadow-sm">
                    <div className="text-xs font-black uppercase tracking-widest text-slate-800 flex items-center justify-between">
                      <span>Cuenta Oficial (SPEI)</span>
                      <Badge className="text-[10px] bg-emerald-700 text-white font-black border-0">
                        <CheckCircle2 className="w-3 h-3 mr-1" /> Cuenta Verificada
                      </Badge>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Institución Bancaria:</span>
                        <span className="text-slate-950 font-black text-sm">
                          {globalConfig?.bankName || "BBVA México"}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Beneficiario / Razón Social:</span>
                        <span className="text-slate-950 font-black">
                          {globalConfig?.bankBeneficiary || "Vendetta Live Music"}
                        </span>
                      </div>

                      {globalConfig?.bankAccount && (
                        <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200">
                          <div>
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Número de Cuenta:</span>
                            <span className="font-mono text-slate-950 font-bold">{globalConfig.bankAccount}</span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCopy(globalConfig.bankAccount, "account")}
                            className="text-xs text-slate-600 hover:text-slate-950 h-8"
                          >
                            {copiedAccount ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                          </Button>
                        </div>
                      )}

                      {/* CLABE con botón gigante de 1 toque */}
                      <div className="p-4 rounded-xl bg-red-50 border-2 border-red-500/40 space-y-2">
                        <span className="text-[10px] text-red-600 block uppercase font-black tracking-wider">
                          CLABE Interbancaria (SPEI):
                        </span>
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono text-slate-950 font-black text-sm sm:text-base tracking-wider break-all">
                            {globalConfig?.bankClabe || "012180015487965412"}
                          </span>
                          <Button
                            size="sm"
                            onClick={() => handleCopy(globalConfig?.bankClabe || "012180015487965412", "clabe")}
                            className="bg-red-600 hover:bg-red-500 text-white font-black text-xs rounded-xl h-9 px-3.5 gap-1.5 shrink-0 shadow-md shadow-red-600/30"
                          >
                            {copiedClabe ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            <span>{copiedClabe ? "¡Copiada!" : "Copiar"}</span>
                          </Button>
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 font-medium leading-relaxed pt-2 border-t border-slate-200">
                      Concepto sugerido para tu transferencia: <strong className="text-red-600 font-mono bg-white px-2 py-0.5 rounded border border-red-200">{booking.shortId}</strong>
                    </div>
                  </div>

                  {/* Formulario de Reporte de Anticipo */}
                  <div className="p-6 rounded-2xl bg-white border-2 border-slate-200 space-y-4 flex flex-col justify-between shadow-sm">
                    <div>
                      <h4 className="text-sm font-black uppercase tracking-tight text-red-600 mb-1">
                        Reportar Comprobante Realizado
                      </h4>
                      <p className="text-xs text-slate-600 font-medium leading-relaxed mb-4">
                        Una vez hecha tu transferencia por <strong className="text-slate-950 font-mono font-black">{formatMXN(depositAmount)}</strong>, ingresa tu clave de rastreo, número de autorización o nombre del titular para apartar la fecha.
                      </p>

                      <form onSubmit={handleReportDeposit} className="space-y-4">
                        <div>
                          <Label htmlFor="paymentRef" className="text-xs font-bold text-slate-700 block mb-1.5">
                            Referencia de Transferencia o Nombre del Titular
                          </Label>
                          <Input
                            id="paymentRef"
                            placeholder="Ej: SPEI-892341 / Carlos Cárdenas"
                            value={paymentRefInput}
                            onChange={(e) => setPaymentRefInput(e.target.value)}
                            className="bg-slate-50 border-2 border-slate-200 text-slate-950 placeholder:text-slate-400 rounded-xl h-11 text-xs focus:border-red-600 focus:ring-red-600"
                            required
                          />
                        </div>

                        <Button
                          type="submit"
                          disabled={isSubmittingDeposit}
                          className="w-full h-11 bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-wider text-xs rounded-xl shadow-md shadow-red-600/30 transition-all gap-2"
                        >
                          {isSubmittingDeposit ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" /> Validando...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4" /> Apartar Fecha
                            </>
                          )}
                        </Button>
                      </form>
                    </div>

                    <div className="text-[11px] text-slate-500 font-medium flex items-center gap-2 pt-3 border-t border-slate-100">
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Al reportar tu pago, nuestro sistema reserva tu fecha y te contactamos por WhatsApp de inmediato.</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>


        {/* ============================================================ */}
        {/* SECCIÓN 3 (SOLICITADO 3°): ESPECIFICACIONES TÉCNICAS & RIDER */}
        {/* ============================================================ */}
        <section 
          className="mb-8 rounded-3xl bg-white border-2 border-slate-200/90 shadow-xl shadow-slate-200/60 p-6 sm:p-8 relative overflow-hidden"
        >
          {/* Acento rojo superior */}
          <div className="h-1.5 w-full bg-red-600 absolute top-0 left-0 right-0" />

          {/* Encabezado de Especificaciones */}
          <div className="flex items-center justify-between gap-4 mb-6 pb-4 border-b-2 border-slate-100">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-red-50 border-2 border-red-500/30 text-red-600">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-black uppercase tracking-[0.25em] text-red-600 mb-0.5">
                  3. Ficha Técnica & Producción de Concierto
                </div>
                <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-red-600">
                  Alcance Artístico & Rider Técnico
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  Especificaciones claras y transparentes del show en vivo para garantizar una experiencia de concierto inolvidable.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Pilar 1: Vendetta Live Band en Escena (Stage Plot & Lineup) */}
            <div className="p-6 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-4">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-red-600">
                <Music className="w-4 h-4 text-red-600" /> 1. Vendetta Live Band en Escena
              </div>

              {/* Formación de la Banda con Iconos de Concierto */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Alineación Escénica Oficial:
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-800 font-bold">
                  <div className="flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-red-600 shrink-0" /> Voz Principal & Frontman
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-red-600 shrink-0" /> Guitarras Eléctricas Lead
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-red-600 shrink-0" /> Bajo Eléctrico
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-red-600 shrink-0" /> Batería Acústica
                  </div>
                </div>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed font-medium">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-950">Músicos en escena:</strong> {musiciansLineupText}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-950">Repertorio de estadio:</strong> Lo mejor del Rock y Pop en inglés y español (hits de los 80s, 90s, 2000s y clásicos de estadio).</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-950">Backline propio:</strong>{" "}
                    {isClientAudio
                      ? "Vendetta acude únicamente con su backline e instrumentos propios (batería acústica, amplificadores de guitarra y bajo; sin suministro de audio PA)."
                      : "Batería acústica sonorizada, amplificación de guitarras y bajo de alta fidelidad."}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-950">Coordinación de momentos estelares:</strong> Entrada de anfitriones, vals o temas especiales coordinados previamente.</span>
                </li>
              </ul>
            </div>

            {/* Pilar 2: Producción Técnica & Sonido */}
            <div className="p-6 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-4">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-red-600">
                <Speaker className="w-4 h-4 text-red-600" /> 2. Producción Técnica & Audio
              </div>
              {!isClientAudio ? (
                <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed font-medium">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-950">Sistema de Audio:</strong>{" "}
                      {hasLargeAudio 
                        ? "Sistema de audio profesional de alta potencia calibrado para el aforo y recinto del evento."
                        : "Sistema de audio profesional calibrado para una cobertura equilibrada y clara en el área del show."}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong className="text-slate-950">Microfonía & Captación:</strong> Microfonía profesional para voces, instrumentos y amplificación de la banda en vivo.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-950">Iluminación de Escenario:</strong>{" "}
                      {hasRobotics 
                        ? "Luces robóticas e iluminación RGB para ambientación visual dinámica del área del show."
                        : "Luces de escenario RGB para ambientación visual del área del show."}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong className="text-slate-950">Operación Sonora:</strong> Control y balance de audio en vivo durante la presentación de la banda.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong className="text-slate-950">Garantía de Calidad:</strong> Vendetta cuenta con el equipamiento técnico de audio y operación que la agrupación requiere para la óptima ejecución de su show (en festivales masivos operamos con rider técnico homologado).</span>
                  </li>
                </ul>
              ) : (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 leading-relaxed font-medium">
                    <strong className="text-amber-900 block mb-1">
                      {isFestivalVenue
                        ? "Rider Técnico Homologado (Formato Festival):"
                        : "Audio PA a Cargo del Cliente (Vendetta solo lleva Backline):"}
                    </strong>
                    <p>
                      {isFestivalVenue
                        ? "La banda se presenta con su backline profesional, microfonía y procesadores, operando sobre el sistema PA y consola masiva homologada del festival."
                        : "Vendetta NO suministra ni incluye sistema de audio PA (bocinas principales, subwoofers, consolas ni refuerzo sonoro); únicamente llevará su backline e instrumentos propios. El cliente proporciona el sistema de audio PA y asume la responsabilidad por fallas técnicas, fidelidad y calidad de sonido, limitándose Vendetta exclusivamente a la ejecución musical."}
                    </p>
                  </div>
                  {!isFestivalVenue && (
                    <ul className="space-y-2 text-xs text-slate-700 leading-relaxed font-medium">
                      <li className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span><strong className="text-slate-950">Solo Backline & Instrumentos:</strong> Vendetta acude únicamente con su backline e instrumentos propios para conectarse al sistema de audio PA provisto por el cliente.</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span><strong className="text-slate-950">Responsabilidad Sonora:</strong> El cliente es responsable de las fallas técnicas, fidelidad acústica y calidad del sonido del sistema PA; Vendetta responde únicamente por su ejecución artística.</span>
                      </li>
                      {showDurationLabel && (
                        <li className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span><strong className="text-slate-950">Duración del Show:</strong> {showDurationLabel}.</span>
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Producción Adicional Contratada si aplica */}
          {(hasTemplete || hasPantalla || hasPista || hasRobotLed) && (
            <div className="mt-6 pt-5 border-t-2 border-slate-100">
              <div className="text-xs font-black uppercase tracking-wider text-red-600 mb-3 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-red-600" /> Producción Escénica Adicional Incluida:
              </div>
              <div className="flex flex-wrap gap-2">
                {hasTemplete && (
                  <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1.5 px-3 font-bold">
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> Escenario / Templete Profesional
                  </Badge>
                )}
                {hasPantalla && (
                  <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1.5 px-3 font-bold">
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> Pantalla LED de Alta Definición
                  </Badge>
                )}
                {hasPista && (
                  <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1.5 px-3 font-bold">
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> Pista de Baile Iluminada
                  </Badge>
                )}
                {hasRobotLed && (
                  <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1.5 px-3 font-bold">
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> Show de Robot LED / Batucada
                  </Badge>
                )}
              </div>
            </div>
          )}

          {/* Requerimientos Básicos del Recinto */}
          <div className="mt-6 pt-5 border-t-2 border-slate-100">
            <div className="text-xs font-black uppercase tracking-wider text-slate-700 mb-2.5">
              Requerimientos Técnicos Básicos del Recinto:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="font-black text-slate-950 block mb-0.5">⚡ Energía Eléctrica</span>
                2 contactos 110V aterrizados a no más de 10 metros del área de la banda.
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="font-black text-slate-950 block mb-0.5">📐 Espacio del Show</span>
                Área recomendada mínima de 5m x 4m para instalación y tarima.
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="font-black text-slate-950 block mb-0.5">🚚 Montaje & Carga</span>
                {isClientAudio
                  ? "Acceso vehicular para descarga de instrumentos y backline previo al horario del show."
                  : "Acceso vehicular para descarga de equipo con 2 a 3 horas de anticipación."}
              </div>
            </div>
          </div>

          {hasAudioOrExtras && (
            <div className="mt-6 p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-900 block text-xs uppercase tracking-wider mb-0.5">
                  Disponibilidad de Producción & Proveedores
                </span>
                <p className="text-[11px] text-amber-900/90 leading-relaxed font-medium">
                  Los costos y especificaciones de audio o proveedores adicionales seleccionados para este evento están sujetos a disponibilidad de nuestra producción al momento de formalizar la fecha con el anticipo correspondiente.
                </p>
              </div>
            </div>
          )}
        </section>


        {/* ============================================================ */}
        {/* SECCIÓN 4: GARANTÍAS DE CONFIANZA & RESPALDO (SELLOS DE CIERRE) */}
        {/* ============================================================ */}
        <section 
          className="mb-10 rounded-3xl bg-white border-2 border-slate-200 p-6 text-center space-y-4 shadow-md"
        >
          <div className="text-xs font-black uppercase tracking-[0.25em] text-red-600">
            Compromiso de Calidad & Respaldo Vendetta
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <ShieldCheck className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
              <strong className="block text-slate-950 text-xs sm:text-sm font-black">
                {isClientContract ? "Contrato del Cliente" : "Contrato Legal Formal"}
              </strong>
              <p className="text-[11px] text-slate-600 font-medium">
                {isClientContract
                  ? "Formalizamos tu fecha bajo el contrato y lineamientos proporcionados directamente por el cliente."
                  : "Respaldo legal total de tu fecha con términos claros y sin letras chiquitas."}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <Clock className="w-6 h-6 text-amber-600 mx-auto mb-2" />
              <strong className="block text-slate-950 text-xs sm:text-sm font-black">Puntualidad Absoluta</strong>
              <p className="text-[11px] text-slate-600 font-medium">Montaje y pruebas de sonido realizadas previo a la llegada de tus invitados.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <Sparkles className="w-6 h-6 text-red-600 mx-auto mb-2" />
              <strong className="block text-slate-950 text-xs sm:text-sm font-black">
                {isClientAudio ? "Ejecución Directa" : "Producción Directa"}
              </strong>
              <p className="text-[11px] text-slate-600 font-medium">
                {isClientAudio
                  ? "Backline propio y músicos titulares, sin intermediarios."
                  : "Equipo profesional propio y músicos titulares, sin intermediarios."}
              </p>
            </div>
          </div>
        </section>


        {/* ============================================================ */}
        {/* FOOTER INSTITUCIONAL */}
        {/* ============================================================ */}
        <footer 
          className="pt-6 pb-12 border-t-2 border-slate-200 text-center space-y-3"
        >
          <p className="text-xs text-slate-600 font-bold">
            Vendetta Live Music • Toluca, Metepec, Valle de Bravo, CDMX y alrededores.
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            ProSuite Entertainment © {new Date().getFullYear()}. Todos los derechos reservados.
          </p>
        </footer>

      </div>

      {/* ============================================================ */}
      {/* BARRA FLOTANTE INFERIOR PARA DISPOSITIVOS MÓVILES (STICKY BAR) */}
      {/* ============================================================ */}
      {isPendiente && !isPaid && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 p-3 bg-white/98 border-t-2 border-slate-200 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">
                Anticipo para apartar:
              </span>
              <span className="text-lg font-black font-mono text-red-600 tracking-tight">
                {formatMXN(depositAmount)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={scrollToPayment}
                className="bg-red-600 hover:bg-red-500 text-white font-black text-xs h-10 px-3.5 rounded-xl uppercase tracking-wider shadow-md shadow-red-600/30"
              >
                Apartar Fecha
              </Button>
              <Button
                size="sm"
                asChild
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-10 px-3 rounded-xl shadow-md"
              >
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4" />
                </a>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
