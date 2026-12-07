import test from "node:test"
import assert from "node:assert/strict"
import { computeEventFinancials } from "./pricing"
import { evaluateMapsCoordinatesZone } from "./viaticos/googleMaps"
import { findOrCreateLocation } from "./locations"

test("Vendetta 2.0 Pricing: switch Foráneo (+20%) determinístico sin acumulación y aislamiento total de IVA/Viáticos", () => {
  const catalogBase = 24000

  // Toggle Foráneo ON (aplica +20% una sola vez desde catalogBasePrice)
  const showFinalForaneo = Math.round(catalogBase * 1.2)
  const foraneo = computeEventFinancials({
    baseShowPrice: showFinalForaneo,
    catalogBasePrice: catalogBase,
    isForaneo: true,
    viaticosAmount: 2500,
    discountAmount: 0,
    lineItems: [
      { description: "Templete 4x3", quantity: 1, unitCost: 4000, providerCost: 3500, officeMargin: 500 },
    ],
    applyIva: true,
  })

  assert.equal(foraneo.showFinalPrice, 28800)
  assert.equal(foraneo.foraneoSurcharge, 4800)
  assert.equal(foraneo.clientSubtotal, 28800 + 4000 + 2500)
  assert.equal(foraneo.ivaAmount, Math.round(35300 * 0.16))
  assert.equal(foraneo.clientTotal, 35300 + foraneo.ivaAmount)
  assert.equal(foraneo.depositAmount, Math.round(foraneo.clientTotal * 0.5))
  assert.equal(foraneo.bandAndOfficePool, 28800 + 500) // Viáticos ($2,500), Templete proveedor ($3,500) e IVA aislados

  // Toggle Foráneo OFF (regresa al precio base exacto de catálogo)
  const local = computeEventFinancials({
    baseShowPrice: catalogBase,
    catalogBasePrice: catalogBase,
    isForaneo: false,
    viaticosAmount: 0,
    discountAmount: 0,
    lineItems: [],
    applyIva: false,
  })
  assert.equal(local.showFinalPrice, 24000)
  assert.equal(local.foraneoSurcharge, 0)
  assert.equal(local.clientTotal, 24000)
  assert.equal(local.depositAmount, 12000)
  assert.equal(local.bandAndOfficePool, 24000)
})

test("Vendetta 2.0 Geografía: GPS de Metepec/Toluca prevalece sobre texto contradictorio (<= 25 km = Local)", async () => {
  const metepecCoords = await evaluateMapsCoordinatesZone("https://www.google.com/maps/@19.2611,-99.5892,15z", 25)
  assert.equal(metepecCoords.hasCoordinates, true)
  assert.equal(metepecCoords.isOutsideZone, false)
  assert.ok(metepecCoords.distanceKm !== null && metepecCoords.distanceKm <= 25)

  const cdmxCoords = await evaluateMapsCoordinatesZone("https://www.google.com/maps/place/Polanco/@19.4326,-99.1332,15z", 25)
  assert.equal(cdmxCoords.hasCoordinates, true)
  assert.equal(cdmxCoords.isOutsideZone, true)
  assert.ok(cdmxCoords.distanceKm !== null && cdmxCoords.distanceKm > 25)
})

test("Vendetta 2.0 Location Guard: nunca cruza recinto homónimo entre CDMX y Metepec", async () => {
  let createdCount = 0
  const storedLocations = [
    {
      id: "loc_cdmx_1",
      name: "Salón Hacienda",
      address: "Reforma 100",
      city: "Ciudad de México",
      state: "CDMX",
      colonia: null,
      municipio: "Cuauhtémoc",
      mapsLink: "https://maps.google.com/?q=19.43,-99.13",
      createdAt: new Date("2025-01-01"),
    },
  ]

  const mockTx: any = {
    location: {
      findMany: async () => storedLocations,
      create: async ({ data }: any) => {
        createdCount++
        const row = { id: `loc_created_${createdCount}`, ...data, createdAt: new Date() }
        storedLocations.push(row)
        return row
      },
      update: async ({ where, data }: any) => ({ id: where.id, ...data }),
    },
  }

  const metepecId = await findOrCreateLocation(
    {
      name: "Salón Hacienda",
      address: "Av. Tecnológico 500",
      city: "Metepec",
      state: "Estado de México",
    },
    mockTx
  )

  assert.notEqual(metepecId, "loc_cdmx_1")
  assert.equal(createdCount, 1)

  const cdmxReusedId = await findOrCreateLocation(
    {
      name: "Salón Hacienda",
      city: "Ciudad de México",
      state: "Ciudad de México",
    },
    mockTx
  )
  assert.equal(cdmxReusedId, "loc_cdmx_1")
})
