import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { countActiveBandMusicians, isStaffOrProviderRole } from "./musicians"

describe("Músicos activos para nómina (musicians.ts)", () => {
  it("detecta correctamente roles no ejecutantes (Ingeniero, Staff, Técnico, Proveedor)", () => {
    assert.equal(isStaffOrProviderRole("Ingeniero de Audio"), true)
    assert.equal(isStaffOrProviderRole("Técnico"), true)
    assert.equal(isStaffOrProviderRole("Staff"), true)
    assert.equal(isStaffOrProviderRole("Proveedor"), true)
    assert.equal(isStaffOrProviderRole("Voz y Guitarra"), false)
    assert.equal(isStaffOrProviderRole("Bajo"), false)
    assert.equal(isStaffOrProviderRole("Batería"), false)
  })

  it("excluye Ingeniero de Audio, Staff y rechazados para no inflar 4 músicos a 5", () => {
    const standardBandWithEngineer = [
      { status: "confirmed", musician: { instrument: "Voz y Guitarra" } },
      { status: "confirmed", musician: { instrument: "Voz Femenina" } },
      { status: "pending", musician: { instrument: "Bajo" } },
      { status: "confirmed", musician: { instrument: "Batería" } },
      { status: "confirmed", musician: { instrument: "Ingeniero de Audio" } },
    ]
    assert.equal(countActiveBandMusicians(standardBandWithEngineer), 4)

    const withRejectedAndStaff = [
      { status: "confirmed", musician: { instrument: "Voz y Guitarra" } },
      { status: "confirmed", musician: { instrument: "Voz Femenina" } },
      { status: "confirmed", musician: { instrument: "Bajo" } },
      { status: "confirmed", musician: { instrument: "Batería" } },
      { status: "REJECTED", musician: { instrument: "Saxofón" } },
      { status: "pending", musician: { instrument: "Staff" } },
      { status: "pending", musician: { instrument: "Proveedor" } },
    ]
    assert.equal(countActiveBandMusicians(withRejectedAndStaff), 4)

    const fiveBandPlusEngineer = [
      { status: "confirmed", musician: { instrument: "Voz y Guitarra" } },
      { status: "confirmed", musician: { instrument: "Voz Femenina" } },
      { status: "confirmed", musician: { instrument: "Bajo" } },
      { status: "confirmed", musician: { instrument: "Batería" } },
      { status: "confirmed", musician: { instrument: "Saxofón" } },
      { status: "confirmed", musician: { instrument: "Ingeniero de Audio" } },
    ]
    assert.equal(countActiveBandMusicians(fiveBandPlusEngineer), 5)

    assert.equal(countActiveBandMusicians([]), 4)
    assert.equal(countActiveBandMusicians(null), 4)
  })
})
