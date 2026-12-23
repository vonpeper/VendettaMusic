"use client"

import { useEffect, useState, useTransition, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  CreditCard,
  Pencil,
  RotateCcw,
  Loader2,
  Check,
  X,
  Info,
  Users,
  Speaker,
  Crown
} from "lucide-react"
import { calculateEventCostBreakdown, calculateNetPayrollPool } from "@/lib/pricing"
import { toast } from "sonner"

const MXN = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(v)

export interface ProductionAddonItem {
  id: string
  name: string
  providerCost: number
  officeMargin: number
  clientPrice: number
  description?: string
}

interface EventCostBreakdownCardProps {
  bookingId: string
  hours: number
  isBar: boolean
  baseShowPrice: number
  initialMusicianPay?: number | null
  initialStaffPay?: number | null
  listPrice?: number
  discountAmount?: number
  musiciansCount?: number
  hasCustomMusiciansCount?: boolean
  productionAddons?: ProductionAddonItem[]
  productionOfficeMargin?: number
  isForaneo?: boolean
}

export function EventCostBreakdownCard({
  bookingId,
  hours,
  isBar,
  baseShowPrice,
  listPrice,
  discountAmount = 0,
  initialMusicianPay = null,
  initialStaffPay = null,
  musiciansCount = 4,
  hasCustomMusiciansCount = false,
  productionAddons = [],
  productionOfficeMargin,
}: EventCostBreakdownCardProps) {
  const router = useRouter()
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isRefreshing, startTransition] = useTransition()
  const isPending = isSaving || isRefreshing

  const activeMusiciansCount = Math.max(1, musiciansCount || 4)

  const computedProductionMargin = useMemo(() => {
    if (productionOfficeMargin !== undefined && productionOfficeMargin !== null) {
      return Math.max(0, Number(productionOfficeMargin) || 0)
    }
    if (productionAddons && productionAddons.length > 0) {
      return productionAddons.reduce((sum, p) => sum + (Number(p.officeMargin) || 0), 0)
    }
    return 0
  }, [productionOfficeMargin, productionAddons])

  const poolSummary = useMemo(() => {
    const safeDiscount = Math.max(0, Number(discountAmount) || 0)
    const effectiveList =
      listPrice !== undefined && listPrice !== null
        ? Math.max(0, Number(listPrice) || 0)
        : Math.max(0, (Number(baseShowPrice) || 0) + safeDiscount)

    return calculateNetPayrollPool({
      listPrice: effectiveList,
      discountAmount: safeDiscount,
      productionOfficeMargin: computedProductionMargin,
    })
  }, [listPrice, baseShowPrice, discountAmount, computedProductionMargin])

  const breakdown = useMemo(() => {
    return calculateEventCostBreakdown(
      hours,
      isBar ? "bar" : "privado",
      poolSummary.netShowPrice,
      initialMusicianPay,
      initialStaffPay,
      poolSummary.effectiveProductionMargin,
      activeMusiciansCount
    )
  }, [hours, isBar, poolSummary.netShowPrice, poolSummary.effectiveProductionMargin, initialMusicianPay, initialStaffPay, activeMusiciansCount])

  const [musiciansCountInput, setMusiciansCountInput] = useState<string>(
    activeMusiciansCount.toString()
  )
  const [musicianEachInput, setMusicianEachInput] = useState<string>(
    initialMusicianPay !== null && initialMusicianPay !== undefined
      ? initialMusicianPay.toString()
      : breakdown.musicianPayEach.toString()
  )
  const [musiciansTotalInput, setMusiciansTotalInput] = useState<string>(
    ((initialMusicianPay !== null && initialMusicianPay !== undefined
      ? initialMusicianPay
      : breakdown.musicianPayEach) * activeMusiciansCount).toString()
  )
  const [staffPayInput, setStaffPayInput] = useState<string>(
    initialStaffPay !== null && initialStaffPay !== undefined
      ? initialStaffPay.toString()
      : breakdown.staffPay.toString()
  )

  useEffect(() => {
    if (isEditing) return
    const curEach =
      initialMusicianPay !== null && initialMusicianPay !== undefined
        ? initialMusicianPay
        : breakdown.musicianPayEach
    const curStaff =
      initialStaffPay !== null && initialStaffPay !== undefined
        ? initialStaffPay
        : breakdown.staffPay
    setMusiciansCountInput(activeMusiciansCount.toString())
    setMusicianEachInput(curEach.toString())
    setMusiciansTotalInput((curEach * activeMusiciansCount).toString())
    setStaffPayInput(curStaff.toString())
  }, [
    isEditing,
    bookingId,
    activeMusiciansCount,
    initialMusicianPay,
    initialStaffPay,
    breakdown.musicianPayEach,
    breakdown.staffPay,
  ])

  function getActiveEditCount(): number {
    const parsed = parseInt(musiciansCountInput, 10)
    return !isNaN(parsed) && parsed >= 1 ? parsed : activeMusiciansCount
  }

  function startEditing() {
    const curEach = initialMusicianPay !== null && initialMusicianPay !== undefined
      ? initialMusicianPay
      : breakdown.musicianPayEach
    const curStaff = initialStaffPay !== null && initialStaffPay !== undefined
      ? initialStaffPay
      : breakdown.staffPay

    setMusiciansCountInput(activeMusiciansCount.toString())
    setMusicianEachInput(curEach.toString())
    setMusiciansTotalInput((curEach * activeMusiciansCount).toString())
    setStaffPayInput(curStaff.toString())
    setIsEditing(true)
  }

  function cancelEditing() {
    setIsEditing(false)
  }

  function handleMusiciansCountChange(val: string) {
    setMusiciansCountInput(val)
    const countNum = parseInt(val, 10)
    const eachNum = parseFloat(musicianEachInput)
    if (!isNaN(countNum) && countNum >= 1 && !isNaN(eachNum) && eachNum >= 0) {
      setMusiciansTotalInput(Math.round(countNum * eachNum).toString())
    } else {
      setMusiciansTotalInput("")
    }
  }

  function handleMusicianEachChange(val: string) {
    setMusicianEachInput(val)
    const num = parseFloat(val)
    const countNum = getActiveEditCount()
    if (!isNaN(num) && num >= 0) {
      setMusiciansTotalInput(Math.round(num * countNum).toString())
    } else {
      setMusiciansTotalInput("")
    }
  }

  function handleMusiciansTotalChange(val: string) {
    setMusiciansTotalInput(val)
    const num = parseFloat(val)
    const countNum = getActiveEditCount()
    if (!isNaN(num) && num >= 0) {
      setMusicianEachInput(Math.round(num / countNum).toString())
    } else {
      setMusicianEachInput("")
    }
  }

  const liveBreakdown = useMemo(() => {
    if (!isEditing) return breakdown
    const parsedCount = parseInt(musiciansCountInput, 10)
    const parsedEach = parseFloat(musicianEachInput)
    const parsedStaff = parseFloat(staffPayInput)
    const cleanCount = !isNaN(parsedCount) && parsedCount >= 1 ? parsedCount : activeMusiciansCount
    const cleanEach = !isNaN(parsedEach) && parsedEach >= 0 ? parsedEach : breakdown.musicianPayEach
    const cleanStaff = !isNaN(parsedStaff) && parsedStaff >= 0 ? parsedStaff : breakdown.staffPay

    return calculateEventCostBreakdown(
      hours,
      isBar ? "bar" : "privado",
      poolSummary.netShowPrice,
      cleanEach,
      cleanStaff,
      poolSummary.effectiveProductionMargin,
      cleanCount
    )
  }, [isEditing, hours, isBar, poolSummary.netShowPrice, poolSummary.effectiveProductionMargin, musiciansCountInput, musicianEachInput, staffPayInput, activeMusiciansCount, breakdown])

  async function persistOperationalCosts(
    payload: {
      customMusicianPay: number | null
      customStaffPay: number | null
      customMusiciansCount?: number | null
    },
    fallbackErrorMsg: string
  ) {
    setIsSaving(true)
    try {
      const response = await fetch("/api/admin/events/operational-costs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId,
          ...payload,
        }),
      })

      if (response.status === 401) {
        toast.error("Sesión expirada. Recarga la página e inicia sesión.")
        return
      }

      const res = await response.json().catch(() => null)
      if (response.ok && res?.success) {
        toast.success("✅ Guardado y sincronizado en BD")
        setIsEditing(false)
        startTransition(() => {
          router.refresh()
        })
        return
      }

      toast.error(res?.error || `${fallbackErrorMsg} (HTTP ${response.status})`)
    } catch (error: any) {
      console.error("Error persisting operational costs:", error)
      toast.error(error?.message ? `${fallbackErrorMsg}: ${error.message}` : fallbackErrorMsg)
    } finally {
      setIsSaving(false)
    }
  }

  async function handleSave() {
    const parsedCount = parseInt(musiciansCountInput, 10)
    const parsedMusician = parseFloat(musicianEachInput)
    const parsedStaff = parseFloat(staffPayInput)

    if (isNaN(parsedCount) || parsedCount < 1 || parsedCount > 30) {
      toast.error("Ingresa una cantidad válida de músicos (1 a 30)")
      return
    }
    if (isNaN(parsedMusician) || parsedMusician < 0) {
      toast.error("Ingresa un sueldo de músico válido")
      return
    }
    if (isNaN(parsedStaff) || parsedStaff < 0) {
      toast.error("Ingresa un sueldo de staff válido")
      return
    }

    const countToSave =
      hasCustomMusiciansCount || parsedCount !== activeMusiciansCount
        ? parsedCount
        : undefined

    await persistOperationalCosts(
      {
        customMusicianPay: parsedMusician,
        customStaffPay: parsedStaff,
        ...(countToSave !== undefined ? { customMusiciansCount: countToSave } : {}),
      },
      "Fallo al actualizar ganancias"
    )
  }

  async function handleResetToDefaults() {
    await persistOperationalCosts(
      {
        customMusicianPay: null,
        customStaffPay: null,
        customMusiciansCount: null,
      },
      "Fallo al restablecer montos"
    )
  }

  const isCustom = Boolean(breakdown.isCustomMusicianPay || breakdown.isCustomStaffPay || hasCustomMusiciansCount)
  const bolsaRealTotal = poolSummary.bandAndOfficePool

  return (
    <Card className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden min-w-0 max-w-full">
      <CardHeader className="p-4 sm:p-5 border-b border-border/50 bg-emerald-600/5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <CardTitle className="text-sm sm:text-base font-black flex items-center gap-2 min-w-0">
            <CreditCard className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="break-words">Nómina Banda &amp; Ganancia Real</span>
          </CardTitle>

          {!isEditing && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={startEditing}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-xs font-bold border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/10 rounded-xl gap-2"
            >
              <Pencil className="w-3.5 h-3.5 shrink-0" />
              <span>Editar</span>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4 min-w-0">
        {/* 1. Bolsa Real del Show */}
        <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-2 min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">
              Bolsa Real del Show
            </span>
            <span className="text-xl font-mono font-black text-foreground shrink-0">
              {MXN(bolsaRealTotal)}
            </span>
          </div>
          <div className="text-xs text-muted-foreground font-mono flex flex-wrap items-center gap-x-2 gap-y-1">
            {poolSummary.discountAmount > 0 ? (
              <>
                <span>Show Lista: {MXN(poolSummary.listPrice)}</span>
                <span className="text-rose-600 dark:text-rose-400 font-bold">
                  - Descuento: {MXN(poolSummary.discountAmount)}
                </span>
                <span className="text-foreground font-bold">
                  = Neto: {MXN(poolSummary.netShowPrice)}
                </span>
              </>
            ) : (
              <span>Show Base: {MXN(poolSummary.netShowPrice)}</span>
            )}
            {poolSummary.effectiveProductionMargin > 0 && (
              <span className="text-emerald-600 font-bold">
                + Margen Oficina: {MXN(poolSummary.effectiveProductionMargin)}
              </span>
            )}
            {poolSummary.overflowDiscount > 0 && (
              <span className="text-amber-600 dark:text-amber-400 font-bold">
                (Descuento excede show base por {MXN(poolSummary.overflowDiscount)})
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 pt-0.5">
            <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Costos de proveedores externos, viáticos e IVA ya están descontados de esta bolsa.</span>
          </p>
        </div>

        {/* 2. Reparto de Nómina */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
          <div className="p-3.5 rounded-xl bg-muted/20 border border-border/60 space-y-2 min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Músicos ({liveBreakdown.musiciansCount} activos)</span>
            </div>

            {isEditing ? (
              <div className="space-y-2 min-w-0">
                <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2 min-w-0">
                  <div>
                    <Label className="text-[10px] font-bold text-muted-foreground"># Músicos</Label>
                    <Input
                      type="number"
                      min="1"
                      max="30"
                      step="1"
                      value={musiciansCountInput}
                      disabled={isPending}
                      onChange={(e) => handleMusiciansCountChange(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] font-bold text-muted-foreground">c/u ($)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="50"
                      value={musicianEachInput}
                      disabled={isPending}
                      onChange={(e) => handleMusicianEachChange(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] font-bold text-muted-foreground">Total Banda ($)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="100"
                      value={musiciansTotalInput}
                      disabled={isPending}
                      onChange={(e) => handleMusiciansTotalChange(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="text-[11px] text-muted-foreground font-mono">
                  {liveBreakdown.musiciansCount} {liveBreakdown.musiciansCount === 1 ? "músico" : "músicos"} × {MXN(liveBreakdown.musicianPayEach)} = {MXN(liveBreakdown.musiciansTotal)}
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-lg font-mono font-black text-foreground">
                    {MXN(liveBreakdown.musiciansTotal)}
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-600">
                    {MXN(liveBreakdown.musicianPayEach)} c/u
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  {hours} {hours === 1 ? "hora" : "horas"} × {MXN(liveBreakdown.musicianPayEach)} = {MXN(liveBreakdown.musiciansTotal)}
                </div>
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-muted/20 border border-border/60 space-y-2 min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Speaker className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Staff Audio</span>
            </div>

            {isEditing ? (
              <div>
                <Label className="text-[10px] font-bold text-muted-foreground">Pago Staff ($)</Label>
                <Input
                  type="number"
                  min="0"
                  step="50"
                  value={staffPayInput}
                  disabled={isPending}
                  onChange={(e) => setStaffPayInput(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>
            ) : (
              <div>
                <div className="text-lg font-mono font-black text-foreground">
                  {MXN(liveBreakdown.staffPay)}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  {hours}h · {isBar ? "$200/hr bar" : "$300/hr privado"}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Barra de Guardado Inline */}
        {isEditing && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2 pt-1 min-w-0">
            {isCustom && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetToDefaults}
                disabled={isPending}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto text-xs gap-2"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Restablecer</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={cancelEditing}
              disabled={isPending}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto text-xs gap-2"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>Cancelar</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={isPending}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2"
            >
              {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
              <span>{isPending ? "Guardando..." : "Guardar"}</span>
            </Button>
          </div>
        )}

        {/* 3. Resultado Neto (Caja Destacada) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-emerald-500/10 border-2 border-emerald-500/30 min-w-0">
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
              Utilidad Oficina
            </span>
            <span className={`text-xl font-mono font-black block mt-0.5 ${
              liveBreakdown.audioAndOfficeProfit < 0 ? "text-red-500" : "text-emerald-700 dark:text-emerald-400"
            }`}>
              {MXN(liveBreakdown.audioAndOfficeProfit)}
            </span>
            <span className="text-[11px] text-muted-foreground font-mono block">
              {MXN(bolsaRealTotal)} − {MXN(liveBreakdown.musiciansTotal)} − {MXN(liveBreakdown.staffPay)}
            </span>
            {liveBreakdown.audioAndOfficeProfit < 0 && (
              <span className="text-[11px] font-bold text-red-500 block mt-0.5">
                ⚠️ El descuento supera el margen: utilidad negativa
              </span>
            )}
          </div>

          <div className="sm:text-right min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-primary flex items-center sm:justify-end gap-1">
              <Crown className="w-3.5 h-3.5 shrink-0" /> Total Dueño (Músico + Oficina)
            </span>
            <span className="text-xl font-mono font-black text-primary block mt-0.5">
              {MXN(liveBreakdown.ownerTotalTakeHome)}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {MXN(liveBreakdown.musicianPayEach)} + {MXN(liveBreakdown.audioAndOfficeProfit)}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
