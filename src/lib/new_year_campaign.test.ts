import test from "node:test"
import assert from "node:assert/strict"
import {
  DEFAULT_NEW_YEAR_CLIENT_TEMPLATE,
  DEFAULT_NEW_YEAR_MUSICIAN_TEMPLATE,
  NEW_YEAR_LANDING_URL,
  buildGreetingName,
  collectNewYearRecipients,
  isCampaignTestContact,
  renderNewYearMessage,
} from "./campaigns/new-year-recipients"
import { isGeoBlockedRequest } from "./proxy-geo"

test("New Year landing page is never geo-blocked for WhatsApp crawler or visitors", () => {
  assert.equal(isGeoBlockedRequest("/feliz-ano-nuevo", "US", "WhatsApp/2.23.20.0 A"), false)
  assert.equal(isGeoBlockedRequest("/feliz-ano-nuevo", "US", "Mozilla/5.0"), false)
})

test("Default templates include OpenGraph landing URL and appreciation messaging", () => {
  assert.ok(DEFAULT_NEW_YEAR_CLIENT_TEMPLATE.includes(NEW_YEAR_LANDING_URL))
  assert.ok(DEFAULT_NEW_YEAR_MUSICIAN_TEMPLATE.includes(NEW_YEAR_LANDING_URL))
  assert.match(DEFAULT_NEW_YEAR_CLIENT_TEMPLATE, /preferencia/i)
  assert.match(DEFAULT_NEW_YEAR_MUSICIAN_TEMPLATE, /gracias/i)
  assert.equal(renderNewYearMessage("Hola {nombre}", "Maryx"), "Hola Maryx")
})

test("buildGreetingName preserves venues with numbers and extracts person first name", () => {
  assert.equal(buildGreetingName("Johanna Georgina Ángeles Nava"), "Johanna")
  assert.equal(buildGreetingName("Terraza 609"), "Terraza 609")
  assert.equal(buildGreetingName("Bruma Memories & Drinks"), "Bruma Memories & Drinks")
  assert.equal(buildGreetingName(""), "amigo(a)")
})

test("isCampaignTestContact blocks known test phones and dummy emails, but allows admin vendettadummy staff emails", () => {
  assert.equal(isCampaignTestContact("5577665544", "real@gmail.com"), true)
  assert.equal(isCampaignTestContact("5500000000"), true)
  assert.equal(isCampaignTestContact("7222417045", "valeria.real@ejemplo.com"), true)
  assert.equal(isCampaignTestContact("7291047977", "staff_1777578605729@vendettadummy.com"), false)
  assert.equal(isCampaignTestContact("7291047977", "kevin@vendetta.mx"), false)
})

test("collectNewYearRecipients deduplicates by phone, protects inactive musicians, and surfaces Kevin/Maryx", async () => {
  const mockDb = {
    musicianProfile: {
      findMany: async () => [
        {
          id: "m1",
          status: "active",
          whatsapp: "729 104 7977",
          isTitular: true,
          role: "staff",
          instrument: "Staff",
          user: { name: "Kevin Becerril", email: "kevin@vendetta.mx" },
        },
        {
          id: "m2",
          status: "active",
          whatsapp: "+52 722 999 8877",
          isTitular: true,
          role: "vocalist",
          instrument: "Voz",
          user: { name: "Maryx", email: "maryx@vendetta.mx" },
        },
        {
          id: "m3",
          status: "inactive",
          whatsapp: "722 111 2233",
          isTitular: false,
          role: "musician",
          instrument: "Bajo",
          user: { name: "Ex Músico", email: "ex@vendetta.mx" },
        },
      ],
    },
    substitute: {
      findMany: async () => [
        {
          id: "s1",
          name: "Carlos Medina",
          whatsapp: "722 399 9116",
          status: "active",
          musician: { role: "musician", instrument: "Guitarra" },
        },
      ],
    },
    publicBandMember: {
      findMany: async () => [],
    },
    clientProfile: {
      findMany: async () => [
        {
          id: "c-dummy",
          whatsapp: "5577665544",
          company: null,
          user: { name: "Valeria Gómez", email: "valeria.real@ejemplo.com" },
        },
        {
          id: "c-salma-1",
          whatsapp: "4444358452",
          company: null,
          user: { name: "Salma Otero", email: null },
        },
        {
          id: "c-salma-2",
          whatsapp: "+52 444 435 8452",
          company: null,
          user: { name: "Salma Otero", email: null },
        },
        {
          // Phone shared with Kevin -> musician segment should win
          id: "c-kevin-dup",
          whatsapp: "5217291047977",
          company: null,
          user: { name: "Kevin Cliente Test", email: null },
        },
      ],
    },
    bookingRequest: {
      findMany: async () => [
        {
          id: "b-inactive",
          clientName: "Ex Músico Reserva",
          clientPhone: "7221112233",
          clientEmail: null,
          status: "agendado",
          requestedDate: new Date("2026-12-01"),
        },
        {
          id: "b-cancelled",
          clientName: "Lu Jimenez",
          clientPhone: "729 116 6042",
          clientEmail: null,
          status: "cancelado",
          requestedDate: new Date("2026-10-01"),
        },
        {
          id: "b-ok",
          clientName: "Johanna Georgina Ángeles Nava",
          clientPhone: "722 546 3659",
          clientEmail: null,
          status: "agendado",
          requestedDate: new Date("2026-12-15"),
        },
      ],
    },
    contactInquiry: {
      findMany: async () => [
        {
          id: "i-dummy",
          name: "Valeria Gómez",
          phone: "5577665544",
          email: "valeria.real@ejemplo.com",
          status: "new",
        },
      ],
    },
  } as any

  const snapshot = await collectNewYearRecipients(mockDb)

  assert.equal(snapshot.specialChecks.kevin.found, true)
  assert.equal(snapshot.specialChecks.kevin.hasPhone, true)
  assert.equal(snapshot.specialChecks.maryx.found, true)
  assert.equal(snapshot.specialChecks.maryx.hasPhone, true)

  // Should have Kevin, Maryx, Carlos Medina (3 musicians) + Salma Otero, Johanna, Lu Jimenez (3 clients) = 6
  assert.equal(snapshot.stats.musicians, 3)
  assert.equal(snapshot.stats.clients, 3)
  assert.equal(snapshot.stats.total, 6)

  // Inactive musician phone should not leak even via booking
  assert.equal(
    snapshot.recipients.some((r) => r.phone === "5217221112233"),
    false
  )

  // Cancelled booking should exist in list but defaultSelected = false
  const lu = snapshot.recipients.find((r) => r.phone === "5217291166042")
  assert.ok(lu)
  assert.equal(lu.defaultSelected, false)
})
