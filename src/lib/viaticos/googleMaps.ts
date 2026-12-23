// src/lib/viaticos/googleMaps.ts
import { VEHICLE_PROFILES } from "@/lib/vehicles";
import { db } from "@/lib/db";
import { roundTo100, roundTo500, isLocalCity } from "@/lib/viaticos";
import { toShortGoogleMapsUrl } from "@/lib/locations-shared";
export {
  getMapsStatus,
  getPinRequestWhatsAppUrl,
  isValidGoogleMapsUrl,
  type MapsTrafficStatus,
  type MapsStatusResult,
} from "./maps-status";

export { roundTo100, roundTo500 };

// Environment variables are read dynamically to allow tests to set them post-import
const getApiKey = () => process.env.GOOGLE_MAPS_API_KEY;
const getDefaultOrigin = () => process.env.DEFAULT_ORIGIN_ADDRESS || "Metepec, Estado de México, México";
const getFuelPrice = () => Number(process.env.FUEL_PRICE_MXN ?? "28.5"); // MXN per litre Gasolina Premium

/**
 * Resultado del cálculo de viáticos.
 */
export interface ViaticosResult {
  distanceKm: number;
  durationSec: number;
  tollCost: number; // MXN, 0 si no hay peaje
  fuelCost: number; // MXN, costo estimado de combustible
  viaticosAmount: number; // MXN, redondeado
  requiresManualQuote: boolean; // true si > 250km o ruta no resuelta
  routeNotResolved?: boolean; // true si ninguna fuente pudo resolver la ruta
}

/** In‑memory cache for viáticos calculations (TTL: 5 minutes). */
const VIATICOS_CACHE_TTL = 5 * 60 * 1000;
const viaticosCache = new Map<string, { result: ViaticosResult; timestamp: number }>();

export function clearViaticosCache() {
  viaticosCache.clear();
  console.log("🧹 Viáticos cache cleared successfully");
}

interface KnownRoute {
  keywords: string[];
  distanceKm: number;
  durationSec: number;
  tollCostSingle: number;
}

