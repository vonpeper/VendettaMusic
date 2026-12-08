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
  Sparkles,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RockBackground } from "@/components/funnel/RockBackground"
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
          <span className="font-mono text-base font-black text-red-600 shrink-0">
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
          className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl h-8 px-3 gap-1.5 shrink-0 cursor-pointer"
        >
          {copiedField === "clabe" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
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
}: PremiumClientQuoteViewProps) {
  const [copiedField, setCopiedField] = useState<"clabe" | "account" | null>(null)
  const [paymentRefInput, setPaymentRefInput] = useState("")
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)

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

  const ivaAmount = financials.ivaAmount
  const totalAmount = financials.clientTotal
  const depositAmount = financials.depositAmount
  const scheduledBalance = financials.balanceDue
  const depositPercent = totalAmount > 0 ? Math.round((depositAmount / totalAmount) * 100) : 50
  const remainingPercent = Math.max(0, 100 - depositPercent)

  const completedPayments = (booking.payments || [])
    .filter((p: any) => p.status === "completed" || p.status === "paid")
    .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)

  const outstandingBalance = isPaid
    ? 0
    : completedPayments > 0
    ? Math.max(0, totalAmount - completedPayments)
    : isPartialPaid
    ? scheduledBalance
    : totalAmount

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
    <div className="min-h-screen bg-[#f8fafc] text-slate-950 relative overflow-x-hidden font-sans selection:bg-red-600 selection:text-white">
      <RockBackground intensity="subtle" />

      <div className="max-w-xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16 relative z-10 space-y-5 min-w-0">
        {/* ================================================================ */}
        {/* 1. ENCABEZADO EJECUTIVO                                          */}
        {/* ================================================================ */}
        <section className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 relative overflow-hidden space-y-5 min-w-0">
          <div className="h-1 w-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 absolute top-0 left-0 right-0" />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 min-w-0">
            <div className="px-2.5 py-1.5 rounded-xl bg-[#07080D] flex items-center justify-center shrink-0">
              <img
                src="/images/logo-vendetta-2026.webp"
                alt="Vendetta Live Music"
                width={380}
                height={116}
                className="h-7 sm:h-8 w-auto object-contain"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-full border border-slate-200 shrink-0">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Folio
              </span>
              <span className="font-mono font-black text-red-600 text-xs sm:text-sm tracking-wider">
                {folio}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 min-w-0">
            {isExpired ? (
              <Badge className="bg-slate-100 text-slate-700 border border-slate-300 px-3 py-1 text-xs font-bold">
                Vencida
              </Badge>
            ) : isConfirmed ? (
              <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-emerald-600 shrink-0" />
                Fecha Confirmada
              </Badge>
            ) : (
              <Badge className="bg-red-50 text-red-700 border border-red-200 px-3 py-1 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-500 shrink-0" />
                Propuesta Lista
              </Badge>
            )}

            <div className="space-y-0.5 min-w-0">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-950 break-words leading-tight">
                {booking.clientName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 font-medium break-words">
                {occasionTitle}
              </p>
            </div>
          </div>

          {/* Ficha rápida de 3 datos con iconos */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 gap-3.5 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-red-50 text-red-600 shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Fecha
                </span>
                <span className="text-sm font-bold text-slate-950 capitalize break-words block">
                  {eventDateFormatted}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-600 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Horario de Show
                </span>
                <span className="text-sm font-bold text-slate-950 break-words block">
                  {showTimeFormatted}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Lugar / Municipio
                </span>
                <span className="text-sm font-bold text-slate-950 break-words block">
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
        </section>

        {/* ================================================================ */}
        {/* 2. TU EXPERIENCIA MUSICAL (QUÉ INCLUYE)                          */}
        {/* ================================================================ */}
        <section className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-4 min-w-0">
          <div className="space-y-1 min-w-0">
            <span className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 block">
              Tu Experiencia Musical
            </span>
            <h2 className="text-lg sm:text-xl font-black text-slate-950 break-words leading-snug">
              {packageDisplayName}
            </h2>
            {showDurationLabel && (
              <p className="text-xs sm:text-sm font-bold text-amber-700">
                {showDurationLabel}
              </p>
            )}
          </div>

          <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed min-w-0">
            <li className="flex items-start gap-2.5 min-w-0">
              <Check className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="break-words">
                <strong className="text-slate-950">Repertorio Pop &amp; Rock 100% en vivo:</strong>{" "}
                éxitos de los 80s, Rock en tu Idioma, Ska, Disco y 2000s en inglés y español, cero pistas.
              </span>
            </li>
            <li className="flex items-start gap-2.5 min-w-0">
              <Check className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="break-words">
                <strong className="text-slate-950">
                  {isClientAudio ? "Backline e instrumentos propios:" : "Audio e iluminación profesional:"}
                </strong>{" "}
                {isClientAudio
                  ? "instrumentación profesional de gira (audio PA provisto por el recinto o cliente)."
                  : "equipo de audio calibrado e iluminación escénica profesional listos para tu evento."}
              </span>
            </li>
            <li className="flex items-start gap-2.5 min-w-0">
              <Check className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="break-words">
                <strong className="text-slate-950">Montaje puntual y producción directa:</strong>{" "}
                instalación y pruebas de sonido previas a la llegada de tus invitados.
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
        </section>

        {/* ================================================================ */}
        {/* 3. RESUMEN DE INVERSIÓN (CERO CONFUSIÓN)                         */}
        {/* ================================================================ */}
        <section className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-4 min-w-0">
          <div className="space-y-0.5 min-w-0">
            <span className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 block">
              Resumen de Inversión
            </span>
            <p className="text-xs text-slate-500 font-medium">
              Montos claros en Moneda Nacional (MXN)
            </p>
          </div>

          <div className="divide-y divide-slate-100 text-sm min-w-0">
            <div className="py-2.5 flex items-baseline justify-between gap-3 min-w-0">
              <span className="text-slate-700 font-medium break-words min-w-0">
                {packageDisplayName}
                {showDurationLabel ? ` (${showDurationLabel})` : ""}
              </span>
              <span className="font-mono font-bold text-slate-950 shrink-0">
                {formatMXN(baseAmount)}
              </span>
            </div>

            {visibleLineItems.map((item) => (
              <div key={item.id} className="py-2.5 flex items-baseline justify-between gap-3 min-w-0">
                <span className="text-slate-700 font-medium break-words min-w-0">
                  {item.description}
                  {item.quantity > 1 ? ` (x${item.quantity})` : ""}
                </span>
                <span className="font-mono font-bold text-slate-950 shrink-0">
                  {formatMXN(item.lineTotal)}
                </span>
              </div>
            ))}

            {viaticosAmount > 0 && (
              <div className="py-2.5 flex items-baseline justify-between gap-3 min-w-0">
                <span className="text-slate-700 font-medium break-words min-w-0">
                  Viáticos y traslados ({destinationCity})
                </span>
                <span className="font-mono font-bold text-slate-950 shrink-0">
                  {formatMXN(viaticosAmount)}
                </span>
              </div>
            )}

            {discountAmount > 0 && (
              <div className="py-2.5 flex items-baseline justify-between gap-3 min-w-0">
                <span className="text-emerald-700 font-semibold break-words min-w-0">
                  Descuento aplicado
                </span>
                <span className="font-mono font-bold text-emerald-700 shrink-0">
                  -{formatMXN(discountAmount)}
                </span>
              </div>
            )}

            {hasInvoice && (
              <div className="py-2.5 flex items-baseline justify-between gap-3 min-w-0">
                <span className="text-slate-700 font-medium min-w-0">IVA (16%)</span>
                <span className="font-mono font-bold text-slate-950 shrink-0">
                  {formatMXN(ivaAmount)}
                </span>
              </div>
            )}

            <div className="pt-3.5 pb-1 flex items-baseline justify-between gap-3 border-t border-slate-200 min-w-0">
              <span className="font-black text-slate-950 text-base">Total del Evento</span>
              <span className="font-mono font-black text-2xl text-slate-950 tracking-tight shrink-0">
                {formatMXN(totalAmount)}{" "}
                <span className="font-sans text-xs font-bold text-slate-500">MXN</span>
              </span>
            </div>
          </div>

          {/* Esquema oficial 50% / 50% */}
          <div className="rounded-2xl bg-gradient-to-br from-red-50/80 via-amber-50/40 to-white border border-red-200/80 p-4 space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm min-w-0">
              <span className="font-semibold text-slate-800 break-words">
                Anticipo para Apartar ({depositPercent}%):
              </span>
              <span className="font-mono font-black text-red-700 shrink-0">
                {formatMXN(depositAmount)} MXN
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm min-w-0">
              <span className="font-semibold text-slate-700 break-words">
                Restante el Día del Evento ({remainingPercent}%):
              </span>
              <span className="font-mono font-bold text-slate-900 shrink-0">
                {formatMXN(scheduledBalance)} MXN
              </span>
            </div>
          </div>
        </section>

        {/* ================================================================ */}
        {/* 4. UN SOLO PASO SIGUIENTE (ACCIÓN CLARA)                         */}
        {/* ================================================================ */}
        <section className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-4 min-w-0">
          {isExpired ? (
            <div className="space-y-4 min-w-0">
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1 min-w-0">
                <h2 className="text-base font-black text-slate-900">Propuesta vencida</h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
                  La vigencia de esta propuesta concluyó. Escríbenos para confirmar si tu fecha sigue disponible.
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                className="w-full h-11 rounded-2xl border-slate-300 text-slate-800 hover:bg-slate-50 font-bold text-sm"
              >
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4 mr-2 text-emerald-600 shrink-0" />
                  Resolver duda por WhatsApp
                </a>
              </Button>
            </div>
          ) : !isConfirmed ? (
            <div className="space-y-3 min-w-0">
              {isReview && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 leading-relaxed break-words">
                  <strong className="font-bold">Comprobante en validación:</strong>{" "}
                  <span className="font-mono">{booking.paymentRef}</span>. Validaremos tu depósito a la brevedad.
                </div>
              )}

              <Button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="w-full h-12 sm:h-13 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-sm shadow-md shadow-red-600/20 cursor-pointer"
              >
                Apartar Fecha y Firmar Contrato
              </Button>

              <Button
                asChild
                variant="outline"
                className="w-full h-11 rounded-2xl border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs sm:text-sm"
              >
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4 mr-2 text-emerald-600 shrink-0" />
                  Resolver duda por WhatsApp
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
                  <p className="text-xs sm:text-sm text-emerald-900/90 mt-0.5 break-words">
                    {isPaid
                      ? "Tu evento está liquidado y confirmado en nuestra agenda."
                      : isSigned
                      ? `Contrato formalizado digitalmente${signedAt ? ` el ${formatDateMX(signedAt, "d 'de' MMMM")}` : ""}.`
                      : "Anticipo acreditado y fecha reservada en nuestra agenda."}
                  </p>
                </div>
              </div>

              {isReview && !isPaid && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 leading-relaxed break-words">
                  <strong className="font-bold">Comprobante en validación:</strong>{" "}
                  <span className="font-mono">{booking.paymentRef}</span>.
                </div>
              )}

              <div className="space-y-2.5 min-w-0">
                {!isClientContract && isSigned && downloadContractUrl && (
                  <Button
                    asChild
                    className="w-full h-12 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-bold text-sm"
                  >
                    <a href={downloadContractUrl} target="_blank" rel="noopener noreferrer">
                      <Download className="w-4 h-4 mr-2 shrink-0" />
                      Descargar Contrato PDF
                    </a>
                  </Button>
                )}

                {!isClientContract && !isSigned && (
                  <Button
                    type="button"
                    onClick={() => setIsModalOpen(true)}
                    className="w-full h-12 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-sm shadow-md shadow-red-600/20 cursor-pointer"
                  >
                    Firmar Contrato Digital
                  </Button>
                )}

                {isClientContract && downloadQuoteUrl && (
                  <Button
                    asChild
                    variant="outline"
                    className="w-full h-11 rounded-2xl border-slate-200 text-slate-800 font-bold text-sm"
                  >
                    <a href={downloadQuoteUrl} target="_blank" rel="noopener noreferrer">
                      <Download className="w-4 h-4 mr-2 shrink-0" />
                      Descargar Cotización PDF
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
                  {!isPaid && !isReview && (
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(true)}
                      className="w-full text-center text-xs font-bold text-red-600 hover:text-red-700 underline underline-offset-2 py-1 cursor-pointer"
                    >
                      Reportar comprobante de transferencia SPEI
                    </button>
                  )}
                </div>
              )}

              <Button
                asChild
                variant="ghost"
                className="w-full h-10 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-semibold text-xs sm:text-sm"
              >
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4 mr-2 text-emerald-600 shrink-0" />
                  Resolver duda por WhatsApp
                </a>
              </Button>
            </div>
          )}
        </section>

        <footer className="pt-2 text-center text-[11px] text-slate-500 font-medium">
          Vendetta Live Music • Folio {folio}
        </footer>
      </div>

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
              {isSigned ? "Reportar Anticipo SPEI" : "Apartar Fecha y Firmar Contrato"}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Folio <span className="font-mono font-bold text-red-600">{folio}</span> • Anticipo {formatMXN(depositAmount)} MXN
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

            {!isPaid && (
              <div className="pt-4 border-t border-slate-100 space-y-3.5 min-w-0">
                <div className="space-y-0.5">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-900 block">
                    Datos Bancarios SPEI
                  </span>
                  <p className="text-xs text-slate-500">
                    Transfiere tu anticipo de {formatMXN(depositAmount)} MXN y reporta tu referencia.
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
                        className="h-10 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 text-white font-bold text-xs shrink-0 cursor-pointer"
                      >
                        {isSubmittingDeposit ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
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
