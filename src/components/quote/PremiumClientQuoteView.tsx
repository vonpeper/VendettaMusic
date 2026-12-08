"use client"

import React, { useState, useEffect } from "react"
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
import { computeEventFinancials } from "@/lib/pricing"
import { formatDateMX } from "@/lib/utils"
import { trackGoogleEvent } from "@/components/public/GoogleAnalytics"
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
  providerCost?: number | null
  officeMargin?: number | null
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

  useEffect(() => {
    trackGoogleEvent("proposal_view", {
      short_id: booking.shortId || "",
      status: booking.status || "",
    })
  }, [booking.shortId, booking.status])

  const isAgendado = booking.status === "agendado" || booking.status === "confirmado" || booking.status === "completado"
  const isCancelado = booking.status === "cancelado"
  const isPendiente = !isAgendado && !isCancelado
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

  // Motor Matemático Único y Determinista (Phase 1 & 5)
  const hasInvoice = Boolean(booking.invoice || booking.event?.invoice)
  const viaticosAmount = Number(booking.viaticosAmount || 0)
  const baseAmount = Number(booking.baseAmount) > 0
    ? Number(booking.baseAmount)
    : Math.max(0, (Number(booking.event?.amount) || 0) - viaticosAmount)
  const discountAmount = Number(booking.discountAmount || 0)
  const hasExplicitDeposit =
    booking.depositAmount !== null &&
    booking.depositAmount !== undefined &&
    (Number(booking.depositAmount) > 0 || (booking.depositAmount === 0 && !isPaid))

  const financials = computeEventFinancials({
    baseShowPrice: baseAmount,
    viaticosAmount,
    discountAmount,
    lineItems: lineItems.map(item => ({
      description: item.description,
      quantity: Number(item.quantity || 1),
      unitCost: Number(item.unitCost || 0),
      lineTotal: Number(item.lineTotal || 0),
      providerCost: item.providerCost ?? undefined,
      officeMargin: item.officeMargin ?? undefined,
    })),
    applyIva: hasInvoice,
    depositOverride: hasExplicitDeposit ? Number(booking.depositAmount) : undefined,
  })

  const subtotal = financials.clientSubtotal
  const ivaAmount = financials.ivaAmount
  const totalAmount = financials.clientTotal
  const lineItemsTotal = financials.lineItemsClientTotal
  const depositAmount = financials.depositAmount

  const completedPayments = (booking.payments || [])
    .filter((p: any) => p.status === "completed" || p.status === "paid")
    .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
  const remainingAmount = completedPayments > 0
    ? Math.max(0, totalAmount - completedPayments)
    : financials.balanceDue
  const depositPercent = totalAmount > 0 ? Math.round((depositAmount / totalAmount) * 100) : 50
  const remainingPercent = Math.max(0, 100 - depositPercent)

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
        trackGoogleEvent("proposal_deposit_reported", {
          short_id: booking.shortId || "",
        })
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
    <div className="min-h-screen bg-transparent text-slate-950 relative overflow-x-hidden pb-28 sm:pb-20 font-sans selection:bg-red-600 selection:text-white">
      <RockBackground intensity="medium" />

      {/* Layout de Columna Única Responsiva (max-w-2xl mx-auto px-4 sm:px-6) */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 relative z-10 pt-24 sm:pt-28 md:pt-32 space-y-6 min-w-0">

        {/* HEADER INSTITUCIONAL */}
        <header className="space-y-4 min-w-0">
          <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-slate-200/90 shadow-lg shadow-slate-200/50 space-y-4 relative overflow-hidden min-w-0">
            <div className="h-1 w-full bg-gradient-to-r from-red-600 via-red-500 to-amber-500 absolute top-0 left-0 right-0" />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-1.5 rounded-xl bg-[#07080D] flex items-center justify-center shrink-0">
                  <img
                    src="/images/logo-vendetta-2026.webp"
                    alt="Vendetta Live Music"
                    width={380}
                    height={116}
                    className="h-9 sm:h-10 w-auto object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-black uppercase tracking-[0.18em] text-red-600 block leading-tight truncate">
                    VENDETTA LIVE MUSIC
                  </span>
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block truncate">
                    Producción Integral &amp; Shows
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 shrink-0">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">FOLIO:</span>
                <span className="font-mono font-black text-red-600 text-xs sm:text-sm tracking-wider">
                  {booking.shortId}
                </span>
              </div>
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {isAgendado ? (
                  <Badge className="bg-emerald-600 text-white border-0 px-3 py-1 text-xs font-black uppercase tracking-wider shadow-sm">
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1 shrink-0" /> {depositAmount > 0 ? "Fecha Confirmada con Anticipo" : "Fecha Confirmada"}
                  </Badge>
                ) : isCancelado ? (
                  <Badge className="bg-red-600 text-white border-0 px-3 py-1 text-xs font-black uppercase tracking-wider">
                    Cancelada
                  </Badge>
                ) : (
                  <Badge className="bg-red-600 text-white border-0 px-3 py-1 text-xs font-black uppercase tracking-wider shadow-sm">
                    <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-300 shrink-0" /> Propuesta Exclusiva
                  </Badge>
                )}
                <span className="text-[11px] text-slate-500 font-medium">
                  Emisión: <strong className="text-slate-800">{formatDateMX(booking.createdAt, "d 'de' MMMM, yyyy")}</strong>
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-slate-900 break-words leading-tight">
                {isAgendado ? (
                  isClientContract ? (
                    <>Estatus de Fecha <span className="text-red-600">&amp;</span> Ficha Técnica</>
                  ) : (
                    <>Contrato Digital <span className="text-red-600">&amp;</span> Estatus de Fecha</>
                  )
                ) : (
                  <>Cotización Oficial <span className="text-red-600">&amp;</span> Propuesta de Show</>
                )}
              </h1>

              <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed break-words">
                {isClientContract
                  ? "Propuesta formal con especificaciones técnicas y desglose de inversión. Formalización mediante contrato proporcionado por el cliente."
                  : "Propuesta formal con especificaciones técnicas, desglose de inversión y términos legales de presentación."}
              </p>
            </div>
          </div>

          {isAgendado && (
            <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-500/50 flex flex-col gap-3.5 text-emerald-950 shadow-sm min-w-0">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-emerald-600 text-white shrink-0 shadow-sm">
                  <BadgeCheck className="w-5 h-5" />
                </div>
                <div className="text-xs sm:text-sm space-y-1 min-w-0 flex-1">
                  <strong className="text-emerald-950 font-black text-sm sm:text-base block break-words">
                    {depositAmount > 0
                      ? "¡Evento Confirmado con Anticipo Acreditado!"
                      : "¡Tu fecha está oficialmente confirmada en la gira de Vendetta!"}
                  </strong>
                  {depositAmount > 0 && (
                    <span className="inline-block bg-emerald-600 text-white font-mono font-bold text-xs px-2.5 py-0.5 rounded-md shadow-xs">
                      Anticipo: {formatMXN(depositAmount)} acreditado
                    </span>
                  )}
                  <p className="text-emerald-900 text-xs sm:text-sm leading-relaxed break-words">
                    Tu fecha está oficialmente reservada en la agenda de Vendetta.{" "}
                    {remainingAmount > 0
                      ? `Saldo restante a liquidar el día del show: ${formatMXN(remainingAmount)}.`
                      : "Monto total liquidado al 100%."}{" "}
                    {isClientContract
                      ? "La formalización legal se realizará mediante el contrato proporcionado por el cliente."
                      : "Puedes consultar tus detalles y firmar digitalmente tu contrato con plena validez legal."}
                  </p>
                </div>
              </div>
              {!isClientContract && isSigned && downloadContractUrl && (
                <Button size="sm" asChild className="bg-emerald-700 hover:bg-emerald-600 text-white w-full sm:w-auto text-xs font-black h-10 rounded-xl px-4 shadow-sm">
                  <a href={downloadContractUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="w-3.5 h-3.5 mr-1.5" /> Descargar Contrato
                  </a>
                </Button>
              )}
            </div>
          )}

          {isReview && !isAgendado && (
            <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-500/50 flex items-start gap-3 text-amber-950 shadow-sm min-w-0">
              <div className="p-2.5 rounded-xl bg-amber-500 text-white shrink-0 animate-pulse shadow-sm">
                <Clock className="w-5 h-5" />
              </div>
              <div className="text-xs sm:text-sm min-w-0 flex-1 break-words">
                <strong className="block text-amber-950 font-black text-sm">Comprobante de anticipo en validación</strong>
                Hemos recibido tu referencia <span className="font-mono text-amber-950 font-black bg-white px-2 py-0.5 rounded border border-amber-400 break-all">{booking.paymentRef}</span>. Nuestro equipo está corroborando el depósito para confirmar tu fecha de inmediato.
              </div>
            </div>
          )}
        </header>

        {/* BANNER PRIORITARIO DE FIRMA DIGITAL */}
        <div className="min-w-0">
          {isClientContract ? (
            <div className="p-5 rounded-3xl bg-slate-50 border-2 border-slate-200 flex items-start gap-3.5 shadow-sm text-slate-900 min-w-0">
              <div className="p-2.5 rounded-2xl bg-slate-900 text-white shrink-0 shadow-sm">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <Badge className="bg-slate-800 text-white border-0 text-[10px] font-black uppercase tracking-wider mb-1">
                  Contrato del Cliente
                </Badge>
                <p className="text-xs sm:text-sm text-slate-700 font-semibold break-words">
                  La formalización legal de este evento se realizará mediante el contrato proporcionado directamente por el cliente.
                </p>
              </div>
            </div>
          ) : !isSigned ? (
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 text-white shadow-xl shadow-red-600/20 flex flex-col gap-4 relative overflow-hidden min-w-0">
              <div className="space-y-1 min-w-0">
                <span className="text-[10px] uppercase tracking-widest font-black text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" /> Apartado Inmediato de Fecha
                </span>
                <h3 className="text-xl font-black tracking-tight text-white break-words">
                  Asegura y Bloquea tu Fecha en la Gira Vendetta
                </h3>
                <p className="text-xs sm:text-sm text-white/90 break-words">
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
                className="h-11 px-6 rounded-2xl bg-white text-black hover:bg-gray-100 font-bold text-xs sm:text-sm uppercase tracking-wider w-full sm:w-fit shadow-lg cursor-pointer"
              >
                ✍️ Firmar Contrato
              </Button>
            </div>
          ) : (
            <div className="p-5 rounded-3xl bg-emerald-50 border-2 border-emerald-500/50 flex flex-col gap-3.5 shadow-sm text-emerald-950 min-w-0">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2.5 rounded-2xl bg-emerald-600 text-white shrink-0 shadow-sm">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <Badge className="bg-emerald-600 text-white border-0 text-[10px] font-black uppercase tracking-wider mb-1 max-w-full truncate">
                    ✅ Contrato Firmado {signedAt ? `el ${formatDateMX(signedAt, "PPP")}` : "Digitalmente"}
                  </Badge>
                  <p className="text-xs text-emerald-950 font-bold break-words">
                    Acuerdo oficial formalizado con plena validez legal y fecha bloqueada en agenda.
                  </p>
                </div>
              </div>

              {downloadContractUrl && (
                <Button
                  asChild
                  className="bg-emerald-700 hover:bg-emerald-600 text-white font-black text-xs h-10 px-5 rounded-xl shadow-sm w-full sm:w-fit cursor-pointer"
                >
                  <a href={downloadContractUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="w-4 h-4 mr-1.5" /> Descargar Contrato
                  </a>
                </Button>
              )}
            </div>
          )}
        </div>

        {/* SECCIÓN 1: DATOS DEL CLIENTE & FICHA DEL EVENTO */}
        <section className="rounded-3xl bg-white border-2 border-slate-200/90 shadow-xl shadow-slate-200/60 p-5 sm:p-6 relative overflow-hidden space-y-5 min-w-0">
          <div className="h-1.5 w-full bg-red-600 absolute top-0 left-0 right-0" />

          <div className="space-y-3 pb-4 border-b-2 border-slate-100 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.2em] text-red-600">
              <Flame className="w-3.5 h-3.5 text-red-600 shrink-0" />
              1. Ficha de Presentación
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight break-words">
              {booking.clientName}
            </h2>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Badge className="bg-red-600 text-white border-0 text-xs font-black uppercase tracking-wider px-2.5 py-0.5 max-w-full truncate">
                {occasionTitle}
              </Badge>
              {booking.customName && booking.customName !== occasionTitle && (
                <span className="text-xs text-slate-700 font-bold break-words">
                  • {booking.customName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {downloadQuoteUrl && (
                <Button size="sm" variant="outline" asChild className="border-2 border-slate-200 hover:bg-slate-100 text-slate-900 font-bold text-xs rounded-xl h-10 px-4">
                  <a href={downloadQuoteUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="w-3.5 h-3.5 mr-1.5 text-red-600" /> Descargar PDF
                  </a>
                </Button>
              )}
              <Button size="sm" asChild className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl h-10 px-4 shadow-md shadow-emerald-700/20">
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp
                </a>
              </Button>
            </div>
          </div>

          {/* 4 Bloques en Columna Única Responsiva */}
          <div className="grid grid-cols-1 gap-3.5 min-w-0">
            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <Calendar className="w-4 h-4 text-red-600 shrink-0" />
                Fecha del Concierto
              </div>
              <div className="text-base font-black text-slate-950 capitalize leading-snug break-words">
                {eventDateFormatted}
              </div>
              <div className="text-[11px] text-amber-700 font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-600 shrink-0" /> Bloqueo exclusivo de agenda
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <Clock className="w-4 h-4 text-red-600 shrink-0" />
                Call Sheet &amp; Horarios
              </div>
              <div className="text-base font-black text-slate-950 leading-snug">
                {booking.startTime && booking.endTime ? `${booking.startTime} a ${booking.endTime} hrs` : "A convenir con cliente"}
              </div>
              <div className="text-[11px] text-slate-600 font-medium space-y-0.5 break-words">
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

            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <MapPin className="w-4 h-4 text-red-600 shrink-0" />
                Recinto / Venue
              </div>
              <div className="text-sm font-bold text-slate-950 leading-snug break-words">
                {booking.city ? `${booking.city}, ${booking.state || ""}` : fullAddress}
              </div>
              {fullAddress !== "Por definir con el cliente" && booking.city && (
                <div className="text-xs text-slate-600 break-words">{fullAddress}</div>
              )}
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

            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-red-600">
                <Users className="w-4 h-4 text-red-600 shrink-0" />
                Puesta en Escena
              </div>
              <div className="text-base font-black text-slate-950 leading-snug break-words">
                {booking.packageName || "Show Completo Vendetta"}
              </div>
              <div className="text-[11px] text-slate-600 font-medium space-y-0.5 break-words">
                {showDurationLabel && <div className="font-bold text-slate-800">{showDurationLabel}</div>}
                <div>
                  {booking.guestCount ? `Aforo estimado: ~${booking.guestCount} personas` : "Show de alto impacto"}
                  {isClientAudio ? " • Sin audio PA (cliente)" : ""}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECCIÓN 2: COSTO, VIÁTICOS & CIERRE DE VENTA */}
        <section id="seccion-pago" className="rounded-3xl bg-white border-2 border-slate-200/90 shadow-xl shadow-slate-200/60 p-5 sm:p-6 relative overflow-hidden space-y-6 min-w-0">
          <div className="h-1.5 w-full bg-red-600 absolute top-0 left-0 right-0" />

          <div className="space-y-2 pb-4 border-b-2 border-slate-100 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.2em] text-red-600">
              <CreditCard className="w-3.5 h-3.5 text-red-600 shrink-0" />
              2. Inversión &amp; Viáticos
            </div>
            <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-red-600 break-words">
              Presupuesto Formal &amp; Desglose
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                Precios netos en Moneda Nacional (MXN).
              </p>
              {hasInvoice ? (
                <Badge variant="outline" className="border-2 border-amber-500 text-amber-800 bg-amber-50 font-black text-xs">
                  Facturación Fiscal (+16% IVA)
                </Badge>
              ) : (
                <span className="text-xs font-bold text-slate-700">Precios finales en MXN</span>
              )}
            </div>
          </div>

          {/* Tarjetas Itemizadas Unificadas (Sin tablas anchas que desborden) */}
          <div className="space-y-3 min-w-0">
            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1.5 min-w-0">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <span className="text-xs sm:text-sm font-black text-slate-950 flex items-center gap-1.5 min-w-0 break-words">
                  <Music className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Show Musical en Vivo</span>
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-slate-950 shrink-0">
                  {formatMXN(baseAmount)}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed font-medium break-words">
                {booking.packageName}{showDurationLabel ? ` • ${showDurationLabel}` : ""} • Músicos profesionales en vivo{isClientAudio ? " • Sin audio PA (provisto por cliente)" : ""}.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1.5 min-w-0">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <span className="text-xs sm:text-sm font-black text-slate-950 flex items-center gap-1.5 min-w-0 break-words">
                  <Truck className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Viáticos &amp; Traslados</span>
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-slate-950 shrink-0">
                  {viaticosAmount > 0 ? formatMXN(viaticosAmount) : <span className="text-emerald-700 font-bold bg-emerald-100 px-2 py-0.5 rounded text-xs">Incluido</span>}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed font-medium break-words">
                {viaticosAmount > 0
                  ? `Transporte de staff, backline y equipo técnico hacia ${destinationCity}.`
                  : "Logística y traslados cubiertos dentro de la zona local."}
              </p>
            </div>

            {lineItems.map((item) => (
              <div key={item.id} className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-1 min-w-0">
                <div className="flex items-start justify-between gap-3 min-w-0">
                  <span className="text-xs sm:text-sm font-black text-slate-950 flex items-center gap-1.5 min-w-0 break-words">
                    <Zap className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="break-words">
                      {item.description}
                      {item.quantity > 1 && ` (x${item.quantity})`}
                    </span>
                  </span>
                  <span className="text-sm sm:text-base font-black font-mono text-slate-950 shrink-0">
                    {formatMXN(item.lineTotal)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-medium">Concepto adicional de producción</p>
              </div>
            ))}

            {discountAmount > 0 && (
              <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-500/40 space-y-1 text-emerald-900 min-w-0">
                <div className="flex items-start justify-between gap-3 min-w-0">
                  <span className="text-xs sm:text-sm font-black flex items-center gap-1.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Descuento Especial</span>
                  </span>
                  <span className="text-sm sm:text-base font-black font-mono shrink-0">
                    -{formatMXN(discountAmount)}
                  </span>
                </div>
                <p className="text-xs text-emerald-800 font-medium">Beneficio comercial aplicado directamente a tu contratación.</p>
              </div>
            )}
          </div>

          {/* Caja de Totales Financieros (Columna Única) */}
          <div className="space-y-3 bg-emerald-50/80 p-5 rounded-2xl border-2 border-emerald-500 shadow-lg shadow-emerald-500/10 min-w-0">
            {discountAmount > 0 && (
              <div className="flex justify-between gap-2 text-xs text-slate-600 font-medium">
                <span>Precio de Lista:</span>
                <span className="font-mono text-slate-700 line-through">{formatMXN(baseAmount + viaticosAmount + lineItemsTotal)}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 text-xs sm:text-sm text-slate-700 font-medium">
              <span className="font-bold">Subtotal Neto:</span>
              <span className="font-mono text-slate-950 font-black">{formatMXN(subtotal)}</span>
            </div>
            {hasInvoice && (
              <div className="flex justify-between gap-2 text-xs sm:text-sm text-slate-700 font-medium">
                <span className="font-bold">IVA (16% Fiscal):</span>
                <span className="font-mono text-slate-950 font-black">{formatMXN(ivaAmount)}</span>
              </div>
            )}
            <div className="pt-3 border-t-2 border-emerald-200 flex items-baseline justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-emerald-800 block">
                  Inversión Total
                </span>
                <span className="text-[10px] text-emerald-700/80 font-mono font-bold">MXN</span>
              </div>
              <span className="text-3xl font-black font-mono text-emerald-600 tracking-tight shrink-0">
                {formatMXN(totalAmount)}
              </span>
            </div>
          </div>

          {/* Esquema de Pago */}
          <div className="space-y-3 pt-2 border-t-2 border-slate-100 min-w-0">
            <div className="text-xs font-black uppercase tracking-widest text-red-600 flex items-center gap-2">
              <Shield className="w-4 h-4 text-red-600 shrink-0" /> Esquema de Pago ({depositPercent}% / {remainingPercent}%)
            </div>

            <div className="grid grid-cols-1 gap-4 min-w-0">
              <div className="p-5 rounded-2xl bg-red-50/80 border-2 border-red-500 space-y-2.5 shadow-md shadow-red-500/10 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-red-600 shrink-0" /> 1. Anticipo ({depositPercent}%)
                  </div>
                  <Badge className="text-[10px] bg-red-600 text-white font-black uppercase tracking-wider">
                    Paso Inicial
                  </Badge>
                </div>
                <div className="text-3xl font-black font-mono text-red-600 tracking-tight">
                  {formatMXN(depositAmount)}
                </div>
                <p className="text-xs text-slate-800 leading-relaxed font-medium">
                  Congela tu fecha en nuestra agenda oficial y garantiza exclusividad total de la banda.
                </p>
                <div className="pt-1 text-xs font-black flex items-center gap-1.5">
                  {isPaid ? (
                    <span className="text-emerald-700 flex items-center gap-1 bg-emerald-100 px-2.5 py-1 rounded-lg">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> Anticipo Recibido y Confirmado
                    </span>
                  ) : isReview ? (
                    <span className="text-amber-800 flex items-center gap-1 bg-amber-100 px-2.5 py-1 rounded-lg">
                      <Clock className="w-4 h-4 animate-spin text-amber-700 shrink-0" /> Anticipo en Verificación
                    </span>
                  ) : (
                    <span className="text-red-700">⚠️ Requerido para apartar la fecha</span>
                  )}
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wider text-slate-700">
                    2. Saldo el Día del Show ({remainingPercent}%)
                  </div>
                  <Badge variant="outline" className="text-[10px] border-2 border-slate-300 text-slate-700 font-bold">
                    El Día del Show
                  </Badge>
                </div>
                <div className="text-3xl font-black font-mono text-slate-900 tracking-tight">
                  {formatMXN(remainingAmount)}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed font-medium">
                  Se liquida al arribo de la banda al recinto o por transferencia verificada previa al show.
                </p>
                <div className="pt-1 text-xs text-slate-500 flex items-center gap-1.5 font-bold">
                  <Lock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>{isClientContract ? "Monto congelado conforme a propuesta." : "Monto congelado por contrato."}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-slate-600 font-medium pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-red-600 font-black">
              <Sparkles className="w-3.5 h-3.5 shrink-0" /> Cotización vigente por 15 días naturales.
            </div>
            <div>• Disponibilidad sujeta a confirmación del anticipo.</div>
          </div>

          {/* MÓDULO DE FIRMA DE CONTRATO */}
          <div id="modulo-firma-contrato" className="pt-5 border-t-2 border-slate-100 space-y-6 min-w-0">
            {isClientContract ? (
              <div className="space-y-3 min-w-0">
                <h4 className="text-lg font-black uppercase tracking-tight text-slate-900">
                  Contrato Provisto por el Cliente
                </h4>
                <div className="bg-slate-50 p-4 rounded-2xl border-2 border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                  Para esta presentación, <strong className="text-slate-950">el cliente proporcionará su propio contrato</strong> de prestación de servicios.
                </div>
              </div>
            ) : (
              <div className="space-y-4 min-w-0">
                <div className="space-y-1 min-w-0">
                  <h4 className="text-lg font-black uppercase tracking-tight text-red-600 break-words">
                    {isSigned ? "Contrato Formalizado" : "Firma Digital de Contrato"}
                  </h4>
                  <p className="text-xs text-slate-600 font-medium break-words">
                    {isSigned
                      ? "Tu contrato fue firmado digitalmente y cuenta con plena validez legal."
                      : "Formaliza tu acuerdo y bloquea tu fecha firmando directamente en tu pantalla."}
                  </p>
                </div>

                <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border-2 border-slate-200 shadow-sm min-w-0 overflow-hidden">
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

            {/* Datos Bancarios SPEI & Reporte de Anticipo */}
            {!isPaid && (
              <div className="pt-5 border-t-2 border-slate-200 space-y-5 min-w-0">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2.5 rounded-2xl bg-red-50 border-2 border-red-500/30 text-red-600 shrink-0">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-base sm:text-lg font-black uppercase tracking-tight text-red-600 break-words">
                      Apartar Fecha vía Transferencia SPEI
                    </h4>
                    <p className="text-xs text-slate-600 font-medium break-words">
                      Transfiere el anticipo ({formatMXN(depositAmount)}) y reporta tu comprobante aquí.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 min-w-0">
                  <div className="p-5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3.5 shadow-sm min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black uppercase tracking-widest text-slate-800">
                      <span>Cuenta Oficial (SPEI)</span>
                      <Badge className="text-[10px] bg-emerald-700 text-white font-black border-0">
                        <CheckCircle2 className="w-3 h-3 mr-1" /> Verificada
                      </Badge>
                    </div>

                    <div className="space-y-2.5 text-xs min-w-0">
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Institución:</span>
                        <span className="text-slate-950 font-black text-sm break-words">
                          {globalConfig?.bankName || "BBVA México"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Beneficiario:</span>
                        <span className="text-slate-950 font-black break-words">
                          {globalConfig?.bankBeneficiary || "Vendetta Live Music"}
                        </span>
                      </div>

                      {globalConfig?.bankAccount && (
                        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-slate-200 min-w-0">
                          <div className="min-w-0">
                            <span className="text-[10px] text-slate-500 block uppercase font-bold">Cuenta:</span>
                            <span className="font-mono text-slate-950 font-bold break-all">{globalConfig.bankAccount}</span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCopy(globalConfig.bankAccount, "account")}
                            className="text-xs text-slate-600 hover:text-slate-950 h-8 shrink-0"
                          >
                            {copiedAccount ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                          </Button>
                        </div>
                      )}

                      <div className="p-4 rounded-xl bg-red-50 border-2 border-red-500/40 space-y-2 min-w-0">
                        <span className="text-[10px] text-red-600 block uppercase font-black tracking-wider">
                          CLABE Interbancaria (SPEI):
                        </span>
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="font-mono text-slate-950 font-black text-sm tracking-wider break-all min-w-0">
                            {globalConfig?.bankClabe || "012180015487965412"}
                          </span>
                          <Button
                            size="sm"
                            onClick={() => handleCopy(globalConfig?.bankClabe || "012180015487965412", "clabe")}
                            className="bg-red-600 hover:bg-red-500 text-white font-black text-xs rounded-xl h-9 px-3 gap-1.5 shrink-0"
                          >
                            {copiedClabe ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            <span>{copiedClabe ? "¡Copiada!" : "Copiar"}</span>
                          </Button>
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 font-medium pt-2 border-t border-slate-200">
                      Concepto sugerido: <strong className="text-red-600 font-mono bg-white px-2 py-0.5 rounded border border-red-200">{booking.shortId}</strong>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-white border-2 border-slate-200 space-y-4 shadow-sm min-w-0">
                    <div>
                      <h4 className="text-sm font-black uppercase tracking-tight text-red-600 mb-1">
                        Reportar Comprobante
                      </h4>
                      <p className="text-xs text-slate-600 font-medium leading-relaxed">
                        Ingresa tu clave de rastreo o nombre del titular por <strong className="text-slate-950 font-mono">{formatMXN(depositAmount)}</strong>.
                      </p>
                    </div>

                    <form onSubmit={handleReportDeposit} className="space-y-3">
                      <div>
                        <Label htmlFor="paymentRef" className="text-xs font-bold text-slate-700 block mb-1.5">
                          Referencia de Transferencia
                        </Label>
                        <Input
                          id="paymentRef"
                          placeholder="Ej: SPEI-892341 / Titular"
                          value={paymentRefInput}
                          onChange={(e) => setPaymentRefInput(e.target.value)}
                          className="bg-slate-50 border-2 border-slate-200 text-slate-950 placeholder:text-slate-400 rounded-xl h-11 text-xs focus:border-red-600 focus:ring-red-600"
                          required
                        />
                      </div>

                      <Button
                        type="submit"
                        disabled={isSubmittingDeposit}
                        className="w-full h-11 bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-wider text-xs rounded-xl shadow-md shadow-red-600/30 gap-2"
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
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECCIÓN 3: ESPECIFICACIONES TÉCNICAS & RIDER */}
        <section className="rounded-3xl bg-white border-2 border-slate-200/90 shadow-xl shadow-slate-200/60 p-5 sm:p-6 relative overflow-hidden space-y-5 min-w-0">
          <div className="h-1.5 w-full bg-red-600 absolute top-0 left-0 right-0" />

          <div className="space-y-1.5 pb-4 border-b-2 border-slate-100 min-w-0">
            <div className="text-xs font-black uppercase tracking-[0.2em] text-red-600">
              3. Ficha Técnica &amp; Producción
            </div>
            <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-red-600 break-words">
              Alcance Artístico &amp; Rider Técnico
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Especificaciones transparentes del show en vivo.
            </p>
          </div>

          <div className="space-y-4 min-w-0">
            <div className="p-5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3.5 min-w-0">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-red-600">
                <Music className="w-4 h-4 text-red-600 shrink-0" /> 1. Vendetta Live Band
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 min-w-0">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Alineación Escénica:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-800 font-bold">
                  <div className="flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-red-600 shrink-0" /> Voz Principal &amp; Frontman
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-red-600 shrink-0" /> Guitarras Eléctricas
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-red-600 shrink-0" /> Bajo Eléctrico
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-red-600 shrink-0" /> Batería Acústica
                  </div>
                </div>
              </div>

              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed font-medium">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="break-words"><strong className="text-slate-950">Músicos:</strong> {musiciansLineupText}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong className="text-slate-950">Repertorio:</strong> Rock y Pop en inglés y español (80s, 90s, 2000s y clásicos de estadio).</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-950">Backline:</strong>{" "}
                    {isClientAudio
                      ? "Instrumentos y amplificadores propios (sin audio PA)."
                      : "Batería acústica sonorizada y amplificación de alta fidelidad."}
                  </span>
                </li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3 min-w-0">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-red-600">
                <Speaker className="w-4 h-4 text-red-600 shrink-0" /> 2. Producción Técnica &amp; Audio
              </div>
              {!isClientAudio ? (
                <ul className="space-y-2 text-xs text-slate-700 leading-relaxed font-medium">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-950">Sistema de Audio:</strong>{" "}
                      {hasLargeAudio
                        ? "Audio profesional de alta potencia calibrado para el aforo del evento."
                        : "Audio profesional calibrado para cobertura equilibrada."}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong className="text-slate-950">Microfonía &amp; Operación:</strong> Microfonía profesional y control de audio en vivo.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-950">Iluminación:</strong>{" "}
                      {hasRobotics
                        ? "Luces robóticas e iluminación RGB de escenario."
                        : "Luces de escenario RGB."}
                    </span>
                  </li>
                </ul>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 leading-relaxed font-medium">
                  <strong className="text-amber-900 block mb-1">
                    {isFestivalVenue ? "Rider Homologado (Festival):" : "Audio PA a Cargo del Cliente:"}
                  </strong>
                  <p className="break-words">
                    {isFestivalVenue
                      ? "Vendetta opera con su backline sobre el sistema PA homologado del festival."
                      : "Vendetta acude únicamente con backline e instrumentos propios; el cliente suministra el audio PA."}
                  </p>
                </div>
              )}
            </div>
          </div>

          {(hasTemplete || hasPantalla || hasPista || hasRobotLed) && (
            <div className="pt-4 border-t-2 border-slate-100">
              <div className="text-xs font-black uppercase tracking-wider text-red-600 mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" /> Producción Adicional Incluida:
              </div>
              <div className="flex flex-wrap gap-2">
                {hasTemplete && <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1 px-2.5 font-bold">Escenario / Templete</Badge>}
                {hasPantalla && <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1 px-2.5 font-bold">Pantalla LED</Badge>}
                {hasPista && <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1 px-2.5 font-bold">Pista Iluminada</Badge>}
                {hasRobotLed && <Badge className="bg-slate-100 border border-slate-300 text-slate-900 text-xs py-1 px-2.5 font-bold">Robot LED / Batucada</Badge>}
              </div>
            </div>
          )}

          <div className="pt-4 border-t-2 border-slate-100 space-y-2.5">
            <div className="text-xs font-black uppercase tracking-wider text-slate-700">
              Requerimientos del Recinto:
            </div>
            <div className="grid grid-cols-1 gap-2.5 text-xs text-slate-700">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <strong className="text-slate-950 block">⚡ Energía Eléctrica</strong>
                2 contactos 110V aterrizados a no más de 10m del área de la banda.
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <strong className="text-slate-950 block">📐 Espacio del Show</strong>
                Área mínima recomendada de 5m x 4m.
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <strong className="text-slate-950 block">🚚 Montaje &amp; Carga</strong>
                {isClientAudio
                  ? "Acceso vehicular para descarga de instrumentos previo al show."
                  : "Acceso vehicular con 2 a 3 horas de anticipación."}
              </div>
            </div>
          </div>

          {hasAudioOrExtras && (
            <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs flex items-start gap-3 min-w-0">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <strong className="text-amber-900 block uppercase tracking-wider mb-0.5">Disponibilidad de Producción</strong>
                <p className="text-[11px] text-amber-900/90 leading-relaxed font-medium break-words">
                  Los servicios adicionales están sujetos a disponibilidad al momento de formalizar la fecha con anticipo.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* SECCIÓN 4: GARANTÍAS */}
        <section className="rounded-3xl bg-white border-2 border-slate-200 p-5 sm:p-6 text-center space-y-4 shadow-md min-w-0">
          <div className="text-xs font-black uppercase tracking-[0.2em] text-red-600">
            Respaldo Vendetta
          </div>
          <div className="grid grid-cols-1 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <ShieldCheck className="w-6 h-6 text-emerald-600 mx-auto" />
              <strong className="block text-slate-950 text-sm font-black">
                {isClientContract ? "Contrato del Cliente" : "Contrato Legal Formal"}
              </strong>
              <p className="text-xs text-slate-600 font-medium">Términos claros y sin cargos ocultos.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <Clock className="w-6 h-6 text-amber-600 mx-auto" />
              <strong className="block text-slate-950 text-sm font-black">Puntualidad Absoluta</strong>
              <p className="text-xs text-slate-600 font-medium">Montaje y pruebas de sonido previo a la llegada de tus invitados.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <Sparkles className="w-6 h-6 text-red-600 mx-auto" />
              <strong className="block text-slate-950 text-sm font-black">Producción Directa</strong>
              <p className="text-xs text-slate-600 font-medium">Músicos titulares y equipo propio sin intermediarios.</p>
            </div>
          </div>
        </section>

        <footer className="pt-4 pb-10 border-t-2 border-slate-200 text-center space-y-2">
          <p className="text-xs text-slate-600 font-bold">
            Vendetta Live Music • Toluca, Metepec, Valle de Bravo, CDMX y alrededores.
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            ProSuite Entertainment © {new Date().getFullYear()}. Todos los derechos reservados.
          </p>
        </footer>
      </div>

      {/* BARRA FLOTANTE INFERIOR MÓVIL CON SAFE AREA */}
      {isPendiente && !isPaid && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur border-t-2 border-slate-200 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold truncate">
                Anticipo:
              </span>
              <span className="text-lg font-black font-mono text-red-600 tracking-tight">
                {formatMXN(depositAmount)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                onClick={scrollToPayment}
                className="bg-red-600 hover:bg-red-500 text-white font-black text-xs h-10 px-3.5 rounded-xl uppercase tracking-wider shadow-md"
              >
                Apartar Fecha
              </Button>
              <Button
                size="sm"
                asChild
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-10 px-3 rounded-xl shadow-md"
              >
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp">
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
