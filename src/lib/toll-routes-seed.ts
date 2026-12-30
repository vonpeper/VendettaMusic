import type { Client } from "@libsql/client"
import { computeRoundTripTollPerVehicle, type TollBoothItem } from "./viaticosConfig"

export interface SeedTollRouteSpec {
  destinationKey: string
  displayName: string
  state: string
  oneWayKm: number
  tollBooths: TollBoothItem[]
  source: "seed_2026"
  notes: string
  aliases: string[]
}

export const INITIAL_TOLL_ROUTES: SeedTollRouteSpec[] = [
  {
    destinationKey: "temoaya",
    displayName: "Temoaya",
    state: "Estado de México",
    oneWayKm: 27,
    tollBooths: [],
    source: "seed_2026",
    notes: "Supera 25 km por carretera desde Metepec (~56 min): sin casetas, cobra solo gasolina.",
    aliases: ["temoaya"],
  },
  {
    destinationKey: "avandaro-valle-de-bravo",
    displayName: "Avándaro / Valle de Bravo",
    state: "Estado de México",
    oneWayKm: 85,
    tollBooths: [
      {
        name: "Caseta La Hortaliza (Toluca–Zitácuaro)",
        oneWayCost: 108,
        roundTripCost: 216,
      },
      {
        name: "Caseta Valle de Bravo / Colorines",
        oneWayCost: 72,
        roundTripCost: 144,
      },
    ],
    source: "seed_2026",
    notes: "Ruta estándar desde Metepec; las casetas son editables desde /admin/configuracion/casetas para ajustarlas al ticket real.",
    aliases: ["avandaro", "valle de bravo", "colorines"],
  },
  {
    destinationKey: "cdmx-santa-fe",
    displayName: "CDMX (Santa Fe)",
    state: "Ciudad de México",
    oneWayKm: 48,
    tollBooths: [
      {
        name: "Caseta La Venta (Autopista México–Toluca)",
        oneWayCost: 111,
        roundTripCost: 222,
      },
    ],
    source: "seed_2026",
    notes: "Acceso directo poniente por Autopista México–Toluca.",
    aliases: ["santa fe", "cuajimalpa", "ciudad de mexico santa fe", "cdmx santa fe"],
  },
  {
    destinationKey: "huixquilucan-interlomas",
    displayName: "Huixquilucan / Interlomas",
    state: "Estado de México",
    oneWayKm: 55,
    tollBooths: [
      {
        name: "Caseta La Venta (Autopista México–Toluca)",
        oneWayCost: 111,
        roundTripCost: 222,
      },
      {
        name: "Caseta Chamapa–La Venta (Interlomas / Bosque Real)",
        oneWayCost: 59,
        roundTripCost: 118,
      },
    ],
    source: "seed_2026",
    notes: "Autopista México–Toluca + desvío Chamapa hacia Interlomas / Bosque Real.",
    aliases: ["huixquilucan", "interlomas", "bosque real"],
  },
  {
    destinationKey: "ixtapan-de-la-sal",
    displayName: "Ixtapan de la Sal",
    state: "Estado de México",
    oneWayKm: 65,
    tollBooths: [
      {
        name: "Caseta Tenango del Valle",
        oneWayCost: 37,
        roundTripCost: 74,
      },
      {
        name: "Caseta Villa Guerrero",
        oneWayCost: 45,
        roundTripCost: 90,
      },
      {
        name: "Caseta La Finca (Ixtapan de la Sal)",
        oneWayCost: 76,
        roundTripCost: 152,
      },
    ],
    source: "seed_2026",
    notes: "Autopista Tenango–Ixtapan de la Sal (3 casetas).",
    aliases: ["ixtapan de la sal", "tonatico", "villa guerrero"],
  },
  {
    destinationKey: "atlacomulco",
    displayName: "Atlacomulco",
    state: "Estado de México",
    oneWayKm: 78,
    tollBooths: [
      {
        name: "Caseta El Dorado (Toluca–Atlacomulco)",
        oneWayCost: 105,
        roundTripCost: 210,
      },
      {
        name: "Caseta Atlacomulco",
        oneWayCost: 75,
        roundTripCost: 150,
      },
    ],
    source: "seed_2026",
    notes: "Autopista Toluca–Atlacomulco.",
    aliases: ["atlacomulco"],
  },
]

export const TOLL_ROUTES_SEED_ID = "toll_routes_seed_2026_v2_metepec"

export async function seedInitialTollRoutesWithClient(client: Client): Promise<number> {
  let upserted = 0
  const nowIso = new Date().toISOString()

  for (const r of INITIAL_TOLL_ROUTES) {
    const tollJson = JSON.stringify(r.tollBooths)
    const roundTripTollPerVehicle = computeRoundTripTollPerVehicle(r.tollBooths)
    const id = `seed_route_${r.destinationKey}`

    await client.execute({
      sql: `
        INSERT INTO "TollRoute" (
          "id", "destinationKey", "displayName", "state", "oneWayKm",
          "tollBoothsJson", "roundTripTollPerVehicle", "source", "notes",
          "verifiedAt", "active", "createdAt", "updatedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT("destinationKey") DO UPDATE SET
          "displayName" = excluded."displayName",
          "state" = excluded."state",
          "oneWayKm" = excluded."oneWayKm",
          "tollBoothsJson" = excluded."tollBoothsJson",
          "roundTripTollPerVehicle" = excluded."roundTripTollPerVehicle",
          "source" = CASE WHEN "TollRoute"."source" = 'manual_ticket' THEN "TollRoute"."source" ELSE excluded."source" END,
          "notes" = excluded."notes",
          "active" = 1,
          "updatedAt" = excluded."updatedAt";
      `,
      args: [
        id,
        r.destinationKey,
        r.displayName,
        r.state,
        r.oneWayKm,
        tollJson,
        roundTripTollPerVehicle,
        r.source,
        r.notes,
        nowIso,
        nowIso,
        nowIso,
      ],
    })
    upserted++
  }

  return upserted
}
