export type TollRouteSource =
  | "manual_ticket"
  | "google_routes_api"
  | "km_estimate"
  | "seed_2026"
  | "local"

export interface TollBoothItem {
  name: string
  oneWayCost: number
  roundTripCost: number
  notes?: string
}

export interface ViaticosGlobalParams {
  kmPerLiter: number
  fuelPricePerLiter: number
  vehicleCount: number
  fallbackTollPerKm: number
  localRadiusKm: number
}

export const DEFAULT_VIATICOS_CONFIG: ViaticosGlobalParams = {
  kmPerLiter: 7.0,
  fuelPricePerLiter: 29.0,
  vehicleCount: 2,
  fallbackTollPerKm: 2.8,
  localRadiusKm: 25.0,
}

export interface ViaticosBreakdown {
  source: TollRouteSource
  sourceLabel: string
  destinationKey: string
  displayName: string
  oneWayKm: number
  roundTripKm: number
  kmPerLiter: number
  fuelPricePerLiter: number
  fallbackTollPerKm: number
  vehicleCount: number
  litersPerVehicle: number
  fuelCostPerVehicle: number
  totalFuelCost: number
  tollBooths: TollBoothItem[]
  roundTripTollPerVehicle: number
  totalTollCost: number
  rawSubtotal: number
  totalViaticos: number
  isLocal: boolean
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function normalizeDestinationKey(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function parseTollBoothsJson(raw?: string | null): TollBoothItem[] {
  if (!raw || typeof raw !== "string") return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item): TollBoothItem | null => {
        if (!item || typeof item !== "object") return null
        const name = String(item.name || "").trim()
        if (!name) return null
        const oneWayCost = Math.max(0, Number(item.oneWayCost) || 0)
        const roundTripCost =
          item.roundTripCost !== undefined && item.roundTripCost !== null && !isNaN(Number(item.roundTripCost))
            ? Math.max(0, Number(item.roundTripCost))
            : round2(oneWayCost * 2)
        const notes = item.notes ? String(item.notes).trim() : undefined
        return notes ? { name, oneWayCost, roundTripCost, notes } : { name, oneWayCost, roundTripCost }
      })
      .filter((x): x is TollBoothItem => Boolean(x))
  } catch {
    return []
  }
}

export function computeRoundTripTollPerVehicle(booths: TollBoothItem[]): number {
  return round2(
    booths.reduce((acc, b) => acc + Math.max(0, Number(b.roundTripCost ?? Number(b.oneWayCost || 0) * 2) || 0), 0)
  )
}

export function roundToNearest50(amount: number): number {
  if (!amount || amount <= 0) return 0
  return Math.round(amount / 50) * 50
}

export function getViaticosSourceLabel(
  source: TollRouteSource | string,
  fallbackTollPerKm: number = DEFAULT_VIATICOS_CONFIG.fallbackTollPerKm
): string {
  switch (source) {
    case "manual_ticket":
    case "seed_2026":
      return "Ticket verificado"
    case "google_routes_api":
      return "Calculado por Google Routes"
    case "km_estimate":
      return `Estimado por km ($${fallbackTollPerKm.toFixed(2)}/km)`
    case "local":
      return "Zona Local (≤25 km)"
    default:
      return "Tarifa calculada"
  }
}

export function computeViaticosFormulaBreakdown(input: {
  oneWayKm: number
  roundTripTollPerVehicle: number
  tollBooths?: TollBoothItem[]
  source: TollRouteSource
  destinationKey?: string
  displayName?: string
  params?: Partial<ViaticosGlobalParams>
  forceOutsideZone?: boolean
}): ViaticosBreakdown {
  const kmPerLiter =
    input.params?.kmPerLiter && input.params.kmPerLiter > 0
      ? input.params.kmPerLiter
      : DEFAULT_VIATICOS_CONFIG.kmPerLiter
  const fuelPricePerLiter =
    input.params?.fuelPricePerLiter && input.params.fuelPricePerLiter > 0
      ? input.params.fuelPricePerLiter
      : DEFAULT_VIATICOS_CONFIG.fuelPricePerLiter
  const vehicleCount =
    input.params?.vehicleCount && input.params.vehicleCount >= 1
      ? Math.round(input.params.vehicleCount)
      : DEFAULT_VIATICOS_CONFIG.vehicleCount
  const fallbackTollPerKm =
    input.params?.fallbackTollPerKm && input.params.fallbackTollPerKm >= 0
      ? input.params.fallbackTollPerKm
      : DEFAULT_VIATICOS_CONFIG.fallbackTollPerKm
  const localRadiusKm =
    input.params?.localRadiusKm && input.params.localRadiusKm > 0
      ? input.params.localRadiusKm
      : DEFAULT_VIATICOS_CONFIG.localRadiusKm

  const oneWayKm = Math.max(0, round2(input.oneWayKm))
  const roundTripKm = round2(oneWayKm * 2)
  const isLocal = !input.forceOutsideZone && oneWayKm <= localRadiusKm

  const displayName = (input.displayName || "Destino").trim()
  const destinationKey = input.destinationKey || normalizeDestinationKey(displayName)

  if (isLocal) {
    return {
      source: "local",
      sourceLabel: getViaticosSourceLabel("local", fallbackTollPerKm),
      destinationKey,
      displayName,
      oneWayKm,
      roundTripKm,
      kmPerLiter,
      fuelPricePerLiter,
      fallbackTollPerKm,
      vehicleCount,
      litersPerVehicle: round2(roundTripKm / kmPerLiter),
      fuelCostPerVehicle: 0,
      totalFuelCost: 0,
      tollBooths: [],
      roundTripTollPerVehicle: 0,
      totalTollCost: 0,
      rawSubtotal: 0,
      totalViaticos: 0,
      isLocal: true,
    }
  }

  const litersPerVehicleExact = roundTripKm / kmPerLiter
  const fuelCostPerVehicleExact = litersPerVehicleExact * fuelPricePerLiter
  const totalFuelExact = fuelCostPerVehicleExact * vehicleCount

  const tollPerVehicle = Math.max(0, round2(input.roundTripTollPerVehicle))
  const totalTollExact = tollPerVehicle * vehicleCount

  const rawSubtotal = totalFuelExact + totalTollExact
  const totalViaticos = rawSubtotal <= 0 ? 0 : Math.ceil((rawSubtotal - 1e-6) / 100) * 100

  return {
    source: input.source,
    sourceLabel: getViaticosSourceLabel(input.source, fallbackTollPerKm),
    destinationKey,
    displayName,
    oneWayKm,
    roundTripKm,
    kmPerLiter,
    fuelPricePerLiter,
    fallbackTollPerKm,
    vehicleCount,
    litersPerVehicle: round2(litersPerVehicleExact),
    fuelCostPerVehicle: round2(fuelCostPerVehicleExact),
    totalFuelCost: Math.round(totalFuelExact),
    tollBooths: input.tollBooths || [],
    roundTripTollPerVehicle: tollPerVehicle,
    totalTollCost: Math.round(totalTollExact),
    rawSubtotal: round2(rawSubtotal),
    totalViaticos,
    isLocal: false,
  }
}