const KNOWN_ROUTES: KnownRoute[] = [
  // Querétaro / San Juan del Río / Juriquilla
  {
    keywords: ["queretaro", "santiago de queretaro", "juriquilla", "san juan del rio", "el marques", "corregidora"],
    distanceKm: 195,
    durationSec: 8400, // 2h 20m
    tollCostSingle: 327 // El Dorado ($105) + Atlacomulco-Palmillas ($120) + Palmillas-Qro ($102)
  },
  // CDMX / Zona Metropolitana
  {
    keywords: [
      "ciudad de mexico", "cdmx", "df", "distrito federal", "santa fe", "interlomas", "cuajimalpa",
      "alvaro obregon", "coyoacan", "tlalpan", "miguel hidalgo", "benito juarez", "naucalpan",
      "tlalnepantla", "atizapan", "iztapalapa", "iztacalco", "gustavo a madero", "venustiano carranza",
      "azcapotzalco", "polanco", "condesa", "roma", "roma norte", "roma sur", "san angel", "pedregal",
      "cuauhtemoc", "magdalena contreras", "huixquilucan", "bosque real", "satelite", "santa monica",
      "zona esmeralda", "del valle", "narvarte", "napoles"
    ],
    distanceKm: 65,
    durationSec: 4200, // 1h 10m
    tollCostSingle: 120 // Caseta México-Toluca
  },
  // Zona Norte Edomex: Tepotzotlán / San Mateo Xoloc / Cuautitlán Izcalli
  {
    keywords: ["tepotzotlan", "san mateo xoloc", "xoloc", "cuautitlan", "cuautitlan izcalli", "tultitlan", "teoloyucan", "huehuetoca", "coyotepec"],
    distanceKm: 90,
    durationSec: 5400, // 1h 30m
    tollCostSingle: 178 // La Venta-Chamapa ($109) + Chamapa-Lechería ($69)
  },
  // Valle de Bravo / Avándaro
  {
    keywords: ["valle de bravo", "avandaro", "colorines", "donato guerra"],
    distanceKm: 85,
    durationSec: 5400, // 1h 30m
    tollCostSingle: 180
  },
  // Malinalco / Tenancingo
  {
    keywords: ["malinalco", "tenancingo", "chalma"],
    distanceKm: 70,
    durationSec: 4800,
    tollCostSingle: 82 // Tenango ($37) + Tenancingo ($45)
  },
  // Ixtapan de la Sal / Tonatico
  {
    keywords: ["ixtapan de la sal", "tonatico", "villa guerrero"],
    distanceKm: 65,
    durationSec: 3600,
    tollCostSingle: 158 // Tenango ($37) + Villa Guerrero ($45) + La Finca ($76)
  },
  // Morelos: Cuernavaca / Tepoztlán
  {
    keywords: ["cuernavaca", "tepoztlan", "jiutepec", "morelos", "yautepec"],
    distanceKm: 120,
    durationSec: 7200,
    tollCostSingle: 240
  },
  // Puebla / Cholula / Atlixco
  {
    keywords: ["puebla", "cholula", "atlixco", "san martin texmelucan"],
    distanceKm: 190,
    durationSec: 9000,
    tollCostSingle: 290
  },
  // Hidalgo: Pachuca / Tulancingo
  {
    keywords: ["pachuca", "hidalgo", "tulancingo", "mineral del monte"],
    distanceKm: 160,
    durationSec: 7800,
    tollCostSingle: 210
  },
  // Michoacán: Morelia / Pátzcuaro / Uruapan
  {
    keywords: ["morelia", "patzcuaro", "uruapan", "michoacan"],
    distanceKm: 245,
    durationSec: 10800, // 3h
    tollCostSingle: 480
  },
  // Bajío Cercano: San Miguel de Allende / Celaya
  {
    keywords: ["san miguel de allende", "celaya", "salvatierra"],
    distanceKm: 255,
    durationSec: 10800, // 3h
    tollCostSingle: 460
  },
  // Guanajuato / León / Irapuato
  {
    keywords: ["guanajuato", "irapuato", "salamanca", "silao", "leon"],
    distanceKm: 375,
    durationSec: 15600, // 4h 20m
    tollCostSingle: 690
  },
  // Guerrero Sur: Acapulco / Chilpancingo (antes de fallback genérico)
  {
    keywords: ["acapulco", "chilpancingo"],
    distanceKm: 390,
    durationSec: 16200, // 4h 30m
    tollCostSingle: 890
  },
  // Guerrero Norte: Taxco / Iguala
  {
    keywords: ["taxco", "iguala", "buenavista de cuellar"],
    distanceKm: 145,
    durationSec: 7800, // 2h 10m
    tollCostSingle: 260
  },
  // San Luis Potosí
  {
    keywords: ["san luis potosi"],
    distanceKm: 410,
    durationSec: 17400, // 4h 50m
    tollCostSingle: 720
  },
  // Veracruz / Xalapa
  {
    keywords: ["veracruz", "xalapa", "boca del rio", "cordoba", "orizaba"],
    distanceKm: 430,
    durationSec: 18000, // 5h
    tollCostSingle: 750
  },
  // Aguascalientes
  {
    keywords: ["aguascalientes"],
    distanceKm: 480,
    durationSec: 19800, // 5h 30m
    tollCostSingle: 890
  },
  // Jalisco: Guadalajara / Zapopan / Zona Metropolitana (~6 horas de viaje desde Toluca)
  {
    keywords: [
      "guadalajara", "zapopan", "tlaquepaque", "tlajomulco", "tonala",
      "eden benavento", "chapala", "ajijic", "tequila", "jalisco"
    ],
    distanceKm: 495,
    durationSec: 21000, // 5h 50m
    tollCostSingle: 1130 // El Dorado + Atlacomulco + Contepec + Zinapécuaro + Panindícuaro + Ecuandureo + Ocotlán
  },
  // Oaxaca
  {
    keywords: ["oaxaca"],
    distanceKm: 520,
    durationSec: 21600, // 6h
    tollCostSingle: 780
  },
  // Nuevo León: Monterrey
  {
    keywords: ["monterrey", "san pedro garza garcia", "nuevo leon"],
    distanceKm: 920,
    durationSec: 36000, // 10h
    tollCostSingle: 1650
  }
];

