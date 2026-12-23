"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import {
  Calendar,
  Clock,
  MapPin,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Music2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RockBackground } from "@/components/funnel/RockBackground"
import {
  ClientMusicPreferencesCard,
  OfficialRepertoireModal,
  type OfficialRepertoireSong,
} from "@/components/quote/OfficialRepertoireDialogs"
import { NON_VERSATILE_EXCLUSIONS, OFFICIAL_GENRES } from "@/lib/repertoire"
import { reportDepositAction } from "@/actions/ventas"
import { computeClientPaymentSummary, computeEventFinancials } from "@/lib/pricing"
import { formatDateMX } from "@/lib/utils"
import { trackGoogleEvent } from "@/components/public/GoogleAnalytics"
import { toast } from "sonner"

const ContractSigner = dynamic(
  () => import("@/components/funnel/ContractSigner").then((mod) => mod.ContractSigner),
  {
    ssr: false,
    loading: () => (
      <div className="py-8 text-center text-slate-500 flex flex-col items-center justify-center gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin text-red-600" />
        <span className="text-xs font-medium text-slate-600">Cargando firma digital...</span>
      </div>
    ),
  }
)

const CEREMONY_TITLE_MAP: Record<string, string> = {
  boda: "Boda",
  xv_anos: "XV Años",
  cumpleanos: "Cumpleaños",
  corporativo: "Evento Corporativo",
  festival: "Festival / Masivo",
  happening: "Happening Musical",
  privado: "Evento Privado",
  bar: "Show en Venue",
  otro: "Evento Especial",
}

const EXPIRED_STATUSES = new Set([
  "cancelado",
  "cancelled",
  "expirado",
  "expired",
  "no_cerrado",
  "no_interesado",
  "vencida",
  "vencido",
])

interface PublicLineItem {
  id: string
  description: string
  quantity: number
  unitCost: number
  lineTotal: number
}

interface PremiumClientQuoteViewProps {
  booking: any
  lineItems?: PublicLineItem[]
  globalConfig?: any
  downloadQuoteUrl?: string
  downloadContractUrl?: string
  officialSongs?: OfficialRepertoireSong[]
}

function formatMXN(value: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(value || 0)
}

interface SpeiDetailsCardProps {
  bankName: string
  bankBeneficiary: string
  bankAccount?: string | null
  bankClabe: string
  concept: string
  amountToTransfer?: number
  amountLabel?: string
  copiedField: "clabe" | "account" | null
  onCopy: (text: string, type: "clabe" | "account") => void
}

