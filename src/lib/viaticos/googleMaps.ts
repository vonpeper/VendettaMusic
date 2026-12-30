// src/lib/viaticos/googleMaps.ts
import { db } from "@/lib/db";
import { roundTo100, roundTo500 } from "@/lib/viaticos";
import {
  computeDrivingDistanceKm,
  haversineKm,
  isLocalCity,
  LOCAL_COVERAGE_RADIUS_KM,
  normalizeGeoText,
  resolveZoneClassification,
  VENDETTA_ORIGIN_LAT,
  VENDETTA_ORIGIN_LNG,
} from "./zone";
import { extractCoordinatesFromUrl } from "./maps-status";
import { toShortGoogleMapsUrl } from "@/lib/locations-shared";
import {
  computeViaticosFormulaBreakdown,
  DEFAULT_VIATICOS_CONFIG,
  normalizeDestinationKey,
  parseTollBoothsJson,
  roundToNearest50,
  type TollBoothItem,
  type TollRouteSource,
  type ViaticosBreakdown,
  type ViaticosGlobalParams,
} from "@/lib/viaticosConfig";
import { INITIAL_TOLL_ROUTES } from "@/lib/toll-routes-seed";

export {
  getMapsStatus,
  getPinRequestWhatsAppUrl,
  isValidGoogleMapsUrl,
  type MapsTrafficStatus,
  type MapsStatusResult,
} from "./maps-status";

export {
  computeDrivingDistanceKm,
  extractCoordinatesFromUrl,
  haversineKm,
  LOCAL_COVERAGE_RADIUS_KM,
  resolveZoneClassification,
  roundTo100,
  roundTo500,
};

const getApiKey = () => process.env.GOOGLE_MAPS_API_KEY;

/**
 * Resultado del cálculo de viáticos (compatible con consumidores legacy + cascada 3 niveles).
 */
export interface ViaticosResult {
  distanceKm: number;
  durationSec: number;
  tollCost: number; // MXN total ida y vuelta para N SUVs
  fuelCost: number; // MXN total ida y vuelta para N SUVs
  viaticosAmount: number; // MXN total redondeado al múltiplo superior de $100
  requiresManualQuote: boolean; // informativo para giras > 250 km
  routeNotResolved?: boolean; // siempre false en cascada 3 niveles cuando hay destino
  isOutsideZone?: boolean;
  source?: TollRouteSource;
  breakdown?: ViaticosBreakdown;
}

export interface CalculateViaticosOptions {
  vehicleCountOverride?: number;
  prismaClient?: typeof db;
  bypassCache?: boolean;
}

/** In‑memory cache for viáticos calculations (TTL: 5 minutes). */
const VIATICOS_CACHE_TTL = 5 * 60 * 1000;
const viaticosCache = new Map<string, { result: ViaticosResult; timestamp: number }>();

export function clearViaticosCache() {
  viaticosCache.clear();
}

interface KnownRoute {
  keywords: string[];
  distanceKm: number;
  durationSec: number;
}

