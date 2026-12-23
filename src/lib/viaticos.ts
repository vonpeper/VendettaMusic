import {
  isLocalCity,
  LOCAL_MUNICIPALITIES,
  normalizeGeoText,
  resolveZoneClassification,
} from "./viaticos/zone"

export { isLocalCity, LOCAL_MUNICIPALITIES, resolveZoneClassification }

/**
 * Redondea viáticos hacia arriba en bloques de $100 MXN.
 * Función pura compartida de forma segura entre cliente y servidor.
 */
export function roundTo100(amount: number): number {
  if (!amount || amount <= 0) return 0;
  return Math.ceil(amount / 100) * 100;
}

export const roundTo500 = roundTo100;

// ZONA 2: Media Distancia
const ZONA_2 = [
  "valle de bravo", "avandaro", "malinalco", "ixtapan de la sal", "tonatico",
  "ciudad de mexico", "cdmx", "df", "distrito federal", "naucalpan", "tlalnepantla", 
  "huixquilucan", "interlomas", "santa fe", "cuajimalpa", "alvaro obregon", "coyoacan", "tlalpan",
  "tepotzotlan", "san mateo xoloc", "xoloc", "atizapan", "izcalli", "cuautitlan"
]

// ZONA 3: Larga Distancia (Por Estado/Ciudad)
const ZONA_3 = [
  "cuernavaca", "tepoztlan", "jiutepec", "morelos", // Morelos
  "queretaro", "san juan del rio", "juriquilla",    // Querétaro
  "puebla", "cholula", "atlixco",                   // Puebla
  "pachuca", "hidalgo",                             // Hidalgo
  "tlaxcala"
]

export interface ViaticosResult {
  isOutsideZone: boolean
  amount: number
  label: string
  description: string
}

export interface ViaticosConfig {
  zona2Rate?: number | null
  zona3Rate?: number | null
  zona2Cities?: string | null
  zona3Cities?: string | null
}

/**
 * @deprecated Preferir `calculateViaticos` en `@/lib/viaticos/googleMaps` + `resolveZoneClassification` en `@/lib/viaticos/zone`.
 * Mantenido únicamente como fallback de compatibilidad cuando Google Maps / OSRM no responde.
 */
export function calcularViatcos(city: string, state?: string, config?: ViaticosConfig): ViaticosResult {
  const normCity = normalizeGeoText(city)
  const normState = normalizeGeoText(state)

  const isLocal = isLocalCity(city, state)
  if (isLocal) {
    return {
      isOutsideZone: false,
      amount: 0,
      label: "Zona 1 (Local - Sin viáticos)",
      description: "El evento se encuentra dentro de la zona de cobertura base (Toluca/Metepec)."
    }
  }

  // Parse dynamic zones if configured in DB, with clean normalized entries
  const activeZona2 = config?.zona2Cities && config.zona2Cities.trim() !== "" && config.zona2Cities !== "[]"
    ? config.zona2Cities.split(",").map(c => c.trim()).filter(Boolean)
    : ZONA_2;

  const activeZona3 = config?.zona3Cities && config.zona3Cities.trim() !== "" && config.zona3Cities !== "[]"
    ? config.zona3Cities.split(",").map(c => c.trim()).filter(Boolean)
    : ZONA_3;

  const isZona2 = activeZona2.some(z => normalizeGeoText(z) === normCity || (normState && normalizeGeoText(z) === normState))
  if (isZona2) {
    return {
      isOutsideZone: true,
      amount: roundTo100(config?.zona2Rate || 1500),
      label: "Zona 2 (Media Distancia)",
      description: "Aplica tarifa de viáticos para CDMX, Valle de Bravo, Ixtapan, etc."
    }
  }

  const isZona3 = activeZona3.some(z => normalizeGeoText(z) === normCity || (normState && normalizeGeoText(z) === normState))
  if (isZona3) {
    return {
      isOutsideZone: true,
      amount: roundTo100(config?.zona3Rate || 3500),
      label: "Zona 3 (Larga Distancia)",
      description: "Aplica tarifa foránea para Estados colindantes (Querétaro, Puebla, Morelos, etc)."
    }
  }

  // Zona 4: Resto del país o desconocido
  return {
    isOutsideZone: true,
    amount: 0, // No se cobra automáticamente
    label: "Zona 4 (Cotización Manual)",
    description: "Destino foráneo. Un asesor calculará la logística exacta en la llamada."
  }
}

export const calcularViaticos = calcularViatcos

