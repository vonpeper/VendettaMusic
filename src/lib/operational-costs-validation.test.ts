import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { operationalCostsSchema } from "./operational-costs-validation"

describe("Validación de montos operativos y nómina (operational-costs-validation.ts)", () => {
  it("acepta guardar sueldo por músico, staff y cantidad de músicos", () => {
    const parsed = operationalCostsSchema.safeParse({
      bookingId: "bk-123",
      customMusicianPay: 2000,
      customStaffPay: 600,
      customMusiciansCount: 5,
    })

    assert.equal(parsed.success, true)
    if (parsed.success) {
      assert.equal(parsed.data.bookingId, "bk-123")
      assert.equal(parsed.data.customMusicianPay, 2000)
      assert.equal(parsed.data.customStaffPay, 600)
      assert.equal(parsed.data.customMusiciansCount, 5)
    }
  })

  it("acepta restablecer montos a null sin exigir customMusiciansCount", () => {
    const parsed = operationalCostsSchema.safeParse({
      bookingId: "bk-123",
      customMusicianPay: null,
      customStaffPay: null,
      customMusiciansCount: null,
    })

    assert.equal(parsed.success, true)
  })

  it("rechaza montos negativos, NaN o cantidad de músicos fuera de 1..30", () => {
    assert.equal(
      operationalCostsSchema.safeParse({
        bookingId: "bk-123",
        customMusicianPay: -100,
        customStaffPay: 600,
      }).success,
      false
    )
    assert.equal(
      operationalCostsSchema.safeParse({
        bookingId: "bk-123",
        customMusicianPay: 2000,
        customStaffPay: 600,
        customMusiciansCount: 0,
      }).success,
      false
    )
    assert.equal(
      operationalCostsSchema.safeParse({
        bookingId: " ",
        customMusicianPay: 2000,
        customStaffPay: 600,
      }).success,
      false
    )
  })
})