const KNOWN_ROUTES: KnownRoute[] = [
  {
    keywords: [
      "queretaro", "santiago de queretaro", "juriquilla", "san juan del rio", "el marques", "corregidora",
    ],
    distanceKm: 195,
    durationSec: 8400,
  },
  {
    keywords: [
      "ciudad de mexico", "cdmx", "df", "distrito federal", "santa fe", "interlomas", "cuajimalpa",
      "alvaro obregon", "coyoacan", "tlalpan", "miguel hidalgo", "benito juarez", "naucalpan",
      "tlalnepantla", "atizapan", "iztapalapa", "iztacalco", "gustavo a madero", "venustiano carranza",
      "azcapotzalco", "polanco", "condesa", "roma", "roma norte", "roma sur", "san angel", "pedregal",
      "cuauhtemoc", "magdalena contreras", "huixquilucan", "bosque real", "satelite", "santa monica",
      "zona esmeralda", "del valle", "narvarte", "napoles",
    ],
    distanceKm: 65,
    durationSec: 4200,
  },
  {
    keywords: [
      "tepotzotlan", "san mateo xoloc", "xoloc", "cuautitlan", "cuautitlan izcalli",
      "tultitlan", "teoloyucan", "huehuetoca", "coyotepec",
    ],
    distanceKm: 90,
    durationSec: 5400,
  },
  {
    keywords: ["valle de bravo", "avandaro", "colorines", "donato guerra"],
    distanceKm: 85,
    durationSec: 5400,
  },
  {
    keywords: ["malinalco", "tenancingo", "chalma"],
    distanceKm: 70,
    durationSec: 4800,
  },
  {
    keywords: ["ixtapan de la sal", "tonatico", "villa guerrero"],
    distanceKm: 65,
    durationSec: 3600,
  },
  {
    keywords: ["cuernavaca", "tepoztlan", "jiutepec", "morelos", "yautepec"],
    distanceKm: 120,
    durationSec: 7200,
  },
  {
    keywords: ["puebla", "cholula", "atlixco", "san martin texmelucan"],
    distanceKm: 190,
    durationSec: 9000,
  },
  {
    keywords: ["pachuca", "hidalgo", "tulancingo", "mineral del monte"],
    distanceKm: 160,
    durationSec: 7800,
  },
  {
    keywords: ["morelia", "patzcuaro", "uruapan", "michoacan"],
    distanceKm: 245,
    durationSec: 10800,
  },
  {
    keywords: ["san miguel de allende", "celaya", "salvatierra"],
    distanceKm: 255,
    durationSec: 10800,
  },
  {
    keywords: ["guanajuato", "irapuato", "salamanca", "silao", "leon"],
    distanceKm: 375,
    durationSec: 15600,
  },
  {
    keywords: ["acapulco", "chilpancingo"],
    distanceKm: 390,
    durationSec: 16200,
  },
  {
    keywords: ["taxco", "iguala", "buenavista de cuellar"],
    distanceKm: 145,
    durationSec: 7800,
  },
  {
    keywords: ["san luis potosi"],
    distanceKm: 410,
    durationSec: 17400,
  },
  {
    keywords: ["veracruz", "xalapa", "boca del rio", "cordoba", "orizaba"],
    distanceKm: 430,
    durationSec: 18000,
  },
  {
    keywords: ["aguascalientes"],
    distanceKm: 480,
    durationSec: 19800,
  },
  {
    keywords: [
      "guadalajara", "zapopan", "tlaquepaque", "tlajomulco", "tonala",
      "eden benavento", "chapala", "ajijic", "tequila", "jalisco",
    ],
    distanceKm: 495,
    durationSec: 21000,
  },
  {
    keywords: ["oaxaca"],
    distanceKm: 520,
    durationSec: 21600,
  },
  {
    keywords: ["monterrey", "san pedro garza garcia", "nuevo leon"],
    distanceKm: 920,
    durationSec: 36000,
  },
  {
    keywords: ["tlaxcala"],
    distanceKm: 195,
    durationSec: 9000,
  },
  {
    keywords: ["tequisquiapan", "bernal", "ezequiel montes", "amealco"],
    distanceKm: 175,
    durationSec: 7800,
  },
  {
    keywords: ["cuautla", "tequesquitengo", "xochitepec"],
    distanceKm: 140,
    durationSec: 7200,
  },
  {
    keywords: ["ziltepec", "tejupilco", "lago de guadalupe"],
    distanceKm: 105,
    durationSec: 6000,
  },
  {
    keywords: ["cancun", "playa del carmen", "tulum", "quintana roo", "merida", "yucatan"],
    distanceKm: 1550,
    durationSec: 54000,
  },
  {
    keywords: ["puerto vallarta", "punta mita", "riviera nayarit", "tepic"],
    distanceKm: 820,
    durationSec: 32400,
  },
  {
    keywords: ["zihuatanejo", "ixtapa"],
    distanceKm: 470,
    durationSec: 21000,
  },
  {
    keywords: ["zacatecas", "durango", "torreon", "saltillo", "chihuahua", "tijuana", "hermosillo", "culiacan", "mazatlan"],
    distanceKm: 750,
    durationSec: 28800,
  },
];

