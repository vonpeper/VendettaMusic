import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  BAND_MEMBER_EMOJIS,
  bandMemberToFormState,
  buildBandMemberFormData,
  createEmptyBandMemberForm,
  type PublicBandMemberItem,
} from "./band-members-form"

describe("BandMembersManager form state isolation", () => {
  const pepe: PublicBandMemberItem = {
    id: "uuid-pepe",
    name: "Pepe Bautista",
    role: "Guitarra & Voz Líder",
    emoji: "🎤",
    img: "/images/musicians/pepe.jpg",
    shortBio: "Fundador de Vendetta",
    fullBio: "Bio extendida Pepe",
    ig: "https://instagram.com/pp.bau",
    order: 1,
  }

  const aura: PublicBandMemberItem = {
    id: "uuid-aura",
    name: "Aura",
    role: "Voz Femenina",
    emoji: "✨",
    img: "/images/musicians/aura.jpg",
    shortBio: "Voz principal femenina",
    fullBio: "Bio extendida Aura",
    ig: null,
    order: 2,
  }

  it("al cambiar de edición de Pepe Bautista a Aura reemplaza todos los campos y conserva el targetId correcto", () => {
    const editingPepe = bandMemberToFormState(pepe)
    assert.equal(editingPepe.targetId, "uuid-pepe")
    assert.equal(editingPepe.name, "Pepe Bautista")

    const editingAura = bandMemberToFormState(aura)
    assert.equal(editingAura.mode, "edit")
    assert.equal(editingAura.targetId, "uuid-aura")
    assert.equal(editingAura.name, "Aura")
    assert.equal(editingAura.role, "Voz Femenina")
    assert.equal(editingAura.emoji, "✨")
    assert.equal(editingAura.img, "/images/musicians/aura.jpg")
    assert.equal(editingAura.ig, "")
    assert.equal(editingAura.order, 2)
    assert.equal(editingAura.shortBio, "Voz principal femenina")
    assert.equal(editingAura.fullBio, "Bio extendida Aura")

    const fd = buildBandMemberFormData(editingAura)
    assert.equal(fd.get("targetId"), "uuid-aura")
    assert.equal(fd.get("name"), "Aura")
    assert.notEqual(fd.get("name"), "Pepe Bautista")
  })

  it("al crear nuevo integrante reinicia el formulario vacío sin targetId", () => {
    const empty = createEmptyBandMemberForm(6)
    assert.equal(empty.mode, "create")
    assert.equal(empty.targetId, null)
    assert.equal(empty.name, "")
    assert.equal(empty.order, 6)
  })

  it("no tiene emojis duplicados que causen colisión de keys en React", () => {
    assert.equal(new Set(BAND_MEMBER_EMOJIS).size, BAND_MEMBER_EMOJIS.length)
  })
})
