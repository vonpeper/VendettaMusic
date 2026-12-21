import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { PDFDocument } from "pdf-lib"
import {
  OFFICIAL_GENRES,
  normalizeOfficialGenre,
  parseBulkSongsInput,
  planBulkCatalogReplacement,
  planLegacyCatalogNormalization,
  sanitizeMusicPreferencesInput,
  type CatalogSongLite,
} from "@/lib/repertoire"
import { parseOfficialRepertoireCsv } from "../../scripts/seed-official-repertoire"
import {
  appendMandatoryLegalClauses,
  CLIENT_AUDIO_CLAUSE_TITLE,
  CLIENT_AUDIO_EXCLUSION_CLAUSE,
  REPERTOIRE_CLAUSE_TITLE,
  REPERTOIRE_IDENTITY_CLAUSE,
} from "@/lib/legal/repertoire-clauses"
import { generateContractPdf } from "@/lib/pdf/contract-generator"
import {
  MUSICIAN_GIG_DEFAULT_TEMPLATE,
  resolveMusicianGigTemplateData,
} from "@/lib/notifications/musician-gig-payload"
import { parseTemplate, TEMPLATE_INQUIRY_RECEIPT } from "@/lib/notifications/templates"
import type { FunnelData } from "@/lib/types/quote"

function buildFunnelFixture(overrides: Partial<FunnelData> = {}): FunnelData {
  return {
    bookingId: "booking-shield-1",
    shortId: "VND-SHLD",
    packageId: "missing-package-id",
    packageName: "Show Vendetta - Experience",
    packagePrice: 28000,
    guestCount: 180,
    venueType: "Boda",
    bandHours: 2,
    djHours: 0,
    isDjWithTvs: false,
    hasTemplete: false,
    hasPista: false,
    hasRobot: false,
    hasPantalla: false,
    street: "Av. Toluca",
    houseNumber: "100",
    colonia: "Centro",
    municipio: "Metepec",
    address: "Hacienda San José, Metepec",
    city: "Metepec",
    state: "Estado de México",
    isOutsideZone: false,
    viaticosAmount: 0,
    viaticosLabel: "Zona Local Base",
    requestedDate: "2026-12-28T12:00:00.000Z",
    startTime: "21:00",
    endTime: "23:00",
    paymentMethod: "transferencia",
    depositAmount: 14000,
    clientName: "Mariana González",
    clientPhone: "7221234567",
    clientEmail: "mariana@example.com",
    clientProvidesAudio: false,
    clientProvidesContract: false,
    invoice: false,
    ...overrides,
  }
}

