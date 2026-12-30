"use client"

import { useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Send,
  Loader2,
  CheckCircle2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Truck,
  Speaker,
  Percent,
  Receipt,
  Plus,
  Trash2,
  Layers,
  Save,
  Users,
  Fuel,
  Car,
  Minus,
} from "lucide-react"
import type { ApproveProposalLineItemInput } from "@/actions/ventas"
import {
  calculateEventHours,
  calculateShowPackageBasePrice,
  computeEventFinancials,
  detectCanonicalPackageKind,
  getCanonicalCatalogName,
  PRODUCTION_CATALOG,
  type CanonicalPackageKind,
  type ProductionItemDef,
} from "@/lib/pricing"
import {
  formatDurationProrateBreakdown,
  resolveClosingCardInitialState,
  type ClosingCardPackageKind,
} from "@/lib/closing-card-state"
import type { ViaticosBreakdown } from "@/lib/viaticosConfig"
import { toast } from "sonner"
import { EventCostBreakdownCard } from "@/components/admin/EventCostBreakdownCard"

export { PRODUCTION_CATALOG, type ProductionItemDef }

export interface PackageOption {
  id: string
  name: string
  baseCostPerHour?: number
  minDuration?: number
}

export interface InitialLineItem {
  id?: string
  description: string
  quantity: number
  unitCost: number
  lineTotal: number
}

interface CommercialClosingCardProps {
  bookingId: string
  shortId: string
  clientName: string
  clientPhone: string
  clientEmail?: string
  currentStatus: string
  eventDate?: Date | string | null
  startTime?: string | null
  endTime?: string | null
  city?: string | null
  state?: string | null
  address?: string | null
  mapsLink?: string | null
  venueType?: string | null
  guestCount?: number
  isOutsideZone?: boolean
  distanceKm?: number
  initialTollCost?: number | null
  initialFuelCost?: number | null
  initialViaticosBreakdown?: ViaticosBreakdown | null
  initialVehicleCount?: number
  initialPackage?: string
  initialBase?: number
  initialViaticos?: number
  initialDiscount?: number
  initialDeposit?: number
  initialLineItemsTotal?: number
  initialLineItems?: InitialLineItem[]
  packagesList?: PackageOption[]
  initialCustomMusicianPay?: number | null
  initialStaffPay?: number | null
  musiciansCount?: number
  hasCustomMusiciansCount?: boolean
  initialInvoice?: boolean
  isContractSigned?: boolean
}

export interface CustomClosingLineItem {
  id: string
  description: string
  quantity: number
  unitCost: number
}

const MXN = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(v)

type BasePackageKind = ClosingCardPackageKind