const LOCAL_KEYWORDS = [
  "metepec", "toluca", "zinacantepec", "san mateo atenco", "lerma", 
  "ocoyoacac", "calimaya", "mexicaltzingo", "san antonio la isla", "rayon",
  "tianguistenco", "chapultepec", "almoloya de juarez", "temoaya", "otzolotepec"
];

const BASE_ORIGIN_LAT = 19.2554;
const BASE_ORIGIN_LNG = -99.6053;

const SHORTENER_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "g.co"]);
const ALLOWED_REDIRECT_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "g.co",
  "www.google.com",
  "maps.google.com",
  "google.com",
  "www.google.com.mx",
  "maps.google.com.mx",
]);

/**
 * Resuelve de forma segura enlaces acortados de Google Maps (maps.app.goo.gl, goo.gl/maps)
 * siguiendo redirecciones únicamente hacia dominios oficiales de Google.
 */
export async function expandGoogleMapsUrl(rawInput: string): Promise<string> {
  if (!rawInput || typeof rawInput !== "string") return rawInput;
  const trimmed = rawInput.trim();
  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  if (!urlMatch) return rawInput;

  let currentUrl = urlMatch[0];
  try {
    const parsed = new URL(currentUrl);
    if (!SHORTENER_HOSTS.has(parsed.hostname.toLowerCase())) {
      return currentUrl;
    }

    for (let hop = 0; hop < 5; hop++) {
      const resp = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(4000),
      });
      await resp.body?.cancel?.().catch(() => {});

      const location = resp.headers?.get?.("location");
      if (!location || resp.status < 300 || resp.status >= 400) {
        break;
      }

      const nextParsed = new URL(location, currentUrl);
      if (!ALLOWED_REDIRECT_HOSTS.has(nextParsed.hostname.toLowerCase())) {
        break;
      }
      currentUrl = nextParsed.toString();
      if (extractCoordinatesFromUrl(currentUrl)) {
        break;
      }
    }
  } catch (err) {
    console.warn("⚠️ No se pudo expandir URL corta de Google Maps:", err);
  }
  return currentUrl;
}

