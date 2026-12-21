export const OFFICIAL_GENRES = [
  "Rock en tu Idioma",
  "80s/90s",
  "Ska",
  "Disco",
  "2000s",
] as const

export type OfficialGenre = (typeof OFFICIAL_GENRES)[number]

export const NON_VERSATILE_EXCLUSIONS = [
  "Cumbia",
  "Banda / Regional",
  "Norteño",
  "Reguetón",
  "Salsa / Merengue",
  "Formato versátil / Pistas",
] as const

export const OFFICIAL_GENRE_DESCRIPTIONS: Record<OfficialGenre, string> = {
  "Rock en tu Idioma": "Clásicos en español de Soda Stereo, Caifanes, Enanitos Verdes, Maná, Hombres G y más.",
  "80s/90s": "Himnos de Pop & Rock anglo de los 80s y 90s para encender la pista.",
  "Ska": "Energía festiva de Los Fabulosos Cadillacs, Panteón Rococó, Inspector y Auténticos Decadentes.",
  "Disco": "Groove bailable de los 70s/80s: Bee Gees, Earth Wind & Fire, Donna Summer, Jamiroquai.",
  "2000s": "Pop-Rock, Indie y hits dosmileros en vivo: The Killers, Maroon 5, Coldplay, Belanova y más.",
}

const GENRE_LOOKUP = new Map<string, OfficialGenre>(
  OFFICIAL_GENRES.map((g) => [g.toLowerCase(), g])
)

/**
 * Normaliza un género contra la lista cerrada oficial.
 * Si no pertenece a OFFICIAL_GENRES devuelve null (nunca admite géneros versátiles/ajenos).
 */
export function normalizeOfficialGenre(raw?: string | null): OfficialGenre | null {
  if (!raw) return null
  const clean = raw.trim().toLowerCase()
  return GENRE_LOOKUP.get(clean) ?? null
}

/**
 * Heurística cerrada sobre los 5 géneros oficiales para importación masiva.
 * Nunca asigna Reguetón, Tropical ni Pop genérico fuera del catálogo oficial.
 */
export function classifyOfficialGenreHeuristic(text: string): OfficialGenre {
  const full = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
  if (
    full.includes("disco") ||
    full.includes("bee gees") ||
    full.includes("abba") ||
    full.includes("jamiroquai") ||
    full.includes("canned heat") ||
    full.includes("donna summer") ||
    full.includes("earth, wind") ||
    full.includes("earth wind") ||
    full.includes("kool & the gang") ||
    full.includes("gloria gaynor") ||
    full.includes("don't start now") ||
    full.includes("dua lipa") ||
    full.includes("blinding lights") ||
    full.includes("the weeknd") ||
    full.includes("amigos invisibles")
  ) {
    return "Disco"
  }
  if (
    full.includes("ska") ||
    full.includes("cadillacs") ||
    full.includes("panteon") ||
    full.includes("inspector") ||
    full.includes("decadentes") ||
    full.includes("maldita vecindad") ||
    full.includes("plastiko")
  ) {
    return "Ska"
  }
  if (
    full.includes("soda") ||
    full.includes("caifanes") ||
    full.includes("enanitos") ||
    full.includes("hombres g") ||
    full.includes("mana") ||
    full.includes("aterciopelados") ||
    full.includes("fobia") ||
    full.includes("cafe tacuba") ||
    full.includes("cafe tacvba") ||
    full.includes("zoe") ||
    full.includes("molotov") ||
    full.includes("miguel mateos") ||
    full.includes("duncan dhu") ||
    full.includes("alejandra guzm") ||
    full.includes("rock en tu idioma") ||
    full.includes("dld") ||
    full.includes("division minuscula") ||
    full.includes("elefante") ||
    full.includes("heroes del silencio") ||
    full.includes("amantes de lola") ||
    full.includes("rostros ocultos") ||
    full.includes("gusana ciega") ||
    full.includes("la cuca") ||
    full.includes("jumbo") ||
    full.includes("genitallica") ||
    full.includes("pxndx") ||
    full.includes("moderatto") ||
    full.includes("pito perez") ||
    full.includes("jarabe de palo") ||
    full.includes("la union") ||
    full.includes("lobo hombre") ||
    full.includes("los bunkers") ||
    full.includes("benny ibarra") ||
    full.includes("erick rubin") ||
    full.includes("flans") ||
    full.includes("timbiriche") ||
    full.includes("emmanuel") ||
    full.includes("magneto") ||
    full.includes("ov7") ||
    full.includes("luis miguel") ||
    full.includes("gloria trevi") ||
    full.includes("medley chicas cocodrilo")
  ) {
    return "Rock en tu Idioma"
  }
  if (
    full.includes("2000") ||
    full.includes("killers") ||
    full.includes("maroon 5") ||
    full.includes("coldplay") ||
    full.includes("audioslave") ||
    full.includes("belanova") ||
    full.includes("bruno mars") ||
    full.includes("locked out of heaven") ||
    full.includes("franz ferdinand") ||
    full.includes("stroke") ||
    full.includes("amy winehouse") ||
    full.includes("foo fighters") ||
    full.includes("blink 182") ||
    full.includes("evanescence") ||
    full.includes("hoobastank") ||
    full.includes("keane") ||
    full.includes("kings of leon") ||
    full.includes("linkin park") ||
    full.includes("muse") ||
    full.includes("rhcp") ||
    full.includes("red hot") ||
    full.includes("robbie williams") ||
    full.includes("the rasmus") ||
    full.includes("the calling") ||
    full.includes("queens of the stone age") ||
    full.includes("system of a down") ||
    full.includes("weezer") ||
    full.includes("gorillaz") ||
    full.includes("alien ant farm") ||
    full.includes("creed") ||
    full.includes("jet") ||
    full.includes("santana") ||
    full.includes("maneskin") ||
    full.includes("miley cyrus") ||
    full.includes("sia") ||
    full.includes("shakira") ||
    full.includes("bacilos") ||
    full.includes("jesse & joy") ||
    full.includes("oreja de van gogh") ||
    full.includes("quinta estacion") ||
    full.includes("paty cantu") ||
    full.includes("maria jose") ||
    full.includes("paulina rubio") ||
    full.includes("nikki clan") ||
    full.includes("rbd") ||
    full.includes("reik") ||
    full.includes("ricky martin") ||
    full.includes("sin bandera") ||
    full.includes("mon laferte") ||
    full.includes("lasso") ||
    full.includes("sebastian yatra") ||
    full.includes("yuridia") ||
    full.includes("ha ash") ||
    full.includes("medley juanes")
  ) {
    return "2000s"
  }
  return "80s/90s"
}