export function CommercialClosingCard({
  bookingId,
  shortId,
  currentStatus,
  startTime,
  endTime,
  city,
  state,
  address,
  mapsLink,
  venueType,
  guestCount,
  isOutsideZone = false,
  distanceKm,
  initialTollCost = null,
  initialFuelCost = null,
  initialViaticosBreakdown = null,
  initialVehicleCount = 2,
  initialPackage = "Show Vendetta (Por definir)",
  initialBase = 0,
  initialViaticos = 0,
  initialDiscount = 0,
  initialDeposit = 0,
  initialLineItems = [],
  packagesList = [],
  initialCustomMusicianPay,
  initialStaffPay = null,
  musiciansCount = 4,
  hasCustomMusiciansCount = false,
  initialInvoice = false,
  isContractSigned = false
}: CommercialClosingCardProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  const durationHours = useMemo(() => calculateEventHours(startTime, endTime), [startTime, endTime])

  // Resolver precio de catálogo local escalado a la duración real del show (2h, 3h, 4h...)
  const getCatalogPrice = (kind: BasePackageKind, hours: number = durationHours): number => {
    if (kind === "essential" || kind === "full_band" || kind === "festival") {
      return calculateShowPackageBasePrice(getCanonicalCatalogName(kind), hours)
    }
    return initialBase > 0 ? initialBase : 0
  }

  const resolvedInit = resolveClosingCardInitialState({
    initialPackage,
    initialBase,
    durationHours,
    city,
    state,
    isOutsideZone,
    distanceKm,
    initialViaticos,
  })
  const isCityLocal = resolvedInit.isCityLocal
  const initialForaneo = resolvedInit.initialForaneo
  const [isForaneo, setIsForaneo] = useState<boolean>(initialForaneo)

  // Inicialización directa desde BD (sin inventar precio Full Band si baseAmount=0 y está Por definir)
  const initialKind = resolvedInit.packageKind
  const [packageKind, setPackageKind] = useState<BasePackageKind>(initialKind)
  const [packageName, setPackageName] = useState<string>(resolvedInit.packageName)

  // Separación explícita entre tarifa local base (`catalogBasePrice`) y recargo foráneo único (+20%)
  const [catalogBasePrice, setCatalogBasePrice] = useState<number>(resolvedInit.catalogBasePrice)

  // Cálculo determinista de Show Final (sin componer 1.20x dos veces)
  const showFinalPrice = isForaneo ? Math.round(catalogBasePrice * 1.20) : catalogBasePrice
  const foraneoSurcharge = showFinalPrice - catalogBasePrice

  const handleSelectPackageKind = (kind: BasePackageKind) => {
    setPackageKind(kind)
    if (kind === "essential") {
      setPackageName("Show Vendetta - Essential")
      setCatalogBasePrice(getCatalogPrice("essential"))
    } else if (kind === "full_band") {
      setPackageName("Show Vendetta - Full Band")
      setCatalogBasePrice(getCatalogPrice("full_band"))
    } else if (kind === "festival") {
      setPackageName("Show Vendetta - Festival Premium")
      setCatalogBasePrice(getCatalogPrice("festival"))
    } else if (kind === "custom") {
      const lower = packageName.toLowerCase()
      if (
        !packageName.trim() ||
        lower.includes("por definir") ||
        lower.includes("pendiente") ||
        lower.includes("essential") ||
        lower.includes("full") ||
        lower.includes("festival")
      ) {
        setPackageName("Show Personalizado")
      }
    }
  }

  // Viáticos independiente ($0 default en zona local)
  const [viaticosAmount, setViaticosAmount] = useState<number>(initialViaticos > 0 ? initialViaticos : 0)
  const [calculatingViaticos, setCalculatingViaticos] = useState<boolean>(false)
  const [vehicleCount, setVehicleCount] = useState<number>(
    Math.max(1, initialViaticosBreakdown?.vehicleCount || initialVehicleCount || 2)
  )
  const [viaticosBreakdown, setViaticosBreakdown] = useState<ViaticosBreakdown | null>(
    initialViaticosBreakdown
  )
  const [viaticosInfo, setViaticosInfo] = useState<{
    distanceKm?: number
    durationSec?: number
    tollCost?: number
    fuelCost?: number
  } | null>(() => {
    if (distanceKm || initialTollCost || initialFuelCost) {
      return {
        distanceKm: distanceKm ?? undefined,
        tollCost: initialTollCost !== null && initialTollCost !== undefined ? initialTollCost : undefined,
        fuelCost: initialFuelCost !== null && initialFuelCost !== undefined ? initialFuelCost : undefined,
      }
    }
    if (initialViaticosBreakdown) {
      return {
        distanceKm: initialViaticosBreakdown.oneWayKm,
        tollCost: initialViaticosBreakdown.totalTollCost,
        fuelCost: initialViaticosBreakdown.totalFuelCost,
      }
    }
    return null
  })

  const isConfirmed = useMemo(() => {
    const s = (currentStatus || "").toLowerCase()
    return (
      s === "confirmed" ||
      s === "confirmado" ||
      s === "agendado" ||
      s === "completado" ||
      Boolean(isContractSigned)
    )
  }, [currentStatus, isContractSigned])

  const destinationQuery = useMemo(() => {
    if (mapsLink && mapsLink.trim().startsWith("http")) return mapsLink.trim()
    const parts = [address && address !== "Dirección no especificada" ? address : "", city, state].filter(Boolean)
    return parts.join(", ") || city || address || ""
  }, [mapsLink, address, city, state])

  const runViaticosCalculation = async (nextVehicles: number = vehicleCount) => {
    if (!destinationQuery.trim()) {
      toast.error("Falta municipio o link de Google Maps en Tarjeta 1.")
      return
    }

    setCalculatingViaticos(true)
    try {
      const qs = new URLSearchParams({
        destination: destinationQuery.trim(),
        vehicles: String(nextVehicles),
        ...(mapsLink?.trim().startsWith("http") ? { mapsLink: mapsLink.trim() } : {}),
      })
      const resp = await fetch(`/api/viaticos?${qs.toString()}`)
      const data = await resp.json()

      if (data && typeof data.viaticosAmount === "number") {
        setViaticosAmount(data.viaticosAmount)
        setViaticosInfo({
          distanceKm: data.distanceKm,
          durationSec: data.durationSec,
          tollCost: data.tollCost,
          fuelCost: data.fuelCost,
        })
        if (data.breakdown) {
          setViaticosBreakdown(data.breakdown as ViaticosBreakdown)
          setVehicleCount(data.breakdown.vehicleCount || nextVehicles)
        }
        setIsForaneo(Boolean(data.isOutsideZone))

        if (data.viaticosAmount === 0 && !data.isOutsideZone) {
          toast.success(`Zona Local (≤25 km): $0 de viáticos (${data.distanceKm || 15} km)`)
        } else {
          toast.success(`Viáticos calculados (${nextVehicles} SUVs): ${MXN(data.viaticosAmount)} (${data.distanceKm || 0} km)`)
        }
      } else if (data?.error) {
        toast.error(data.error)
      }
    } catch {
      toast.error("No se pudo calcular viáticos automáticamente")
    } finally {
      setCalculatingViaticos(false)
    }
  }

  const handleAutoCalculateViaticos = () => runViaticosCalculation(vehicleCount)

  const handleChangeVehicleCount = (delta: number) => {
    const next = Math.max(1, Math.min(10, vehicleCount + delta))
    if (next === vehicleCount) return
    setVehicleCount(next)
    if (destinationQuery.trim()) {
      runViaticosCalculation(next)
    }
  }

  // Descuento e IVA
  const [discountAmount, setDiscountAmount] = useState<number>(Math.abs(initialDiscount))
  const [hasInvoice, setHasInvoice] = useState<boolean>(Boolean(initialInvoice))

  // Adicionales de producción
  const initialProductionIds = useMemo(() => {
    const set = new Set<string>()
    for (const li of initialLineItems || []) {
      const desc = (li.description || "").toLowerCase()
      if (desc.includes("integral") || desc.includes("led +")) set.add("produccion_integral")
      else if (desc.includes("templete")) set.add("templete")
      else if (desc.includes("pista")) set.add("pista_iluminada")
      else if (desc.includes("audio") && (desc.includes("500") || desc.includes("iluminación"))) set.add("audio_500")
    }
    return set
  }, [initialLineItems])

  const [selectedProduction, setSelectedProduction] = useState<Set<string>>(initialProductionIds)
  const [customLineItems, setCustomLineItems] = useState<CustomClosingLineItem[]>(() => {
    return (initialLineItems || [])
      .filter(li => {
        const desc = (li.description || "").toLowerCase()
        return !(
          desc.includes("integral") ||
          desc.includes("templete") ||
          desc.includes("pista") ||
          (desc.includes("audio") && (desc.includes("500") || desc.includes("iluminación")))
        )
      })
      .map(li => ({
        id: li.id || `custom-${Math.random().toString(36).substring(2, 9)}`,
        description: li.description || "",
        quantity: typeof li.quantity === "number" && li.quantity > 0 ? li.quantity : 1,
        unitCost: typeof li.unitCost === "number" ? li.unitCost : Number(li.lineTotal) || 0,
      }))
  })

  const toggleProduction = (id: string) => {
    setSelectedProduction(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleAddCustomItem = () => {
    setCustomLineItems(prev => [
      ...prev,
      { id: `custom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, description: "", quantity: 1, unitCost: 0 }
    ])
  }

  const handleUpdateCustomItem = (id: string, field: "description" | "quantity" | "unitCost", val: string | number) => {
    setCustomLineItems(prev =>
      prev.map(item => {
        if (item.id !== id) return item
        if (field === "quantity") return { ...item, quantity: Math.max(1, Math.floor(Number(val) || 1)) }
        if (field === "unitCost") return { ...item, unitCost: Math.max(0, Number(val) || 0) }
        return { ...item, description: String(val) }
      })
    )
  }

  const handleRemoveCustomItem = (id: string) => {
    setCustomLineItems(prev => prev.filter(item => item.id !== id))
  }

  const combinedLineItems = useMemo(() => [
    ...PRODUCTION_CATALOG.filter(item => selectedProduction.has(item.id)).map(item => ({
      description: item.name,
      quantity: 1,
      unitCost: item.clientPrice,
      clientPrice: item.clientPrice,
      providerCost: item.providerCost,
      officeMargin: item.officeMargin,
    })),
    ...customLineItems.map(item => ({
      description: item.description,
      quantity: item.quantity || 1,
      unitCost: item.unitCost || 0,
      clientPrice: (item.quantity || 1) * (item.unitCost || 0),
      providerCost: 0,
      officeMargin: 0,
    }))
  ], [selectedProduction, customLineItems])

  // Inicialización determinista de anticipo desde BD
  const initFinancials = useMemo(() => computeEventFinancials({
    baseShowPrice: initialBase > 0 ? initialBase : (resolvedInit.initialForaneo ? Math.round(resolvedInit.catalogBasePrice * 1.20) : resolvedInit.catalogBasePrice),
    catalogBasePrice: resolvedInit.catalogBasePrice,
    isForaneo: initialForaneo,
    viaticosAmount: initialViaticos > 0 ? initialViaticos : 0,
    discountAmount: Math.abs(initialDiscount),
    lineItems: (initialLineItems || []).map(li => ({
      description: li.description,
      quantity: li.quantity,
      unitCost: li.unitCost,
      lineTotal: li.lineTotal,
    })),
    applyIva: Boolean(initialInvoice),
  }), [initialBase, resolvedInit.catalogBasePrice, initialForaneo, initialViaticos, initialDiscount, initialLineItems, initialInvoice])

  const hasInitialDeposit = initialDeposit !== undefined && initialDeposit !== null && !isNaN(Number(initialDeposit))
  const matchesAuto50Init = hasInitialDeposit && Math.abs(Number(initialDeposit) - initFinancials.requiredDeposit) <= 1

  const [manualDeposit, setManualDeposit] = useState<boolean>(hasInitialDeposit && !matchesAuto50Init)
  const [customDepositAmount, setCustomDepositAmount] = useState<number>(
    hasInitialDeposit ? Number(initialDeposit) : initFinancials.requiredDeposit
  )

  const financials = useMemo(() => computeEventFinancials({
    baseShowPrice: showFinalPrice,
    catalogBasePrice,
    isForaneo,
    viaticosAmount,
    discountAmount,
    lineItems: combinedLineItems,
    applyIva: hasInvoice,
    depositOverride: manualDeposit ? customDepositAmount : undefined,
  }), [showFinalPrice, catalogBasePrice, isForaneo, viaticosAmount, discountAmount, combinedLineItems, hasInvoice, manualDeposit, customDepositAmount])

  const isApproved = currentStatus === "propuesta_enviada"
  const activeKindForDuration: CanonicalPackageKind =
    packageKind !== "custom" && packageKind !== "pending"
      ? packageKind
      : detectCanonicalPackageKind(packageName, catalogBasePrice)
  const expectedCatalogLocalForDuration =
    packageKind !== "pending" && catalogBasePrice > 0 && activeKindForDuration !== "custom"
      ? getCatalogPrice(activeKindForDuration, durationHours)
      : null
  const showsDurationMismatch =
    expectedCatalogLocalForDuration !== null &&
    Math.abs(catalogBasePrice - expectedCatalogLocalForDuration) > 10
  const selectedDurationProrateText = formatDurationProrateBreakdown(packageKind, durationHours)

  const handleSaveOrSend = async (saveOnly: boolean, overrideLocalBase?: number) => {
    const effectiveLocalBase = overrideLocalBase !== undefined ? overrideLocalBase : catalogBasePrice
    const effectiveShowFinal = isForaneo ? Math.round(effectiveLocalBase * 1.20) : effectiveLocalBase
    if (effectiveShowFinal <= 0) {
      toast.error("El precio base del show debe ser mayor a $0.")
      return
    }

    const effectiveFinancials =
      overrideLocalBase !== undefined
        ? computeEventFinancials({
            baseShowPrice: effectiveShowFinal,
            catalogBasePrice: effectiveLocalBase,
            isForaneo,
            viaticosAmount,
            discountAmount,
            lineItems: combinedLineItems,
            applyIva: hasInvoice,
            depositOverride: manualDeposit ? customDepositAmount : undefined,
          })
        : financials

    setLoading(true)
    try {
      const lineItemsToSave: ApproveProposalLineItemInput[] = [
        ...PRODUCTION_CATALOG.filter(p => selectedProduction.has(p.id)).map(p => ({
          description: p.name,
          quantity: 1,
          unitCost: p.clientPrice,
          lineTotal: p.clientPrice
        })),
        ...customLineItems
          .filter(item => item.description.trim().length > 0)
          .map(item => ({
            description: item.description.trim(),
            quantity: item.quantity || 1,
            unitCost: item.unitCost || 0,
            lineTotal: (item.quantity || 1) * (item.unitCost || 0)
          }))
      ]

      const response = await fetch("/api/admin/events/approve-proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId,
          baseAmount: effectiveShowFinal,
          viaticosAmount,
          distanceKm: viaticosInfo?.distanceKm ?? undefined,
          tollCost: viaticosInfo?.tollCost ?? undefined,
          fuelCost: viaticosInfo?.fuelCost ?? undefined,
          discountAmount,
          depositAmount: effectiveFinancials.depositAmount,
          invoice: hasInvoice,
          packageName: packageName.trim() || "Show Vendetta",
          lineItems: lineItemsToSave,
          isOutsideZone: isForaneo,
          mapsLink: mapsLink?.trim() || undefined,
          customMusicianPay: initialCustomMusicianPay ?? undefined,
          saveOnly,
        }),
      })

      if (response.status === 401) {
        toast.error("Sesión expirada. Recarga la página e inicia sesión.")
        return
      }

      const res = await response.json().catch(() => null)
      if (response.ok && res?.success) {
        if (res.warning) {
          toast.warning(res.warning)
        } else {
          toast.success(
            res.message ||
              (saveOnly
                ? "✅ Guardado y sincronizado en BD"
                : "✅ Guardado y sincronizado en BD — Propuesta enviada")
          )
        }
        router.refresh()
      } else {
        toast.error(res?.error || `No se pudo procesar la solicitud (HTTP ${response.status}).`)
      }
    } catch (err: any) {
      console.error("Error approving/saving proposal:", err)
      toast.error(err?.message ? `Error de comunicación: ${err.message}` : "Error de comunicación al procesar la cotización.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* TARJETA 2: COTIZADOR COMERCIAL */}
      <div className="bg-card border border-border rounded-2xl shadow-xs p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/50 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#6F0D2B] dark:text-rose-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-foreground break-words">
              Cotizador Comercial
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {guestCount && guestCount > 0 ? (
              <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                <Users className="w-3 h-3 shrink-0" /> {guestCount} pax
              </span>
            ) : null}
            <span className="text-xs font-mono font-bold text-muted-foreground">
              {durationHours}h show
            </span>
          </div>
        </div>

        {/* Alerta visible si la tarifa guardada sigue en base 2h aunque el show dura >= 3h */}
        {showsDurationMismatch && expectedCatalogLocalForDuration !== null && (
          <div className="p-3.5 rounded-xl bg-amber-500/12 border-2 border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 max-w-full">
            <div className="text-xs space-y-0.5 min-w-0">
              <div className="font-black text-amber-800 dark:text-amber-300 break-words">
                ⚠️ Tarifa desfasada con duración ({durationHours}h show)
              </div>
              <div className="text-foreground/85 break-words">
                La tarifa local actual es <strong>{MXN(catalogBasePrice)}</strong>, pero el tabulador para <strong>{durationHours} horas</strong> ({getCanonicalCatalogName(activeKindForDuration)}) es <strong>{MXN(expectedCatalogLocalForDuration)}</strong>{isForaneo ? ` (${MXN(Math.round(expectedCatalogLocalForDuration * 1.2))} foráneo +20%)` : ""}.
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={loading}
              onClick={() => {
                setCatalogBasePrice(expectedCatalogLocalForDuration)
                handleSaveOrSend(true, expectedCatalogLocalForDuration)
              }}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer"
            >
              Aplicar Tarifa
            </Button>
          </div>
        )}

        {/* 1. Paquete Base (Essential | Full Band | Personalizado) */}
        <div className="space-y-2.5 min-w-0">
          <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Paquete Base
          </Label>
          {packageKind === "pending" && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Sin paquete seleccionado — elige una opción para cotizar
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0">
            {([
              { kind: "essential" as const, label: "Essential", price: getCatalogPrice("essential") },
              { kind: "full_band" as const, label: "Full Band", price: getCatalogPrice("full_band") },
              { kind: "custom" as const, label: "Personalizado", price: null },
            ]).map((opt) => {
              const active = packageKind === opt.kind
              const prorateNote = formatDurationProrateBreakdown(opt.kind, durationHours)
              return (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => handleSelectPackageKind(opt.kind)}
                  className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer min-w-0 whitespace-normal ${
                    active
                      ? "bg-[#6F0D2B]/5 dark:bg-[#6F0D2B]/15 border-[#6F0D2B] ring-1 ring-[#6F0D2B]"
                      : "bg-muted/20 border-border hover:bg-muted/40"
                  }`}
                >
                  <div className={`text-sm font-black break-words ${active ? "text-[#6F0D2B] dark:text-rose-400" : "text-foreground"}`}>
                    {opt.label}
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground mt-0.5 break-words">
                    {opt.price !== null ? `${MXN(opt.price)} base local (${durationHours}h)` : "Nombre y tarifa libre"}
                  </div>
                  {prorateNote && (
                    <div className="text-[10px] text-muted-foreground/90 mt-0.5 break-words">
                      {prorateNote}
                    </div>
                  )}
                </button>
              )
            })}
          </div>

          {packageKind === "custom" && (
            <div className="pt-1 space-y-1.5">
              <Input
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="Nombre del paquete personalizado..."
                className="h-9 text-xs rounded-xl"
              />
            </div>
          )}
        </div>

        {/* 2. Switch Determinista: Evento Foráneo (+20%) */}
        <div className="p-4 rounded-xl bg-muted/25 border border-border space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Percent className="w-3.5 h-3.5 text-[#6F0D2B] dark:text-rose-400 shrink-0" />
                <span>Evento Foráneo (+20%)</span>
              </span>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Aplica una sola vez +20% sobre la tarifa base del show.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsForaneo(prev => !prev)}
              className="flex items-center gap-2 text-xs font-bold cursor-pointer whitespace-normal min-w-0"
            >
              {isForaneo ? (
                <>
                  <ToggleRight className="w-6 h-6 text-[#6F0D2B] dark:text-rose-400 shrink-0" />
                  <span className="text-[#6F0D2B] dark:text-rose-400">Foráneo (+20%)</span>
                </>
              ) : (
                <>
                  <ToggleLeft className="w-6 h-6 text-muted-foreground shrink-0" />
                  <span className="text-muted-foreground">Local</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/50 min-w-0">
            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold text-foreground">Tarifa Base Local ($)</Label>
              <Input
                type="number"
                min={0}
                step={500}
                value={catalogBasePrice || ""}
                onChange={(e) => setCatalogBasePrice(Math.max(0, Number(e.target.value) || 0))}
                className="h-10 rounded-xl text-sm font-mono bg-background"
              />
              {selectedDurationProrateText && (
                <p className="text-[11px] font-mono text-muted-foreground break-words">
                  {selectedDurationProrateText}
                </p>
              )}
            </div>

            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold text-foreground">Show Final al Cliente</Label>
              <div className="min-h-[40px] h-auto px-3 py-2 rounded-xl bg-background border border-border flex flex-wrap items-center justify-between gap-2 font-mono text-sm min-w-0">
                <span className="text-[11px] text-muted-foreground break-words">
                  {isForaneo ? "Incluye +20%" : "Sin recargo"}
                </span>
                <span className="font-black text-foreground shrink-0">{MXN(showFinalPrice)}</span>
              </div>
            </div>
          </div>

          {/* Desglose explícito determinista + ajuste rápido por horas del show */}
          <div className="text-xs font-mono px-3 py-2 rounded-lg bg-background border border-border/60 text-foreground flex flex-wrap items-center justify-between gap-2 min-w-0">
            {isForaneo ? (
              <span className="break-words min-w-0">
                Base <strong>{MXN(catalogBasePrice)}</strong> + Foráneo 20% (<strong>{MXN(foraneoSurcharge)}</strong>) ={" "}
                <strong className="text-[#6F0D2B] dark:text-rose-400">{MXN(showFinalPrice)}</strong>
              </span>
            ) : (
              <span className="break-words min-w-0">
                Tarifa Local Base = <strong>{MXN(showFinalPrice)}</strong>
              </span>
            )}
            {showsDurationMismatch && expectedCatalogLocalForDuration !== null && (
              <button
                type="button"
                onClick={() => setCatalogBasePrice(expectedCatalogLocalForDuration)}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight text-[11px] font-sans font-bold px-3 py-2 h-auto rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
              >
                Aplicar {durationHours}h
              </button>
            )}
          </div>
        </div>

        {/* 3. Adicionales de Producción (Costos de paso excluidos de nómina) */}
        <div className="p-4 rounded-xl bg-muted/25 border border-border space-y-3 min-w-0 max-w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-foreground flex flex-wrap items-center gap-1.5 min-w-0">
              <Speaker className="w-3.5 h-3.5 text-[#6F0D2B] dark:text-rose-400 shrink-0" />
              <span>Adicionales de Producción</span>
              {guestCount && guestCount > 0 ? (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  guestCount > 100
                    ? "text-amber-600 bg-amber-500/10"
                    : "text-violet-600 bg-violet-500/10"
                }`}>
                  {guestCount} pax
                </span>
              ) : null}
            </span>
            <span className="text-xs font-mono font-bold text-foreground shrink-0">
              {MXN(financials.lineItemsClientTotal)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
            {PRODUCTION_CATALOG.map((item) => {
              const isSelected = selectedProduction.has(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleProduction(item.id)}
                  className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1 min-w-0 whitespace-normal ${
                    isSelected
                      ? "bg-[#6F0D2B]/5 dark:bg-[#6F0D2B]/15 border-[#6F0D2B] ring-1 ring-[#6F0D2B]"
                      : "bg-background border-border hover:bg-muted/30"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <span className={`text-xs font-bold break-words min-w-0 ${isSelected ? "text-[#6F0D2B] dark:text-rose-400" : "text-foreground"}`}>
                      {item.name}
                    </span>
                    <span className="text-xs font-mono font-black shrink-0">{MXN(item.clientPrice)}</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground font-mono flex flex-wrap items-center justify-between gap-2">
                    <span>Prov: {MXN(item.providerCost)}</span>
                    <span className="text-emerald-600 font-bold">Oficina: +{MXN(item.officeMargin)}</span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Extras personalizados opcionales */}
          <div className="pt-2 border-t border-border/50 space-y-2 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 min-w-0">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span className="break-words">Conceptos Personalizados</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddCustomItem}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-xs rounded-lg gap-1.5"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>Agregar</span>
              </Button>
            </div>

            {customLineItems.map((item) => (
              <div key={item.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-background border border-border min-w-0">
                <Input
                  value={item.description}
                  onChange={(e) => handleUpdateCustomItem(item.id, "description", e.target.value)}
                  placeholder="Descripción..."
                  className="sm:col-span-6 h-9 text-xs min-w-0"
                />
                <div className="grid grid-cols-5 sm:contents gap-2 min-w-0">
                  <Input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => handleUpdateCustomItem(item.id, "quantity", e.target.value)}
                    className="col-span-2 sm:col-span-2 h-9 text-xs font-mono text-center min-w-0"
                  />
                  <Input
                    type="number"
                    min={0}
                    step={100}
                    value={item.unitCost || ""}
                    onChange={(e) => handleUpdateCustomItem(item.id, "unitCost", e.target.value)}
                    placeholder="$"
                    className="col-span-2 sm:col-span-3 h-9 text-xs font-mono min-w-0"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Quitar concepto"
                    onClick={() => handleRemoveCustomItem(item.id)}
                    className="col-span-1 sm:col-span-1 h-9 w-full sm:w-8 text-red-500 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 4. Viáticos Independientes ($0 default local) + Descuento + IVA */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
          <div className="p-3.5 rounded-xl bg-muted/25 border border-border space-y-2 min-w-0 max-w-full">
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <Label className="text-xs font-bold flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-[#FF5A5F] shrink-0" /> Viáticos ($)
              </Label>
              <button
                type="button"
                onClick={handleAutoCalculateViaticos}
                disabled={calculatingViaticos || !destinationQuery}
                className="text-[11px] font-bold text-primary hover:underline disabled:opacity-40 cursor-pointer whitespace-normal text-right leading-tight py-1"
              >
                {calculatingViaticos ? "Calculando..." : "Calcular Ruta"}
              </button>
            </div>
            <Input
              type="number"
              min={0}
              step={100}
              value={viaticosAmount || ""}
              onChange={(e) => setViaticosAmount(Math.max(0, Number(e.target.value) || 0))}
              placeholder="0"
              className="h-9 rounded-xl text-sm font-mono bg-background"
            />
            {viaticosInfo?.distanceKm ? (
              <span className="text-[10px] font-mono text-muted-foreground block">
                {viaticosInfo.distanceKm} km {viaticosInfo.tollCost ? `· casetas ${MXN(viaticosInfo.tollCost)}` : ""}
              </span>
            ) : !isCityLocal && city && viaticosAmount === 0 ? (
              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 block">
                Sede en {city}: pulsa Calcular Ruta
              </span>
            ) : (
              <span className="text-[10px] text-muted-foreground block">
                {viaticosAmount === 0
                  ? (resolvedInit.zoneStatus === "pending" ? "Zona por definir (pendiente GPS/ruta)" : "$0 en zona local (≤25 km)")
                  : "Excluido de utilidad"}
              </span>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-muted/25 border border-border space-y-2 min-w-0">
            <Label className="text-xs font-bold block">Descuento ($)</Label>
            <Input
              type="number"
              min={0}
              step={500}
              value={discountAmount || ""}
              onChange={(e) => setDiscountAmount(Math.max(0, Math.abs(Number(e.target.value) || 0)))}
              placeholder="0"
              className="h-9 rounded-xl text-sm font-mono bg-background"
            />
            <span className="text-[10px] text-muted-foreground block">Ajuste de cortesía</span>
          </div>

          <div className="p-3.5 rounded-xl bg-muted/25 border border-border space-y-2 min-w-0 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-bold flex items-center gap-1 cursor-pointer" onClick={() => setHasInvoice(v => !v)}>
                <Receipt className="w-3.5 h-3.5 text-[#6F0D2B]" /> IVA (16%)
              </Label>
              <button type="button" onClick={() => setHasInvoice(v => !v)} className="cursor-pointer">
                {hasInvoice ? (
                  <ToggleRight className="w-6 h-6 text-[#6F0D2B] dark:text-rose-400" />
                ) : (
                  <ToggleLeft className="w-6 h-6 text-muted-foreground" />
                )}
              </button>
            </div>
            <div className="text-xs font-mono font-bold text-foreground">
              {hasInvoice ? `+${MXN(financials.ivaAmount)}` : "Sin factura"}
            </div>
          </div>
        </div>

        {/* Panel Interno Exclusivo: Desglose de Viáticos (nunca en vistas públicas) */}
        {viaticosBreakdown && (
          <div className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-3 min-w-0 max-w-full">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Fuel className="w-3.5 h-3.5 text-[#6F0D2B] shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider text-foreground">
                  Desglose de Viáticos
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-background border border-border text-foreground">
                  Origen: Metepec
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-background border border-border text-muted-foreground">
                  {viaticosBreakdown.sourceLabel} ({viaticosBreakdown.source})
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                  <Car className="w-3.5 h-3.5 shrink-0" /> SUVs:
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={calculatingViaticos || vehicleCount <= 1}
                  onClick={() => handleChangeVehicleCount(-1)}
                  aria-label="Restar SUV"
                  className="h-7 w-7 rounded-lg"
                >
                  <Minus className="w-3 h-3" />
                </Button>
                <span className="text-xs font-mono font-black w-5 text-center">
                  {vehicleCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={calculatingViaticos || vehicleCount >= 10}
                  onClick={() => handleChangeVehicleCount(1)}
                  aria-label="Sumar SUV"
                  className="h-7 w-7 rounded-lg"
                >
                  <Plus className="w-3 h-3" />
                </Button>
              </div>
            </div>

            {viaticosBreakdown.isLocal ? (
              <div className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                Destino local ({viaticosBreakdown.oneWayKm} km ida ≤ 25 km): sin cargo de gasolina ni casetas ($0 MXN).
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs min-w-0">
                <div className="p-2.5 rounded-xl bg-background border border-border/70 space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">1. Gasolina</span>
                    <span className="font-mono font-black text-foreground">
                      {MXN(viaticosBreakdown.totalFuelCost)}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground break-words">
                    {viaticosBreakdown.oneWayKm} km ida / {viaticosBreakdown.roundTripKm} km i/v ·{" "}
                    {viaticosBreakdown.litersPerVehicle} L/SUV · {MXN(viaticosBreakdown.fuelCostPerVehicle)}/SUV
                  </div>
                  <div className="text-[10px] text-muted-foreground break-words">
                    Total {viaticosBreakdown.vehicleCount} SUVs ({viaticosBreakdown.kmPerLiter.toFixed(1)} km/L · $
                    {viaticosBreakdown.fuelPricePerLiter.toFixed(2)}/L)
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-background border border-border/70 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">2. Casetas del recorrido</span>
                    <span className="font-mono font-black text-foreground">
                      {MXN(viaticosBreakdown.totalTollCost)}
                    </span>
                  </div>
                  {viaticosBreakdown.tollBooths.length > 0 ? (
                    <ul className="space-y-1 text-[11px] text-muted-foreground">
                      {viaticosBreakdown.tollBooths.map((booth, idx) => (
                        <li
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-1 border-b border-border/40 pb-1 last:border-0 last:pb-0"
                        >
                          <span className="break-words min-w-0">{booth.name}</span>
                          <span className="font-mono text-foreground shrink-0">
                            {MXN(booth.oneWayCost)} cruce · {MXN(booth.roundTripCost)}/SUV ·{" "}
                            <strong>{MXN(booth.roundTripCost * viaticosBreakdown.vehicleCount)}</strong>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="text-[11px] font-mono text-muted-foreground break-words">
                      {viaticosBreakdown.roundTripTollPerVehicle === 0
                        ? "Sin casetas (solo gasolina)"
                        : `${viaticosBreakdown.sourceLabel}: ${MXN(viaticosBreakdown.roundTripTollPerVehicle)} i/v SUV × ${viaticosBreakdown.vehicleCount} SUVs`}
                    </div>
                  )}
                </div>

                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs">
                  <span className="font-bold text-muted-foreground">
                    3. Total Viáticos calculado (redondeo $100 superior)
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-black text-foreground text-sm">
                      {MXN(viaticosBreakdown.totalViaticos)} MXN
                    </span>
                    {viaticosAmount !== viaticosBreakdown.totalViaticos && (
                      <span className="text-[10px] font-sans font-bold text-amber-600 dark:text-amber-400">
                        (Edición manual activa: {MXN(viaticosAmount)})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. Cierre Financiero (Total, Anticipo 50% y Saldo) */}
        <div className="p-4 rounded-xl bg-muted/35 border border-border space-y-3 min-w-0">
          <div className="text-[11px] font-mono text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1 pb-2 border-b border-border/40">
            <span>Show: {MXN(financials.showFinalPrice)}</span>
            {financials.lineItemsClientTotal > 0 && (
              <span>+ Adicionales: {MXN(financials.lineItemsClientTotal)}</span>
            )}
            {financials.viaticosAmount > 0 && (
              <span>+ Viáticos: {MXN(financials.viaticosAmount)}</span>
            )}
            {financials.discountAmount > 0 && (
              <span className="text-rose-600 dark:text-rose-400 font-bold">
                − Descuento: {MXN(financials.discountAmount)}
              </span>
            )}
            {financials.ivaAmount > 0 && (
              <span>+ IVA (16%): {MXN(financials.ivaAmount)}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
            <div className="text-xs font-bold text-muted-foreground">
              Total Final al Cliente
            </div>
            <div className="text-2xl font-mono font-black text-[#6F0D2B] dark:text-rose-400">
              {MXN(financials.clientTotal)}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-bold text-foreground">
                Anticipo {manualDeposit ? "(Manual)" : "(50% Oficial)"}:
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !manualDeposit
                  setManualDeposit(next)
                  if (!next) setCustomDepositAmount(financials.requiredDeposit)
                }}
                className="text-[11px] font-bold text-primary hover:underline cursor-pointer whitespace-normal leading-tight py-1"
              >
                {manualDeposit ? "Usar 50%" : "Ajustar"}
              </button>
            </div>

            {manualDeposit ? (
              <Input
                type="number"
                min={0}
                max={financials.clientTotal}
                step={500}
                value={customDepositAmount}
                onChange={(e) => setCustomDepositAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-36 h-8 text-xs font-mono text-right bg-background"
              />
            ) : (
              <span className="font-mono font-black text-foreground">{MXN(financials.depositAmount)}</span>
            )}
          </div>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-border/40">
            <span className="text-muted-foreground font-semibold">Saldo Pendiente Día del Show:</span>
            <span className="font-mono font-bold text-foreground">{MXN(financials.balanceDue)}</span>
          </div>
        </div>

        {/* 6. Dos Únicos Botones Claros: Guardar | Enviar Propuesta */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 min-w-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleSaveOrSend(true)}
            disabled={loading || showFinalPrice <= 0}
            className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-xl font-bold text-xs uppercase tracking-wider gap-2 border-border"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 text-primary shrink-0" />}
            <span>{loading ? "Guardando..." : "Guardar"}</span>
          </Button>

          <Button
            type="button"
            onClick={() => handleSaveOrSend(false)}
            disabled={loading || showFinalPrice <= 0}
            className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-xl font-bold text-xs uppercase tracking-wider gap-2 bg-[#6F0D2B] hover:bg-[#580a22] text-white"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Guardando...</span>
              </>
            ) : isApproved || isConfirmed ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Reenviar Propuesta</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4 shrink-0" />
                <span>Enviar Propuesta</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* TARJETA 3: NÓMINA BANDA & GANANCIA REAL */}
      <EventCostBreakdownCard
        key={`cost-card-${bookingId}`}
        bookingId={bookingId}
        hours={durationHours}
        isBar={(venueType?.toLowerCase().includes("bar") || packageName.toLowerCase().includes("bar")) ?? false}
        baseShowPrice={Math.max(0, showFinalPrice - discountAmount)}
        listPrice={showFinalPrice}
        discountAmount={discountAmount}
        initialMusicianPay={initialCustomMusicianPay}
        initialStaffPay={initialStaffPay}
        musiciansCount={musiciansCount}
        hasCustomMusiciansCount={hasCustomMusiciansCount}
        productionAddons={PRODUCTION_CATALOG.filter(p => selectedProduction.has(p.id))}
        isForaneo={isForaneo}
      />
    </div>
  )
}
