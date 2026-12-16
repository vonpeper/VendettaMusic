import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  deriveOperationalScheduleTimes,
  resolveMusicianGigTemplateData,
  sanitizeMusicianNotes,
} from "./notifications/musician-gig-payload"

describe("Payload completo de WhatsApp para músicos convocados (musician-gig-payload.ts)", () => {
  it("deriva hora de llegada (-60 min) y hora de montaje (-10 min) desde startTime cuando faltan", () => {
    const derived = deriveOperationalScheduleTimes({ startTime: "21:00" })
    assert.equal(derived.arrivalTime, "20:00")
    assert.equal(derived.setupTime, "20:50")

    const preserved = deriveOperationalScheduleTimes({
      startTime: "21:00",
      arrivalTime: "19:30",
      setupTime: "20:30",
    })
    assert.equal(preserved.arrivalTime, "19:30")
    assert.equal(preserved.setupTime, "20:30")
  })

  it("filtra notas internas de cotización del CRM pero conserva notas reales del cliente/banda", () => {
    const internalOnly =
      "🚨 Nueva solicitud de cotización [VND-6BA3]. Pendiente de aprobación técnica y definición de precio por el administrador.\n✅ Logística: Zona local base ($0 viáticos)."
    assert.equal(sanitizeMusicianNotes(internalOnly), "Ninguna")

    const internalWithClientNote =
      "🚨 Nueva solicitud de cotización [VND-6BA3]. Pendiente de aprobación técnica y definición de precio por el administrador.\n✅ Logística: Zona local base ($0 viáticos). Notas: Llevar saxofón"
    assert.equal(sanitizeMusicianNotes(internalWithClientNote), "Llevar saxofón")

    assert.equal(sanitizeMusicianNotes("Entrada por puerta trasera"), "Entrada por puerta trasera")
  })

  it("resuelve ubicación real, Maps, horarios derivados, vestimenta y notas limpias incluso si gigDetails viene incompleto", () => {
    const data = resolveMusicianGigTemplateData({
      musicianName: "Edgar Mariaud",
      confirmLink: "https://vendetta.mx/confirmar/m1/e1",
      formattedDate: "17 de diciembre",
      gigDetails: {
        // Simula el caso antiguo de /api/booking donde faltaban address, mapsLink, arrivalTime, setupTime, dressCode
        locationName: "Metepec",
        performanceStart: "21:00",
        performanceEnd: "23:00",
      },
      event: {
        ceremonyType: "boda",
        performanceStart: "21:00",
        performanceEnd: "23:00",
        dressCode: "formal",
        musicianNotes: null,
        location: {
          name: "Show - Arturo Gutiérrez (VND-6BA3)",
          address: "Metepec, Estado de México",
          city: "Metepec",
          state: "Estado de México",
        },
      },
      booking: {
        shortId: "VND-6BA3",
        clientName: "Arturo Gutiérrez",
        address: "Salón de eventos Bambu",
        city: "Metepec",
        state: "Estado de México",
        sourceInquiry: {
          message: "[Solicitud Cotizador Web] Ubicación: Metepec, Estado de México (Salón de eventos Bambu)",
        },
      },
    })

    assert.equal(data.musicianName, "Edgar Mariaud")
    assert.equal(data.clientName, "Arturo Gutiérrez")
    assert.equal(data.ceremony, "💒 Boda")
    assert.equal(data.location, "Salón de eventos Bambu")
    assert.equal(data.address, "Salón de eventos Bambu")
    assert.ok(data.mapsLink.includes("google.com/maps/search/?api=1&query="))
    assert.equal(data.arrivalTime, "20:00")
    assert.equal(data.setupTime, "20:50")
    assert.equal(data.performanceStart, "21:00")
    assert.equal(data.performanceEnd, "23:00")
    assert.equal(data.dressCode, "🎩 Formal")
    assert.equal(data.notes, "Ninguna")
  })
})
