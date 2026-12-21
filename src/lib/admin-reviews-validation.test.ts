import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { updateReviewSchema } from "./admin-reviews-validation"

describe("Validación de edición de testimoniales (admin-reviews-validation.ts)", () => {
  it("acepta corregir estrellas, texto, nombre y estado a aprobado", () => {
    const parsed = updateReviewSchema.safeParse({
      id: "rev-luisa-1",
      name: "  Cumpleaños Luisa  ",
      event: "  ",
      stars: 5,
      text: "  El Cumpleaños Luisa lo amenizó maravillosamente Vendetta.  ",
      status: "approved",
    })

    assert.equal(parsed.success, true)
    if (parsed.success) {
      assert.equal(parsed.data.stars, 5)
      assert.equal(parsed.data.name, "Cumpleaños Luisa")
      assert.equal(parsed.data.event, null)
      assert.equal(parsed.data.text, "El Cumpleaños Luisa lo amenizó maravillosamente Vendetta.")
      assert.equal(parsed.data.status, "approved")
    }
  })

  it("rechaza calificaciones fuera de 1 a 5 estrellas o texto vacío", () => {
    assert.equal(
      updateReviewSchema.safeParse({
        id: "rev-1",
        name: "Luisa",
        stars: 6,
        text: "Excelente",
      }).success,
      false
    )
    assert.equal(
      updateReviewSchema.safeParse({
        id: "rev-1",
        name: "Luisa",
        stars: 0,
        text: "Excelente",
      }).success,
      false
    )
    assert.equal(
      updateReviewSchema.safeParse({
        id: "rev-1",
        name: "Luisa",
        stars: 5,
        text: "   ",
      }).success,
      false
    )
  })
})