export interface ParsedBulkSong {
  title: string
  artist: string
  genre: OfficialGenre
  era: string
}

function defaultEraForGenre(genre: OfficialGenre): string {
  switch (genre) {
    case "Disco":
      return "70s/80s"
    case "80s/90s":
      return "80s/90s"
    case "2000s":
      return "2000s"
    case "Rock en tu Idioma":
      return "80s/90s"
    case "Ska":
      return "90s/2000s"
  }
}

/**
 * Parsea listas de canciones por línea (CSV `Titulo,Artista,Genero` o texto `Titulo - Artista`).
 * Soporta invertir Título <-> Artista cuando la fuente viene en orden `Artista - Canción`.
 */
export function parseBulkSongsInput(
  raw: string,
  options: { defaultGenre?: OfficialGenre; swapTitleArtist?: boolean } = {}
): ParsedBulkSong[] {
  const lines = (raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const parsed: ParsedBulkSong[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // Saltar encabezados CSV comunes en la primera línea
    if (i === 0 && /^(title|t[ií]tulo)[,;|]/i.test(line)) {
      continue
    }

    let col1 = ""
    let col2 = ""
    let col3 = ""

    if (line.includes(",") && !line.includes(" - ")) {
      const parts = line.split(",").map((p) => p.replace(/^["']|["']$/g, "").trim())
      col1 = parts[0] || ""
      col2 = parts[1] || ""
      col3 = parts[2] || ""
    } else if (line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim())
      col1 = parts[0] || ""
      col2 = parts[1] || ""
      col3 = parts[2] || ""
    } else if (line.includes(";")) {
      const parts = line.split(";").map((p) => p.trim())
      col1 = parts[0] || ""
      col2 = parts[1] || ""
      col3 = parts[2] || ""
    } else if (line.includes(" - ")) {
      const parts = line.split(" - ")
      col1 = parts[0].trim()
      col2 = parts.slice(1).join(" - ").trim()
    } else if (line.includes("-")) {
      const parts = line.split("-")
      col1 = parts[0].trim()
      col2 = parts.slice(1).join("-").trim()
    } else if (/\s+by\s+/i.test(line)) {
      const parts = line.split(/\s+by\s+/i)
      col1 = parts[0].trim()
      col2 = parts.slice(1).join(" by ").trim()
    } else {
      col1 = line
      col2 = "Vendetta"
    }

    const title = options.swapTitleArtist && col2 ? col2 : col1
    const artist = options.swapTitleArtist && col2 ? col1 : col2 || "Desconocido"

    if (!title) continue

    const explicitGenre = normalizeOfficialGenre(col3)
    const genre =
      explicitGenre ||
      options.defaultGenre ||
      classifyOfficialGenreHeuristic(`${title} ${artist}`)

    parsed.push({
      title,
      artist,
      genre,
      era: defaultEraForGenre(genre),
    })
  }

  return parsed
}

export interface CatalogSongLite {
  id: string
  title: string
  artist: string
  genre?: string | null
  status?: string | null
}

export interface MusicPreferencesPayload {
  preferredGenres: OfficialGenre[]
  mustPlaySongIds: string[]
  doNotPlaySongIds: string[]
}

export const MAX_MUST_PLAY_SONGS = 5
export const MAX_DO_NOT_PLAY_SONGS = 15

/**
 * Sanitiza preferencias musicales del cliente:
 * - Solo géneros dentro de OFFICIAL_GENRES.
 * - Solo IDs de canciones activas (`status === "active"`) cuyo género pertenezca a OFFICIAL_GENRES.
 * - Máximo 5 canciones imperdibles y sin traslape con "No tocar".
 */
export function sanitizeMusicPreferencesInput(
  input: {
    preferredGenres?: unknown
    mustPlaySongIds?: unknown
    doNotPlaySongIds?: unknown
  },
  catalogSongs: CatalogSongLite[]
): MusicPreferencesPayload {
  const validSongMap = new Map<string, CatalogSongLite>()
  for (const song of catalogSongs) {
    if (song.status === "active" && normalizeOfficialGenre(song.genre)) {
      validSongMap.set(song.id, song)
    }
  }

  const rawGenres = Array.isArray(input.preferredGenres) ? input.preferredGenres : []
  const preferredGenres: OfficialGenre[] = []
  const seenGenres = new Set<OfficialGenre>()
  for (const g of rawGenres) {
    const normalized = typeof g === "string" ? normalizeOfficialGenre(g) : null
    if (normalized && !seenGenres.has(normalized)) {
      seenGenres.add(normalized)
      preferredGenres.push(normalized)
    }
  }

  const rawMust = Array.isArray(input.mustPlaySongIds) ? input.mustPlaySongIds : []
  const mustPlaySongIds: string[] = []
  const seenMust = new Set<string>()
  for (const id of rawMust) {
    if (typeof id === "string" && validSongMap.has(id) && !seenMust.has(id)) {
      seenMust.add(id)
      mustPlaySongIds.push(id)
      if (mustPlaySongIds.length >= MAX_MUST_PLAY_SONGS) break
    }
  }

  const rawAvoid = Array.isArray(input.doNotPlaySongIds) ? input.doNotPlaySongIds : []
  const doNotPlaySongIds: string[] = []
  const seenAvoid = new Set<string>()
  for (const id of rawAvoid) {
    if (
      typeof id === "string" &&
      validSongMap.has(id) &&
      !seenMust.has(id) &&
      !seenAvoid.has(id)
    ) {
      seenAvoid.add(id)
      doNotPlaySongIds.push(id)
      if (doNotPlaySongIds.length >= MAX_DO_NOT_PLAY_SONGS) break
    }
  }

  return {
    preferredGenres,
    mustPlaySongIds,
    doNotPlaySongIds,
  }
}

export function safeParseStringArray(raw?: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
  } catch {
    return []
  }
}

export function parseStoredMusicPreferences(source?: {
  preferredGenres?: string | null
  mustPlaySongIds?: string | null
  doNotPlaySongIds?: string | null
} | null): MusicPreferencesPayload {
  const rawGenres = safeParseStringArray(source?.preferredGenres)
  const preferredGenres = rawGenres
    .map((g) => normalizeOfficialGenre(g))
    .filter((g): g is OfficialGenre => g !== null)

  return {
    preferredGenres: Array.from(new Set(preferredGenres)),
    mustPlaySongIds: Array.from(new Set(safeParseStringArray(source?.mustPlaySongIds))).slice(
      0,
      MAX_MUST_PLAY_SONGS
    ),
    doNotPlaySongIds: Array.from(new Set(safeParseStringArray(source?.doNotPlaySongIds))).slice(
      0,
      MAX_DO_NOT_PLAY_SONGS
    ),
  }
}

export function formatMusicPreferencesSummary(
  prefs: MusicPreferencesPayload,
  songsById: Map<string, { title: string; artist: string }>
): {
  genresLabel: string
  mustPlayLabels: string[]
  doNotPlayLabels: string[]
  hasAny: boolean
  whatsappBlock: string
} {
  const mustPlayLabels = prefs.mustPlaySongIds
    .map((id) => songsById.get(id))
    .filter((s): s is { title: string; artist: string } => Boolean(s))
    .map((s) => `${s.title} (${s.artist})`)

  const doNotPlayLabels = prefs.doNotPlaySongIds
    .map((id) => songsById.get(id))
    .filter((s): s is { title: string; artist: string } => Boolean(s))
    .map((s) => `${s.title} (${s.artist})`)

  const genresLabel = prefs.preferredGenres.join(", ")
  const hasAny =
    prefs.preferredGenres.length > 0 ||
    mustPlayLabels.length > 0 ||
    doNotPlayLabels.length > 0

  const lines: string[] = []
  if (genresLabel) lines.push(`• Géneros prioritarios: ${genresLabel}`)
  if (mustPlayLabels.length > 0) lines.push(`• Imperdibles: ${mustPlayLabels.join(" | ")}`)
  if (doNotPlayLabels.length > 0) lines.push(`• No tocar: ${doNotPlayLabels.join(" | ")}`)

  const whatsappBlock =
    lines.length > 0 ? `\n🎶 *Preferencias del Cliente:*\n${lines.join("\n")}` : ""

  return {
    genresLabel,
    mustPlayLabels,
    doNotPlayLabels,
    hasAny,
    whatsappBlock,
  }
}

export interface LegacySongRow {
  id: string
  title: string
  artist: string
  genre?: string | null
  era?: string | null
  status?: string | null
  isReferenced?: boolean
}

export interface NormalizedSongUpdate {
  id: string
  title: string
  artist: string
  genre: OfficialGenre
  era: string
  status: "active" | "inactive"
}

const NON_SWAPPED_TITLE_PREFIXES = [
  "canned heat",
  "take on me",
  "estés en donde estés",
  "estes en donde estes",
  "all the love",
]

function isExcludedVersatileOrBrokenRow(title: string, artist: string): boolean {
  const combined = `${title} ${artist}`.toLowerCase()
  if (combined.includes("como la flor")) return true // Cumbia fuera de Pop & Rock
  if (title.trim().toLowerCase() === "ha" && artist.trim().toLowerCase() === "ash") return true
  if (artist.trim().toLowerCase() === "desconocido") return true
  return false
}

function cleanLegacyArtistSongOrder(rawTitle: string, rawArtist: string): { title: string; artist: string } {
  const t = (rawTitle || "").trim()
  const a = (rawArtist || "").trim()
  if (!t || !a) return { title: t, artist: a }

  const lowerT = t.toLowerCase()
  const lowerA = a.toLowerCase()

  if (
    lowerT.startsWith("medley") ||
    lowerA.includes("vendetta") ||
    lowerA === "desconocido" ||
    NON_SWAPPED_TITLE_PREFIXES.some((prefix) => lowerT.startsWith(prefix))
  ) {
    return {
      title: lowerT === "take on me" && lowerA === "a ha" ? "Take On Me" : t,
      artist: lowerA === "a ha" ? "a-ha" : a,
    }
  }

  // En el catálogo heredado de Vendetta, la importación original guardó Artista en title y Canción en artist
  return {
    title: a,
    artist: t,
  }
}

/**
 * Planifica de forma pura e idempotente el saneamiento de canciones heredadas:
 * 1) Corrige filas con Artista guardado en `title` y Canción en `artist`.
 * 2) Asigna uno de los 5 géneros oficiales y marca como `inactive` temas ajenos (ej. cumbia).
 * 3) Detecta IDs duplicados seguros para eliminar (conservando referencias si existen).
 */
export function planLegacyCatalogNormalization(rows: LegacySongRow[]): {
  updates: NormalizedSongUpdate[]
  deleteIds: string[]
} {
  const updates: NormalizedSongUpdate[] = []
  const deleteIds: string[] = []
  const seenKeys = new Set<string>()

  for (const row of rows) {
    const fixedOrder =
      normalizeOfficialGenre(row.genre) && row.title !== "Selena"
        ? { title: row.title.trim(), artist: row.artist.trim() }
        : cleanLegacyArtistSongOrder(row.title, row.artist)

    const dedupeKey = `${fixedOrder.title
      .toLowerCase()
      .replace(/[.,&]/g, " ")
      .replace(/\s+/g, " ")
      .trim()}::${fixedOrder.artist
      .toLowerCase()
      .replace(/[.,&]/g, " ")
      .replace(/\band\b/g, "")
      .replace(/\s+/g, " ")
      .trim()}`

    if (seenKeys.has(dedupeKey)) {
      if (!row.isReferenced) {
        deleteIds.push(row.id)
      } else {
        updates.push({
          id: row.id,
          title: fixedOrder.title,
          artist: fixedOrder.artist,
          genre:
            normalizeOfficialGenre(row.genre) ||
            classifyOfficialGenreHeuristic(`${fixedOrder.title} ${fixedOrder.artist}`),
          era: row.era || defaultEraForGenre(classifyOfficialGenreHeuristic(`${fixedOrder.title} ${fixedOrder.artist}`)),
          status: "inactive",
        })
      }
      continue
    }
    seenKeys.add(dedupeKey)

    const genre =
      normalizeOfficialGenre(row.genre) ||
      classifyOfficialGenreHeuristic(`${fixedOrder.title} ${fixedOrder.artist}`)
    const status: "active" | "inactive" = isExcludedVersatileOrBrokenRow(
      fixedOrder.title,
      fixedOrder.artist
    )
      ? "inactive"
      : row.status === "inactive"
        ? "inactive"
        : "active"

    updates.push({
      id: row.id,
      title: fixedOrder.title,
      artist: fixedOrder.artist,
      genre,
      era: row.era && row.era !== "Actual" ? row.era : defaultEraForGenre(genre),
      status,
    })
  }

  return { updates, deleteIds }
}

function catalogSongKey(title: string, artist: string): string {
  return `${title.trim().replace(/\s+/g, " ").toLowerCase()}::${artist.trim().replace(/\s+/g, " ").toLowerCase()}`
}

export interface BulkReplacementPlan {
  toUpdate: Array<{
    id: string
    title: string
    artist: string
    genre: OfficialGenre
    era: string
  }>
  toCreate: ParsedBulkSong[]
  toDeactivateIds: string[]
  toDeleteIds: string[]
  skippedDuplicates: number
}

/**
 * Planifica un reemplazo total del catálogo a partir de una lista nueva:
 * conserva IDs existentes que coinciden con la lista nueva, da de baja/elimina
 * las canciones anteriores que ya no aparecen y agrega las nuevas.
 */
export function planBulkCatalogReplacement(
  existingRows: LegacySongRow[],
  incomingSongs: ParsedBulkSong[]
): BulkReplacementPlan {
  const existingByKey = new Map<string, LegacySongRow[]>()
  for (const row of existingRows) {
    const key = catalogSongKey(row.title, row.artist)
    const bucket = existingByKey.get(key)
    if (bucket) {
      bucket.push(row)
    } else {
      existingByKey.set(key, [row])
    }
  }

  const seenIncomingKeys = new Set<string>()
  const keptIds = new Set<string>()
  const toUpdate: BulkReplacementPlan["toUpdate"] = []
  const toCreate: ParsedBulkSong[] = []
  let skippedDuplicates = 0

  for (const song of incomingSongs) {
    const key = catalogSongKey(song.title, song.artist)
    if (seenIncomingKeys.has(key)) {
      skippedDuplicates++
      continue
    }
    seenIncomingKeys.add(key)

    const matches = existingByKey.get(key)
    if (matches && matches.length > 0) {
      const keeper = matches.find((m) => m.isReferenced) || matches[0]
      keptIds.add(keeper.id)
      toUpdate.push({
        id: keeper.id,
        title: song.title.trim(),
        artist: song.artist.trim(),
        genre: song.genre,
        era: song.era,
      })
    } else {
      toCreate.push(song)
    }
  }

  const toDeactivateIds: string[] = []
  const toDeleteIds: string[] = []

  for (const row of existingRows) {
    if (keptIds.has(row.id)) continue
    if (row.isReferenced) {
      toDeactivateIds.push(row.id)
    } else {
      toDeleteIds.push(row.id)
    }
  }

  return {
    toUpdate,
    toCreate,
    toDeactivateIds,
    toDeleteIds,
    skippedDuplicates,
  }
}