describe("Blindaje de Identidad Pop & Rock, Repertorio Oficial y Audio por Cliente", () => {
  it("normalizeOfficialGenre y parseBulkSongsInput restringen estrictamente a los 5 géneros oficiales y soportan invertir Título <-> Artista", () => {
    assert.deepEqual([...OFFICIAL_GENRES], [
      "Rock en tu Idioma",
      "80s/90s",
      "Ska",
      "Disco",
      "2000s",
    ])
    assert.equal(normalizeOfficialGenre("rock en tu idioma"), "Rock en tu Idioma")
    assert.equal(normalizeOfficialGenre("Pop"), null)
    assert.equal(normalizeOfficialGenre("Reggaeton"), null)
    assert.equal(normalizeOfficialGenre("Cumbia"), null)

    const parsed = parseBulkSongsInput(
      [
        "Title,Artist,Genre",
        "Soda Stereo,Persiana Americana,Rock en tu Idioma",
        "Bad Bunny - Tití Me Preguntó",
        "Los Fabulosos Cadillacs - Matador",
      ].join("\n"),
      { swapTitleArtist: true }
    )

    assert.equal(parsed.length, 3)
    assert.equal(parsed[0].title, "Persiana Americana")
    assert.equal(parsed[0].artist, "Soda Stereo")
    assert.equal(parsed[0].genre, "Rock en tu Idioma")
    // Nunca debe clasificar en Reggaeton / Tropical
    for (const song of parsed) {
      assert.ok(OFFICIAL_GENRES.includes(song.genre))
    }
    assert.equal(parsed[2].genre, "Ska")
  })

  it("sanitizeMusicPreferencesInput acepta únicamente canciones activas con género oficial, máximo 5 imperdibles y sin traslape", () => {
    const catalog: CatalogSongLite[] = [
      { id: "s1", title: "Persiana Americana", artist: "Soda Stereo", genre: "Rock en tu Idioma", status: "active" },
      { id: "s2", title: "Take On Me", artist: "a-ha", genre: "80s/90s", status: "active" },
      { id: "s3", title: "Matador", artist: "Cadillacs", genre: "Ska", status: "active" },
      { id: "s4", title: "Stayin' Alive", artist: "Bee Gees", genre: "Disco", status: "active" },
      { id: "s5", title: "Mr. Brightside", artist: "The Killers", genre: "2000s", status: "active" },
      { id: "s6", title: "De Música Ligera", artist: "Soda Stereo", genre: "Rock en tu Idioma", status: "active" },
      { id: "s-inactive", title: "Inactiva", artist: "Test", genre: "80s/90s", status: "inactive" },
      { id: "s-legacy", title: "Sin normalizar", artist: "Test", genre: "Pop", status: "active" },
      { id: "s-avoid", title: "Creep", artist: "Radiohead", genre: "80s/90s", status: "active" },
    ]

    const clean = sanitizeMusicPreferencesInput(
      {
        preferredGenres: ["Rock en tu Idioma", "Cumbia", "Ska", "Rock en tu Idioma"],
        mustPlaySongIds: ["s1", "s-inactive", "s-legacy", "fake-id", "s2", "s3", "s4", "s5", "s6"],
        doNotPlaySongIds: ["s1", "s-avoid", "s-inactive", "s-legacy"],
      },
      catalog
    )

    assert.deepEqual(clean.preferredGenres, ["Rock en tu Idioma", "Ska"])
    assert.deepEqual(clean.mustPlaySongIds, ["s1", "s2", "s3", "s4", "s5"])
    // s1 fue elegido en imperdibles, así que queda excluido de "no tocar"; inactivas y no-oficiales se descartan
    assert.deepEqual(clean.doNotPlaySongIds, ["s-avoid"])
  })

  it("TEMPLATE_INQUIRY_RECEIPT incluye la aclaración de formato 100% Pop & Rock en vivo y cero pistas", () => {
    const msg = parseTemplate(TEMPLATE_INQUIRY_RECEIPT, {
      fullName: "Mariana",
      motive: "Boda",
      eventDate: "28 de diciembre",
      location: "Metepec",
    })
    assert.ok(msg.includes("100% Pop & Rock en vivo"))
    assert.ok(msg.includes("Rock en tu Idioma"))
    assert.ok(msg.includes("cero pistas"))
    assert.ok(msg.includes("no somos grupo versátil"))
  })

  it("appendMandatoryLegalClauses y generateContractPdf incluyen siempre cláusula de repertorio y refuerzo de audio del cliente", async () => {
    // 1) Estándar con clientProvidesAudio = true
    const standardClientAudio = appendMandatoryLegalClauses(
      [{ n: "PRIMERA", t: "Base" }],
      { clientProvidesAudio: true, isCustomLegalText: false, isHappening: false }
    )
    assert.ok(standardClientAudio.some((c) => c.t.includes(REPERTOIRE_CLAUSE_TITLE)))
    assert.ok(!standardClientAudio.some((c) => c.t.includes("GARANTÍA DE AUDIO Y STAFF")))

    // 2) Happening
    const happeningClauses = appendMandatoryLegalClauses(
      [{ n: "PRIMERA", t: "Base" }],
      { clientProvidesAudio: false, isCustomLegalText: false, isHappening: true }
    )
    assert.ok(happeningClauses.some((c) => c.n === "VIGÉSIMA PRIMERA" && c.t === REPERTOIRE_IDENTITY_CLAUSE))

    // 3) Texto legal personalizado con clientProvidesAudio = true
    const customClauses = appendMandatoryLegalClauses(
      [{ n: "", t: "PRIMERA.- Texto personalizado" }],
      { clientProvidesAudio: true, isCustomLegalText: true, isHappening: false }
    )
    assert.ok(customClauses.some((c) => c.t.includes(CLIENT_AUDIO_CLAUSE_TITLE)))
    assert.ok(customClauses.some((c) => c.t === REPERTOIRE_IDENTITY_CLAUSE))
    assert.ok(CLIENT_AUDIO_EXCLUSION_CLAUSE.includes("responsabilidad total"))
    assert.ok(REPERTOIRE_IDENTITY_CLAUSE.includes("no grupo versátil"))

    // 4) Generación real de PDF en variantes estándar, audio cliente, happening y custom
    const variants: Array<{ data: FunnelData; opts: Parameters<typeof generateContractPdf>[2] }> = [
      { data: buildFunnelFixture({ clientProvidesAudio: false }), opts: { includeLegal: true } },
      { data: buildFunnelFixture({ clientProvidesAudio: true }), opts: { includeLegal: true } },
      {
        data: buildFunnelFixture({ packageId: "happening-1", packageName: "Happening Live", clientProvidesAudio: true }),
        opts: { includeLegal: true, contractType: "happening" },
      },
      {
        data: buildFunnelFixture({ clientProvidesAudio: true }),
        opts: { includeLegal: true, contractLegalText: "PRIMERA.- Contrato custom {{cliente}}" },
      },
    ]

    for (const variant of variants) {
      const pdfBytes = await generateContractPdf(variant.data, variant.data.shortId, variant.opts)
      assert.ok(pdfBytes.length > 2000)
      const loaded = await PDFDocument.load(pdfBytes)
      assert.ok(loaded.getPageCount() >= 2)
    }
  })

  it("resolveMusicianGigTemplateData expone AUDIO PROVISTO POR EL CLIENTE y preferencias musicales sin filtrar adminNote", () => {
    const songsById = new Map([
      ["s1", { title: "Persiana Americana", artist: "Soda Stereo" }],
      ["s2", { title: "Matador", artist: "Cadillacs" }],
    ])
    const data = resolveMusicianGigTemplateData({
      musicianName: "Carlos",
      confirmLink: "https://vendetta.mx/c/m1-e1",
      formattedDate: "28 de diciembre",
      booking: {
        shortId: "VND-SHLD",
        clientName: "Mariana González",
        clientProvidesAudio: true,
        preferredGenres: JSON.stringify(["Rock en tu Idioma", "Ska"]),
        mustPlaySongIds: JSON.stringify(["s1"]),
        doNotPlaySongIds: JSON.stringify(["s2"]),
        musicianNotes: "🚨 Nueva solicitud de cotización [VND-SHLD]. Pendiente de aprobación técnica y definición de precio por el administrador.",
        address: "Hacienda San José",
        city: "Metepec",
        state: "Estado de México",
      },
      songsById,
    })

    assert.equal(data.audioMode, "client")
    assert.ok(data.audioLabel.includes("PROVISTO POR EL CLIENTE"))
    assert.equal(data.notes, "Ninguna")
    assert.ok(data.musicPreferencesSection.includes("Persiana Americana (Soda Stereo)"))
    assert.ok(data.musicPreferencesSection.includes("Matador (Cadillacs)"))

    const msg = parseTemplate(MUSICIAN_GIG_DEFAULT_TEMPLATE, data)
    assert.ok(msg.includes("PROVISTO POR EL CLIENTE"))
    assert.ok(msg.includes("Persiana Americana (Soda Stereo)"))
    assert.ok(!msg.includes("Pendiente de aprobación técnica"))
  })

  it("planLegacyCatalogNormalization corrige Título <-> Artista, clasifica en 5 géneros oficiales y depura duplicados/cumbia", () => {
    const plan = planLegacyCatalogNormalization([
      { id: "1", title: "Caifanes", artist: "Afuera", genre: "Pop", era: "Actual", status: "active" },
      { id: "2", title: "Take on me", artist: "A ha", genre: "Pop", era: "80's", status: "active" },
      { id: "3", title: "Canned Heat", artist: "Jamiroquai", genre: "", era: null, status: "active" },
      { id: "4", title: "Canned Heat", artist: "Jamiroquai", genre: "", era: null, status: "active" },
      { id: "5", title: "Selena", artist: "Como la flor", genre: "Pop", era: "Actual", status: "active" },
      { id: "6", title: "Panteón Rococó", artist: "La dosis perfecta", genre: "Pop", era: "Actual", status: "active" },
    ])

    assert.equal(plan.deleteIds.length, 1)
    assert.equal(plan.deleteIds[0], "4")

    const caifanes = plan.updates.find((u) => u.id === "1")!
    assert.equal(caifanes.title, "Afuera")
    assert.equal(caifanes.artist, "Caifanes")
    assert.equal(caifanes.genre, "Rock en tu Idioma")
    assert.equal(caifanes.status, "active")

    const aha = plan.updates.find((u) => u.id === "2")!
    assert.equal(aha.title, "Take On Me")
    assert.equal(aha.artist, "a-ha")
    assert.equal(aha.genre, "80s/90s")

    const canned = plan.updates.find((u) => u.id === "3")!
    assert.equal(canned.title, "Canned Heat")
    assert.equal(canned.artist, "Jamiroquai")
    assert.equal(canned.genre, "Disco")

    const selenaCumbia = plan.updates.find((u) => u.id === "5")!
    assert.equal(selenaCumbia.status, "inactive")

    const panteon = plan.updates.find((u) => u.id === "6")!
    assert.equal(panteon.title, "La dosis perfecta")
    assert.equal(panteon.artist, "Panteón Rococó")
    assert.equal(panteon.genre, "Ska")
  })

  it("planBulkCatalogReplacement elimina canciones fuera de la nueva lista y conserva/archiva referencias históricas", () => {
    const incoming = parseBulkSongsInput([
      "Persiana Americana,Soda Stereo,Rock en tu Idioma",
      "Take On Me,a-ha,80s/90s",
    ].join("\n"))

    const plan = planBulkCatalogReplacement(
      [
        { id: "keep-1", title: "Persiana Americana", artist: "Soda Stereo", genre: "Rock en tu Idioma", era: "80s", status: "inactive", isReferenced: false },
        { id: "old-unref", title: "Prende la luz", artist: "Plástiko", genre: "Ska", era: "2000s", status: "active", isReferenced: false },
        { id: "old-ref", title: "Tema Histórico", artist: "Banda X", genre: "80s/90s", era: "80s", status: "active", isReferenced: true },
      ],
      incoming
    )

    assert.equal(plan.toUpdate.length, 1)
    assert.equal(plan.toUpdate[0].id, "keep-1")
    assert.equal(plan.toCreate.length, 1)
    assert.equal(plan.toCreate[0].title, "Take On Me")
    assert.deepEqual(plan.toDeleteIds, ["old-unref"])
    assert.deepEqual(plan.toDeactivateIds, ["old-ref"])
  })

  it("parseOfficialRepertoireCsv valida las 163 canciones oficiales en UTF-8 y conserva Take On Me intacto", () => {
    const rows = parseOfficialRepertoireCsv()
    assert.equal(rows.length, 163)

    const takeOnMe = rows.find((r) => r.title === "Take On Me")
    assert.ok(takeOnMe)
    assert.equal(takeOnMe.artist, "a-ha")
    assert.equal(takeOnMe.genre, "80s/90s")
    assert.equal(takeOnMe.internalSet, "Pop 80s Inglés")

    for (const row of rows) {
      assert.ok(OFFICIAL_GENRES.includes(row.genre))
      assert.ok(row.internalSet.length > 0)
    }
  })
})