function SpeiDetailsCard({
  bankName,
  bankBeneficiary,
  bankAccount,
  bankClabe,
  concept,
  amountToTransfer,
  amountLabel,
  copiedField,
  onCopy,
}: SpeiDetailsCardProps) {
  return (
    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3 min-w-0">
      {amountToTransfer !== undefined && amountLabel && (
        <div className="flex items-baseline justify-between gap-3 pb-2.5 border-b border-slate-200 min-w-0">
          <span className="text-xs font-bold text-slate-600">{amountLabel}</span>
          <span className="font-mono text-base font-black text-red-600 shrink-0 tabular-nums">
            {formatMXN(amountToTransfer)} MXN
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 text-xs min-w-0">
        <div className="flex items-baseline justify-between gap-2 min-w-0">
          <span className="text-slate-500 font-medium shrink-0">Banco</span>
          <span className="font-bold text-slate-900 text-right break-words">{bankName}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2 min-w-0">
          <span className="text-slate-500 font-medium shrink-0">Beneficiario</span>
          <span className="font-bold text-slate-900 text-right break-words">{bankBeneficiary}</span>
        </div>
        {bankAccount && (
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-slate-500 font-medium shrink-0">Cuenta</span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-mono font-bold text-slate-900 break-all">{bankAccount}</span>
              <button
                type="button"
                onClick={() => onCopy(bankAccount, "account")}
                aria-label="Copiar número de cuenta"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0 cursor-pointer"
              >
                {copiedField === "account" ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-white border border-red-200 p-3 flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <span className="text-[10px] font-black uppercase tracking-wider text-red-600 block">
            CLABE Interbancaria (SPEI)
          </span>
          <span className="font-mono text-xs sm:text-sm font-black text-slate-950 tracking-wide break-all">
            {bankClabe}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => onCopy(bankClabe, "clabe")}
          className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto gap-1.5 shrink-0 cursor-pointer"
        >
          {copiedField === "clabe" ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
          <span>{copiedField === "clabe" ? "Copiada" : "Copiar"}</span>
        </Button>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 pt-0.5 min-w-0">
        <span>Concepto sugerido:</span>
        <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0">
          {concept}
        </span>
      </div>
    </div>
  )
}

export function PremiumClientQuoteView({
  booking,
  lineItems = [],
  globalConfig,
  downloadQuoteUrl,
  downloadContractUrl,
  officialSongs = [],
}: PremiumClientQuoteViewProps) {
  const [copiedField, setCopiedField] = useState<"clabe" | "account" | null>(null)
  const [paymentRefInput, setPaymentRefInput] = useState("")
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isRepertoireOpen, setIsRepertoireOpen] = useState(false)

  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pressedOutsideRef = useRef(false)

  useEffect(() => {
    trackGoogleEvent("proposal_view", {
      short_id: booking.shortId || "",
      status: booking.status || "",
    })
  }, [booking.shortId, booking.status])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isModalOpen && !dialog.open) {
      dialog.showModal()
    } else if (!isModalOpen && dialog.open) {
      dialog.close()
    }
  }, [isModalOpen])

  const normalizedStatus = String(booking.status || "").toLowerCase().trim()
  const isExpired = EXPIRED_STATUSES.has(normalizedStatus)
  const isAgendado =
    normalizedStatus === "agendado" ||
    normalizedStatus === "confirmado" ||
    normalizedStatus === "completado"

  const isClientAudio = Boolean(booking.clientProvidesAudio || booking.event?.clientProvidesAudio)
  const isClientContract = Boolean(booking.clientProvidesContract || booking.event?.clientProvidesContract)

  const isSigned =
    !isClientContract &&
    Boolean(
      booking.clientSignature ||
        booking.signedAt ||
        booking.event?.contracts?.some((c: any) => c.status === "signed")
    )
  const signedAt =
    booking.signedAt || booking.event?.contracts?.find((c: any) => c.status === "signed")?.signedAt

  const paymentStatus = String(booking.paymentStatus || "").toLowerCase().trim()
  const isReview = paymentStatus === "review" || paymentStatus === "revisar"
  const isPaid = paymentStatus === "paid"
  const isPartialPaid = paymentStatus === "partial"

  const isConfirmed = !isExpired && (isAgendado || isSigned || isPaid || isPartialPaid)

  const effectiveBandHours = useMemo(() => {
    const explicitHours = Number(booking.bandHours || booking.event?.bandHours || 0)
    if (explicitHours > 0) return explicitHours
    if (booking.startTime && booking.endTime) {
      const [sH, sM] = String(booking.startTime).split(":").map(Number)
      const [eH, eM] = String(booking.endTime).split(":").map(Number)
      if (!isNaN(sH) && !isNaN(eH)) {
        let diff = eH * 60 + (eM || 0) - (sH * 60 + (sM || 0))
        if (diff < 0) diff += 24 * 60
        if (diff > 0) return Math.round((diff / 60) * 10) / 10
      }
    }
    return 0
  }, [booking.bandHours, booking.event?.bandHours, booking.startTime, booking.endTime])

  const showDurationLabel =
    effectiveBandHours > 0
      ? `${effectiveBandHours} ${effectiveBandHours === 1 ? "hora" : "horas"} de música en vivo`
      : null

  // Cálculos deterministas desde la fuente única de verdad (`computeEventFinancials`)
  const hasInvoice = Boolean(booking.invoice || booking.event?.invoice)
  const viaticosAmount = Number(booking.viaticosAmount || 0)
  const baseAmount =
    Number(booking.baseAmount) > 0
      ? Number(booking.baseAmount)
      : Math.max(0, (Number(booking.event?.amount) || 0) - viaticosAmount)
  const discountAmount = Number(booking.discountAmount || 0)
  const explicitDeposit =
    booking.depositAmount !== null &&
    booking.depositAmount !== undefined &&
    Number(booking.depositAmount) > 0
      ? Number(booking.depositAmount)
      : undefined

  const financials = computeEventFinancials({
    baseShowPrice: baseAmount,
    viaticosAmount,
    discountAmount,
    lineItems: lineItems.map((item) => ({
      description: item.description,
      quantity: Number(item.quantity || 1),
      unitCost: Number(item.unitCost || 0),
      lineTotal: Number(item.lineTotal || 0),
    })),
    applyIva: hasInvoice,
    depositOverride: explicitDeposit,
  })

  const subtotal = financials.clientSubtotal
  const ivaAmount = financials.ivaAmount
  const totalAmount = financials.clientTotal
  const depositAmount = financials.depositAmount
  const scheduledBalance = financials.balanceDue
  const depositPercent = totalAmount > 0 ? Math.round((depositAmount / totalAmount) * 100) : 50
  const remainingPercent = Math.max(0, 100 - depositPercent)

  const paymentSummary = computeClientPaymentSummary({
    totalAmount,
    scheduledDeposit: depositAmount,
    bookingStatus: booking.status,
    eventStatus: booking.event?.status,
    paymentStatus: booking.paymentStatus,
    payments: booking.payments,
  })
  const outstandingBalance = paymentSummary.outstandingBalance
  const hasCreditedDeposit = paymentSummary.hasCreditedDeposit
  const creditedDepositAmount = paymentSummary.creditedDepositAmount
  const isFullySettled = paymentSummary.isFullySettled

  const visibleLineItems = lineItems.filter((item) => Number(item.lineTotal || 0) > 0)

  // Lista limpia y deduplicada de adicionales incluidos para el Bloque 2
  const includedExtras = useMemo(() => {
    const items = lineItems.map((it) => it.description.trim()).filter(Boolean)
    const lowerJoined = items.join(" | ").toLowerCase()

    const extraCandidates: Array<{ active: boolean; keywords: string[]; label: string }> = [
      { active: Boolean(booking.hasTemplete), keywords: ["templete", "escenario"], label: "Templete / Escenario" },
      { active: Boolean(booking.hasPantalla), keywords: ["pantalla"], label: "Pantalla LED" },
      { active: Boolean(booking.hasPista), keywords: ["pista"], label: "Pista Iluminada" },
      { active: Boolean(booking.hasRobot), keywords: ["robot", "batucada"], label: "Robot LED / Batucada" },
      { active: Boolean(booking.isDjWithTvs), keywords: ["dj", "tv"], label: "DJ con Pantallas" },
    ]

    for (const candidate of extraCandidates) {
      if (candidate.active && !candidate.keywords.some((kw) => lowerJoined.includes(kw))) {
        items.push(candidate.label)
      }
    }
    return Array.from(new Set(items))
  }, [lineItems, booking.hasTemplete, booking.hasPantalla, booking.hasPista, booking.hasRobot, booking.isDjWithTvs])

  const folio = booking.shortId || booking.id
  const packageDisplayName = booking.packageName?.trim() || "Show Completo Vendetta"
  const occasionTitle =
    booking.customName?.trim() ||
    CEREMONY_TITLE_MAP[booking.ceremonyType || booking.venueType] ||
    "Show Privado en Vivo"

  const emissionDateFormatted = booking.createdAt
    ? formatDateMX(booking.createdAt, "d 'de' MMM, yyyy")
    : formatDateMX(new Date(), "d 'de' MMM, yyyy")

  const eventDateFormatted = booking.requestedDate
    ? formatDateMX(booking.requestedDate, "EEEE, d 'de' MMMM, yyyy")
    : "Fecha por confirmar"

  const showTimeFormatted =
    booking.startTime && booking.endTime
      ? `${booking.startTime} - ${booking.endTime} hrs`
      : booking.startTime
      ? `${booking.startTime} hrs`
      : "Por confirmar"

  const cleanAddressParts = [
    [booking.calle, booking.numero].filter(Boolean).join(" "),
    [booking.colonia, booking.municipio, booking.state].filter(Boolean).join(", "),
  ]
    .filter((p) => Boolean(p && p !== "null" && p !== "undefined"))
    .join(" • ")

  const fullAddress =
    cleanAddressParts ||
    (booking.address && booking.address !== "null" ? booking.address : "") ||
    "Por definir"

  const cityRegion = [booking.city || booking.municipio, booking.state]
    .filter((p) => Boolean(p && p !== "null" && p !== "undefined"))
    .join(", ")

  const locationDisplay = cityRegion || fullAddress
  const destinationCity = booking.city || booking.municipio || "zona del evento"
  const hasValidMapsLink = Boolean(booking.mapsLink && !String(booking.mapsLink).includes("vendetta.mx"))

  const invoiceRows = useMemo(() => {
    const rows: Array<{
      key: string
      title: string
      subtitle: string
      qty: number
      unitPrice: number
      total: number
    }> = [
      {
        key: "base-show",
        title: packageDisplayName,
        subtitle:
          showDurationLabel ||
          (isClientAudio ? "Backline e instrumentos (sin audio PA)" : "Presentación musical en vivo"),
        qty: 1,
        unitPrice: baseAmount,
        total: baseAmount,
      },
    ]

    for (const item of visibleLineItems) {
      const qty = Number(item.quantity || 1)
      const total = Number(item.lineTotal || 0)
      const unitPrice = Number(item.unitCost || 0) > 0 ? Number(item.unitCost) : Math.round(total / Math.max(1, qty))
      rows.push({
        key: item.id,
        title: item.description,
        subtitle: "Producción adicional incluida",
        qty,
        unitPrice,
        total,
      })
    }

    if (viaticosAmount > 0) {
      rows.push({
        key: "viaticos",
        title: `Viáticos y traslados (${destinationCity})`,
        subtitle: "Logística y transporte de equipo y producción",
        qty: 1,
        unitPrice: viaticosAmount,
        total: viaticosAmount,
      })
    }

    return rows
  }, [packageDisplayName, showDurationLabel, isClientAudio, baseAmount, visibleLineItems, viaticosAmount, destinationCity])

  const bankName = globalConfig?.bankName || "BBVA México"
  const bankBeneficiary = globalConfig?.bankBeneficiary || "Vendetta Live Music"
  const bankAccount = globalConfig?.bankAccount || null
  const bankClabe = globalConfig?.bankClabe || "012180015487965412"

  const whatsappDigits = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "5217222417045").replace(/\D/g, "")
  const whatsappMessage = encodeURIComponent(
    `Hola Vendetta, tengo una duda sobre mi propuesta con folio *${folio}* (${booking.clientName || "evento"}).`
  )
  const whatsappUrl = `https://wa.me/${whatsappDigits}?text=${whatsappMessage}`

  const handleCopy = (text: string, type: "clabe" | "account") => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedField(type)
    setTimeout(() => setCopiedField(null), 2000)
    toast.success("Copiado al portapapeles")
  }

  const handleReportDeposit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!paymentRefInput.trim()) {
      toast.error("Ingresa la referencia o nombre del titular de tu transferencia.")
      return
    }

    setIsSubmittingDeposit(true)
    try {
      const res = await reportDepositAction(booking.id, paymentRefInput.trim())
      if (res.success) {
        trackGoogleEvent("proposal_deposit_reported", { short_id: folio })
        toast.success("Comprobante registrado. Validaremos tu anticipo en breve.")
        window.location.reload()
      } else {
        toast.error(res.error || "No se pudo registrar la referencia.")
      }
    } catch {
      toast.error("Error de conexión al enviar tu referencia.")
    } finally {
      setIsSubmittingDeposit(false)
    }
  }

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-950 relative overflow-x-hidden min-w-0 max-w-full font-sans selection:bg-red-600 selection:text-white">
      <RockBackground intensity="subtle" />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 pb-16 relative z-10 min-w-0 max-w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 max-w-full">
          {/* ============================================================== */}
          {/* COLUMNA PRINCIPAL (HOJA DE INVOICE / PROPUESTA)                */}
          {/* ============================================================== */}
          <div className="lg:col-span-8 min-w-0">
            <article className="rounded-3xl bg-white border border-slate-200/90 shadow-lg shadow-slate-200/50 relative overflow-hidden min-w-0">
              <div className="h-1.5 w-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-500" />

              {/* ---------------------------------------------------------- */}
              {/* BLOQUE 1: ENCABEZADO EJECUTIVO DE INVOICE                  */}
              {/* ---------------------------------------------------------- */}
              <header className="px-5 py-6 sm:px-8 sm:py-7 border-b border-slate-100 space-y-6 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="px-3 py-2 rounded-xl bg-[#07080D] flex items-center justify-center shrink-0">
                      <img
                        src="/images/logo-vendetta-2026.webp"
                        alt="Vendetta Live Music"
                        width={380}
                        height={116}
                        className="h-7 sm:h-8 w-auto object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 block">
                        Propuesta Comercial
                      </span>
                      <span className="text-xs text-slate-500 font-medium block truncate">
                        Vendetta Live Music
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between gap-2 min-w-0">
                    <div className="inline-flex items-center gap-2 bg-slate-50 px-3 py-1 rounded-full border border-slate-200">
                      <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Folio
                      </span>
                      <span className="font-mono font-black text-red-600 text-sm tracking-wider">
                        {folio}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Emisión: {emissionDateFormatted}
                    </span>
                  </div>
                </div>

                {/* Cliente + Único Status Badge */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Preparado para
                    </span>
                    <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-950 break-words leading-tight">
                      {booking.clientName}
                    </h1>
                    <p className="text-sm text-slate-500 font-medium break-words">
                      {occasionTitle}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {isExpired ? (
                      <Badge className="bg-slate-100 text-slate-700 border border-slate-300 px-3.5 py-1.5 text-xs font-bold">
                        Vencida
                      </Badge>
                    ) : isConfirmed ? (
                      <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3.5 py-1.5 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-emerald-600 shrink-0" />
                        Fecha Confirmada
                      </Badge>
                    ) : (
                      <Badge className="bg-red-50 text-red-700 border border-red-200 px-3.5 py-1.5 text-xs font-bold">
                        <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-500 shrink-0" />
                        Propuesta Lista
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Ficha rápida de 3 datos con iconos (3 columnas en tablet/desktop) */}
                <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 min-w-0">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-white border border-slate-200/80 text-red-600 shrink-0">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Fecha
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-slate-950 capitalize break-words block">
                        {eventDateFormatted}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-white border border-slate-200/80 text-amber-600 shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Horario de Show
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-slate-950 break-words block">
                        {showTimeFormatted}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-white border border-slate-200/80 text-slate-700 shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Lugar / Municipio
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-slate-950 break-words block">
                        {locationDisplay}
                      </span>
                      {hasValidMapsLink && (
                        <a
                          href={booking.mapsLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700 underline underline-offset-2 mt-0.5"
                        >
                          Ver en Maps
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </header>

              {/* ---------------------------------------------------------- */}
              {/* BLOQUE 2: TU EXPERIENCIA MUSICAL (QUÉ INCLUYE)             */}
              {/* ---------------------------------------------------------- */}
              <section className="px-5 py-6 sm:px-8 border-b border-slate-100 space-y-4 min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <span className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 block">
                      Tu Experiencia Musical
                    </span>
                    <h2 className="text-lg sm:text-xl font-black text-slate-950 break-words mt-0.5">
                      {packageDisplayName}
                    </h2>
                  </div>
                  {showDurationLabel && (
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800 shrink-0">
                      {showDurationLabel}
                    </span>
                  )}
                </div>

                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed min-w-0">
                  <li className="flex items-start gap-2.5 min-w-0">
                    <Check className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span className="break-words">
                      <strong className="text-slate-950">Pop &amp; Rock 100% en vivo:</strong>{" "}
                      {OFFICIAL_GENRES.join(", ")}; cero pistas.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 min-w-0">
                    <Check className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span className="break-words">
                      <strong className="text-slate-950">
                        {isClientAudio ? "Solo Backline (Audio por cliente):" : "Audio e iluminación:"}
                      </strong>{" "}
                      {isClientAudio
                        ? "instrumentación de la banda; el sistema de audio PA e ingeniería corren por cuenta del cliente/recinto."
                        : "sonido profesional e iluminación escénica calibrados e incluidos para tu evento."}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 min-w-0">
                    <Check className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span className="break-words">
                      <strong className="text-slate-950">Montaje puntual:</strong>{" "}
                      pruebas de sonido previas a la llegada de tus invitados.
                    </span>
                  </li>
                  {includedExtras.length > 0 && (
                    <li className="flex items-start gap-2.5 min-w-0">
                      <Check className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span className="break-words">
                        <strong className="text-slate-950">Adicionales incluidos:</strong>{" "}
                        {includedExtras.join(" • ")}
                      </span>
                    </li>
                  )}
                </ul>

                {isClientAudio && (
                  <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-4 flex items-start gap-3 min-w-0">
                    <Volume2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs text-amber-950 leading-relaxed min-w-0">
                      <div className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-950 font-black uppercase tracking-wider text-[10px]">
                        Audio provisto por el cliente
                      </div>
                      <p>
                        Vendetta acude únicamente con su backline e instrumentos propios. El cliente asume la responsabilidad total sobre la calidad sonora, potencia, instalación, cableado, microfonía, monitoreo, ingeniero y suministro eléctrico estable del audio externo, sin reembolsos ni penalizaciones por fallas ajenas a la banda.
                      </p>
                    </div>
                  </div>
                )}

                {/* Bloque de Identidad Musical (5 géneros oficiales + exclusiones + modal catálogo) */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-950 block">
                        Identidad Musical: 100% Pop &amp; Rock en Vivo
                      </span>
                      <span className="text-[11px] text-slate-600 block">
                        No somos grupo versátil • Cero pistas pregrabadas
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setIsRepertoireOpen(true)}
                      className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl border-red-200 bg-white hover:bg-red-50 text-red-700 font-bold text-xs gap-2 cursor-pointer"
                    >
                      <Music2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Ver Repertorio</span>
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {OFFICIAL_GENRES.map((genre) => (
                      <span
                        key={genre}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-900"
                      >
                        {genre}
                      </span>
                    ))}
                  </div>

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    <strong className="text-red-700">No tocamos:</strong>{" "}
                    {NON_VERSATILE_EXCLUSIONS.join(", ")}. Catálogo en vivo dinámico (sin compromiso de setlist fijo).
                  </p>
                </div>
              </section>

              {/* ---------------------------------------------------------- */}
              {/* BLOQUE 3: TABLA INVOICE DE INVERSIÓN                       */}
              {/* ---------------------------------------------------------- */}
              <section className="px-5 py-6 sm:px-8 space-y-5 min-w-0">
                <div className="flex items-baseline justify-between gap-3 min-w-0">
                  <div>
                    <span
                      id="invoice-table-heading"
                      className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 block"
                    >
                      Resumen de Inversión
                    </span>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">
                      Desglose formal en Moneda Nacional (MXN)
                    </p>
                  </div>
                </div>

                {/* Tabla Semántica Responsiva con Container Query */}
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="invoice-table-heading"
                  className="invoice-table-container min-w-0"
                >
                  <table className="invoice-table w-full border-collapse text-left">
                    <thead>
                      <tr className="border-y border-slate-200 bg-slate-50/90 text-[11px] font-black uppercase tracking-wider text-slate-500">
                        <th scope="col" className="py-3 pl-3 pr-4">
                          Concepto
                        </th>
                        <th scope="col" className="py-3 px-3 text-center sm:whitespace-nowrap">
                          Cant.
                        </th>
                        <th scope="col" className="py-3 px-3 text-right sm:whitespace-nowrap">
                          Precio Unit.
                        </th>
                        <th scope="col" className="py-3 pl-3 pr-3 text-right sm:whitespace-nowrap">
                          Importe
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoiceRows.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50/50 transition-colors">
                          <th scope="row" className="py-4 pl-3 pr-4 font-normal text-left align-top">
                            <span className="text-sm sm:text-base font-bold text-slate-950 block break-words">
                              {row.title}
                            </span>
                            <span className="text-xs text-slate-500 block mt-0.5 break-words">
                              {row.subtitle}
                            </span>
                          </th>
                          <td
                            data-label="Cantidad"
                            data-mobile-hide={row.qty <= 1 ? "true" : undefined}
                            className="py-4 px-3 text-center font-mono text-sm text-slate-600 align-top sm:whitespace-nowrap tabular-nums"
                          >
                            {row.qty}
                          </td>
                          <td
                            data-label="Precio unitario"
                            data-mobile-hide={row.qty <= 1 ? "true" : undefined}
                            className="py-4 px-3 text-right font-mono text-sm text-slate-600 align-top sm:whitespace-nowrap tabular-nums"
                          >
                            {formatMXN(row.unitPrice)}
                          </td>
                          <td
                            data-label="Importe"
                            className="py-4 pl-3 pr-3 text-right font-mono text-sm sm:text-base font-bold text-slate-950 align-top sm:whitespace-nowrap tabular-nums"
                          >
                            {formatMXN(row.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Totales alineados a la derecha como factura moderna */}
                <div className="pt-4 border-t border-slate-200 flex justify-end min-w-0">
                  <div className="w-full sm:w-80 space-y-2.5 text-sm min-w-0">
                    {(discountAmount > 0 || hasInvoice) && (
                      <div className="flex items-baseline justify-between gap-3 text-slate-600">
                        <span className="font-medium">Subtotal</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMXN(subtotal)}
                        </span>
                      </div>
                    )}

                    {discountAmount > 0 && (
                      <div className="flex items-baseline justify-between gap-3 text-emerald-700">
                        <span className="font-semibold">Descuento aplicado</span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatMXN(discountAmount)}
                        </span>
                      </div>
                    )}

                    {hasInvoice && (
                      <div className="flex items-baseline justify-between gap-3 text-slate-600">
                        <span className="font-medium">IVA (16%)</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMXN(ivaAmount)}
                        </span>
                      </div>
                    )}

                    <div className="pt-3 border-t border-slate-200 flex items-baseline justify-between gap-3">
                      <span className="font-black text-slate-950 text-base">Total del Evento</span>
                      <span className="font-mono font-black text-2xl sm:text-3xl text-slate-950 tracking-tight tabular-nums shrink-0">
                        {formatMXN(totalAmount)}{" "}
                        <span className="font-sans text-xs font-bold text-slate-500">MXN</span>
                      </span>
                    </div>

                    {hasCreditedDeposit && (
                      <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                        <div className="flex items-baseline justify-between gap-3 text-emerald-700">
                          <span className="font-bold">
                            {isFullySettled ? "Total acreditado" : "Anticipo acreditado"}
                          </span>
                          <span className="font-mono font-bold tabular-nums shrink-0">
                            -{formatMXN(creditedDepositAmount)}{" "}
                            <span className="font-sans text-[11px] font-semibold">MXN</span>
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between gap-3 text-slate-950">
                          <span className="font-black">Saldo restante</span>
                          <span className="font-mono font-black text-base tabular-nums shrink-0">
                            {formatMXN(outstandingBalance)}{" "}
                            <span className="font-sans text-xs font-bold text-slate-500">MXN</span>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </article>

            {isSigned && (
              <div className="mt-6">
                <ClientMusicPreferencesCard
                  bookingId={booking.id}
                  officialSongs={officialSongs}
                  initialPreferredGenres={booking.preferredGenres}
                  initialMustPlaySongIds={booking.mustPlaySongIds}
                  initialDoNotPlaySongIds={booking.doNotPlaySongIds}
                  updatedAt={booking.musicPreferencesUpdatedAt}
                />
              </div>
            )}
          </div>

          {/* ============================================================== */}
          {/* COLUMNA LATERAL STICKY EN ESCRITORIO: ESQUEMA 50/50 + ACCIÓN   */}
          {/* ============================================================== */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5 min-w-0">
            {/* Esquema Oficial 50% / 50% / Estado de Pagos Acreditados */}
            <section className="rounded-3xl bg-white border border-slate-200/90 shadow-lg shadow-slate-200/40 p-5 sm:p-6 space-y-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 block">
                  {hasCreditedDeposit
                    ? "Estado de Pago"
                    : `Esquema de Pago (${depositPercent}% / ${remainingPercent}%)`}
                </span>
                {hasCreditedDeposit && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    {isFullySettled ? "Liquidado" : "Anticipo Acreditado"}
                  </span>
                )}
              </div>

              {hasCreditedDeposit ? (
                <div className="rounded-2xl bg-gradient-to-br from-emerald-50/90 via-slate-50/60 to-white border border-emerald-200/80 p-4 space-y-3 min-w-0">
                  <div className="flex items-baseline justify-between gap-2 min-w-0">
                    <span className="text-xs font-bold text-emerald-950 break-words">
                      {isFullySettled ? "Total acreditado" : "Anticipo acreditado"}
                    </span>
                    <span className="font-mono text-lg font-black text-emerald-700 shrink-0 tabular-nums">
                      {formatMXN(creditedDepositAmount)}{" "}
                      <span className="font-sans text-[11px] font-bold text-emerald-700/80">MXN</span>
                    </span>
                  </div>
                  <div className="pt-2.5 border-t border-emerald-200/60 flex items-baseline justify-between gap-2 min-w-0">
                    <span className="text-xs font-semibold text-slate-700 break-words">
                      {isFullySettled ? "Saldo restante" : "Restante por liquidar"}
                    </span>
                    <span className="font-mono text-base font-bold text-slate-900 shrink-0 tabular-nums">
                      {formatMXN(outstandingBalance)}{" "}
                      <span className="font-sans text-[11px] font-semibold text-slate-500">MXN</span>
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-gradient-to-br from-red-50/90 via-amber-50/40 to-white border border-red-200/80 p-4 space-y-3 min-w-0">
                  <div className="flex items-baseline justify-between gap-2 min-w-0">
                    <span className="text-xs font-semibold text-slate-800 break-words">
                      Anticipo para Apartar ({depositPercent}%)
                    </span>
                    <span className="font-mono text-lg font-black text-red-700 shrink-0 tabular-nums">
                      {formatMXN(depositAmount)}
                    </span>
                  </div>
                  <div className="pt-2.5 border-t border-red-200/60 flex items-baseline justify-between gap-2 min-w-0">
                    <span className="text-xs font-semibold text-slate-700 break-words">
                      Restante Día del Evento ({remainingPercent}%)
                    </span>
                    <span className="font-mono text-base font-bold text-slate-900 shrink-0 tabular-nums">
                      {formatMXN(scheduledBalance)}
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* BLOQUE 4: UN SOLO PASO SIGUIENTE */}
            <section className="rounded-3xl bg-white border border-slate-200/90 shadow-lg shadow-slate-200/40 p-5 sm:p-6 space-y-4 min-w-0">
              {isExpired ? (
                <div className="space-y-4 min-w-0">
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1 min-w-0">
                    <h2 className="text-base font-black text-slate-900">Propuesta vencida</h2>
                    <p className="text-xs text-slate-600 leading-relaxed break-words">
                      La vigencia de esta propuesta concluyó. Escríbenos para confirmar si tu fecha sigue disponible.
                    </p>
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-2xl border-slate-300 text-slate-800 hover:bg-slate-50 font-bold text-sm gap-2"
                  >
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Abrir WhatsApp</span>
                    </a>
                  </Button>
                </div>
              ) : !isConfirmed ? (
                <div className="space-y-3 min-w-0">
                  {isReview && (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 leading-relaxed break-words">
                      <strong className="font-bold">Comprobante en validación:</strong>{" "}
                      <span className="font-mono break-all">{booking.paymentRef}</span>. Validaremos tu depósito a la brevedad.
                    </div>
                  )}

                  <div className="space-y-1.5 min-w-0">
                    <Button
                      type="button"
                      onClick={() => setIsModalOpen(true)}
                      className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[48px] rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-sm shadow-md shadow-red-600/20 cursor-pointer"
                    >
                      Firmar y Apartar
                    </Button>
                    <p className="text-[11px] text-center text-slate-500">
                      Firma digital del contrato y datos SPEI
                    </p>
                  </div>

                  <Button
                    asChild
                    variant="outline"
                    className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-2xl border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs sm:text-sm gap-2"
                  >
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Abrir WhatsApp</span>
                    </a>
                  </Button>
                </div>
              ) : (
                <div className="space-y-4 min-w-0">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-black text-emerald-950 break-words">
                        Tu fecha está apartada
                      </h2>
                      <p className="text-xs text-emerald-900/90 mt-0.5 break-words leading-relaxed">
                        {isFullySettled
                          ? `Tu evento está liquidado (${formatMXN(creditedDepositAmount)} MXN acreditados) y confirmado en nuestra agenda.`
                          : hasCreditedDeposit
                          ? `Anticipo acreditado: ${formatMXN(creditedDepositAmount)} MXN${
                              isSigned
                                ? ` • Contrato formalizado${signedAt ? ` el ${formatDateMX(signedAt, "d 'de' MMMM")}` : ""}`
                                : " • Fecha reservada en nuestra agenda"
                            }.`
                          : isSigned
                          ? `Contrato formalizado digitalmente${signedAt ? ` el ${formatDateMX(signedAt, "d 'de' MMMM")}` : ""}.`
                          : "Fecha reservada en nuestra agenda."}
                      </p>
                    </div>
                  </div>

                  {isReview && !isFullySettled && (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 leading-relaxed break-words">
                      <strong className="font-bold">Comprobante en validación:</strong>{" "}
                      <span className="font-mono">{booking.paymentRef}</span>.
                    </div>
                  )}

                  <div className="space-y-2.5 min-w-0">
                    {!isClientContract && isSigned && downloadContractUrl && (
                      <Button
                        asChild
                        className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[44px] rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-bold text-sm gap-2"
                      >
                        <a href={downloadContractUrl} target="_blank" rel="noopener noreferrer">
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Descargar PDF</span>
                        </a>
                      </Button>
                    )}

                    {!isClientContract && !isSigned && (
                      <Button
                        type="button"
                        onClick={() => setIsModalOpen(true)}
                        className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-3 h-auto min-h-[44px] rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-sm shadow-md shadow-red-600/20 cursor-pointer"
                      >
                        Firmar Contrato
                      </Button>
                    )}

                    {isClientContract && downloadQuoteUrl && (
                      <Button
                        asChild
                        variant="outline"
                        className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-2xl border-slate-200 text-slate-800 font-bold text-sm gap-2"
                      >
                        <a href={downloadQuoteUrl} target="_blank" rel="noopener noreferrer">
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Descargar PDF</span>
                        </a>
                      </Button>
                    )}
                  </div>

                  {outstandingBalance > 0 && (
                    <div className="space-y-2.5 pt-1 min-w-0">
                      <SpeiDetailsCard
                        bankName={bankName}
                        bankBeneficiary={bankBeneficiary}
                        bankAccount={bankAccount}
                        bankClabe={bankClabe}
                        concept={folio}
                        amountToTransfer={outstandingBalance}
                        amountLabel="Saldo pendiente por liquidar"
                        copiedField={copiedField}
                        onCopy={handleCopy}
                      />
                      {!isFullySettled && !isReview && (
                        <button
                          type="button"
                          onClick={() => setIsModalOpen(true)}
                          className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2 text-xs font-bold text-red-600 hover:text-red-700 underline underline-offset-2 cursor-pointer"
                        >
                          Reportar Pago
                        </button>
                      )}
                    </div>
                  )}

                  <Button
                    asChild
                    variant="ghost"
                    className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-semibold text-xs sm:text-sm gap-2"
                  >
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Abrir WhatsApp</span>
                    </a>
                  </Button>
                </div>
              )}
            </section>
          </aside>
        </div>

        <footer className="mt-8 text-center text-xs text-slate-500 font-medium">
          Vendetta Live Music • Folio {folio}
        </footer>
      </div>

      <OfficialRepertoireModal
        open={isRepertoireOpen}
        onClose={() => setIsRepertoireOpen(false)}
        songs={officialSongs}
      />

      {/* ================================================================== */}
      {/* MODAL NATIVO: FIRMA DIGITAL + ACORDEÓN DE CONTRATO + DATOS SPEI    */}
      {/* ================================================================== */}
      <dialog
        ref={dialogRef}
        {...({ closedby: "any" } as any)}
        aria-labelledby="booking-modal-title"
        onClose={() => setIsModalOpen(false)}
        onPointerDown={(e) => {
          pressedOutsideRef.current = isOutsideDialog(e)
        }}
        onPointerUp={(e) => {
          if (pressedOutsideRef.current && isOutsideDialog(e)) {
            setIsModalOpen(false)
          }
          pressedOutsideRef.current = false
        }}
        className="w-[calc(100%-1.5rem)] max-w-lg max-h-[90dvh] m-auto rounded-3xl bg-white p-0 text-slate-950 shadow-2xl border border-slate-200 overflow-hidden backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs open:flex open:flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 id="booking-modal-title" className="text-base sm:text-lg font-black text-slate-950 truncate">
              {isSigned
                ? hasCreditedDeposit
                  ? "Reportar Pago SPEI"
                  : "Reportar Anticipo SPEI"
                : "Apartar Fecha y Firmar Contrato"}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Folio <span className="font-mono font-bold text-red-600">{folio}</span> •{" "}
              {hasCreditedDeposit
                ? `Saldo pendiente ${formatMXN(outstandingBalance)} MXN`
                : `Anticipo ${formatMXN(depositAmount)} MXN`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(false)}
            aria-label="Cerrar"
            className="p-2 rounded-xl text-slate-500 hover:text-slate-950 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isModalOpen && (
          <div className="flex-1 overflow-y-auto p-5 space-y-5 min-w-0 custom-scrollbar-slate">
            {isClientContract ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
                La formalización legal se realizará mediante el contrato proporcionado por el cliente.
              </div>
            ) : !isSigned ? (
              <ContractSigner
                embedded
                bookingId={booking.id}
                clientName={booking.clientName}
                shortId={folio}
                isSigned={isSigned}
                signedAt={signedAt}
                clientSignature={booking.clientSignature}
                adminSignature={booking.adminSignature}
                contractLegalText={
                  booking.event?.venueType?.toLowerCase() === "bar" ||
                  booking.venueType?.toLowerCase() === "bar"
                    ? globalConfig?.contractBarLegalText || undefined
                    : globalConfig?.contractLegalText || undefined
                }
                eventDate={booking.requestedDate}
                eventTime={booking.startTime}
                eventEndTime={booking.endTime}
                eventAmount={totalAmount}
                depositAmount={depositAmount}
                remainingAmount={scheduledBalance}
                bandHours={booking.bandHours || booking.event?.bandHours}
                packageName={booking.packageName}
                eventAddress={fullAddress}
                downloadContractUrl={downloadContractUrl}
                clientProvidesAudio={isClientAudio}
              />
            ) : null}

            {!isFullySettled && (
              <div className="pt-4 border-t border-slate-100 space-y-3.5 min-w-0">
                <div className="space-y-0.5">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-900 block">
                    Datos Bancarios SPEI
                  </span>
                  <p className="text-xs text-slate-500">
                    {hasCreditedDeposit
                      ? `Ya cuentas con ${formatMXN(creditedDepositAmount)} MXN acreditados. Transfiere el saldo restante de ${formatMXN(outstandingBalance)} MXN y reporta tu referencia.`
                      : `Transfiere tu anticipo de ${formatMXN(depositAmount)} MXN y reporta tu referencia.`}
                  </p>
                </div>

                <SpeiDetailsCard
                  bankName={bankName}
                  bankBeneficiary={bankBeneficiary}
                  bankAccount={bankAccount}
                  bankClabe={bankClabe}
                  concept={folio}
                  copiedField={copiedField}
                  onCopy={handleCopy}
                />

                {!isReview && (
                  <form onSubmit={handleReportDeposit} className="space-y-2.5 pt-1">
                    <Label htmlFor="modalPaymentRef" className="text-xs font-bold text-slate-700 block">
                      ¿Ya transferiste? Reporta tu referencia
                    </Label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        id="modalPaymentRef"
                        placeholder="Clave de rastreo o titular"
                        value={paymentRefInput}
                        onChange={(e) => setPaymentRefInput(e.target.value)}
                        className="bg-slate-50 border border-slate-200 text-slate-950 placeholder:text-slate-400 rounded-xl h-10 text-xs flex-1 min-w-0"
                        required
                      />
                      <Button
                        type="submit"
                        disabled={isSubmittingDeposit}
                        className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-4 py-2.5 h-auto min-h-[44px] rounded-xl bg-slate-950 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                      >
                        {isSubmittingDeposit ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : hasCreditedDeposit ? (
                          "Reportar Pago"
                        ) : (
                          "Reportar Anticipo"
                        )}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  )
}