const ROUTE_ALIAS_BY_KEY = new Map<string, string[]>(
  INITIAL_TOLL_ROUTES.map((r) => [r.destinationKey, r.aliases])
);

const BASE_ORIGIN_LAT = VENDETTA_ORIGIN_LAT;
const BASE_ORIGIN_LNG = VENDETTA_ORIGIN_LNG;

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
    const q =
      parsed.searchParams.get("q") ||
      parsed.searchParams.get("query") ||
      parsed.searchParams.get("destination");
    if (q && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(q.trim())) {
      return q.trim();
    }
  } catch {}
  return null;
}

async function geocodeWithNominatim(query: string): Promise<{ lat: number; lng: number } | null> {
  if (!query || query.trim().length < 2) return null;
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set(
      "q",
      query.includes("México") || query.includes("Mexico") ? query : `${query}, México`
    );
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

async function fetchOsrmRoute(
  coords: { lat: number; lng: number }
): Promise<{ distanceKm: number; durationSec: number } | null> {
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
  const norm = normalizeGeoText(decoded);

  if (isLocalCity(decoded)) {
    return {
      keywords: [""],
      distanceKm: 15,
      durationSec: 1200,
    };
  }

  for (const r of KNOWN_ROUTES) {
    if (r.keywords.some((k) => norm.includes(k))) {
      return r;
    }
  }
  return null;
}

function splitCityState(raw: string): { displayName: string; state: string } {
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      displayName: parts[0],
      state: parts[parts.length - 1],
    };
  }
  return {
    displayName: raw.trim() || "Destino",
    state: "México",
  };
}

interface MatchedTollRouteRecord {
  id: string;
  destinationKey: string;
  displayName: string;
  state: string;
  oneWayKm: number;
  tollBoothsJson: string;
  roundTripTollPerVehicle: number;
  source: string;
}

async function findMatchingTollRoute(
  prisma: typeof db,
  rawQuery: string,
  coords: { lat: number; lng: number } | null
): Promise<MatchedTollRouteRecord | null> {
  if (!rawQuery && !coords) return null;
  const tollRouteModel = (prisma as unknown as { tollRoute?: typeof db.tollRoute }).tollRoute;
  if (!tollRouteModel || typeof tollRouteModel.findMany !== "function") {
    return null;
  }

  try {
    const routes = (await tollRouteModel.findMany({
      where: { active: true },
    })) as MatchedTollRouteRecord[];

    if (!routes || routes.length === 0) return null;

    const queryNorm = normalizeGeoText(rawQuery);
    const querySlug = normalizeDestinationKey(rawQuery);
    const { displayName: cityPart } = splitCityState(rawQuery);
    const citySlug = normalizeDestinationKey(cityPart);
    const cityNorm = normalizeGeoText(cityPart);

    // 1. Coincidencia exacta por destinationKey (completo o municipio)
    for (const r of routes) {
      if (r.destinationKey === querySlug || (citySlug && r.destinationKey === citySlug)) {
        return r;
      }
    }

    // 2. Coincidencia por aliases o displayName (sin invadir coordenadas GPS lejanas)
    const gpsDist = coords ? computeDrivingDistanceKm(coords.lat, coords.lng) : null;
    for (const r of routes) {
      const displayNorm = normalizeGeoText(r.displayName);
      const aliases = ROUTE_ALIAS_BY_KEY.get(r.destinationKey) || [];
      const matchesDisplay =
        (displayNorm && queryNorm.includes(displayNorm)) ||
        (cityNorm && displayNorm && displayNorm === cityNorm);
      const matchesAlias = aliases.some((alias) => queryNorm.includes(alias));

      if (matchesDisplay || matchesAlias) {
        if (gpsDist !== null && Math.abs(gpsDist - r.oneWayKm) > 45) {
          continue;
        }
        return r;
      }
    }
  } catch (err) {
    console.warn("⚠️ Error consultando TollRoute (Nivel 1):", err);
  }
  return null;
}

