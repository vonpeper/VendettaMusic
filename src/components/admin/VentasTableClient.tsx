"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import Link from "next/link"
import {
  Loader2,
  Trash2,
  AlertTriangle,
  CheckSquare,
  Square,
  Calendar,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ShieldAlert,
  UserCheck,
  Users,
  MoreHorizontal,
  MessageSquare,
  Eye,
  Search,
  X,
  RefreshCw,
  PhoneCall,
  CheckCircle2,
  MapPin,
  Clock,
  Sparkles,
  Check,
  Ban,
  MessageCircle,
  Download,
  Archive,
  Send,
  CalendarCheck2
} from "lucide-react"
import { resendNotificationAction } from "@/actions/notifications"
import { getValidWhatsappPhone } from "@/lib/phone"
import { computeEventFinancials } from "@/lib/pricing"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatDateMX, formatCurrency, cn } from "@/lib/utils"
import {
  updateBookingStatusAction,
  reactivateBookingAction,
  markLeadContactedAction,
  scheduleLeadCallAction,
  confirmDepositPaidAction,
  discardLeadAction
} from "@/actions/ventas"
import { convertInquiryToBookingAction, updateInquiryStatusAction } from "@/actions/contact"
import { FollowUpButton } from "./FollowUpButton"
import { ContractStatusSwitcher } from "./ContractStatusSwitcher"
import { PreConfirmChecklist, PreConfirmData } from "./PreConfirmChecklist"
import { MapsStatusBadge } from "./MapsStatusBadge"
import { getMapsStatus } from "@/lib/viaticos/maps-status"

export interface PendingInquiryItem {
  id: string
  name: string
  phone?: string | null
  email?: string | null
  requestedDate?: Date | string | null
  eventType?: string | null
  message?: string | null
  status: string
  createdAt: Date | string
}

export interface Booking {
  id: string
  shortId: string | null
  clientName: string
  customName?: string | null
  requestedDate: Date | string
  packageName: string
  baseAmount: number
  viaticosAmount: number
  discountAmount?: number | null
  depositAmount: number
  guestCount?: number
  createdAt?: Date | string
  lineItems?: any[]
  invoice?: boolean
  originalPrice?: number | null
  status: string
  paymentStatus?: string
  clientPhone: string
  followUpCount: number
  lastFollowUpAt?: Date | string | null
  lastContactedAt?: Date | string | null
  quoteSentAt?: Date | string | null
  expiresAt?: Date | string | null
  signedAt?: Date | string | null
  clientSignature?: string | null
  clientEmail?: string | null
  mapsLink?: string | null
  city?: string | null
  state?: string | null
  address?: string | null
  venueType?: string | null
  source?: string | null
  eventId?: string | null
  startTime?: string | null
  endTime?: string | null
  cancellationReason?: string | null
  closedAt?: Date | string | null
  event?: {
    id?: string
    customName?: string | null
    date?: Date | string
    location?: { name?: string | null; city?: string | null; mapsLink?: string | null } | null
    musicians?: any[]
    contracts?: any[]
    invoice?: boolean | null
    guestCount?: number | null
  } | null
  notifications?: {
    admin: string
    client: string
    musicians: string
  }
  contractStatus?: string
  client?: { whatsapp?: string | null; name?: string | null; city?: string | null } | null
  payments?: any[]
  adminNote?: string | null
}

export type FunnelTab = "nuevos" | "cotizados" | "confirmados" | "archivo"

const COTIZADOS_STATUSES = ["propuesta_enviada", "cotizado"]
const CONFIRMADOS_STATUSES = ["agendado", "confirmado", "completado"]
const ARCHIVO_STATUSES = ["cancelado", "expirado", "expired", "no_interesado", "no_cerrado"]

export function getFunnelStage(status?: string | null): FunnelTab {
  const s = (status || "").toLowerCase().trim()
  if (COTIZADOS_STATUSES.includes(s)) return "cotizados"
  if (CONFIRMADOS_STATUSES.includes(s)) return "confirmados"
  if (ARCHIVO_STATUSES.includes(s)) return "archivo"
  return "nuevos"
}

export interface UncontactedInfo {
  reason: "pending_no_contact" | "quoted_24h_no_followup"
  ageLabel: string
  elapsedHours: number
}

const EXCLUDED_UNCONTACTED_STATUSES = [
  "confirmado",
  "confirmed",
  "agendado",
  "completado",
  "completed",
  "no_cerrado",
  "cancelado",
  "expired",
  "expirado",
  "no_interesado",
]

function formatUncontactedAge(elapsedMs: number): string {
  const totalHours = Math.max(0, Math.floor(elapsedMs / (1000 * 60 * 60)))
  if (totalHours < 24) {
    return `hace ${Math.max(1, totalHours)}h`
  }
  const days = Math.floor(totalHours / 24)
  return `hace ${days}d`
}

export function getUncontactedInfo(
  b: Pick<
    Booking,
    | "status"
    | "lastContactedAt"
    | "followUpCount"
    | "createdAt"
    | "quoteSentAt"
    | "signedAt"
    | "clientSignature"
    | "paymentStatus"
    | "event"
  >,
  now: Date = new Date()
): UncontactedInfo | null {
  const s = (b.status || "").toLowerCase().trim()
  if (EXCLUDED_UNCONTACTED_STATUSES.includes(s)) return null
  if (b.lastContactedAt) return null
  if ((b.followUpCount || 0) > 0) return null

  // 1) Siguen en pendiente o pendiente_aprobacion sin haber sido marcados como contactados
  if (s === "pendiente" || s === "pendiente_aprobacion" || s === "pending") {
    const anchor = b.createdAt ? new Date(b.createdAt) : now
    const elapsedMs = Number.isNaN(anchor.getTime()) ? 0 : Math.max(0, now.getTime() - anchor.getTime())
    return {
      reason: "pending_no_contact",
      ageLabel: formatUncontactedAge(elapsedMs),
      elapsedHours: Math.floor(elapsedMs / (1000 * 60 * 60)),
    }
  }

  // 2) Tienen propuesta enviada (propuesta_enviada / cotizado) > 24h sin seguimiento y sin respuesta/firma
  if (s === "propuesta_enviada" || s === "cotizado") {
    const hasSignedContract = Boolean(
      b.signedAt ||
        b.clientSignature ||
        b.event?.contracts?.some(
          (c: any) => c.status === "signed" || c.status === "firmado" || Boolean(c.signedAt)
        )
    )
    const payStatus = (b.paymentStatus || "").toLowerCase().trim()
    const hasPaymentResponse = payStatus === "paid" || payStatus === "review"
    if (hasSignedContract || hasPaymentResponse) return null

    const anchorRaw = b.quoteSentAt || b.createdAt
    if (!anchorRaw) return null
    const anchor = new Date(anchorRaw)
    if (Number.isNaN(anchor.getTime())) return null

    const elapsedMs = now.getTime() - anchor.getTime()
    if (elapsedMs > 24 * 60 * 60 * 1000) {
      return {
        reason: "quoted_24h_no_followup",
        ageLabel: formatUncontactedAge(elapsedMs),
        elapsedHours: Math.floor(elapsedMs / (1000 * 60 * 60)),
      }
    }
  }

  return null
}

export const calculateBookingFinancials = (r: Booking) => {
  const fin = computeEventFinancials({
    baseShowPrice: Number(r.baseAmount || 0),
    viaticosAmount: Number(r.viaticosAmount || 0),
    discountAmount: Number(r.discountAmount || 0),
    lineItems: (r.lineItems || []).map((it: any) => ({
      description: it.description,
      quantity: Number(it.quantity || 1),
      unitCost: Number(it.unitCost || 0),
      lineTotal: Number(it.lineTotal ?? Number(it.quantity || 1) * Number(it.unitCost || 0)),
      providerCost: it.providerCost,
      officeMargin: it.officeMargin,
    })),
    applyIva: Boolean(r.event?.invoice || r.invoice),
    depositOverride: r.depositAmount !== null && r.depositAmount !== undefined ? Number(r.depositAmount) : undefined,
  })
  return {
    subtotal: fin.clientSubtotal,
    iva: fin.ivaAmount,
    total: fin.clientTotal,
    lineItemsTotal: fin.lineItemsClientTotal,
    requiredDeposit: fin.requiredDeposit,
    depositAmount: fin.depositAmount,
    balanceDue: fin.balanceDue,
  }
}