export function extractCoordinatesFromUrl(url: string): { lat: number; lng: number } | null {
  if (!url || typeof url !== "string") return null;

  const isValid = (lat: number, lng: number) =>
    !isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

  // Pattern 1: !3dlat!4dlng (coordenada exacta del pin de Google Maps)
  const dataMatch = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (dataMatch) {
    const lat = parseFloat(dataMatch[1]);
    const lng = parseFloat(dataMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  // Pattern 2: /@lat,lng
  const atMatch = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) {
    const lat = parseFloat(atMatch[1]);
    const lng = parseFloat(atMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  // Pattern 3: q=lat,lng or ll=lat,lng or destination=lat,lng
  const qMatch = url.match(/[?&](?:q|ll|destination|query|center)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (qMatch) {
    const lat = parseFloat(qMatch[1]);
    const lng = parseFloat(qMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  // Pattern 4: /maps/search/lat,lng, /maps/dir//lat,lng or /maps/place/lat,lng
  const pathMatch = url.match(/\/maps\/(?:search|dir|place)\/+(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (pathMatch) {
    const lat = parseFloat(pathMatch[1]);
    const lng = parseFloat(pathMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  return null;
}

export function extractPlaceQueryFromUrl(url: string): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith("http")) return null;

  try {
    const placeMatch = trimmed.match(/\/maps\/place\/([^/@?]+)/i);
    if (placeMatch?.[1]) {
      return decodeURIComponent(placeMatch[1].replace(/\+/g, " ")).trim();
    }
    const parsed = new URL(trimmed);
    const q = parsed.searchParams.get("q") || parsed.searchParams.get("query") || parsed.searchParams.get("destination");
    if (q && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(q.trim())) {
      return q.trim();
    }
  } catch {}
  return null;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radio medio de la Tierra en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Estima casetas por corredor metropolitano conocido o por tarifa promedio autopista MX (~$2 MXN/km)
 * cuando Google Maps Routes API v2 no está disponible.
 */
function findKnownTollByCoordinates(coords: { lat: number; lng: number } | null): number | null {
  if (!coords) return null;
  const { lat, lng } = coords;
  // Zona Metropolitana de Guadalajara / Zapopan / Ajijic
  if (lat >= 20.2 && lat <= 20.9 && lng >= -103.7 && lng <= -103.0) return 1130;
  // Querétaro / San Juan del Río
  if (lat >= 20.3 && lat <= 20.8 && lng >= -100.6 && lng <= -99.9) return 327;
  // Puebla / Cholula / Atlixco
  if (lat >= 18.8 && lat <= 19.2 && lng >= -98.5 && lng <= -98.0) return 290;
  // Cuernavaca / Tepoztlán
  if (lat >= 18.7 && lat <= 19.05 && lng >= -99.4 && lng <= -98.9) return 240;
  // León / Guanajuato / Silao
  if (lat >= 20.9 && lat <= 21.25 && lng >= -101.8 && lng <= -101.1) return 690;
  // Morelia
  if (lat >= 19.6 && lat <= 19.8 && lng >= -101.35 && lng <= -101.0) return 480;
  // CDMX / Área Metropolitana
  if (lat >= 19.2 && lat <= 19.6 && lng >= -99.38 && lng <= -98.95) return 120;
  return null;
}

function estimateMexicanTollCost(distanceKm: number): number {
  if (distanceKm <= 55) return 0;
  return Math.round(distanceKm * 2.0);
}

async function geocodeWithNominatim(query: string): Promise<{ lat: number; lng: number } | null> {
  if (!query || query.trim().length < 2) return null;
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query.includes("México") || query.includes("Mexico") ? query : `${query}, México`);
    url.searchParams.set("countrycodes", "mx");
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", "1");

    const resp = await fetch(url.toString(), {
      headers: { "User-Agent": "VendettaMusic/1.0 (https://vendetta.mx)" },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as any[];
    if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
      const lat = parseFloat(data[0].lat);
      const lng = parseFloat(data[0].lon);
      if (!isNaN(lat) && !isNaN(lng)) return { lat, lng };
    }
  } catch (err) {
    console.warn("⚠️ Error en geocodificación Nominatim:", err);
  }
  return null;
}

async function fetchOsrmRoute(coords: { lat: number; lng: number }): Promise<{ distanceKm: number; durationSec: number } | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${BASE_ORIGIN_LNG},${BASE_ORIGIN_LAT};${coords.lng},${coords.lat}?overview=false`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as any;
    const route = data?.routes?.[0];
    if (data?.code === "Ok" && route && typeof route.distance === "number") {
      return {
        distanceKm: Math.round((route.distance / 1000) * 10) / 10,
        durationSec: Math.round(route.duration || 0),
      };
    }
  } catch (err) {
    console.warn("⚠️ Error consultando OSRM:", err);
  }
  return null;
}

function findKnownRoute(destination: string): KnownRoute | null {
  if (!destination) return null;
  let decoded = destination;
  try {
    decoded = decodeURIComponent(destination);
  } catch {}
  const norm = decoded.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  
  // Si es zona local del Valle de Toluca, retornar distancia dentro del radio gratuito
  if (LOCAL_KEYWORDS.some(k => norm.includes(k))) {
    return {
      keywords: [""],
      distanceKm: 12,
      durationSec: 1200,
      tollCostSingle: 0
    };
  }

  for (const r of KNOWN_ROUTES) {
    if (r.keywords.some(k => norm.includes(k))) {
      return r;
    }
  }
  return null;
}

export async function calculateViaticos(
  destination: string,
  vehicleKey: string
): Promise<ViaticosResult> {
  let apiKey = "";
  let viaticosLocalRadius = 25.0; // Radio local sin viáticos (25 km Metepec/Toluca por defecto)
  let viaticosVehicleCount = 2;   // Flota Vendetta: 2 vehículos (equipo/staff + músicos)
  try {
    const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } });
    apiKey = config?.googleMapsApiKey || "";
    if (config && config.viaticosLocalRadius !== null && config.viaticosLocalRadius !== undefined) {
      viaticosLocalRadius = config.viaticosLocalRadius;
    }
    if (config && config.viaticosVehicleCount !== null && config.viaticosVehicleCount !== undefined) {
      viaticosVehicleCount = config.viaticosVehicleCount;
    }
  } catch (dbErr) {
    console.warn("⚠️ Error al leer configuraciones de la base de datos:", dbErr);
  }

  // 1️⃣ Consultar caché usando la clave extendida que incluye el radio y el número de vehículos configurados
  const cacheKey = `${destination}|${vehicleKey}|${viaticosLocalRadius}|${viaticosVehicleCount}`;
  const cached = viaticosCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < VIATICOS_CACHE_TTL) {
    console.log("⚡️ Viáticos cache hit for", cacheKey);
    return cached.result;
  }

  if (!apiKey) {
    apiKey = getApiKey() || "";
  }

  // 1.5️⃣ Expandir enlaces acortados de Google Maps (ej. https://maps.app.goo.gl/...)
  const resolvedDestination = await expandGoogleMapsUrl(destination);
  const placeQueryFromUrl = extractPlaceQueryFromUrl(resolvedDestination);
  const cleanTextDestination = placeQueryFromUrl || (resolvedDestination.trim().startsWith("http") ? "" : resolvedDestination.trim());

  const defaultOrigin = getDefaultOrigin();
  let distanceKm = 0;
  let durationSec = 0;
  let tollCostSingle = 0;
  let routeResolved = false;

  // Detección preliminar de coordenadas GPS en URLs de Google Maps (ya expandida)
  let coords = extractCoordinatesFromUrl(resolvedDestination);
  if (coords) {
    const straightDist = haversineKm(BASE_ORIGIN_LAT, BASE_ORIGIN_LNG, coords.lat, coords.lng);
    const drivingDist = Math.round(straightDist * 1.25 * 10) / 10;
    
    if (drivingDist <= viaticosLocalRadius) {
      distanceKm = Math.max(5, drivingDist);
      durationSec = Math.round(distanceKm * 80);
      tollCostSingle = 0;
      routeResolved = true;
      console.log(`📍 Coordenadas reconocidas en zona local (${coords.lat}, ${coords.lng}) a ${drivingDist} km <= ${viaticosLocalRadius} km. Viáticos asignados a 0.`);
    }
  }

  // 2️⃣ Intentar usar Google Maps Routes API (v2) para calcular peajes reales en México si hay API key
  if (apiKey && !routeResolved && (coords || cleanTextDestination)) {
    try {
      const routesUrl = "https://routes.googleapis.com/directions/v2:computeRoutes";
      const destinationPayload = coords
        ? { location: { latLng: { latitude: coords.lat, longitude: coords.lng } } }
        : { address: cleanTextDestination };

      const routesResp = await fetch(routesUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.travelAdvisory.tollInfo"
        },
        body: JSON.stringify({
          origin: { address: defaultOrigin },
          destination: destinationPayload,
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE",
          extraComputations: ["TOLLS"]
        })
      });

      const routesData = (await routesResp.json()) as any;
      if (routesResp.ok && !routesData.error && routesData.routes?.[0]) {
        const route = routesData.routes[0];
        distanceKm = route.distanceMeters / 1000;
        durationSec = parseInt(route.duration?.replace("s", "") || "0");
        const tollPriceObj = route.travelAdvisory?.tollInfo?.estimatedPrice?.[0];
        tollCostSingle = tollPriceObj ? Number(tollPriceObj.units || "0") : 0;
        routeResolved = true;
        console.log(`🛣️ Routes API v2 éxito. Distancia: ${distanceKm}km, Peaje un trayecto: ${tollCostSingle} MXN`);
      } else {
        console.warn("⚠️ Routes API v2 falló o requiere billing, intentando fallback:", routesData.error?.message || "No route found");
      }
    } catch (routesErr) {
      console.warn("⚠️ Error en Routes API v2:", routesErr);
    }

    // 3️⃣ Fallback a Distance Matrix API clásica si Routes API v2 no funcionó
    if (!routeResolved) {
      try {
        const dmDestination = coords ? `${coords.lat},${coords.lng}` : cleanTextDestination;
        const dmUrl = new URL("https://maps.googleapis.com/maps/api/distancematrix/json");
        dmUrl.searchParams.set("origins", defaultOrigin);
        dmUrl.searchParams.set("destinations", dmDestination);
        dmUrl.searchParams.set("mode", "driving");
        dmUrl.searchParams.set("units", "metric");
        dmUrl.searchParams.set("key", apiKey);

        const dmResp = await fetch(dmUrl.toString());
        const dmData = (await dmResp.json()) as any;
        if (dmData.status === "OK") {
          const element = dmData.rows?.[0]?.elements?.[0];
          if (element && element.status === "OK") {
            distanceKm = element.distance.value / 1000;
            durationSec = element.duration.value;
            const knownToll = (cleanTextDestination ? findKnownRoute(cleanTextDestination)?.tollCostSingle : null)
              ?? findKnownTollByCoordinates(coords);
            tollCostSingle = knownToll ?? estimateMexicanTollCost(distanceKm);
            routeResolved = true;
          }
        }
      } catch (dmErr) {
        console.warn("⚠️ Error en Distance Matrix API:", dmErr);
      }
    }
  }

  // 4️⃣ Fallback inteligente: COORDENADAS GPS MANDAN sobre texto libre -> zona local -> tabulador maestro -> Nominatim+OSRM
  if (!routeResolved) {
    if (coords) {
      // Si tenemos coordenadas GPS (ej. de link de Google Maps expandido), consultar ruta vial real en OSRM
      // Ignorando cualquier municipio/estado textual contradictorio escrito por el cliente.
      const osrm = await fetchOsrmRoute(coords);
      if (osrm) {
        distanceKm = osrm.distanceKm;
        durationSec = osrm.durationSec;
        tollCostSingle = findKnownTollByCoordinates(coords) ?? estimateMexicanTollCost(distanceKm);
        routeResolved = true;
        console.log(`🛣️ OSRM ruta real para coordenadas (${coords.lat}, ${coords.lng}): ${distanceKm} km, ${Math.round(durationSec / 60)} min, caseta est: $${tollCostSingle}`);
      } else {
        // Fallback geométrico offline por coordenadas reales
        const straightDist = haversineKm(BASE_ORIGIN_LAT, BASE_ORIGIN_LNG, coords.lat, coords.lng);
        const drivingDist = Math.round(straightDist * 1.25 * 10) / 10;
        distanceKm = drivingDist <= viaticosLocalRadius ? Math.max(5, drivingDist) : Math.max(26, drivingDist);
        durationSec = Math.round(distanceKm * 45);
        tollCostSingle = distanceKm <= viaticosLocalRadius
          ? 0
          : (findKnownTollByCoordinates(coords) ?? estimateMexicanTollCost(distanceKm));
        routeResolved = true;
        console.log(`📍 Distancia estimada por coordenadas geográficas (${coords.lat}, ${coords.lng}): ${distanceKm} km, caseta est: $${tollCostSingle}`);
      }
    } else if (cleanTextDestination && isLocalCity(cleanTextDestination)) {
      distanceKm = 15;
      durationSec = 1200;
      tollCostSingle = 0;
      routeResolved = true;
      console.log(`📍 Destino reconocido en zona local (Toluca/Metepec): ${cleanTextDestination}`);
    } else {
      // Destino textual sin coordenadas: revisar primero tabulador maestro calibrado
      const known = findKnownRoute(cleanTextDestination || resolvedDestination);
      if (known) {
        distanceKm = known.distanceKm;
        durationSec = known.durationSec;
        tollCostSingle = known.tollCostSingle;
        routeResolved = true;
        console.log(`📍 Ruta resuelta por tabulador maestro calibrado: ${cleanTextDestination || resolvedDestination} (${distanceKm} km, caseta: $${tollCostSingle})`);
      } else if (cleanTextDestination) {
        // Geocodificar texto libre con Nominatim y enrutar con OSRM
        const geocoded = await geocodeWithNominatim(cleanTextDestination);
        if (geocoded) {
          coords = geocoded;
          const osrm = await fetchOsrmRoute(geocoded);
          if (osrm) {
            distanceKm = osrm.distanceKm;
            durationSec = osrm.durationSec;
          } else {
            const straightDist = haversineKm(BASE_ORIGIN_LAT, BASE_ORIGIN_LNG, geocoded.lat, geocoded.lng);
            distanceKm = Math.max(20, Math.round(straightDist * 1.25 * 10) / 10);
            durationSec = Math.round(distanceKm * 45);
          }
          tollCostSingle = findKnownTollByCoordinates(geocoded) ?? estimateMexicanTollCost(distanceKm);
          routeResolved = true;
          console.log(`🛣️ Ruta resuelta vía Nominatim/OSRM para "${cleanTextDestination}": ${distanceKm} km, caseta est: $${tollCostSingle}`);
        }
      }
    }
  }

  // Si ninguna fuente pudo resolver la ruta, NO inventar 60 km ($1,400). Marcar para cotización manual.
  if (!routeResolved) {
    console.warn(`⚠️ No se pudo resolver la ruta para el destino: ${destination}. Marcando requiere cotización manual.`);
    return {
      distanceKm: 0,
      durationSec: 0,
      tollCost: 0,
      fuelCost: 0,
      viaticosAmount: 0,
      requiresManualQuote: true,
      routeNotResolved: true,
    };
  }

  // 5️⃣ Cálculo de combustible (viaje redondo ida y vuelta, para N camionetas)
  // Rendimiento calibrado para SUVs Vendetta: 7.1 km por litro con Gasolina Premium
  const defaultLitersPer100km = 100 / 7.1; // ~14.0845 L / 100km
  const vehicleProfile = VEHICLE_PROFILES[vehicleKey] || { litersPer100km: defaultLitersPer100km, kmPerLiter: 7.1 };
  const litersPer100kmSingle = vehicleProfile.litersPer100km || defaultLitersPer100km;
  const litersPer100kmCombined = litersPer100kmSingle * viaticosVehicleCount;
  const distanceKmRedondo = distanceKm * 2;
  const litersNeeded = (distanceKmRedondo * litersPer100kmCombined) / 100;
  let fuelCostTotal = Math.round(litersNeeded * getFuelPrice());

  // 6️⃣ Cálculo de casetas (redondo ida y vuelta, para N camionetas)
  let tollCostTotal = tollCostSingle * 2 * viaticosVehicleCount;

  // Viáticos totales redondeados en bloques de $100 MXN (ej: 1467 -> 1500, 1965 -> 2000, 2007 -> 2100, 3180 -> 3200)
  let viaticosAmount = roundTo100(fuelCostTotal + tollCostTotal);

  // Regla de radio de cobertura local gratuito (ej. Toluca/Metepec <= 50km)
  if (distanceKm <= viaticosLocalRadius) {
    console.log(`📍 Distancia (${distanceKm.toFixed(1)} km) es menor o igual al radio de cobertura local gratuito (${viaticosLocalRadius} km). Viáticos asignados a 0.`);
    tollCostTotal = 0;
    fuelCostTotal = 0;
    viaticosAmount = 0;
  }

  // Regla de logística extendida (> 250km)
  const requiresManualQuote = distanceKm > 250.0;

  const result: ViaticosResult = {
    distanceKm,
    durationSec,
    tollCost: tollCostTotal,
    fuelCost: fuelCostTotal,
    viaticosAmount,
    requiresManualQuote,
  };

  viaticosCache.set(cacheKey, { result, timestamp: Date.now() });
  return result;
}

/**
 * Resuelve la zona geográfica real a partir de un link de Google Maps (coordenadas GPS mandan
 * sobre cualquier municipio/estado contradictorio escrito por el cliente).
 */
export async function evaluateMapsCoordinatesZone(
  mapsUrl: string,
  localRadiusKm = 25.0
): Promise<{
  hasCoordinates: boolean;
  resolvedUrl: string;
  coords: { lat: number; lng: number } | null;
  distanceKm: number | null;
  isOutsideZone: boolean | null;
}> {
  const trimmed = mapsUrl?.trim() || "";
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return { hasCoordinates: false, resolvedUrl: trimmed, coords: null, distanceKm: null, isOutsideZone: null };
  }

  const resolvedUrl = await expandGoogleMapsUrl(trimmed);
  const coords = extractCoordinatesFromUrl(resolvedUrl);
  if (!coords) {
    return { hasCoordinates: false, resolvedUrl, coords: null, distanceKm: null, isOutsideZone: null };
  }

  const straightDist = haversineKm(BASE_ORIGIN_LAT, BASE_ORIGIN_LNG, coords.lat, coords.lng);
  const drivingDist = Math.round(straightDist * 1.25 * 10) / 10;
  return {
    hasCoordinates: true,
    resolvedUrl,
    coords,
    distanceKm: drivingDist,
    isOutsideZone: drivingDist > localRadiusKm,
  };
}

/**
 * Resuelve y compacta de forma asíncrona cualquier ubicación a un enlace corto
 * oficial de Google Maps (`maps.app.goo.gl/...` o `https://maps.google.com/?q=lat,lng`)
 * utilizando Geocoding API cuando no existen coordenadas inline.
 */
export async function resolveCompactGoogleMapsPin(
  mapsLink?: string | null,
  fallbackAddress?: string | null
): Promise<string> {
  const immediate = toShortGoogleMapsUrl(mapsLink, fallbackAddress);
  if (immediate) {
    try {
      const parsed = new URL(immediate);
      if (parsed.hostname.toLowerCase() === "maps.app.goo.gl") {
        return immediate;
      }
    } catch {
      // ignore
    }
    if (extractCoordinatesFromUrl(immediate)) {
      return immediate;
    }
  }

  const rawTrimmed = (mapsLink || "").trim();
  if (rawTrimmed && /^https?:\/\//i.test(rawTrimmed)) {
    const expanded = await expandGoogleMapsUrl(rawTrimmed);
    const fromExpanded = toShortGoogleMapsUrl(expanded, fallbackAddress);
    if (extractCoordinatesFromUrl(fromExpanded)) {
      return fromExpanded;
    }
  }

  const apiKey = getApiKey();
  const cleanAddr = (fallbackAddress || "").trim();
  if (apiKey && cleanAddr && cleanAddr.length > 3 && !cleanAddr.toLowerCase().includes("por confirmar")) {
    try {
      const geoUrl = new URL("https://maps.googleapis.com/maps/api/geocode/json");
      geoUrl.searchParams.set("address", cleanAddr);
      geoUrl.searchParams.set("region", "mx");
      geoUrl.searchParams.set("key", apiKey);
      const res = await fetch(geoUrl.toString(), { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = (await res.json()) as {
          status?: string;
          results?: Array<{ geometry?: { location?: { lat?: number; lng?: number } } }>;
        };
        const loc = data?.results?.[0]?.geometry?.location;
        if (data?.status === "OK" && typeof loc?.lat === "number" && typeof loc?.lng === "number") {
          return `https://maps.google.com/?q=${loc.lat},${loc.lng}`;
        }
      }
    } catch {
      // Fallback silencioso a URL textual de Google
    }
  }

  return immediate;
}