export async function getViaticosParamsFromDb(
  prisma: typeof db = db,
  vehicleCountOverride?: number
): Promise<{ params: ViaticosGlobalParams; apiKey: string }> {
  const params: ViaticosGlobalParams = { ...DEFAULT_VIATICOS_CONFIG };
  let apiKey = "";

  try {
    const config = (await prisma.globalConfig?.findUnique?.({
      where: { id: "vendetta_config" },
    })) as any;

    if (config) {
      apiKey = config.googleMapsApiKey || "";
      if (config.viaticosLocalRadius !== null && config.viaticosLocalRadius !== undefined) {
        params.localRadiusKm = Number(config.viaticosLocalRadius) || DEFAULT_VIATICOS_CONFIG.localRadiusKm;
      }
      if (config.viaticosVehicleCount !== null && config.viaticosVehicleCount !== undefined) {
        params.vehicleCount = Math.max(1, Math.round(Number(config.viaticosVehicleCount)));
      }
      if (config.viaticosKmPerLiter !== null && config.viaticosKmPerLiter !== undefined) {
        const kmL = Number(config.viaticosKmPerLiter);
        if (kmL > 0) params.kmPerLiter = kmL;
      }
      if (
        config.viaticosFuelPricePerLiter !== null &&
        config.viaticosFuelPricePerLiter !== undefined
      ) {
        const fp = Number(config.viaticosFuelPricePerLiter);
        if (fp > 0) params.fuelPricePerLiter = fp;
      } else if (process.env.FUEL_PRICE_MXN) {
        const envFp = Number(process.env.FUEL_PRICE_MXN);
        if (envFp > 0) params.fuelPricePerLiter = envFp;
      }
      if (
        config.viaticosFallbackTollPerKm !== null &&
        config.viaticosFallbackTollPerKm !== undefined
      ) {
        const ft = Number(config.viaticosFallbackTollPerKm);
        if (ft >= 0) params.fallbackTollPerKm = ft;
      }
    } else if (process.env.FUEL_PRICE_MXN) {
      const envFp = Number(process.env.FUEL_PRICE_MXN);
      if (envFp > 0) params.fuelPricePerLiter = envFp;
    }
  } catch (dbErr) {
    console.warn("⚠️ Error al leer parámetros de viáticos desde BD:", dbErr);
  }

  if (vehicleCountOverride !== undefined && vehicleCountOverride >= 1) {
    params.vehicleCount = Math.round(vehicleCountOverride);
  }

  if (!apiKey) {
    apiKey = getApiKey() || "";
  }

  return { params, apiKey };
}

function buildResultFromBreakdown(
  breakdown: ViaticosBreakdown,
  durationSec: number
): ViaticosResult {
  const isLocal = breakdown.isLocal;
  return {
    distanceKm: breakdown.oneWayKm,
    durationSec,
    tollCost: isLocal ? 0 : breakdown.totalTollCost,
    fuelCost: isLocal ? 0 : breakdown.totalFuelCost,
    viaticosAmount: isLocal ? 0 : breakdown.totalViaticos,
    requiresManualQuote: !isLocal && breakdown.oneWayKm > 250.0,
    routeNotResolved: false,
    isOutsideZone: !isLocal,
    source: breakdown.source,
    breakdown,
  };
}

/**
 * Motor de Cascada de 3 Niveles para Viáticos en todo México:
 * - Local (<= localRadiusKm, default 25 km): $0 MXN.
 * - Nivel 1: BD propia (`TollRoute` con desglose por caseta).
 * - Nivel 2: Google Routes API v2 con `extraComputations: ["TOLLS"]` (y auto-guardado en `TollRoute`).
 * - Nivel 3: Respaldo matemático por km (`roundTripKm * fallbackTollPerKm` al múltiplo de $50 más cercano).
 */