export const getDynamicPaymentStatus = (r: Booking) => {
  const { total, requiredDeposit } = calculateBookingFinancials(r)
  const hasExplicitZero = r.depositAmount === 0 && (r.paymentStatus || "").toLowerCase() !== "paid"
  const deposit = Number(r.depositAmount || 0) > 0 ? Number(r.depositAmount) : (hasExplicitZero ? 0 : requiredDeposit)
  const paidFromPayments = (r.payments || [])
    .filter((p: any) => p.status === "completed" || p.status === "paid")
    .reduce((sum: number, p: any) => sum + Number(p.amount), 0)
  const paid = paidFromPayments > 0
    ? paidFromPayments
    : ((r.paymentStatus || "").toLowerCase() === "paid" ? Number(r.depositAmount || 0) : 0)
  const balance = total - paid

  if (total === 0) return { label: "POR COTIZAR", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" }
  if (paid === 0 && deposit === 0) return { label: "SIN ANTICIPO", color: "bg-gray-500/10 text-gray-400 border-gray-500/20" }
  if (paid === 0) return { label: "ANTICIPO 50%", color: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20" }
  if (balance <= 0) return { label: "LIQUIDADO", color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" }
  if (paid >= deposit) return { label: "ANTICIPO PAGADO", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" }
  return { label: "PAGO PARCIAL", color: "bg-orange-500/10 text-orange-400 border-orange-500/20" }
}

export function formatDaysRemaining(targetDate: Date | string) {
  const d = new Date(targetDate)
  if (isNaN(d.getTime())) return null
  const now = new Date()
  const dMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const diffDays = Math.round((dMidnight - nowMidnight) / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return { text: "Hoy", color: "text-amber-400 bg-amber-500/10 border-amber-500/20" }
  if (diffDays === 1) return { text: "Mañana", color: "text-amber-300 bg-amber-500/10 border-amber-500/20" }
  if (diffDays > 1) return { text: `En ${diffDays}d`, color: diffDays <= 7 ? "text-amber-400 bg-amber-500/10 border-amber-500/20" : "text-blue-400 bg-blue-500/10 border-blue-500/20" }
  return { text: `Hace ${Math.abs(diffDays)}d`, color: "text-muted-foreground bg-muted/20 border-border/40" }
}

export function getWhatsAppDirectUrl(phone: string, clientName: string, shortId?: string | null) {
  const digits = phone.replace(/\D/g, "")
  if (!digits) return null
  const cleanPhone = digits.length === 10 ? `52${digits}` : digits
  const greeting = `Hola ${clientName.trim()} 👋 Te saludamos del equipo de Vendetta Live Music respecto a tu solicitud${shortId ? ` (${shortId})` : ""}. ¿Tienes un momento para conversar sobre tu evento?`
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(greeting)}`
}

export function getWhatsAppClosureUrl(phone: string, clientName: string, eventDate?: Date | string | null) {
  const digits = phone.replace(/\D/g, "")
  if (!digits) return null
  const cleanPhone = digits.length === 10 ? `52${digits}` : digits
  const formattedDate = eventDate ? formatDateMX(new Date(eventDate), "dd 'de' MMMM") : "acordada"
  const message = `Hola ${clientName.trim()}, para mantener actualizada nuestra agenda liberamos la fecha tentativa del ${formattedDate}. Si en el futuro retoman el evento, con gusto volvemos a cotizar. ¡Mucho éxito con su fiesta!`
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
}

export const DISCARD_REASONS = [
  "Fuera de presupuesto",
  "Contrató a otra banda",
  "Evento cancelado",
  "Sin respuesta"
] as const

type SortKey = "fecha" | "cliente" | "monto" | "estado"
type SortDir = "asc" | "desc"

const FUNNEL_TABS: { id: Exclude<FunnelTab, "archivo">; label: string; subtitle: string; icon: any; activeClass: string }[] = [
  {
    id: "nuevos",
    label: "1. Por Cotizar",
    subtitle: "Sin propuesta",
    icon: Sparkles,
    activeClass: "bg-blue-600 text-white shadow-sm shadow-blue-600/30"
  },
  {
    id: "cotizados",
    label: "2. Cotizados",
    subtitle: "En seguimiento",
    icon: Send,
    activeClass: "bg-cyan-600 text-white shadow-sm shadow-cyan-600/30"
  },
  {
    id: "confirmados",
    label: "3. Confirmados",
    subtitle: "En Agenda",
    icon: CalendarCheck2,
    activeClass: "bg-emerald-600 text-white shadow-sm shadow-emerald-600/30"
  },
]

export function VentasTableClient({
  items,
  inquiries = [],
  followUpTemplate,
  initialTab = "nuevos",
}: {
  items: Booking[]
  inquiries?: PendingInquiryItem[]
  followUpTemplate?: string | null
  initialTab?: FunnelTab
}) {
  const [localItems, setLocalItems] = useState<Booking[]>(items)
  const [localInquiries, setLocalInquiries] = useState<PendingInquiryItem[]>(inquiries)
  useEffect(() => {
    setLocalItems(items)
  }, [items])
  useEffect(() => {
    setLocalInquiries(inquiries)
  }, [inquiries])

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [reactivatingBooking, setReactivatingBooking] = useState<any | null>(null)
  const [preConfirmData, setPreConfirmData] = useState<PreConfirmData | null>(null)
  const [isReactivating, setIsReactivating] = useState(false)
  const [search, setSearch] = useState("")
  const [sourceFilter, setSourceFilter] = useState<"all" | "web" | "manual">("all")
  const [onlyMissingMaps, setOnlyMissingMaps] = useState(false)
  const [onlyUncontacted, setOnlyUncontacted] = useState(false)
  const [tabFilter, setTabFilter] = useState<FunnelTab>(initialTab)
  const [discardTargetLead, setDiscardTargetLead] = useState<Booking | null>(null)
  const [selectedDiscardReason, setSelectedDiscardReason] = useState<string>("Fuera de presupuesto")
  const [isDiscarding, setIsDiscarding] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>("fecha")
  const [sortDir, setSortDir] = useState<SortDir>("desc")
  const router = useRouter()

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc")
    else { setSortKey(key); setSortDir("asc") }
  }

  // Búsqueda instantánea por nombre, WhatsApp, folio VND-XXXX o lugar (aplica a todas las pestañas para mantener conteos reales)
  const searchAndSourceMatched = useMemo(() => {
    const q = search.toLowerCase().trim()
    const qDigits = q.replace(/\D/g, "")

    return localItems.filter(b => {
      if (sourceFilter !== "all") {
        const s = (b.source || "").toLowerCase()
        const isManual = s === "manual" || s === "eventualidad" || s === "post_show"
        if (sourceFilter === "manual" && !isManual) return false
        if (sourceFilter === "web" && isManual) return false
      }

      if (!q) return true

      const eventTitle = (b.event?.customName || b.customName || "").toLowerCase()
      const clientName = (b.clientName || b.client?.name || "").toLowerCase()
      const sid = (b.shortId || "").toLowerCase()
      const phoneRaw = (b.clientPhone || b.client?.whatsapp || "").toLowerCase()
      const phoneDigits = phoneRaw.replace(/\D/g, "")
      const email = (b.clientEmail || "").toLowerCase()
      const locationText = [
        b.city,
        b.state,
        b.address,
        b.venueType,
        b.event?.location?.name,
        b.event?.location?.city,
        b.client?.city,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      const pkg = (b.packageName || "").toLowerCase()
      const note = (b.adminNote || "").toLowerCase()

      return (
        eventTitle.includes(q) ||
        clientName.includes(q) ||
        sid.includes(q) ||
        phoneRaw.includes(q) ||
        (qDigits.length >= 3 && phoneDigits.includes(qDigits)) ||
        email.includes(q) ||
        locationText.includes(q) ||
        pkg.includes(q) ||
        note.includes(q)
      )
    })
  }, [localItems, search, sourceFilter])

  const resolveBookingMaps = (b: Booking) => b.mapsLink || b.event?.location?.mapsLink || null

  const tabCounts = useMemo(() => {
    const counts: Record<FunnelTab, number> = {
      nuevos: 0,
      cotizados: 0,
      confirmados: 0,
      archivo: 0,
    }
    for (const item of searchAndSourceMatched) {
      if (onlyMissingMaps && getMapsStatus(resolveBookingMaps(item)).status === "verified") continue
      if (onlyUncontacted && !getUncontactedInfo(item)) continue
      counts[getFunnelStage(item.status)]++
    }
    return counts
  }, [searchAndSourceMatched, onlyMissingMaps, onlyUncontacted])

  const uncontactedCount = useMemo(() => {
    return searchAndSourceMatched.filter(item => {
      if (onlyMissingMaps && getMapsStatus(resolveBookingMaps(item)).status === "verified") return false
      return getUncontactedInfo(item) !== null
    }).length
  }, [searchAndSourceMatched, onlyMissingMaps])

  const missingMapsCount = useMemo(() => {
    return searchAndSourceMatched.filter(item => {
      if (getFunnelStage(item.status) === "archivo") return false
      if (onlyUncontacted && !getUncontactedInfo(item)) return false
      return getMapsStatus(resolveBookingMaps(item)).status !== "verified"
    }).length
  }, [searchAndSourceMatched, onlyUncontacted])

  const matchedInquiries = useMemo(() => {
    if (sourceFilter === "manual") return []
    const q = search.toLowerCase().trim()
    const qDigits = q.replace(/\D/g, "")
    return localInquiries.filter(inq => {
      if (!q) return true
      const name = (inq.name || "").toLowerCase()
      const phone = (inq.phone || "").toLowerCase()
      const phoneDigits = phone.replace(/\D/g, "")
      const msg = (inq.message || "").toLowerCase()
      const type = (inq.eventType || "").toLowerCase()
      return (
        name.includes(q) ||
        phone.includes(q) ||
        (qDigits.length >= 3 && phoneDigits.includes(qDigits)) ||
        msg.includes(q) ||
        type.includes(q)
      )
    })
  }, [localInquiries, search, sourceFilter])

  const handleConvertInquiry = async (inquiryId: string) => {
    setActionLoadingId(inquiryId)
    try {
      const res = await convertInquiryToBookingAction(inquiryId)
      if (res.success && res.redirectUrl) {
        router.push(res.redirectUrl)
      } else {
        toast.error(res.error || "Error al convertir prospecto")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleDiscardInquiry = async (inquiryId: string) => {
    setActionLoadingId(inquiryId)
    try {
      const res = await updateInquiryStatusAction(inquiryId, "discarded")
      if (res.success) {
        setLocalInquiries(prev => prev.filter(i => i.id !== inquiryId))
        toast.success("Prospecto descartado")
        router.refresh()
      } else {
        toast.error(res.error || "Error al descartar")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setActionLoadingId(null)
    }
  }

  const filtered = useMemo(() => {
    return searchAndSourceMatched
      .filter(b => {
        if (onlyUncontacted) {
          const stage = getFunnelStage(b.status)
          return (stage === "nuevos" || stage === "cotizados") && getUncontactedInfo(b) !== null
        }
        return getFunnelStage(b.status) === tabFilter
      })
      .filter(b => !onlyMissingMaps || getMapsStatus(resolveBookingMaps(b)).status !== "verified")
      .sort((a, b) => {
        let cmp = 0
        if (sortKey === "fecha") cmp = new Date(a.requestedDate).getTime() - new Date(b.requestedDate).getTime()
        else if (sortKey === "cliente") cmp = (a.event?.customName || a.customName || a.clientName).localeCompare(b.event?.customName || b.customName || b.clientName)
        else if (sortKey === "monto") cmp = calculateBookingFinancials(a).total - calculateBookingFinancials(b).total
        else if (sortKey === "estado") cmp = a.status.localeCompare(b.status)
        return sortDir === "asc" ? cmp : -cmp
      })
  }, [searchAndSourceMatched, tabFilter, onlyMissingMaps, onlyUncontacted, sortKey, sortDir])

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ChevronsUpDown className="w-3 h-3 ml-1 opacity-40" />
    return sortDir === "asc" ? <ChevronUp className="w-3 h-3 ml-1 text-blue-400" /> : <ChevronDown className="w-3 h-3 ml-1 text-blue-400" />
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) setSelectedIds(new Set())
    else setSelectedIds(new Set(filtered.map(i => i.id)))
  }

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  const handleBulkDelete = async () => {
    setLoading(true)
    const ids = Array.from(selectedIds).join(",")
    try {
      const res = await fetch(`/api/booking?id=${ids}`, { method: "DELETE" })
      const json = await res.json()
      if (json.success) {
        toast.success(`${json.count} registros eliminados correctamente`)
        setSelectedIds(new Set())
        router.refresh()
      } else {
        toast.error("Error al eliminar: " + (json.error || "Desconocido"))
      }
    } catch {
      toast.error("Error de conexión al servidor")
    } finally {
      setLoading(false)
    }
  }

  const handleStatusChange = async (id: string, newStatus: string, bookingObj?: any) => {
    if ((newStatus === "agendado" || newStatus === "confirmado") && bookingObj) {
      setPreConfirmData({
        bookingId: id,
        clientName: bookingObj.clientName || bookingObj.client?.name || "Cliente",
        clientPhone: (bookingObj.clientPhone && bookingObj.clientPhone !== "5500000000" && bookingObj.clientPhone !== "0000000000") ? bookingObj.clientPhone : (bookingObj.client?.whatsapp || ""),
        mapsLink: bookingObj.mapsLink || bookingObj.event?.location?.mapsLink || null,
        musiciansCount: bookingObj.event?.musicians?.length || 0,
      })
      return
    }

    if (newStatus === "cancelado") {
      const leadToCancel = bookingObj || localItems.find(b => b.id === id)
      if (leadToCancel) {
        setDiscardTargetLead(leadToCancel)
        setSelectedDiscardReason("Fuera de presupuesto")
        return
      }
    }

    setUpdatingId(id)
    try {
      const result = await updateBookingStatusAction(id, newStatus)
      if (result.success) {
        toast.success("Estado actualizado")
        setLocalItems(prev => prev.map(b => b.id === id ? { ...b, status: newStatus } : b))
        router.refresh()
      } else toast.error("Error: " + result.error)
    } catch { toast.error("Error de red") }
    finally { setUpdatingId(null) }
  }

  const handleDiscardLead = async (lead: Booking, reason: string) => {
    setIsDiscarding(true)
    try {
      const res = await discardLeadAction({ bookingId: lead.id, reason })
      if (res.success) {
        toast.success(`Lead descartado: "${reason}"`, {
          description: `Se liberó la fecha tentativa de ${lead.clientName}.`
        })
        setLocalItems(prev => prev.map(b => b.id === lead.id ? {
          ...b,
          status: "cancelado",
          cancellationReason: reason,
          closedAt: new Date()
        } : b))
        setDiscardTargetLead(null)
        router.refresh()
      } else {
        toast.error("Error al descartar lead", { description: res.error })
      }
    } catch (err: any) {
      toast.error("Error al descartar", { description: err.message })
    } finally {
      setIsDiscarding(false)
    }
  }

  const handleMarkContacted = async (leadId: string) => {
    setActionLoadingId(leadId)
    try {
      const res = await markLeadContactedAction(leadId)
      if (res.success) {
        toast.success("Lead marcado como contactado")
        setLocalItems(prev =>
          prev.map(b =>
            b.id === leadId
              ? {
                  ...b,
                  lastContactedAt: res.lastContactedAt || new Date().toISOString(),
                  status: res.status || b.status,
                }
              : b
          )
        )
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo actualizar")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleScheduleCall = async (leadId: string) => {
    const note = window.prompt("Notas de la llamada técnica (opcional):", "Llamada acordada por WhatsApp")
    if (note === null) return
    setActionLoadingId(leadId)
    try {
      const res = await scheduleLeadCallAction(leadId, note)
      if (res.success) {
        toast.success("Llamada técnica agendada")
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo agendar la llamada")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleConfirmDeposit = async (lead: Booking) => {
    const financials = calculateBookingFinancials(lead)
    const depositToConfirm = financials.depositAmount > 0 ? financials.depositAmount : financials.requiredDeposit
    const confirmMsg = `¿Confirmar anticipo de ${formatCurrency(depositToConfirm)} para ${lead.clientName}? Esto confirmará el evento y habilitará el contrato legal.`
    if (!window.confirm(confirmMsg)) return

    setActionLoadingId(lead.id)
    try {
      const res = await confirmDepositPaidAction(lead.id)
      if (res.success) {
        toast.success("✅ Guardado y sincronizado en BD", {
          description: "Anticipo confirmado y evento agendado."
        })
        router.refresh()
      } else {
        toast.error(res.error || "Error al confirmar anticipo")
      }
    } catch {
      toast.error("Error de red")
    } finally {
      setActionLoadingId(null)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* Barra de Búsqueda Instantánea y Filtro de Origen */}
      <div className="flex flex-col md:flex-row gap-3 min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar nombre, WhatsApp, folio VND-XXXX o lugar..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 bg-card border border-border/40 rounded-xl text-sm text-foreground focus:outline-none focus:border-blue-600/50 transition-colors"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
              aria-label="Limpiar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0">
          <div className="inline-flex bg-card border border-border/40 rounded-xl p-1 gap-1">
            {(["all", "web", "manual"] as const).map(src => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-colors",
                  sourceFilter === src
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {src === "all" ? "Todos" : src === "web" ? "Web" : "Manual"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setOnlyUncontacted(v => !v)
              setSelectedIds(new Set())
            }}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors",
              onlyUncontacted
                ? "bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-600/20"
                : uncontactedCount > 0
                  ? "bg-amber-50 border-amber-400/70 text-amber-800 hover:bg-amber-100/80"
                  : "bg-card border-border/40 text-muted-foreground hover:text-foreground"
            )}
          >
            <AlertTriangle className={cn("w-3.5 h-3.5", !onlyUncontacted && uncontactedCount > 0 && "text-rose-600")} />
            <span>Sin Contactar</span>
            <span className="font-mono text-[10px] opacity-90">({uncontactedCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOnlyMissingMaps(v => !v)
              setSelectedIds(new Set())
            }}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors",
              onlyMissingMaps
                ? "bg-amber-600 text-white border-amber-500"
                : "bg-card border-border/40 text-muted-foreground hover:text-foreground"
            )}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Sin Maps</span>
            <span className="font-mono text-[10px] opacity-85">({missingMapsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTabFilter(prev => prev === "archivo" ? "nuevos" : "archivo")
              setSelectedIds(new Set())
            }}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors",
              tabFilter === "archivo"
                ? "bg-zinc-700 text-white border-zinc-600"
                : "bg-card border-border/40 text-muted-foreground hover:text-foreground"
            )}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Archivo</span>
            <span className="font-mono text-[10px] opacity-80">({tabCounts.archivo})</span>
          </button>
          <span className="text-xs font-mono text-muted-foreground whitespace-nowrap px-1">
            {filtered.length} / {localItems.length}
          </span>
        </div>
      </div>

      {/* 3 Pestañas Operativas del Embudo */}
      <div
        role="tablist"
        aria-label="Etapas del embudo de ventas"
        className="flex flex-nowrap items-center gap-2 bg-card/80 p-1.5 rounded-2xl border border-border/40 overflow-x-auto no-scrollbar w-full"
      >
        {FUNNEL_TABS.map(tab => {
          const Icon = tab.icon
          const active = tabFilter === tab.id
          const badgeCount = tab.id === "nuevos"
            ? tabCounts.nuevos + matchedInquiries.length
            : tabCounts[tab.id]
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTabFilter(tab.id)
                setOnlyUncontacted(false)
                setSelectedIds(new Set())
              }}
              className={cn(
                "shrink-0 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black tracking-tight transition-all flex items-center gap-2 whitespace-nowrap",
                active
                  ? tab.activeClass
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              <span className={cn(
                "text-[10px] font-mono px-1.5 py-0.5 rounded-md",
                active ? "bg-white/20 text-white" : "bg-muted/50 text-muted-foreground"
              )}>
                {badgeCount}
              </span>
            </button>
          )
        })}
      </div>

      {/* Consultas Web por convertir en etapa Por Cotizar */}
      {tabFilter === "nuevos" && matchedInquiries.length > 0 && (
        <div className="bg-card border border-amber-500/30 rounded-2xl p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-black uppercase tracking-wider text-foreground truncate">
                Mensajes de Contacto Web ({matchedInquiries.length})
              </span>
            </div>
            <span className="text-[11px] text-muted-foreground hidden sm:inline">Convierte a cotización con 1 clic</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {matchedInquiries.map(inq => {
              const waUrl = getWhatsAppDirectUrl(inq.phone || "", inq.name)
              return (
                <div key={inq.id} className="p-3 rounded-xl bg-muted/20 border border-border/30 flex flex-col justify-between gap-2.5 min-w-0">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-foreground truncate">{inq.name}</span>
                      {inq.requestedDate && (
                        <span className="text-[11px] font-mono text-blue-500 shrink-0">
                          {formatDateMX(inq.requestedDate, "dd/MM/yyyy")}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-muted-foreground truncate">
                      {inq.phone} {inq.eventType ? `• ${inq.eventType}` : ""}
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 break-words">{inq.message}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={actionLoadingId === inq.id}
                      onClick={() => handleConvertInquiry(inq.id)}
                      className="h-8 px-3 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      Convertir
                    </Button>
                    {waUrl && (
                      <Button size="sm" variant="outline" asChild className="h-8 px-3 text-xs font-bold rounded-lg border-emerald-500/30 text-emerald-500">
                        <a href={waUrl} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={actionLoadingId === inq.id}
                      onClick={() => handleDiscardInquiry(inq.id)}
                      className="h-8 px-2.5 text-xs font-bold text-red-500 hover:bg-red-500/10 ml-auto"
                    >
                      Descartar
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Acciones masivas */}
      {selectedIds.size > 0 && (
        <div className="bg-blue-600/10 border border-blue-600/20 p-3.5 rounded-xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-blue-600/20 flex items-center justify-center text-blue-600 font-bold text-xs shrink-0">
              {selectedIds.size}
            </div>
            <p className="text-xs sm:text-sm font-medium text-blue-600 truncate">Seleccionados</p>
          </div>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive" size="sm" className="gap-1.5 rounded-xl shadow-lg shadow-red-600/20 shrink-0">
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-background border-border text-foreground max-w-md rounded-2xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-red-500">
                  <AlertTriangle className="w-5 h-5" /> Confirmar Eliminación Masiva
                </DialogTitle>
                <DialogDescription className="text-muted-foreground pt-2">
                  Se eliminarán <strong className="text-foreground">{selectedIds.size}</strong> registros seleccionados. Esta acción no se puede deshacer.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 pt-4">
                <DialogClose asChild>
                  <Button variant="outline" className="border-border/40">Cancelar</Button>
                </DialogClose>
                <Button variant="destructive" onClick={handleBulkDelete} disabled={loading} className="gap-2">
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {/* Empty State */}
      {filtered.length === 0 && (onlyUncontacted || tabFilter !== "nuevos" || matchedInquiries.length === 0) ? (
        <div className="py-16 px-4 text-center border-2 border-dashed border-border/40 rounded-3xl bg-card/30">
          <p className="text-sm font-semibold text-muted-foreground">
            {onlyUncontacted
              ? "Excelente: no hay clientes sin contactar pendientes."
              : search
                ? `Sin coincidencias para "${search}" en esta etapa.`
                : "No hay registros en esta etapa del embudo."}
          </p>
        </div>
      ) : filtered.length === 0 ? null : (
        <>
          {/* VISTA MÓVIL: Tarjetas Verticales Limpias (block md:hidden) */}
          <div className="block md:hidden space-y-3 min-w-0">
            {filtered.map(reserva => {
              const financials = calculateBookingFinancials(reserva)
              const paymentStatus = getDynamicPaymentStatus(reserva)
              const daysRemaining = formatDaysRemaining(reserva.requestedDate)
              const cleanPhone = getValidWhatsappPhone(reserva.client?.whatsapp || reserva.clientPhone || "") || reserva.clientPhone || ""
              const waUrl = cleanPhone ? getWhatsAppDirectUrl(cleanPhone, reserva.clientName || "Cliente", reserva.shortId) : null
              const locationLabel = reserva.event?.location?.name || reserva.city || reserva.address || "Lugar por definir"
              const stage = getFunnelStage(reserva.status)
              const uncontacted = getUncontactedInfo(reserva)
              const isActionLoading = actionLoadingId === reserva.id

              return (
                <div
                  key={`mobile-${reserva.id}`}
                  className={cn(
                    "bg-card border border-border/40 rounded-2xl p-4 space-y-3 shadow-sm min-w-0 overflow-hidden",
                    selectedIds.has(reserva.id) && "ring-1 ring-blue-600/40 bg-blue-600/5"
                  )}
                >
                  {/* Fila superior: Checkbox + Folio + Estado + Días */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSelect(reserva.id)}
                        className="w-5 h-5 rounded border border-border/40 flex items-center justify-center shrink-0"
                        aria-label="Seleccionar registro"
                      >
                        {selectedIds.has(reserva.id) ? (
                          <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-muted-foreground/60" />
                        )}
                      </button>
                      <span className="font-mono text-xs font-black text-primary shrink-0">
                        {reserva.shortId || "S/F"}
                      </span>
                      {daysRemaining && (
                        <span className={cn("text-[10px] font-black px-2 py-0.5 rounded-full border shrink-0", daysRemaining.color)}>
                          {daysRemaining.text}
                        </span>
                      )}
                    </div>
                    <StatusSwitcher
                      status={reserva.status}
                      id={reserva.id}
                      reserva={reserva}
                      onStatusChange={handleStatusChange}
                      isUpdating={updatingId === reserva.id}
                    />
                  </div>

                  {/* Cliente, WhatsApp y Lugar */}
                  <div className="min-w-0 space-y-1">
                    <Link
                      href={`/admin/ventas/${reserva.id}`}
                      className="font-black text-base text-foreground hover:text-primary transition-colors block truncate"
                    >
                      {reserva.event?.customName || reserva.customName || reserva.clientName}
                    </Link>
                    {Boolean(reserva.event?.customName || reserva.customName) &&
                      (reserva.event?.customName || reserva.customName) !== reserva.clientName && (
                        <div className="text-xs text-muted-foreground truncate">
                          {reserva.clientName}
                        </div>
                      )}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground min-w-0">
                      <span className="font-mono truncate">{cleanPhone || "Sin WhatsApp"}</span>
                      <span className="flex items-center gap-1 min-w-0 truncate">
                        <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate">{locationLabel}</span>
                      </span>
                      <MapsStatusBadge mapsLink={resolveBookingMaps(reserva)} compact />
                      {reserva.source === "post_show" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          🕒 Registro Histórico
                        </span>
                      )}
                    </div>
                    {uncontacted && (
                      <div className="pt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-300">
                          <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                          Sin contactar · {uncontacted.ageLabel}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Fecha, Paquete y Totales */}
                  <div className="p-3 rounded-xl bg-muted/20 border border-border/20 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                      <span className="flex items-center gap-1.5 font-semibold text-foreground shrink-0">
                        <Calendar className="w-3.5 h-3.5 text-blue-500" />
                        {formatDateMX(reserva.requestedDate, "dd MMM yyyy")}
                      </span>
                      <span className="text-[11px] font-bold text-muted-foreground truncate">
                        {reserva.packageName}
                      </span>
                    </div>
                    {Number(reserva.guestCount || reserva.event?.guestCount || 0) > 0 && (
                      <div className="text-[11px] font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1">
                        <Users className="w-3 h-3 shrink-0" />
                        <span>{reserva.guestCount || reserva.event?.guestCount} invitados</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/15 min-w-0">
                      <div className="min-w-0">
                        <div className="text-sm font-black font-mono text-foreground">
                          {financials.total > 0 ? formatCurrency(financials.total) : "Por cotizar"}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          Anticipo: {formatCurrency(financials.depositAmount > 0 ? financials.depositAmount : financials.requiredDeposit)}
                        </div>
                      </div>
                      <span className={cn("text-[9px] font-black px-2 py-0.5 rounded border uppercase tracking-tight shrink-0", paymentStatus.color)}>
                        {paymentStatus.label}
                      </span>
                    </div>

                    {stage === "confirmados" && (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/15 min-w-0">
                        <span className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-md border truncate",
                          reserva.event
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                            : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                        )}>
                          {reserva.event ? "Agenda Sincronizada" : "Sin Evento"}
                        </span>
                        <ContractStatusSwitcher bookingId={reserva.id} status={reserva.contractStatus || "pending"} />
                      </div>
                    )}

                    {Boolean(reserva.cancellationReason) && (
                      <div className="text-[11px] text-red-400 font-semibold break-words pt-1 border-t border-border/15">
                        Motivo: {reserva.cancellationReason}
                      </div>
                    )}
                  </div>

                  {/* Botones Cortos (máximo 2-3 palabras) */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      size="sm"
                      variant={stage === "nuevos" ? "default" : "outline"}
                      asChild
                      className={cn(
                        "h-9 text-xs font-bold rounded-xl w-full",
                        stage === "nuevos" && "bg-blue-600 hover:bg-blue-700 text-white"
                      )}
                    >
                      <Link href={`/admin/ventas/${reserva.id}`}>
                        <Eye className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                        {stage === "nuevos" ? "Cotizar" : "Ver Ficha"}
                      </Link>
                    </Button>

                    {waUrl ? (
                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        className={cn(
                          "h-9 text-xs font-bold rounded-xl w-full",
                          uncontacted
                            ? "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            : "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                        )}
                      >
                        <a href={waUrl} target="_blank" rel="noopener noreferrer">
                          <MessageSquare className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                          {uncontacted ? "Contactar (WhatsApp)" : "WhatsApp"}
                        </a>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled
                        className="h-9 text-xs font-bold rounded-xl opacity-50 w-full"
                      >
                        Sin WhatsApp
                      </Button>
                    )}

                    {uncontacted && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isActionLoading}
                        onClick={() => handleMarkContacted(reserva.id)}
                        className="col-span-2 h-9 text-xs font-bold rounded-xl border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 w-full"
                      >
                        {isActionLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                        ) : (
                          <Check className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                        )}
                        Marcar Contactado
                      </Button>
                    )}

                    {stage === "nuevos" || stage === "cotizados" ? (
                      <>
                        <Button
                          size="sm"
                          disabled={isActionLoading}
                          onClick={() => handleConfirmDeposit(reserva)}
                          className="h-9 text-xs font-black rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white w-full"
                        >
                          {isActionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 shrink-0" />}
                          Confirmar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isActionLoading}
                          onClick={() => {
                            setDiscardTargetLead(reserva)
                            setSelectedDiscardReason("Fuera de presupuesto")
                          }}
                          className="h-9 text-xs font-bold rounded-xl border-red-500/30 text-red-500 hover:bg-red-500/10 w-full"
                        >
                          <Ban className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                          Descartar
                        </Button>
                      </>
                    ) : stage === "confirmados" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          asChild
                          className="h-9 text-xs font-bold rounded-xl border-blue-500/30 text-blue-500 hover:bg-blue-500/10 w-full"
                        >
                          <a href={`/api/admin/contract/${reserva.id}?t=${Date.now()}`}>
                            <Download className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                            Contrato
                          </a>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleStatusChange(reserva.id, "completado", reserva)}
                          disabled={updatingId === reserva.id || reserva.status === "completado"}
                          className="h-9 text-xs font-bold rounded-xl border-border/40 w-full"
                        >
                          <Check className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                          {reserva.status === "completado" ? "Completado" : "Completar"}
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setReactivatingBooking(reserva)}
                        className="col-span-2 h-9 text-xs font-bold rounded-xl border-orange-500/30 text-orange-500 hover:bg-orange-500/10 w-full"
                      >
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                        Reactivar
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* VISTA DESKTOP: Tabla Profesional (hidden md:block) */}
          <div className="hidden md:block bg-card border border-border/40 rounded-2xl overflow-x-auto shadow-sm custom-scrollbar min-w-0">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-blue-600/10 border-b border-border/40">
                  <th className="px-4 py-3.5 w-10 text-center">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="w-5 h-5 mx-auto rounded border border-border/40 flex items-center justify-center hover:border-blue-600/50 transition-colors"
                    >
                      {selectedIds.size === filtered.length && filtered.length > 0 ? (
                        <CheckSquare className="w-4 h-4 text-blue-600" />
                      ) : selectedIds.size > 0 ? (
                        <div className="w-2.5 h-0.5 bg-blue-600" />
                      ) : (
                        <Square className="w-4 h-4 text-gray-500" />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-3.5">
                    <button onClick={() => handleSort("cliente")} className="flex items-center text-[10px] font-bold text-blue-600 uppercase tracking-widest hover:text-blue-400">
                      Cliente / Folio <SortIcon col="cliente" />
                    </button>
                  </th>
                  <th className="px-4 py-3.5">
                    <button onClick={() => handleSort("fecha")} className="flex items-center text-[10px] font-bold text-blue-600 uppercase tracking-widest hover:text-blue-400">
                      Fecha / Lugar <SortIcon col="fecha" />
                    </button>
                  </th>
                  <th className="px-4 py-3.5">
                    <button onClick={() => handleSort("monto")} className="flex items-center text-[10px] font-bold text-blue-600 uppercase tracking-widest hover:text-blue-400">
                      Inversión <SortIcon col="monto" />
                    </button>
                  </th>
                  <th className="px-4 py-3.5 text-center">
                    <button onClick={() => handleSort("estado")} className="flex items-center justify-center text-[10px] font-bold text-blue-600 uppercase tracking-widest hover:text-blue-400 mx-auto">
                      Estado <SortIcon col="estado" />
                    </button>
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-blue-600 uppercase tracking-widest text-center">Contrato</th>
                  <th className="px-4 py-3.5 text-[10px] font-bold text-blue-600 uppercase tracking-widest text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {filtered.map(reserva => {
                  const financials = calculateBookingFinancials(reserva)
                  const paymentStatus = getDynamicPaymentStatus(reserva)
                  const cleanPhone = getValidWhatsappPhone(reserva.client?.whatsapp || reserva.clientPhone || "") || reserva.clientPhone || ""
                  const waUrl = cleanPhone ? getWhatsAppDirectUrl(cleanPhone, reserva.clientName || "Cliente", reserva.shortId) : null
                  const locationLabel = reserva.event?.location?.name || reserva.city || reserva.address || "Por definir"
                  const stage = getFunnelStage(reserva.status)
                  const uncontacted = getUncontactedInfo(reserva)
                  const isActionLoading = actionLoadingId === reserva.id

                  return (
                    <tr
                      key={`desktop-${reserva.id}`}
                      className={cn(
                        "hover:bg-blue-600/5 transition-colors align-middle",
                        selectedIds.has(reserva.id) && "bg-blue-600/5"
                      )}
                    >
                      <td className="px-4 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => toggleSelect(reserva.id)}
                          className="w-5 h-5 mx-auto rounded border border-border/40 flex items-center justify-center hover:border-blue-600/50"
                        >
                          {selectedIds.has(reserva.id) ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4 text-gray-500" />
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 max-w-[240px]">
                        <div className="min-w-0">
                          <Link
                            href={`/admin/ventas/${reserva.id}`}
                            className="font-bold text-sm text-foreground hover:text-primary hover:underline block truncate"
                            title={reserva.event?.customName || reserva.customName || reserva.clientName}
                          >
                            {reserva.event?.customName || reserva.customName || reserva.clientName}
                          </Link>
                          {Boolean(reserva.event?.customName || reserva.customName) &&
                            (reserva.event?.customName || reserva.customName) !== reserva.clientName && (
                              <div className="text-[11px] text-muted-foreground truncate">{reserva.clientName}</div>
                            )}
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
                            <span className="text-primary font-bold">{reserva.shortId || "S/F"}</span>
                            <span>•</span>
                            <span className="truncate">{cleanPhone || "Sin teléfono"}</span>
                          </div>
                          {reserva.source === "post_show" && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              🕒 Registro Histórico
                            </span>
                          )}
                          {uncontacted && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-300">
                              <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                              Sin contactar · {uncontacted.ageLabel}
                            </span>
                          )}
                          {reserva.adminNote?.includes("POR REVISAR") && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-500/20 border border-amber-500/40 text-amber-400">
                              Por Revisar
                            </span>
                          )}
                          {Boolean(reserva.cancellationReason) && (
                            <div className="mt-1 text-[10px] font-semibold text-red-400 truncate" title={reserva.cancellationReason || ""}>
                              Motivo: {reserva.cancellationReason}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 max-w-[200px]">
                        <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{formatDateMX(reserva.requestedDate, "dd/MM/yyyy")}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5">{reserva.packageName}</div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1 truncate mt-0.5">
                          <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
                          <span className="truncate">{locationLabel}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <MapsStatusBadge mapsLink={resolveBookingMaps(reserva)} compact />
                          {Number(reserva.guestCount || reserva.event?.guestCount || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/20">
                              <Users className="w-2.5 h-2.5 shrink-0" />
                              {reserva.guestCount || reserva.event?.guestCount} pax
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <div className="text-sm font-black text-foreground">
                          {financials.total > 0 ? formatCurrency(financials.total) : "Por cotizar"}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Anticipo: {formatCurrency(financials.depositAmount > 0 ? financials.depositAmount : financials.requiredDeposit)}
                        </div>
                        <span className={cn("inline-block mt-1 text-[9px] font-black px-1.5 py-0.5 rounded border uppercase", paymentStatus.color)}>
                          {paymentStatus.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <StatusSwitcher
                            status={reserva.status}
                            id={reserva.id}
                            reserva={reserva}
                            onStatusChange={handleStatusChange}
                            isUpdating={updatingId === reserva.id}
                          />
                          {stage === "confirmados" && (
                            <span className={cn(
                              "text-[9px] font-bold px-2 py-0.5 rounded border",
                              reserva.event
                                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                                : "bg-amber-500/10 text-amber-500 border-amber-500/20"
                            )}>
                              {reserva.event ? "En Agenda" : "Sin Evento"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex flex-col items-center gap-1.5">
                          <ContractStatusSwitcher
                            bookingId={reserva.id}
                            status={reserva.contractStatus || "pending"}
                          />
                          {stage === "confirmados" && (
                            <a
                              href={`/api/admin/contract/${reserva.id}?t=${Date.now()}`}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-500 hover:underline"
                            >
                              <Download className="w-3 h-3" /> Contrato
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant={stage === "nuevos" ? "default" : "outline"}
                            asChild
                            className={cn(
                              "h-8 px-2.5 text-xs font-bold rounded-lg",
                              stage === "nuevos" && "bg-blue-600 hover:bg-blue-700 text-white"
                            )}
                          >
                            <Link href={`/admin/ventas/${reserva.id}`}>
                              {stage === "nuevos" ? "Cotizar" : "Ver Ficha"}
                            </Link>
                          </Button>

                          {waUrl && (
                            <Button
                              size="sm"
                              variant="outline"
                              asChild
                              className={cn(
                                "h-8 px-2.5 text-xs font-bold rounded-lg",
                                uncontacted
                                  ? "border-amber-500/50 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                  : "border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10"
                              )}
                            >
                              <a href={waUrl} target="_blank" rel="noopener noreferrer">
                                <MessageSquare className="w-3.5 h-3.5 mr-1" />
                                {uncontacted ? "Contactar (WhatsApp)" : "WhatsApp"}
                              </a>
                            </Button>
                          )}

                          {uncontacted && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isActionLoading}
                              onClick={() => handleMarkContacted(reserva.id)}
                              className="h-8 px-2.5 text-xs font-bold rounded-lg border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              {isActionLoading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                              ) : (
                                <Check className="w-3.5 h-3.5 mr-1" />
                              )}
                              Marcar Contactado
                            </Button>
                          )}

                          {(stage === "nuevos" || stage === "cotizados") && (
                            <Button
                              size="sm"
                              disabled={isActionLoading}
                              onClick={() => handleConfirmDeposit(reserva)}
                              className="h-8 px-2.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              Confirmar
                            </Button>
                          )}

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0 hover:bg-muted/50 rounded-lg">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56 bg-background/95 backdrop-blur-md border-border/40 shadow-xl rounded-xl p-2">
                              <DropdownMenuGroup>
                                <DropdownMenuLabel className="text-[10px] uppercase font-black text-muted-foreground px-2 py-1.5">
                                  Acciones
                                </DropdownMenuLabel>

                                <Link href={`/admin/ventas/${reserva.id}`}>
                                  <DropdownMenuItem className="gap-2.5 cursor-pointer rounded-lg py-2">
                                    <Eye className="w-4 h-4 text-blue-600" />
                                    <span className="text-xs font-semibold">Ver Ficha</span>
                                  </DropdownMenuItem>
                                </Link>

                                {(stage === "nuevos" || stage === "cotizados") && (
                                  <>
                                    <DropdownMenuItem
                                      className="gap-2.5 cursor-pointer rounded-lg py-2"
                                      onClick={() => handleMarkContacted(reserva.id)}
                                    >
                                      <Check className="w-4 h-4 text-cyan-500" />
                                      <span className="text-xs font-semibold">Marcar Contactado</span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="gap-2.5 cursor-pointer rounded-lg py-2"
                                      onClick={() => handleScheduleCall(reserva.id)}
                                    >
                                      <PhoneCall className="w-4 h-4 text-indigo-500" />
                                      <span className="text-xs font-semibold">Llamada</span>
                                    </DropdownMenuItem>
                                  </>
                                )}

                                {stage === "archivo" && (
                                  <DropdownMenuItem
                                    className="gap-2.5 cursor-pointer rounded-lg py-2"
                                    onClick={() => setReactivatingBooking(reserva)}
                                  >
                                    <RefreshCw className="w-4 h-4 text-orange-500" />
                                    <span className="text-xs font-semibold text-orange-500">Reactivar</span>
                                  </DropdownMenuItem>
                                )}

                                {reserva.status !== "cancelado" && (
                                  <DropdownMenuItem
                                    className="gap-2.5 cursor-pointer rounded-lg py-2 text-red-500"
                                    onClick={() => {
                                      setDiscardTargetLead(reserva)
                                      setSelectedDiscardReason("Fuera de presupuesto")
                                    }}
                                  >
                                    <Ban className="w-4 h-4 text-red-500" />
                                    <span className="text-xs font-semibold">Descartar</span>
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuGroup>

                              <DropdownMenuSeparator className="bg-border/40 my-1" />

                              <DropdownMenuGroup>
                                <DropdownMenuLabel className="text-[10px] uppercase font-black text-muted-foreground px-2 py-1.5">
                                  WhatsApp Automático
                                </DropdownMenuLabel>
                                <NotificationSemaphore bookingId={reserva.id} stats={reserva.notifications} variant="dropdown" />
                                <FollowUpButton
                                  id={reserva.id}
                                  type="booking"
                                  phone={getValidWhatsappPhone(reserva?.client?.whatsapp || reserva?.clientPhone || "") ?? ""}
                                  clientName={reserva.clientName || reserva.client?.name || "Cliente"}
                                  currentCount={reserva.followUpCount}
                                  template={followUpTemplate || undefined}
                                  variant="dropdown"
                                />
                              </DropdownMenuGroup>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Diálogo de Reactivación */}
      <Dialog open={!!reactivatingBooking} onOpenChange={(open) => !open && setReactivatingBooking(null)}>
        <DialogContent className="max-w-md bg-background border-border shadow-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-primary" />
              Reactivar Cotización
            </DialogTitle>
            <DialogDescription>
              La reserva de <strong>{reactivatingBooking?.clientName}</strong> se encuentra en archivo. ¿Cómo deseas reactivarla?
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-3">
            <Button
              className="h-auto flex flex-col items-start gap-1 p-4 text-left justify-start bg-primary/5 hover:bg-primary/10 border-primary/20 border text-foreground relative"
              disabled={isReactivating}
              onClick={async () => {
                setIsReactivating(true)
                try {
                  const res = await reactivateBookingAction(reactivatingBooking.id)
                  if (res.success) {
                    toast.success("✅ Guardado y sincronizado en BD")
                    setReactivatingBooking(null)
                    router.refresh()
                  } else {
                    toast.error(res.error || "Error al reactivar")
                  }
                } catch {
                  toast.error("Error de conexión")
                } finally {
                  setIsReactivating(false)
                }
              }}
            >
              <span className="font-bold text-sm">Mismo Presupuesto</span>
              <span className="text-[11px] text-muted-foreground">Mantiene montos actuales y reactiva por 15 días.</span>
              {isReactivating && <Loader2 className="w-4 h-4 animate-spin absolute right-4 top-1/2 -translate-y-1/2" />}
            </Button>

            <Button
              variant="outline"
              className="h-auto flex flex-col items-start gap-1 p-4 text-left justify-start hover:bg-blue-600/5 border-blue-600/20"
              onClick={() => {
                router.push(`/admin/ventas/manual?reactivateId=${reactivatingBooking.id}`)
                setReactivatingBooking(null)
              }}
            >
              <span className="font-bold text-sm text-blue-600">Editar Presupuesto</span>
              <span className="text-[11px] text-muted-foreground">Abre el editor manual para ajustar precios o fechas.</span>
            </Button>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setReactivatingBooking(null)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo para Descartar / Cancelar Lead */}
      <Dialog open={!!discardTargetLead} onOpenChange={(open) => !open && setDiscardTargetLead(null)}>
        <DialogContent className="max-w-md bg-background border-border shadow-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-heading font-black text-foreground flex items-center gap-2">
              <Ban className="w-5 h-5 text-red-500" />
              Descartar Lead
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs pt-1">
              Solicitud de <strong className="text-foreground">{discardTargetLead?.clientName}</strong> ({discardTargetLead?.shortId || "S/F"}). Se liberará la fecha tentativa en agenda.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Motivo:
              </label>
              <select
                value={selectedDiscardReason}
                onChange={e => setSelectedDiscardReason(e.target.value)}
                className="w-full px-3 py-2 bg-muted/40 border border-border/40 rounded-xl text-sm text-foreground focus:outline-none focus:border-red-500/50"
              >
                {DISCARD_REASONS.map(reason => (
                  <option key={reason} value={reason}>{reason}</option>
                ))}
              </select>
            </div>

            {discardTargetLead && (discardTargetLead.client?.whatsapp || discardTargetLead.clientPhone) && (
              <div className="p-3 bg-muted/20 border border-border/30 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                    Mensaje de cierre:
                  </span>
                  <a
                    href={getWhatsAppClosureUrl(
                      discardTargetLead.client?.whatsapp || discardTargetLead.clientPhone,
                      discardTargetLead.clientName,
                      discardTargetLead.requestedDate
                    ) || "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-black text-emerald-400 hover:underline"
                  >
                    Enviar WhatsApp
                  </a>
                </div>
                <p className="text-[11px] text-muted-foreground italic bg-background/50 p-2.5 rounded-lg border border-border/20 leading-relaxed">
                  &ldquo;Hola {discardTargetLead.clientName}, liberamos la fecha tentativa del {formatDateMX(new Date(discardTargetLead.requestedDate), "dd 'de' MMMM")}. Si retoman el evento, con gusto volvemos a cotizar.&rdquo;
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setDiscardTargetLead(null)} className="rounded-xl text-xs">
              Volver
            </Button>
            <Button
              onClick={() => discardTargetLead && handleDiscardLead(discardTargetLead, selectedDiscardReason)}
              disabled={isDiscarding}
              className="bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold text-xs shadow-md shadow-red-600/20"
            >
              {isDiscarding ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Ban className="w-3.5 h-3.5 mr-1.5" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Checklist Pre-Confirmación */}
      {preConfirmData && (
        <PreConfirmChecklist
          data={preConfirmData}
          isOpen={!!preConfirmData}
          onOpenChange={(open) => !open && setPreConfirmData(null)}
          onConfirm={async () => {
            if (preConfirmData?.bookingId) {
              await handleStatusChange(preConfirmData.bookingId, "agendado")
            }
          }}
        />
      )}
    </div>
  )
}

function NotificationSemaphore({ bookingId, stats, variant = "default" }: { bookingId: string; stats?: any; variant?: "default" | "dropdown" }) {
  const [loading, setLoading] = useState<string | null>(null)

  const handleResend = async (type: "admin" | "client" | "musician") => {
    if (!window.confirm(`¿Reenviar notificación automática para: ${type}?`)) return
    setLoading(type)
    try {
      const res = await resendNotificationAction(bookingId, type)
      if (res.success) toast.success(res.message || `Notificación de ${type} reenviada`)
      else toast.error(res.error || "Error al reenviar")
    } catch {
      toast.error("Error de conexión")
    } finally {
      setLoading(null)
    }
  }

  const getStatusColor = (status: string) => {
    if (status === "sent") return "text-green-500 bg-green-500/10 border-green-500/20"
    if (status === "failed") return "text-red-500 bg-red-500/10 border-red-500/20 animate-pulse cursor-pointer"
    return "text-muted-foreground bg-muted/10 border-border/20 cursor-pointer"
  }

  if (variant === "dropdown") {
    return (
      <>
        <DropdownMenuItem
          className="gap-2 cursor-pointer rounded-lg focus:bg-primary/10"
          onClick={() => handleResend("musician")}
          disabled={loading === "musician"}
        >
          {loading === "musician" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className={`w-4 h-4 ${stats?.musicians === "sent" ? "text-green-500" : "text-muted-foreground"}`} />}
          <span className="text-xs font-semibold">Notificar Músicos</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          className="gap-2 cursor-pointer rounded-lg focus:bg-primary/10"
          onClick={() => handleResend("client")}
        >
          {loading === "client" ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className={`w-4 h-4 ${stats?.client === "sent" ? "text-green-500" : "text-muted-foreground"}`} />}
          <span className="text-xs font-semibold">Enviar Propuesta</span>
        </DropdownMenuItem>
      </>
    )
  }

  return (
    <div className="flex items-center justify-center gap-1.5">
      <button onClick={() => handleResend("admin")} disabled={loading === "admin"} className={`w-7 h-7 rounded-lg border flex items-center justify-center ${getStatusColor(stats?.admin)}`}>
        {loading === "admin" ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5" />}
      </button>
      <button onClick={() => handleResend("client")} disabled={loading === "client"} className={`w-7 h-7 rounded-lg border flex items-center justify-center ${getStatusColor(stats?.client)}`}>
        {loading === "client" ? <Loader2 className="w-3 h-3 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
      </button>
      <button onClick={() => handleResend("musician")} disabled={loading === "musician"} className={`w-7 h-7 rounded-lg border flex items-center justify-center ${getStatusColor(stats?.musicians)}`}>
        {loading === "musician" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Users className="w-3.5 h-3.5" />}
      </button>
    </div>
  )
}

function StatusSwitcher({ status, id, onStatusChange, isUpdating, reserva }: {
  status: string
  id: string
  onStatusChange: (id: string, s: string, booking?: any) => void
  isUpdating: boolean
  reserva?: any
}) {
  const configs: any = {
    pendiente_aprobacion: { color: "text-amber-400 border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20", label: "Por Aprobar" },
    propuesta_enviada:    { color: "text-cyan-400 border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20", label: "Cotizado" },
    requiere_llamada:     { color: "text-purple-400 border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20", label: "Llamada Req." },
    contactado:           { color: "text-cyan-400 border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20", label: "Contactado" },
    llamada_agendada:     { color: "text-indigo-400 border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20", label: "Llamada Citada" },
    pendiente:            { color: "text-yellow-600 border-yellow-500/40 bg-yellow-500/10 hover:bg-yellow-500/20", label: "Nuevo Lead" },
    agendado:             { color: "text-green-600 border-green-500/40 bg-green-500/10 hover:bg-green-500/20", label: "Confirmado" },
    confirmado:           { color: "text-green-600 border-green-500/40 bg-green-500/10 hover:bg-green-500/20", label: "Confirmado" },
    completado:           { color: "text-blue-600 border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20", label: "Completado" },
    cancelado:            { color: "text-red-400 border-red-500/40 bg-red-500/10 hover:bg-red-500/20", label: "Cancelado" },
    expirado:             { color: "text-zinc-400 border-zinc-700 bg-zinc-800/50 hover:bg-zinc-800/70", label: "Vencido" },
    no_interesado:        { color: "text-orange-400 border-orange-500/40 bg-orange-500/10 hover:bg-orange-500/20", label: "No Interesado" },
    EXPIRED:              { color: "text-zinc-400 border-zinc-700 bg-zinc-800/50 hover:bg-zinc-800/70", label: "Vencido" },
  }

  const cfg = configs[status] || configs.pendiente

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          disabled={isUpdating}
          className={`${cfg.color} border px-2 py-1 text-[10px] rounded-md font-bold uppercase tracking-wider transition-all flex items-center gap-1 disabled:opacity-50 shrink-0 whitespace-nowrap`}
        >
          {isUpdating && <Loader2 className="w-3 h-3 animate-spin" />}
          {cfg.label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="bg-card border-border/40 backdrop-blur-xl min-w-[150px]">
        {Object.entries(configs).map(([key, value]: [string, any]) => (
          <DropdownMenuItem
            key={key}
            onClick={() => onStatusChange(id, key, reserva)}
            className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest cursor-pointer hover:bg-blue-600/10"
          >
            <div className={`w-2 h-2 rounded-full ${value.color.split(" ")[0].replace("text-", "bg-")}`} />
            {value.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
