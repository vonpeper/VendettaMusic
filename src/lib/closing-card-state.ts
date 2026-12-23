import {
  calculateShowPackageBasePrice,
  detectCanonicalPackageKind,
  type CanonicalPackageKind,
} from "./pricing"
import { resolveZoneClassification, type ZoneClassificationStatus } from "./viaticos/zone"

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
  packageKind: CanonicalPackageKind
  packageName: string
  catalogBasePrice: number
  isPackagePending: boolean
  initialForaneo: boolean
  zoneStatus: ZoneClassificationStatus
  isCityLocal: boolean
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

  // Cero inflación silenciosa a Full Band cuando baseAmount es 0 y el paquete está pendiente o es personalizado
  const detectedKind = isExplicitPendingLabel
    ? "custom"
    : detectCanonicalPackageKind(rawPackage, 0)

  if (detectedKind === "custom" || isExplicitPendingLabel) {
    return {
      packageKind: "custom",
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
