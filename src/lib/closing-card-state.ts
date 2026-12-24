import {
  calculateShowPackageBasePrice,
  detectCanonicalPackageKind,
  getCanonicalCatalogName,
  type CanonicalPackageKind,
} from "./pricing"
import { resolveZoneClassification, type ZoneClassificationStatus } from "./viaticos/zone"

export type ClosingCardPackageKind = CanonicalPackageKind | "pending"

export interface ResolveClosingCardInitialStateInput {
  initialPackage?: string | null
  initialBase?: number | null
  durationHours: number
  city?: string | null
  state?: string | null
  isOutsideZone?: boolean | null
  distanceKm?: number | null
  initialViaticos?: number | null
}

export interface ClosingCardInitialState {
  packageKind: ClosingCardPackageKind
  packageName: string
  catalogBasePrice: number
  isPackagePending: boolean
  initialForaneo: boolean
  zoneStatus: ZoneClassificationStatus
  isCityLocal: boolean
}

const MXN_INT = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(Math.round(v))

/**
 * Genera el desglose legible de prorrateo cuando un paquete de catálogo supera las 2 horas base.
 * Ej: Essential 3h -> "$8,500 base (2h) + $4,250 (1h extra) = $12,750"
 */
export function formatDurationProrateBreakdown(
  kind: ClosingCardPackageKind,
  durationHours: number
): string | null {
  if (kind !== "essential" && kind !== "full_band" && kind !== "festival") {
    return null
  }
  if (!durationHours || durationHours <= 2) {
    return null
  }

  const catalogName = getCanonicalCatalogName(kind)
  const base2h = calculateShowPackageBasePrice(catalogName, 2)
  const totalForHours = calculateShowPackageBasePrice(catalogName, durationHours)
  const extraAmount = totalForHours - base2h
  if (extraAmount <= 0) {
    return null
  }

  const extraHours = Math.round((durationHours - 2) * 10) / 10
  return `${MXN_INT(base2h)} base (2h) + ${MXN_INT(extraAmount)} (${extraHours}h extra) = ${MXN_INT(totalForHours)}`
}

export function resolveClosingCardInitialState(
  input: ResolveClosingCardInitialStateInput
): ClosingCardInitialState {
  const initialBase = Number(input.initialBase || 0)
  const initialViaticos = Number(input.initialViaticos || 0)

  const zoneEval = resolveZoneClassification({
    city: input.city,
    state: input.state,
    distanceKm: input.distanceKm,
    viaticosAmount: initialViaticos,
    explicitIsOutsideZone: input.isOutsideZone,
  })

  const initialForaneo = zoneEval.status === "foraneo"
  const isCityLocal = zoneEval.reason === "municipality_local" || zoneEval.reason === "gps_or_route_local"

  const rawPackage = (input.initialPackage || "").trim()
  const rawLower = rawPackage.toLowerCase()
  const isExplicitPendingLabel =
    !rawPackage ||
    rawLower.includes("por definir") ||
    rawLower === "pendiente" ||
    rawLower === "sin nombre"

  const initialLocalComputed =
    initialBase > 0
      ? initialForaneo
        ? Math.round(initialBase / 1.2)
        : initialBase
      : 0

  if (initialBase > 0) {
    const detectedKind = detectCanonicalPackageKind(rawPackage, initialLocalComputed)
    return {
      packageKind: detectedKind,
      packageName: rawPackage || "Show Personalizado",
      catalogBasePrice: initialLocalComputed,
      isPackagePending: false,
      initialForaneo,
      zoneStatus: zoneEval.status,
      isCityLocal,
    }
  }

  // Sin monto definido (baseAmount === 0):
  // - "Por definir" / vacío / personalizado sin monto => estado "pending" (ningún botón seleccionado en guinda)
  // - "Personalizado" ("custom") solo se activa manualmente o cuando ya hay un baseAmount > 0 fuera de catálogo
  const detectedKind = isExplicitPendingLabel
    ? "pending"
    : detectCanonicalPackageKind(rawPackage, 0)

  if (detectedKind === "custom" || detectedKind === "pending" || isExplicitPendingLabel) {
    return {
      packageKind: "pending",
      packageName: rawPackage || "Show Vendetta (Por definir)",
      catalogBasePrice: 0,
      isPackagePending: true,
      initialForaneo,
      zoneStatus: zoneEval.status,
      isCityLocal,
    }
  }

  const catalogName =
    detectedKind === "essential"
      ? "Essential"
      : detectedKind === "festival"
        ? "Festival"
        : "Full Band"

  return {
    packageKind: detectedKind,
    packageName: rawPackage,
    catalogBasePrice: calculateShowPackageBasePrice(catalogName, input.durationHours),
    isPackagePending: false,
    initialForaneo,
    zoneStatus: zoneEval.status,
    isCityLocal,
  }
}
