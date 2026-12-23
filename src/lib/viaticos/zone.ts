/**
 * Fuente única de verdad geográfica para zona local (radio 25 km desde Metepec/Toluca)
 * vs zona foránea (+20% tarifa de show + viáticos), compartida entre cliente y servidor.
 */

export const LOCAL_COVERAGE_RADIUS_KM = 25.0
export const VENDETTA_ORIGIN_LAT = 19.2554
export const VENDETTA_ORIGIN_LNG = -99.6053

/**
 * Municipios del Valle de Toluca dentro del radio base de 25 km sin recargo foráneo.
 */
export const LOCAL_MUNICIPALITIES = [
  "toluca",
  "toluca de lerdo",
  "metepec",
  "zinacantepec",
  "zinaca",
  "ocoyoacac",
  "san mateo atenco",
  "lerma",
  "santiago tianguistenco",
  "tianguistenco",
  "capulhuac",
  "xonacatlan",
  "almoloya de juarez",
  "temoaya",
  "otzolotepec",
  "mexicaltzingo",
  "calimaya",
  "tenango del valle",
  "tenango",
  "san antonio la isla",
  "rayon",
  "chapultepec",
  "almoloya del rio",
  "santa cruz atizapan",
  "texcalyacac",
  "joquicingo",
] as const

export function normalizeGeoText(str?: string | null): string {
  if (!str) return ""
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
}

export function isLocalCity(city?: string | null, state?: string | null): boolean {
  const normCity = normalizeGeoText(city)
  if (!normCity) return false
  const normState = normalizeGeoText(state)
  const isStateOk = !normState || normState.includes("mexico") || normState.includes("edomex")
  if (!isStateOk) return false
  return LOCAL_MUNICIPALITIES.some((z) => {
    const normZ = normalizeGeoText(z)
    return normCity === normZ || normCity.includes(normZ)
  })
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function computeDrivingDistanceKm(lat: number, lng: number): number {
  return Math.round(haversineKm(VENDETTA_ORIGIN_LAT, VENDETTA_ORIGIN_LNG, lat, lng) * 1.25 * 10) / 10
}

export type ZoneClassificationStatus = "local" | "foraneo" | "pending"

export interface ZoneClassificationInput {
  distanceKm?: number | null
  viaticosAmount?: number | null
  requiresManualQuote?: boolean | null
  city?: string | null
  state?: string | null
  explicitIsOutsideZone?: boolean | null
  radiusKm?: number
}

export interface ZoneClassificationResult {
  isOutsideZone: boolean | null
  status: ZoneClassificationStatus
  reason:
    | "gps_or_route_local"
    | "distance_over_radius"
    | "viaticos_or_manual"
    | "municipality_local"
    | "explicit_foraneo"
    | "pending"
}

const GENERIC_CITY_VALUES = new Set(["", "por definir", "no especificada", "pendiente"])

/**
 * Clasificador canónico único de Zona Local (<= 25 km) vs Foránea (> 25 km) vs "Por definir".
 * Prioridad:
 * 1) Distancia calculada/GPS (`distanceKm` vs `radiusKm` = 25 km).
 * 2) Viáticos > $0 o bandera `requiresManualQuote` (nunca marcar Local en silencio si cobra viáticos).
 * 3) Municipio local conocido del Valle de Toluca.
 * 4) Bandera explícita `explicitIsOutsideZone === true`.
 * 5) Si falta distancia y el municipio no es local ni tiene viáticos, queda en estado explícito `pending` ("Por definir").
 */
export function resolveZoneClassification(
  input: ZoneClassificationInput
): ZoneClassificationResult {
  const radius =
    input.radiusKm !== undefined && input.radiusKm !== null && input.radiusKm > 0
      ? input.radiusKm
      : LOCAL_COVERAGE_RADIUS_KM

  const dist =
    input.distanceKm !== undefined && input.distanceKm !== null && !isNaN(Number(input.distanceKm))
      ? Number(input.distanceKm)
      : null

  if (dist !== null && dist > 0) {
    if (dist <= radius) {
      return { isOutsideZone: false, status: "local", reason: "gps_or_route_local" }
    }
    return { isOutsideZone: true, status: "foraneo", reason: "distance_over_radius" }
  }

  const viaticos = Number(input.viaticosAmount || 0)
  if (viaticos > 0 || Boolean(input.requiresManualQuote)) {
    return { isOutsideZone: true, status: "foraneo", reason: "viaticos_or_manual" }
  }

  const normCity = normalizeGeoText(input.city)
  if (normCity && !GENERIC_CITY_VALUES.has(normCity) && isLocalCity(input.city, input.state)) {
    return { isOutsideZone: false, status: "local", reason: "municipality_local" }
  }

  if (input.explicitIsOutsideZone === true) {
    return { isOutsideZone: true, status: "foraneo", reason: "explicit_foraneo" }
  }

  return { isOutsideZone: null, status: "pending", reason: "pending" }
}
