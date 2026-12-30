"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import {
  Fuel,
  MapPin,
  Plus,
  Trash2,
  Edit3,
  Save,
  ChevronLeft,
  Car,
  Receipt,
  CheckCircle2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  deleteTollRouteAction,
  saveGlobalViaticosParamsAction,
  upsertTollRouteAction,
} from "@/actions/casetas"
import {
  computeRoundTripTollPerVehicle,
  computeViaticosFormulaBreakdown,
  getViaticosSourceLabel,
  normalizeDestinationKey,
  parseTollBoothsJson,
  type TollBoothItem,
  type TollRouteSource,
  type ViaticosGlobalParams,
} from "@/lib/viaticosConfig"

export interface TollRouteRow {
  id: string
  destinationKey: string
  displayName: string
  state: string
  oneWayKm: number
  tollBoothsJson: string
  roundTripTollPerVehicle: number
  source: string
  notes: string | null
  active: boolean
}

interface Props {
  initialParams: ViaticosGlobalParams
  initialRoutes: TollRouteRow[]
}

const MXN = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(Math.round(v))

const SOURCE_BADGE: Record<string, string> = {
  manual_ticket: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  seed_2026: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  google_routes_api: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  km_estimate: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
}

export function CasetasManagerClient({ initialParams, initialRoutes }: Props) {
  const router = useRouter()

  const [kmPerLiter, setKmPerLiter] = useState<string>(String(initialParams.kmPerLiter))
  const [fuelPricePerLiter, setFuelPricePerLiter] = useState<string>(
    String(initialParams.fuelPricePerLiter)
  )
  const [fallbackTollPerKm, setFallbackTollPerKm] = useState<string>(
    String(initialParams.fallbackTollPerKm)
  )
  const [vehicleCount, setVehicleCount] = useState<string>(String(initialParams.vehicleCount))
  const [localRadiusKm, setLocalRadiusKm] = useState<string>(String(initialParams.localRadiusKm))
  const [savingParams, setSavingParams] = useState(false)

  // Editor de Ruta / Casetas
  const [editingOpen, setEditingOpen] = useState(false)
  const [editId, setEditId] = useState<string | undefined>(undefined)
  const [displayName, setDisplayName] = useState("")
  const [stateName, setStateName] = useState("Estado de México")
  const [destinationKey, setDestinationKey] = useState("")
  const [oneWayKm, setOneWayKm] = useState("65")
  const [source, setSource] = useState<string>("manual_ticket")
  const [notes, setNotes] = useState("")
  const [booths, setBooths] = useState<TollBoothItem[]>([])
  const [savingRoute, setSavingRoute] = useState(false)

  const currentParams: ViaticosGlobalParams = {
    kmPerLiter: Number(kmPerLiter) || 7.0,
    fuelPricePerLiter: Number(fuelPricePerLiter) || 29.0,
    fallbackTollPerKm: Number(fallbackTollPerKm) || 2.8,
    vehicleCount: Math.max(1, Math.round(Number(vehicleCount) || 2)),
    localRadiusKm: Number(localRadiusKm) || 25.0,
  }

  const handleSaveParams = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingParams(true)
    try {
      const res = await saveGlobalViaticosParamsAction(currentParams)
      if (res.success) {
        toast.success(res.message || "Parámetros guardados")
        router.refresh()
      } else {
        toast.error(res.error || "Error al guardar parámetros")
      }
    } finally {
      setSavingParams(false)
    }
  }

  const openNewRoute = () => {
    setEditId(undefined)
    setDisplayName("")
    setStateName("Estado de México")
    setDestinationKey("")
    setOneWayKm("65")
    setSource("manual_ticket")
    setNotes("")
    setBooths([{ name: "Caseta 1", oneWayCost: 100, roundTripCost: 200 }])
    setEditingOpen(true)
  }

  const openEditRoute = (r: TollRouteRow) => {
    setEditId(r.id)
    setDisplayName(r.displayName)
    setStateName(r.state)
    setDestinationKey(r.destinationKey)
    setOneWayKm(String(r.oneWayKm))
    setSource(r.source || "manual_ticket")
    setNotes(r.notes || "")
    setBooths(parseTollBoothsJson(r.tollBoothsJson))
    setEditingOpen(true)
  }

  const addBoothRow = () => {
    setBooths((prev) => [...prev, { name: "", oneWayCost: 0, roundTripCost: 0 }])
  }

  const updateBoothField = (
    idx: number,
    field: "name" | "oneWayCost" | "roundTripCost",
    val: string
  ) => {
    setBooths((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item
        if (field === "name") return { ...item, name: val }
        if (field === "oneWayCost") {
          const ow = Math.max(0, Number(val) || 0)
          return { ...item, oneWayCost: ow, roundTripCost: Math.round(ow * 2 * 100) / 100 }
        }
        return { ...item, roundTripCost: Math.max(0, Number(val) || 0) }
      })
    )
  }

  const removeBoothRow = (idx: number) => {
    setBooths((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingRoute(true)
    try {
      const res = await upsertTollRouteAction({
        id: editId,
        displayName,
        state: stateName,
        destinationKey: destinationKey || normalizeDestinationKey(displayName),
        oneWayKm: Number(oneWayKm) || 0,
        tollBooths: booths,
        source: editId ? source : "manual_ticket",
        notes,
        active: true,
      })
      if (res.success) {
        toast.success(res.message || "Ruta guardada")
        setEditingOpen(false)
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo guardar la ruta")
      }
    } finally {
      setSavingRoute(false)
    }
  }

  const handleDeleteRoute = async (route: TollRouteRow) => {
    if (!confirm(`¿Eliminar la ruta "${route.displayName}"?`)) return
    const res = await deleteTollRouteAction(route.id)
    if (res.success) {
      toast.success("Ruta eliminada")
      router.refresh()
    } else {
      toast.error(res.error || "Error al eliminar")
    }
  }

  const editorTollSum = computeRoundTripTollPerVehicle(booths)

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-6 pb-20 min-w-0 max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="space-y-1 min-w-0">
          <Link
            href="/admin/configuracion?tab=viaticos"
            className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Volver a Configuración</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-foreground tracking-tight break-words">
            Rutas, Casetas y Combustible
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="px-2 py-0.5 rounded-full bg-muted border border-border font-semibold text-foreground">
              Origen: Metepec
            </span>
            <span className="break-words">
              Cascada de 3 niveles: BD propia → Google Routes API → Respaldo $/km.
            </span>
          </div>
        </div>

        <Button
          type="button"
          onClick={openNewRoute}
          className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl bg-[#6F0D2B] hover:bg-[#570a21] text-white font-bold text-xs gap-1.5"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Nueva Ruta</span>
        </Button>
      </div>

      {/* Parámetros globales */}
      <form
        onSubmit={handleSaveParams}
        className="bg-card border border-border rounded-2xl p-4 sm:p-6 space-y-4 min-w-0 max-w-full"
      >
        <div className="flex items-center gap-2 border-b border-border/50 pb-3 min-w-0">
          <Fuel className="w-4 h-4 text-[#6F0D2B] shrink-0" />
          <h2 className="text-sm sm:text-base font-black uppercase tracking-tight">
            Parámetros de Flota
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 min-w-0">
          <div className="space-y-1 min-w-0">
            <Label htmlFor="kmPerLiter" className="text-xs font-bold">
              Rendimiento (km/L)
            </Label>
            <Input
              id="kmPerLiter"
              type="number"
              step="0.1"
              min="1"
              value={kmPerLiter}
              onChange={(e) => setKmPerLiter(e.target.value)}
              className="h-10 font-mono text-sm rounded-xl"
            />
          </div>

          <div className="space-y-1 min-w-0">
            <Label htmlFor="fuelPricePerLiter" className="text-xs font-bold">
              Gasolina ($/L)
            </Label>
            <Input
              id="fuelPricePerLiter"
              type="number"
              step="0.1"
              min="1"
              value={fuelPricePerLiter}
              onChange={(e) => setFuelPricePerLiter(e.target.value)}
              className="h-10 font-mono text-sm rounded-xl"
            />
          </div>

          <div className="space-y-1 min-w-0">
            <Label htmlFor="fallbackTollPerKm" className="text-xs font-bold">
              Peaje Resp. ($/km)
            </Label>
            <Input
              id="fallbackTollPerKm"
              type="number"
              step="0.1"
              min="0"
              value={fallbackTollPerKm}
              onChange={(e) => setFallbackTollPerKm(e.target.value)}
              className="h-10 font-mono text-sm rounded-xl"
            />
          </div>

          <div className="space-y-1 min-w-0">
            <Label htmlFor="vehicleCount" className="text-xs font-bold">
              N° SUVs Default
            </Label>
            <Input
              id="vehicleCount"
              type="number"
              step="1"
              min="1"
              max="10"
              value={vehicleCount}
              onChange={(e) => setVehicleCount(e.target.value)}
              className="h-10 font-mono text-sm rounded-xl"
            />
          </div>

          <div className="space-y-1 min-w-0">
            <Label htmlFor="localRadiusKm" className="text-xs font-bold">
              Radio Local (km)
            </Label>
            <Input
              id="localRadiusKm"
              type="number"
              step="1"
              min="1"
              value={localRadiusKm}
              onChange={(e) => setLocalRadiusKm(e.target.value)}
              className="h-10 font-mono text-sm rounded-xl"
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <Button
            type="submit"
            disabled={savingParams}
            className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-4 py-2.5 h-auto rounded-xl font-bold text-xs gap-1.5"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>{savingParams ? "Guardando..." : "Guardar Parámetros"}</span>
          </Button>
        </div>
      </form>

      {/* Modal / Panel Editor de Ruta */}
      {editingOpen && (
        <form
          onSubmit={handleSaveRoute}
          className="bg-card border-2 border-[#6F0D2B]/40 rounded-2xl p-4 sm:p-6 space-y-4 shadow-md min-w-0 max-w-full"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
            <h3 className="text-sm sm:text-base font-black">
              {editId ? `Editar: ${displayName}` : "Agregar Ruta Verificada"}
            </h3>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setEditingOpen(false)}
              aria-label="Cerrar editor"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold">Destino *</Label>
              <Input
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value)
                  if (!editId) setDestinationKey(normalizeDestinationKey(e.target.value))
                }}
                placeholder="Ej. Valle de Bravo"
                required
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold">Estado *</Label>
              <Input
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                required
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold">Km Ida (desde Metepec) *</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                value={oneWayKm}
                onChange={(e) => setOneWayKm(e.target.value)}
                required
                className="h-9 text-xs font-mono rounded-xl"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold">Origen</Label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs font-semibold"
              >
                <option value="manual_ticket">Ticket verificado</option>
                <option value="seed_2026">Base calibrada</option>
                <option value="google_routes_api">Google Routes API</option>
                <option value="km_estimate">Estimado por km</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold">Clave única (`destinationKey`)</Label>
              <Input
                value={destinationKey}
                onChange={(e) => setDestinationKey(e.target.value)}
                placeholder="valle-de-bravo"
                className="h-9 text-xs font-mono rounded-xl"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <Label className="text-xs font-bold">Notas operativas</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opcional: autopista o recomendación"
                className="h-9 text-xs rounded-xl"
              />
            </div>
          </div>

          {/* Casetas individuales */}
          <div className="space-y-2.5 pt-2 border-t border-border/60 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-[#6F0D2B] shrink-0" />
                <span>Casetas del Recorrido (Total i/v por SUV: {MXN(editorTollSum)})</span>
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addBoothRow}
                className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-xs rounded-xl gap-1"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Agregar Caseta</span>
              </Button>
            </div>

            {booths.length === 0 && (
              <p className="text-xs text-muted-foreground italic">
                Sin casetas registradas ($0 peaje por vehículo).
              </p>
            )}

            {booths.map((b, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-muted/30 border border-border min-w-0"
              >
                <div className="sm:col-span-6 space-y-1 min-w-0">
                  <span className="text-[10px] font-bold text-muted-foreground">Nombre caseta</span>
                  <Input
                    value={b.name}
                    onChange={(e) => updateBoothField(idx, "name", e.target.value)}
                    placeholder="Ej. Caseta La Venta"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="grid grid-cols-5 sm:contents gap-2 min-w-0">
                  <div className="col-span-2 sm:col-span-2 space-y-1 min-w-0">
                    <span className="text-[10px] font-bold text-muted-foreground">Ida ($)</span>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={b.oneWayCost}
                      onChange={(e) => updateBoothField(idx, "oneWayCost", e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-3 space-y-1 min-w-0">
                    <span className="text-[10px] font-bold text-muted-foreground">Ida/Vuelta ($)</span>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={b.roundTripCost}
                      onChange={(e) => updateBoothField(idx, "roundTripCost", e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-1 flex items-end justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Quitar caseta"
                      onClick={() => removeBoothRow(idx)}
                      className="h-9 w-9 text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingOpen(false)}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-xs rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={savingRoute}
              className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-4 py-2 h-auto text-xs rounded-xl bg-[#6F0D2B] hover:bg-[#570a21] text-white font-bold gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{savingRoute ? "Guardando..." : "Guardar Ruta"}</span>
            </Button>
          </div>
        </form>
      )}

      {/* Listado de rutas registradas */}
      <div className="space-y-3 min-w-0 max-w-full">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-black uppercase tracking-tight">
            Rutas en Base de Datos ({initialRoutes.length})
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 min-w-0">
          {initialRoutes.map((route) => {
            const routeBooths = parseTollBoothsJson(route.tollBoothsJson)
            const preview = computeViaticosFormulaBreakdown({
              oneWayKm: route.oneWayKm,
              roundTripTollPerVehicle: route.roundTripTollPerVehicle,
              tollBooths: routeBooths,
              source: (route.source as TollRouteSource) || "seed_2026",
              destinationKey: route.destinationKey,
              displayName: route.displayName,
              params: currentParams,
            })

            const badgeCls =
              SOURCE_BADGE[route.source] ||
              "bg-muted text-foreground border-border"

            return (
              <div
                key={route.id}
                className="bg-card border border-border rounded-2xl p-4 space-y-3 min-w-0 max-w-full"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <MapPin className="w-4 h-4 text-[#6F0D2B] shrink-0" />
                      <h3 className="text-sm sm:text-base font-black text-foreground break-words">
                        {route.displayName}
                      </h3>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeCls}`}
                      >
                        {getViaticosSourceLabel(route.source, currentParams.fallbackTollPerKm)} ({route.source})
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground break-words">
                      {route.state} ·{" "}
                      <span className="font-mono font-semibold">
                        {route.oneWayKm} km ida ({preview.roundTripKm} km i/v)
                      </span>{" "}
                      · Clave: <code className="text-[11px]">{route.destinationKey}</code>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <div className="px-3 py-1.5 rounded-xl bg-muted/40 border border-border text-right min-w-0">
                      <div className="text-[10px] text-muted-foreground flex items-center gap-1 justify-end">
                        <Car className="w-3 h-3 shrink-0" />
                        <span>{currentParams.vehicleCount} SUVs</span>
                      </div>
                      <div className="text-sm font-black font-mono text-foreground">
                        {preview.isLocal ? "$0 (Local)" : MXN(preview.totalViaticos)}
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditRoute(route)}
                      className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2 h-auto text-xs rounded-xl gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5 shrink-0" />
                      <span>Editar</span>
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Eliminar ${route.displayName}`}
                      onClick={() => handleDeleteRoute(route)}
                      className="h-9 w-9 text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                {/* Detalle compacto de casetas y gasolina */}
                {!preview.isLocal && (
                  <div className="pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs min-w-0">
                    <div className="bg-muted/20 rounded-xl p-2.5 space-y-0.5 min-w-0">
                      <div className="font-bold text-foreground">Gasolina ({currentParams.vehicleCount} SUVs)</div>
                      <div className="text-muted-foreground font-mono text-[11px] break-words">
                        {preview.litersPerVehicle} L/SUV · {MXN(preview.fuelCostPerVehicle)}/SUV · Total{" "}
                        <strong className="text-foreground">{MXN(preview.totalFuelCost)}</strong>
                      </div>
                    </div>

                    <div className="bg-muted/20 rounded-xl p-2.5 space-y-0.5 min-w-0">
                      <div className="font-bold text-foreground">
                        Casetas ({MXN(route.roundTripTollPerVehicle)} i/v SUV → {MXN(preview.totalTollCost)} total)
                      </div>
                      {routeBooths.length > 0 ? (
                        <ul className="text-[11px] text-muted-foreground space-y-0.5">
                          {routeBooths.map((b, i) => (
                            <li key={i} className="break-words">
                              • {b.name}: {MXN(b.oneWayCost)} ida / {MXN(b.roundTripCost)} i/v
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          {route.roundTripTollPerVehicle === 0
                            ? "Sin casetas (solo gasolina)"
                            : `Estimado por km ($${currentParams.fallbackTollPerKm.toFixed(2)}/km)`}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