export async function calculateViaticos(
  destination: string,
  vehicleKey: string = "escape_2014",
  options?: CalculateViaticosOptions
): Promise<ViaticosResult> {
  const prisma = options?.prismaClient || db;
  const { params, apiKey } = await getViaticosParamsFromDb(prisma, options?.vehicleCountOverride);

  const cacheKey = [
    destination,
    vehicleKey,
    params.localRadiusKm,
    params.vehicleCount,
    params.kmPerLiter,
    params.fuelPricePerLiter,
    params.fallbackTollPerKm,
  ].join("|");

  if (!options?.bypassCache && !options?.prismaClient) {
    const cached = viaticosCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < VIATICOS_CACHE_TTL) {
      return cached.result;
    }
  }

  const resolvedDestination = await expandGoogleMapsUrl(destination);
  const placeQueryFromUrl = extractPlaceQueryFromUrl(resolvedDestination);
  const cleanTextDestination =
    placeQueryFromUrl ||
    (resolvedDestination.trim().startsWith("http") ? "" : resolvedDestination.trim());
  const effectiveLabel = cleanTextDestination || destination.trim() || "Destino";

  const coords = extractCoordinatesFromUrl(resolvedDestination);

  // 0️⃣ Verificación rápida de Zona Local (coordenadas GPS o municipio del Valle de Toluca <= 25 km)
  if (coords) {
    const drivingDist = computeDrivingDistanceKm(coords.lat, coords.lng);
    if (drivingDist <= params.localRadiusKm) {
      const localBreakdown = computeViaticosFormulaBreakdown({
        oneWayKm: Math.max(5, drivingDist),
        roundTripTollPerVehicle: 0,
        tollBooths: [],
        source: "local",
        displayName: cleanTextDestination || "Zona Local GPS",
        params,
      });
      const res = buildResultFromBreakdown(localBreakdown, Math.round(Math.max(5, drivingDist) * 80));
      if (!options?.prismaClient) viaticosCache.set(cacheKey, { result: res, timestamp: Date.now() });
      return res;
    }
  }

  // 1️⃣ NIVEL 1: Consultar BD propia (`TollRoute`) primero
  const dbRoute = await findMatchingTollRoute(
    prisma,
    cleanTextDestination || (!resolvedDestination.startsWith("http") ? resolvedDestination : ""),
    coords
  );

  if (dbRoute) {
    const booths = parseTollBoothsJson(dbRoute.tollBoothsJson);
    const source: TollRouteSource =
      dbRoute.source === "manual_ticket" ||
      dbRoute.source === "google_routes_api" ||
      dbRoute.source === "km_estimate" ||
      dbRoute.source === "seed_2026"
        ? (dbRoute.source as TollRouteSource)
        : "seed_2026";

    const breakdown = computeViaticosFormulaBreakdown({
      oneWayKm: dbRoute.oneWayKm,
      roundTripTollPerVehicle: dbRoute.roundTripTollPerVehicle,
      tollBooths: booths,
      source,
      destinationKey: dbRoute.destinationKey,
      displayName: dbRoute.displayName,
      params,
    });
    const res = buildResultFromBreakdown(breakdown, Math.round(dbRoute.oneWayKm * 55));
    if (!options?.prismaClient) viaticosCache.set(cacheKey, { result: res, timestamp: Date.now() });
    return res;
  }

  // Coincidencia textual local (cuando no hay URL externa ni TollRoute distinto)
  if (!coords && cleanTextDestination && isLocalCity(cleanTextDestination)) {
    const localBreakdown = computeViaticosFormulaBreakdown({
      oneWayKm: 15,
      roundTripTollPerVehicle: 0,
      tollBooths: [],
      source: "local",
      displayName: cleanTextDestination,
      params,
    });
    const res = buildResultFromBreakdown(localBreakdown, 1200);
    if (!options?.prismaClient) viaticosCache.set(cacheKey, { result: res, timestamp: Date.now() });
    return res;
  }

  // 2️⃣ NIVEL 2: Google Routes API v2 con `extraComputations: ["TOLLS"]` (vehículo gasolina en MXN)
  let oneWayKm = 0;
  let durationSec = 0;
  let roundTripTollPerVehicle = 0;
  let tollBooths: TollBoothItem[] = [];
  let resolvedSource: TollRouteSource = "km_estimate";
  let gotDistance = false;
  let gotGoogleTolls = false;

  if (apiKey && (coords || cleanTextDestination)) {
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
          "X-Goog-FieldMask":
            "routes.duration,routes.distanceMeters,routes.travelAdvisory.tollInfo",
        },
        body: JSON.stringify({
          origin: {
            location: {
              latLng: {
                latitude: VENDETTA_ORIGIN_LAT,
                longitude: VENDETTA_ORIGIN_LNG,
              },
            },
          },
          destination: destinationPayload,
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE",
          extraComputations: ["TOLLS"],
          routeModifiers: {
            vehicleInfo: {
              emissionType: "GASOLINE",
            },
          },
        }),
        signal: AbortSignal.timeout(6000),
      });

      const routesData = (await routesResp.json()) as any;
      if (routesResp.ok && !routesData.error && routesData.routes?.[0]) {
        const route = routesData.routes[0];
        if (typeof route.distanceMeters === "number" && route.distanceMeters > 0) {
          oneWayKm = Math.round((route.distanceMeters / 1000) * 10) / 10;
          durationSec = parseInt(String(route.duration || "0").replace("s", ""), 10) || 0;
          gotDistance = true;

          const priceList = route.travelAdvisory?.tollInfo?.estimatedPrice;
          if (Array.isArray(priceList) && priceList.length > 0) {
            const mxnEntry =
              priceList.find((p: any) => p?.currencyCode === "MXN") || priceList[0];
            const units = Number(mxnEntry?.units || 0);
            const nanos = Number(mxnEntry?.nanos || 0) / 1e9;
            const oneWayToll = Math.round(units + nanos);
            if (oneWayToll > 0) {
              roundTripTollPerVehicle = oneWayToll * 2;
              tollBooths = [
                {
                  name: "Peaje calculado por Google Routes",
                  oneWayCost: oneWayToll,
                  roundTripCost: roundTripTollPerVehicle,
                },
              ];
              resolvedSource = "google_routes_api";
              gotGoogleTolls = true;
            }
          }
        }
      } else {
        console.warn(
          "⚠️ Google Routes API v2 sin resultado:",
          routesData?.error?.message || routesResp.status
        );
      }
    } catch (routesErr) {
      console.warn("⚠️ Error consultando Google Routes API v2:", routesErr);
    }

    // Distance Matrix si Routes API no dio distancia pero existe API key
    if (!gotDistance && cleanTextDestination) {
      try {
        const dmDestination = coords ? `${coords.lat},${coords.lng}` : cleanTextDestination;
        const dmUrl = new URL("https://maps.googleapis.com/maps/api/distancematrix/json");
        dmUrl.searchParams.set("origins", `${VENDETTA_ORIGIN_LAT},${VENDETTA_ORIGIN_LNG}`);
        dmUrl.searchParams.set("destinations", dmDestination);
        dmUrl.searchParams.set("mode", "driving");
        dmUrl.searchParams.set("units", "metric");
        dmUrl.searchParams.set("key", apiKey);

        const dmResp = await fetch(dmUrl.toString(), { signal: AbortSignal.timeout(5000) });
        const dmData = (await dmResp.json()) as any;
        const element = dmData?.rows?.[0]?.elements?.[0];
        if (dmData?.status === "OK" && element?.status === "OK") {
          oneWayKm = Math.round((element.distance.value / 1000) * 10) / 10;
          durationSec = Number(element.duration.value || 0);
          gotDistance = true;
        }
      } catch (dmErr) {
        console.warn("⚠️ Error en Distance Matrix API:", dmErr);
      }
    }
  }

  // Si obtuvo ruta por Google y quedó dentro del radio local (<= localRadiusKm)
  if (gotDistance && oneWayKm <= params.localRadiusKm) {
    const localBreakdown = computeViaticosFormulaBreakdown({
      oneWayKm,
      roundTripTollPerVehicle: 0,
      tollBooths: [],
      source: "local",
      displayName: cleanTextDestination || effectiveLabel,
      params,
    });
    const res = buildResultFromBreakdown(localBreakdown, durationSec);
    if (!options?.prismaClient) viaticosCache.set(cacheKey, { result: res, timestamp: Date.now() });
    return res;
  }

  // Auto-guardar en TollRoute si Google Routes API devolvió distancia + casetas (> localRadiusKm)
  if (gotDistance && gotGoogleTolls && oneWayKm > params.localRadiusKm) {
    const { displayName, state } = splitCityState(cleanTextDestination || effectiveLabel);
    const destinationKey = normalizeDestinationKey(cleanTextDestination || displayName);
    if (destinationKey) {
      const tollRouteModel = (prisma as unknown as { tollRoute?: typeof db.tollRoute }).tollRoute;
      if (tollRouteModel && typeof tollRouteModel.upsert === "function") {
        await tollRouteModel
          .upsert({
            where: { destinationKey },
            update: {
              displayName,
              state,
              oneWayKm,
              tollBoothsJson: JSON.stringify(tollBooths),
              roundTripTollPerVehicle,
              source: "google_routes_api",
              verifiedAt: new Date(),
              active: true,
            },
            create: {
              destinationKey,
              displayName,
              state,
              oneWayKm,
              tollBoothsJson: JSON.stringify(tollBooths),
              roundTripTollPerVehicle,
              source: "google_routes_api",
              notes: "Auto-guardado desde Google Routes API v2",
              verifiedAt: new Date(),
              active: true,
            },
          })
          .catch((err: unknown) => {
            console.warn("⚠️ No se pudo auto-guardar TollRoute desde Google Routes:", err);
          });
      }
    }
  }

  // 3️⃣ NIVEL 3: Respaldo automático por km (sin peaje de Google o falla/sin API key)
  if (!gotDistance) {
    if (coords) {
      const osrm = await fetchOsrmRoute(coords);
      if (osrm) {
        oneWayKm = osrm.distanceKm;
        durationSec = osrm.durationSec;
      } else {
        const drivingDist = computeDrivingDistanceKm(coords.lat, coords.lng);
        oneWayKm =
          drivingDist <= params.localRadiusKm
            ? Math.max(5, drivingDist)
            : Math.max(26, drivingDist);
        durationSec = Math.round(oneWayKm * 45);
      }
      gotDistance = true;
    } else if (cleanTextDestination) {
      // Primero intentar geocodificación + OSRM; si todas las APIs fallan, usar tabulador/estimado offline
      const geocoded = await geocodeWithNominatim(cleanTextDestination);
      if (geocoded) {
        const osrm = await fetchOsrmRoute(geocoded);
        if (osrm) {
          oneWayKm = osrm.distanceKm;
          durationSec = osrm.durationSec;
        } else {
          const straightDist = haversineKm(
            BASE_ORIGIN_LAT,
            BASE_ORIGIN_LNG,
            geocoded.lat,
            geocoded.lng
          );
          oneWayKm = Math.max(26, Math.round(straightDist * 1.25 * 10) / 10);
          durationSec = Math.round(oneWayKm * 45);
        }
        gotDistance = true;
      } else {
        const known = findKnownRoute(cleanTextDestination);
        if (known) {
          oneWayKm = known.distanceKm;
          durationSec = known.durationSec;
          gotDistance = true;
        } else {
          // Respaldo garantizado para CUALQUIER destino de México incluso sin red/APIs: nunca $0 ni "por confirmar"
          oneWayKm = 120;
          durationSec = 5400;
          gotDistance = true;
        }
      }
    } else {
      oneWayKm = 120;
      durationSec = 5400;
      gotDistance = true;
    }
  }

  // Verificar nuevamente radio local tras resolver distancia (OSRM/Nominatim)
  if (oneWayKm <= params.localRadiusKm) {
    const localBreakdown = computeViaticosFormulaBreakdown({
      oneWayKm,
      roundTripTollPerVehicle: 0,
      tollBooths: [],
      source: "local",
      displayName: cleanTextDestination || effectiveLabel,
      params,
    });
    const res = buildResultFromBreakdown(localBreakdown, durationSec);
    if (!options?.prismaClient) viaticosCache.set(cacheKey, { result: res, timestamp: Date.now() });
    return res;
  }

  // Si no hubo peaje real de Google Routes (Nivel 2), aplicar Nivel 3 por km ($fallbackTollPerKm * roundTripKm al múltiplo de $50 más cercano)
  if (!gotGoogleTolls) {
    const roundTripKm = oneWayKm * 2;
    roundTripTollPerVehicle = roundToNearest50(roundTripKm * params.fallbackTollPerKm);
    tollBooths = [];
    resolvedSource = "km_estimate";
  }

  const { displayName } = splitCityState(cleanTextDestination || effectiveLabel);
  const breakdown = computeViaticosFormulaBreakdown({
    oneWayKm,
    roundTripTollPerVehicle,
    tollBooths,
    source: resolvedSource,
    destinationKey: normalizeDestinationKey(cleanTextDestination || displayName),
    displayName,
    params,
  });

  const result = buildResultFromBreakdown(breakdown, durationSec);
  if (!options?.prismaClient) viaticosCache.set(cacheKey, { result, timestamp: Date.now() });
  return result;
}

