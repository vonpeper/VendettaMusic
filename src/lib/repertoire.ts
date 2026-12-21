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
  const full = text.toLowerCase()
  if (
    full.includes("disco") ||
    full.includes("bee gees") ||
    full.includes("abba") ||
    full.includes("jamiroquai") ||
    full.includes("donna summer") ||
    full.includes("earth, wind") ||
    full.includes("earth wind") ||
    full.includes("kool & the gang") ||
    full.includes("gloria gaynor")
  ) {
    return "Disco"
  }
  if (
    full.includes("ska") ||
    full.includes("cadillacs") ||
    full.includes("panteón") ||
    full.includes("panteon") ||
    full.includes("inspector") ||
    full.includes("decadentes") ||
    full.includes("maldita vecindad")
  ) {
    return "Ska"
  }
  if (
    full.includes("soda") ||
    full.includes("caifanes") ||
    full.includes("enanitos") ||
    full.includes("hombres g") ||
    full.includes("maná") ||
    full.includes("mana") ||
    full.includes("aterciopelados") ||
    full.includes("fobia") ||
    full.includes("café tacvba") ||
    full.includes("cafe tacvba") ||
    full.includes("zoe") ||
    full.includes("zoé") ||
    full.includes("molotov") ||
    full.includes("miguel mateos") ||
    full.includes("duncan dhu") ||
    full.includes("alejandra guzm") ||
    full.includes("rock en tu idioma")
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
    full.includes("dua lipa") ||
    full.includes("bruno mars") ||
    full.includes("franz ferdinand") ||
    full.includes("stroke") ||
    full.includes("amy winehouse") ||
    full.includes("foo fighters")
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
