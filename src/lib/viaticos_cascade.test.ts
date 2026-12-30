import { describe, test, before, after, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { createClient } from "@libsql/client"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import { calculateViaticos, clearViaticosCache } from "@/lib/viaticos/googleMaps"
import { seedInitialTollRoutesWithClient } from "@/lib/toll-routes-seed"
import { computeViaticosFormulaBreakdown } from "@/lib/viaticosConfig"
import { sanitizeBookingForPublicView } from "@/lib/public-quote-sanitizer"

const CASCADE_TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-viaticos-cascade.db")
const CASCADE_TEST_DB_URL = `file:${CASCADE_TEST_DB_PATH}`

describe("Motor de Viáticos en Cascada de 3 Niveles (TollRoute -> Google Routes API -> Respaldo $/km)", () => {
  let prisma: PrismaClient
  const originalFetch = global.fetch

  before(async () => {
    if (fs.existsSync(CASCADE_TEST_DB_PATH)) fs.unlinkSync(CASCADE_TEST_DB_PATH)
    const migrateEnv: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: CASCADE_TEST_DB_URL }
    delete migrateEnv.NODE_TEST_CONTEXT
    delete migrateEnv.NODE_CHANNEL_FD
    delete migrateEnv.NODE_OPTIONS
    execSync("npx prisma migrate deploy", { stdio: "pipe", env: migrateEnv })

    const libsqlClient = createClient({ url: CASCADE_TEST_DB_URL })
    try {
      await seedInitialTollRoutesWithClient(libsqlClient)
    } finally {
      libsqlClient.close()
    }

    const adapter = new PrismaLibSql({ url: CASCADE_TEST_DB_URL })
    prisma = new PrismaClient({ adapter })

    await prisma.globalConfig.upsert({
      where: { id: "vendetta_config" },
      update: {
        googleMapsApiKey: "test_routes_key",
        viaticosLocalRadius: 25.0,
        viaticosVehicleCount: 2,
        viaticosKmPerLiter: 7.0,
        viaticosFuelPricePerLiter: 29.0,
        viaticosFallbackTollPerKm: 2.8,
      },
      create: {
        id: "vendetta_config",
        googleMapsApiKey: "test_routes_key",
        viaticosLocalRadius: 25.0,
        viaticosVehicleCount: 2,
        viaticosKmPerLiter: 7.0,
        viaticosFuelPricePerLiter: 29.0,
        viaticosFallbackTollPerKm: 2.8,
      },
    })
  })

  after(async () => {
    global.fetch = originalFetch
    if (prisma) await prisma.$disconnect()
    if (fs.existsSync(CASCADE_TEST_DB_PATH)) fs.unlinkSync(CASCADE_TEST_DB_PATH)
  })

  beforeEach(() => {
    clearViaticosCache()
    global.fetch = originalFetch
  })

  test("Nivel 1 (BD TollRoute): Avándaro con 2 SUVs, 7.0 km/L, $29/L y desglose por caseta", async () => {
    let fetchCalled = false
    global.fetch = (async () => {
      fetchCalled = true
      throw new Error("No debe llamar a Google cuando existe TollRoute en BD")
    }) as any

    const res = await calculateViaticos("Avándaro, Estado de México", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })

    // 85 km ida -> 170 km i/v -> (170 / 7.0 * 29) * 2 = 1408.57 -> 1409 MXN gasolina
    // Casetas: (108 + 72) * 2 = 360 i/v por SUV -> * 2 SUVs = 720 MXN
    // Total raw: 1408.57 + 720 = 2128.57 -> Math.ceil(2128.57 / 100) * 100 = 2200 MXN
    assert.equal(fetchCalled, false)
    assert.equal(res.distanceKm, 85)
    assert.equal(res.fuelCost, 1409)
    assert.equal(res.tollCost, 720)
    assert.equal(res.viaticosAmount, 2200)
    assert.equal(res.isOutsideZone, true)
    assert.equal(res.routeNotResolved, false)
    assert.equal(res.source, "seed_2026")
    assert.ok(res.breakdown)
    assert.equal(res.breakdown.tollBooths.length, 2)
    assert.equal(res.breakdown.tollBooths[0].name, "Caseta La Hortaliza (Toluca–Zitácuaro)")
    assert.equal(res.breakdown.tollBooths[1].name, "Caseta Valle de Bravo / Colorines")
  })

  test("Nivel 2 (Google Routes API + auto-guardado): destino nuevo en otro estado se calcula y persiste en TollRoute", async () => {
    let routesApiHits = 0
    global.fetch = (async (url: string, opts?: any) => {
      if (String(url).includes("routes.googleapis.com/directions/v2:computeRoutes")) {
        routesApiHits++
        const body = JSON.parse(opts.body)
        assert.equal(body.origin?.location?.latLng?.latitude, 19.2554)
        assert.equal(body.origin?.location?.latLng?.longitude, -99.6053)
        assert.deepEqual(body.extraComputations, ["TOLLS"])
        assert.equal(body.routeModifiers?.vehicleInfo?.emissionType, "GASOLINE")
        return {
          ok: true,
          json: async () => ({
            routes: [
              {
                distanceMeters: 195000,
                duration: "8400s",
                travelAdvisory: {
                  tollInfo: {
                    estimatedPrice: [{ currencyCode: "MXN", units: "327" }],
                  },
                },
              },
            ],
          }),
        } as any
      }
      throw new Error("Unexpected URL: " + url)
    }) as any

    const res = await calculateViaticos("Querétaro, Querétaro", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })

    // 195 km ida -> 390 km i/v -> (390/7*29)*2 = 3231.43 MXN fuel
    // Casetas: 327 * 2 * 2 = 1308 MXN
    // Subtotal: 4539.43 -> ceil 100 = 4600 MXN
    assert.equal(routesApiHits, 1)
    assert.equal(res.distanceKm, 195)
    assert.equal(res.source, "google_routes_api")
    assert.equal(res.tollCost, 1308)
    assert.equal(res.fuelCost, 3231)
    assert.equal(res.viaticosAmount, 4600)
    assert.equal(res.routeNotResolved, false)

    // Verificar auto-guardado en TollRoute y reutilización en Nivel 1 sin volver a llamar a fetch
    const saved = await prisma.tollRoute.findUnique({
      where: { destinationKey: "queretaro-queretaro" },
    })
    assert.ok(saved)
    assert.equal(saved.source, "google_routes_api")
    assert.equal(saved.oneWayKm, 195)
    assert.equal(saved.roundTripTollPerVehicle, 654)

    global.fetch = (async () => {
      throw new Error("Segunda consulta debe salir directo de TollRoute (Nivel 1)")
    }) as any

    const cachedFromDb = await calculateViaticos("Querétaro, Querétaro", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })
    assert.equal(cachedFromDb.viaticosAmount, 4600)
    assert.equal(cachedFromDb.source, "google_routes_api")
  })

  test("Nivel 3 (Respaldo automático $2.80/km): destino nuevo con falla de API devuelve monto MXN válido sin $0 ni 'por confirmar'", async () => {
    global.fetch = (async () => {
      return { ok: false, status: 503, json: async () => ({ error: { message: "API Down" } }) } as any
    }) as any

    const res = await calculateViaticos("Orizaba, Veracruz", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })

    // KNOWN_ROUTES Orizaba = 430 km ida -> 860 km i/v
    // Casetas Nivel 3: 860 * 2.80 = 2408 -> múltiplo de $50 más cercano = $2,400 por SUV -> $4,800 (2 SUVs)
    // Gasolina: (860 / 7.0 * 29) * 2 = 7125.71 MXN
    // Total: ceil((7125.71 + 4800)/100)*100 = 12000 MXN
    assert.equal(res.source, "km_estimate")
    assert.equal(res.routeNotResolved, false)
    assert.equal(res.isOutsideZone, true)
    assert.equal(res.distanceKm, 430)
    assert.equal(res.tollCost, 4800)
    assert.equal(res.fuelCost, 7126)
    assert.equal(res.viaticosAmount, 12000)

    // También probar destino completamente inédito (no listado en KNOWN_ROUTES) cuando todas las APIs fallan
    const unknownRes = await calculateViaticos("Comitán de Domínguez, Chiapas", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })
    assert.equal(unknownRes.source, "km_estimate")
    assert.equal(unknownRes.routeNotResolved, false)
    assert.equal(unknownRes.isOutsideZone, true)
    assert.ok(unknownRes.viaticosAmount > 0)
  })

  test("Temoaya (>25 km desde Metepec) cobra $500 de gasolina en 2 SUVs con tollBooths=[] y Metepec devuelve $0", async () => {
    const temoayaRes = await calculateViaticos("Temoaya, Estado de México", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })
    // 27 km ida -> 54 km i/v -> (54 / 7.0 * 29) * 2 = 447.43 -> 447 MXN gasolina, $0 casetas -> ceil(447.43/100)*100 = $500
    assert.equal(temoayaRes.distanceKm, 27)
    assert.equal(temoayaRes.tollCost, 0)
    assert.equal(temoayaRes.fuelCost, 447)
    assert.equal(temoayaRes.viaticosAmount, 500)
    assert.equal(temoayaRes.isOutsideZone, true)
    assert.equal(temoayaRes.source, "seed_2026")
    assert.ok(temoayaRes.breakdown)
    assert.deepEqual(temoayaRes.breakdown.tollBooths, [])

    const metepecRes = await calculateViaticos("Metepec, Estado de México", "escape_2014", {
      prismaClient: prisma as any,
      bypassCache: true,
    })
    assert.equal(metepecRes.viaticosAmount, 0)
    assert.equal(metepecRes.tollCost, 0)
    assert.equal(metepecRes.fuelCost, 0)
    assert.equal(metepecRes.isOutsideZone, false)
  })

  test("Fórmula con 1 SUV vs 3 SUVs y sanitización estricta de vista pública", () => {
    const twoSuvs = computeViaticosFormulaBreakdown({
      oneWayKm: 85,
      roundTripTollPerVehicle: 360,
      source: "seed_2026",
      params: { vehicleCount: 2, kmPerLiter: 7.0, fuelPricePerLiter: 29.0 },
    })
    const oneSuv = computeViaticosFormulaBreakdown({
      oneWayKm: 85,
      roundTripTollPerVehicle: 360,
      source: "seed_2026",
      params: { vehicleCount: 1, kmPerLiter: 7.0, fuelPricePerLiter: 29.0 },
    })
    assert.equal(twoSuvs.totalViaticos, 2200)
    assert.equal(oneSuv.totalViaticos, 1100)

    const publicBooking = sanitizeBookingForPublicView({
      id: "bk_1",
      shortId: "VND-TEST",
      viaticosAmount: 2200,
      tollCost: 720,
      fuelCost: 1409,
      distanceKm: 85,
      adminNote: "SECRETO INTERNO",
    }) as Record<string, unknown>

    assert.equal(publicBooking.viaticosAmount, 2200)
    assert.equal("tollCost" in publicBooking, false)
    assert.equal("fuelCost" in publicBooking, false)
    assert.equal("distanceKm" in publicBooking, false)
    assert.equal("adminNote" in publicBooking, false)
  })
})