/**
 * Resuelve la zona geográfica real a partir de un link de Google Maps.
 */
export async function evaluateMapsCoordinatesZone(
  mapsUrl: string,
  localRadiusKm = LOCAL_COVERAGE_RADIUS_KM
): Promise<{
  hasCoordinates: boolean;
  resolvedUrl: string;
  coords: { lat: number; lng: number } | null;
  distanceKm: number | null;
  isOutsideZone: boolean | null;
}> {
  const trimmed = mapsUrl?.trim() || "";
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return {
      hasCoordinates: false,
      resolvedUrl: trimmed,
      coords: null,
      distanceKm: null,
      isOutsideZone: null,
    };
  }

  const resolvedUrl = await expandGoogleMapsUrl(trimmed);
  const coords = extractCoordinatesFromUrl(resolvedUrl);
  if (!coords) {
    return {
      hasCoordinates: false,
      resolvedUrl,
      coords: null,
      distanceKm: null,
      isOutsideZone: null,
    };
  }

  const drivingDist = computeDrivingDistanceKm(coords.lat, coords.lng);
  const zoneEval = resolveZoneClassification({ distanceKm: drivingDist, radiusKm: localRadiusKm });
  return {
    hasCoordinates: true,
    resolvedUrl,
    coords,
    distanceKm: drivingDist,
    isOutsideZone: Boolean(zoneEval.isOutsideZone),
  };
}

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
    } catch {}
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
  if (
    apiKey &&
    cleanAddr &&
    cleanAddr.length > 3 &&
    !cleanAddr.toLowerCase().includes("por confirmar")
  ) {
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
        if (
          data?.status === "OK" &&
          typeof loc?.lat === "number" &&
          typeof loc?.lng === "number"
        ) {
          return `https://maps.google.com/?q=${loc.lat},${loc.lng}`;
        }
      }
    } catch {}
  }

  return immediate;
}
