import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { formatCleanWhatsappLocation, stripUrlsFromText } from "./locations-shared"
import { getTemplateForType, parseTemplate, TEMPLATE_CLIENT_QUOTE } from "./notifications/templates"
import { buildShortConfirmLink, buildShortMapsLink, parseShortConfirmCode } from "./short-links"
import { MUSICIAN_GIG_DEFAULT_TEMPLATE, resolveMusicianGigTemplateData } from "./notifications/musician-gig-payload"
import { isGeoBlockedRequest, isPublicShareOrOgPath } from "./proxy-geo"

describe("Sanitización de WhatsApp para garantizar OpenGraph oficial de Vendetta", () => {
  it("elimina URLs de Google Maps de direcciones/recintos sin perder municipio ni estado", () => {
    const cleaned = formatCleanWhatsappLocation({
      address: "https://maps.app.goo.gl/mdQggMRqDqK5gGCx7?g_st=iw",
      city: "Metepec",
      municipio: "Toluca",
      state: "Estado de México",
    })
    assert.equal(cleaned, "Metepec, Estado de México")
    assert.ok(!cleaned.includes("http"))
    assert.ok(!cleaned.includes("maps.app.goo.gl"))

    const withVenue = formatCleanWhatsappLocation({
      venueName: "Hacienda San José",
      address: "https://www.google.com/maps/place/19.25,-99.60",
      city: "Metepec",
      state: "Estado de México",
    })
    assert.equal(withVenue, "Hacienda San José, Metepec, Estado de México")

    assert.equal(stripUrlsFromText("Salón Bambú https://maps.app.goo.gl/xyz"), "Salón Bambú")
  })

  it("en TEMPLATE_CLIENT_QUOTE mantiene vendetta.mx/propuesta/... como única URL incluso si location trae Maps", () => {
    const rendered = parseTemplate(TEMPLATE_CLIENT_QUOTE, {
      fullName: "Enrique flores cruz",
      location: "https://maps.app.goo.gl/mdQggMRqDqK5gGCx7?g_st=iw, Metepec, Estado de México",
      eventDate: "19 de diciembre de 2026",
      durationHours: 3,
      guestCount: 80,
      proposalLink: "https://vendetta.mx/propuesta/VND-3DA8",
    })

    const urls = rendered.match(/https?:\/\/[^\s]+/gi) || []
    assert.deepEqual(urls, ["https://vendetta.mx/propuesta/VND-3DA8"])
  })

  it("anula plantillas heredadas con {{mapsLink}} en CLIENT_REMINDER y MUSICIAN_TODAY_REMINDER", () => {
    const reminderTpl = getTemplateForType(
      "CLIENT_REMINDER",
      { msgTemplateReminder: "Hola {{clientName}} Maps: {{mapsLink}} https://vendetta.mx/status/{{shortId}}" },
      {}
    )
    assert.ok(!reminderTpl.includes("{{mapsLink}}"))
    assert.ok(reminderTpl.includes("https://vendetta.mx/status/{{shortId}}"))

    const todayTpl = getTemplateForType(
      "MUSICIAN_TODAY_REMINDER",
      { msgTemplateTodayReminder: "Hola {{musicianName}} 🗺️ *Google Maps:* {{mapsLink}}" },
      {}
    )
    assert.ok(!todayTpl.includes("{{mapsLink}}"))
    assert.ok(todayTpl.includes("{{confirmLink}}"))
  })

  it("genera enlaces cortos /c/<m8>-<e8> y /mapa/<shortId> sin exponer URLs largas de Google Maps", () => {
    const mId = "dcf73792-2fc3-44e5-b2c1-8176e2a66f4a"
    const eId = "01ffe463-9cc1-4c72-9278-1a452712dc82"
    const confirmLink = buildShortConfirmLink("https://vendetta.mx", mId, eId)
    assert.equal(confirmLink, "https://vendetta.mx/c/dcf73792-01ffe463")
    assert.deepEqual(parseShortConfirmCode("dcf73792-01ffe463"), {
      musicianPrefix: "dcf73792",
      eventPrefix: "01ffe463",
    })

    const mapLink = buildShortMapsLink("https://vendetta.mx", { shortId: "VND-6BA3", eventId: eId })
    assert.equal(mapLink, "https://vendetta.mx/mapa/VND-6BA3")

    const data = resolveMusicianGigTemplateData({
      musicianName: "Pepe Bautista",
      confirmLink,
      baseUrl: "https://vendetta.mx",
      formattedDate: "Jueves 17 de diciembre",
      event: {
        id: eId,
        ceremonyType: "boda",
        performanceStart: "19:00",
        performanceEnd: "21:00",
        location: { name: "Salón Bambú", city: "Metepec", mapsLink: "https://www.google.com/maps/place/19.25,-99.60" },
      },
      booking: { shortId: "VND-6BA3", clientName: "Arturo Gutiérrez" },
    })

    const rendered = parseTemplate(MUSICIAN_GIG_DEFAULT_TEMPLATE, data)
    const urls = rendered.match(/https?:\/\/[^\s]+/gi) || []
    assert.deepEqual(urls, [
      "https://vendetta.mx/c/dcf73792-01ffe463",
      "https://vendetta.mx/mapa/VND-6BA3",
    ])
  })

  it("permite fetchers de preview (Evolution API / axios / bots) y rutas OpenGraph desde fuera de México", () => {
    assert.equal(isPublicShareOrOgPath("/c/dcf73792-01ffe463"), true)
    assert.equal(
      isPublicShareOrOgPath("/confirmar/dcf73792-2fc3-44e5-b2c1-8176e2a66f4a/01ffe463-9cc1-4c72-9278-1a452712dc82/opengraph-image"),
      true
    )
    assert.equal(isPublicShareOrOgPath("/propuesta/VND-6BA3"), true)
    assert.equal(isPublicShareOrOgPath("/admin/ventas"), false)

    // Evolution API (axios / Mozilla desde DE o US) sobre /c/* y /opengraph-image NO debe recibir 403
    assert.equal(isGeoBlockedRequest("/c/dcf73792-01ffe463", "DE", "axios/1.7.7"), false)
    assert.equal(
      isGeoBlockedRequest(
        "/confirmar/dcf73792-2fc3-44e5-b2c1-8176e2a66f4a/01ffe463-9cc1-4c72-9278-1a452712dc82/opengraph-image",
        "US",
        "Mozilla/5.0"
      ),
      false
    )
    assert.equal(isGeoBlockedRequest("/", "DE", "WhatsApp/2.23.20 A"), false)
    assert.equal(isGeoBlockedRequest("/", "US", "axios/1.7.7"), false)
    assert.equal(isGeoBlockedRequest("/admin/ventas", "DE", "Mozilla/5.0"), true)
    assert.equal(isGeoBlockedRequest("/admin/ventas", "MX", "Mozilla/5.0"), false)
  })
})
