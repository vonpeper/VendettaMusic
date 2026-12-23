import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  extractVenueFromInquiryMessage,
  isGenericLocationText,
  resolveVenueLocationFields,
  stripBookingAndEventIds,
} from "./locations-shared"

describe("Resolución de recinto y dirección (locations-shared.ts)", () => {
  it("preserva el nombre del salón/recinto cuando no hay calle/número/colonia en lugar de sobrescribir con municipio y estado", () => {
    const resolved = resolveVenueLocationFields({
      venueName: "Show - Arturo Gutiérrez (VND-6BA3)",
      address: "salon de eventos bambu",
      calle: null,
      numero: null,
      colonia: null,
      municipio: "Metepec",
      city: "Metepec",
      state: "Estado de México",
      clientName: "Arturo Gutiérrez",
      shortId: "VND-6BA3",
    })

    assert.equal(resolved.locationName, "salon de eventos bambu")
    assert.equal(resolved.locationAddress, "salon de eventos bambu")
  })

  it("rescata el recinto entre paréntesis desde sourceInquiry.message cuando address fue degradado a municipio, estado", () => {
    const inquiryMsg =
      "[Solicitud Cotizador Web] Folio: VND-6BA3 | Motivo: Otro | Fecha: 2026-12-17 | Horario: 21:00 a 23:00 (2 Horas Show) | Aforo: 200 pax | Ubicación: Metepec, Estado de México (salon de eventos bambu)"

    assert.equal(extractVenueFromInquiryMessage(inquiryMsg), "salon de eventos bambu")
    assert.equal(isGenericLocationText("Metepec, Estado de México", "Metepec", "Estado de México"), true)
    assert.equal(isGenericLocationText("salon de eventos bambu", "Metepec", "Estado de México"), false)

    const resolved = resolveVenueLocationFields({
      venueName: "Show - Arturo Gutiérrez (VND-6BA3)",
      address: "Metepec, Estado de México",
      municipio: "Metepec",
      city: "Metepec",
      state: "Estado de México",
      clientName: "Arturo Gutiérrez",
      shortId: "VND-6BA3",
      inquiryMessage: inquiryMsg,
    })

    assert.equal(resolved.locationName, "salon de eventos bambu")
    assert.equal(resolved.locationAddress, "salon de eventos bambu")
  })

  it("construye dirección estructurada completa cuando sí existen calle, número o colonia", () => {
    const resolved = resolveVenueLocationFields({
      venueName: "Hacienda San Gabriel",
      calle: "Av. Hidalgo",
      numero: "45",
      colonia: "Centro",
      municipio: "Metepec",
      city: "Metepec",
      state: "Estado de México",
      clientName: "Cliente",
      shortId: "VND-1234",
    })

    assert.equal(resolved.locationName, "Hacienda San Gabriel")
    assert.equal(resolved.locationAddress, "Av. Hidalgo, 45, Centro, Metepec, Estado de México")
  })

  it("nunca expone folios VND-XXXX ni UUIDs en textos de agenda/ubicación para músicos", () => {
    const resolved = resolveVenueLocationFields({
      venueName: "Show - Salma Otero (VND-TEST-ERR)",
      address: "Valle de Bravo, Estado de México",
      city: "Valle de Bravo",
      state: "Estado de México",
      clientName: "Salma Otero",
      shortId: "VND-TEST-ERR",
    })

    assert.ok(!resolved.locationName.includes("VND-TEST-ERR"))
    assert.equal(resolved.locationName, "Show - Salma Otero")

    assert.equal(
      stripBookingAndEventIds("Show - Eduardo Godinez (VND-91FA) | Folio: VND-91FA · 3133de18-8f16-4240-9f7f-9dffee8645de"),
      "Show - Eduardo Godinez"
    )
  })
})
