import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { createClient, type Client } from "@libsql/client"
import { OFFICIAL_GENRES, type OfficialGenre } from "./repertoire"

export const OFFICIAL_REPERTOIRE_WHITELIST_ID = "official_repertoire_whitelist_20261221_v1"

const OFFICIAL_GENRE_SET = new Set<string>(OFFICIAL_GENRES)

export const OFFICIAL_REPERTOIRE_CSV = `title,artist,genre,era,language,internalSet
I Want to Break Free,Queen,80s/90s,80s,EN,Set Rock Clásico
We Are the Champions,Queen,80s/90s,70s,EN,Set Rock Clásico
We Will Rock You,Queen,80s/90s,70s,EN,Set Rock Clásico
Roadhouse Blues,The Doors,80s/90s,70s,EN,Set Rock Clásico
Another Brick in the Wall,Pink Floyd,80s/90s,70s,EN,Set Rock Clásico
Everybody Wants to Rule the World,Tears for Fears,80s/90s,80s,EN,Set Rock Clásico
Hysteria,Def Leppard,80s/90s,80s,EN,Set Rock Clásico
Medley: One Way or Another / I Love Rock 'n' Roll,Blondie / Joan Jett,80s/90s,80s,EN,Set Rock Clásico
Venus,Shocking Blue,80s/90s,70s,EN,Set Rock Clásico
What's Up?,4 Non Blondes,80s/90s,90s,EN,Set Rock Clásico
Don't Speak,No Doubt,80s/90s,90s,EN,Set Rock Clásico
Zombie,The Cranberries,80s/90s,90s,EN,Set Rock Clásico
Hotel California,Eagles,80s/90s,70s,EN,Set Rock Clásico
(I Can't Get No) Satisfaction,The Rolling Stones,80s/90s,60s,EN,Set Rock Clásico
Have You Ever Seen the Rain,Creedence Clearwater Revival,80s/90s,70s,EN,Set Rock Clásico
Sweet Child O' Mine,Guns N' Roses,80s/90s,80s,EN,Set Rock Clásico
La Grange,ZZ Top,80s/90s,70s,EN,Set Rock Clásico
Don't Stop Believin',Journey,80s/90s,80s,EN,Set Rock Clásico
Highway to Hell,AC/DC,80s/90s,70s,EN,Set Rock Clásico
With or Without You,U2,80s/90s,80s,EN,Set Rock Clásico
Paranoid,Black Sabbath,80s/90s,70s,EN,Set Rock Clásico
It's My Life,Bon Jovi,2000s,2000s,EN,Set Rock Clásico
Medley: Livin' on a Prayer / I Was Made for Lovin' You,Bon Jovi / KISS,80s/90s,80s,EN,Set Rock Clásico
Come Together,The Beatles,80s/90s,60s,EN,Set Rock Clásico
Twist and Shout,The Beatles,80s/90s,60s,EN,Set Rock Clásico
Enter Sandman,Metallica,80s/90s,90s,EN,Set Rock Clásico
Whiskey in the Jar,Metallica,80s/90s,90s,EN,Set Rock Clásico
Creep,Radiohead,80s/90s,90s,EN,Set Rock Clásico
Never Gonna Give You Up,Rick Astley,80s/90s,80s,EN,Pop 80s Inglés
Your Love,The Outfield,80s/90s,80s,EN,Pop 80s Inglés
Take On Me,a-ha,80s/90s,80s,EN,Pop 80s Inglés
Maniac,Michael Sembello,80s/90s,80s,EN,Pop 80s Inglés
Dancing Queen,ABBA,Disco,70s,EN,Pop 80s Inglés
I Wanna Dance with Somebody,Whitney Houston,80s/90s,80s,EN,Pop 80s Inglés
Hopelessly Devoted to You,Olivia Newton-John,80s/90s,70s,EN,Pop 80s Inglés
Last Christmas,Wham!,80s/90s,80s,EN,Pop 80s Inglés
September,Earth Wind & Fire,Disco,70s,EN,Disco
Selena Disco Medley: I Will Survive / Funkytown / Last Dance / The Hustle / On the Radio,Varios (Disco),Disco,70s,EN,Disco
Last Train to London,Electric Light Orchestra (ELO),Disco,70s,EN,Disco
Medley: Hey Güera / Mío / Dr. Psiquiatra / Es por Amor / Viviendo de Noche,Varios (Pop Español),80s/90s,90s,ES,Pop Español Señoras
Ya Te Olvidé,Yuridia,2000s,2010s,ES,Pop Español Señoras
El Sol No Regresa,La Quinta Estación,2000s,2000s,ES,Pop Español Señoras
Tu Falta de Querer,Mon Laferte,2000s,2010s,ES,Pop Español Señoras
Prefiero Ser Su Amante,María José,2000s,2010s,ES,Pop Español Señoras
Lo Que Tenías Conmigo,María José,2000s,2010s,ES,Pop Español Señoras
Mírala Míralo,Alejandra Guzmán,Rock en tu Idioma,90s,ES,Pop Español Señoras
Loca,Alejandra Guzmán,Rock en tu Idioma,90s,ES,Pop Español Señoras
Hacer el Amor con Otro,Alejandra Guzmán,Rock en tu Idioma,90s,ES,Pop Español Señoras
Todos Me Miran,Gloria Trevi,2000s,2000s,ES,Pop Español Señoras
Las Mil y Una Noches,Flans,80s/90s,80s,ES,Pop Español Señoras
Inevitable,Shakira,80s/90s,90s,ES,Pop Español Señoras
Si Te Vas,Shakira,80s/90s,90s,ES,Pop Español Señoras
Ciega Sordomuda,Shakira,80s/90s,90s,ES,Pop Español Señoras
Pies Descalzos Sueños Blancos,Shakira,80s/90s,90s,ES,Pop Español Señoras
Antología,Shakira,80s/90s,90s,ES,Pop Español Señoras
El Recuento de los Daños,Gloria Trevi,80s/90s,90s,ES,Pop Español Señoras
La Gata Bajo la Lluvia,Rocío Dúrcal,80s/90s,80s,ES,Pop Español Señoras
Medley: El Eco de Tu Voz / Piérdeme el Respeto,Playa Limbo,2000s,2000s,ES,Pop Español Señoras
La Chica de Humo,Emmanuel,80s/90s,80s,ES,Pop Español Señoras
Medley: Chicas Cocodrilo / En Algún Lugar / Persiana Americana / El Duelo,Varios (Rock en Español),Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
Cuando Seas Grande,Miguel Mateos,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
De Música Ligera,Soda Stereo,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Afuera,Caifanes,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Viento,Caifanes,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
Aquí No Es Así,Caifanes,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Guitarras Blancas,Enanitos Verdes,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
Lamento Boliviano,Enanitos Verdes,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Luz de Día,Enanitos Verdes,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Tu Cárcel,Enanitos Verdes,Rock en tu Idioma,2000s,ES,Pop/Rock Español 80s
Entre Dos Tierras,Héroes del Silencio,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
La Chispa Adecuada,Héroes del Silencio,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Lobo-Hombre en París,La Unión,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
Devuélveme a Mi Chica,Hombres G,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
El Final,Rostros Ocultos,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
Beber de Tu Sangre,Los Amantes de Lola,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Oye Mi Amor,Maná,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Clavado en un Bar,Maná,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Se Me Olvidó Otra Vez,Maná,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
La Flaca,Jarabe de Palo,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Eres,Café Tacvba,Rock en tu Idioma,2000s,ES,Pop/Rock Español 80s
Ingrata,Café Tacvba,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s
Triste Canción,El Tri,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
ADO,El Tri,Rock en tu Idioma,80s,ES,Pop/Rock Español 80s
Gimme the Power,Molotov,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s / Mole de Bar
Puto,Molotov,Rock en tu Idioma,90s,ES,Pop/Rock Español 80s / Mole de Bar
Frijolero,Molotov,Rock en tu Idioma,2000s,ES,Pop/Rock Español 80s / Mole de Bar
Mentiras,Los Amigos Invisibles,Rock en tu Idioma,2000s,ES,Pop/Rock Español 80s
Medley Timbiriche: Ámame Hasta con los Dientes / Con Todos Menos Conmigo,Timbiriche,80s/90s,80s,ES,Pop/Rock Español 80s
Culpable o No,Luis Miguel,80s/90s,80s,ES,Pop/Rock Español 80s
Rosa Pastel,Belanova,2000s,2000s,ES,Set 90s 2000
Por Ti,Belanova,2000s,2000s,ES,Set 90s 2000
Me Pregunto,Belanova,2000s,2000s,ES,Set 90s 2000
Inolvidable,Reik,2000s,2000s,ES,Set 90s 2000
Sabor a Chocolate,Elefante,Rock en tu Idioma,2000s,ES,Set 90s 2000
Así Es la Vida,Elefante,Rock en tu Idioma,2000s,ES,Set 90s 2000
Medley: El Abandonado / De la Noche a la Mañana,Elefante,Rock en tu Idioma,2000s,ES,Set 90s 2000
Cara Luna,Bacilos,2000s,2000s,ES,Set 90s 2000
Sirena,Sin Bandera,2000s,2000s,ES,Set 90s 2000
Dime Ven,Motel,2000s,2000s,ES,Set 90s 2000
Ya No Quiero,Jesse & Joy,2000s,2000s,ES,Set 90s 2000
Espacio Sideral,Jesse & Joy,2000s,2000s,ES,Set 90s 2000
Medley: Azúcar Amargo / TBC / Las de la Intuición,Varios (Pop),2000s,2000s,ES,Set 90s 2000
Medley Cristian Castro: Es Mejor Así / No Podrás,Cristian Castro,80s/90s,90s,ES,Set 90s 2000
Cielo,Benny Ibarra,80s/90s,90s,ES,Set 90s 2000
Te Quiero Tanto,OV7,80s/90s,90s,ES,Set 90s 2000
La Calle de las Sirenas,OV7,80s/90s,90s,ES,Set 90s 2000
Afortunadamente No Eres Tú,Paty Cantú,2000s,2010s,ES,Set 90s 2000
Vuela Vuela,Magneto,80s/90s,90s,ES,Set 90s 2000
Estés Donde Estés,Ha*Ash,2000s,2000s,ES,Set 90s 2000
Ni Una Sola Palabra,Paulina Rubio,2000s,2000s,ES,Set 90s 2000
Cuídate,La Oreja de Van Gogh,2000s,2000s,ES,Set 90s 2000
Medley Juanes: A Dios le Pido / La Camisa Negra / Me Enamora,Juanes,2000s,2000s,ES,Set 90s 2000
Tacones Rojos,Sebastián Yatra,2000s,Actual,ES,Pop Contemporáneo
Ojos Marrones,Lasso,2000s,Actual,ES,Pop Contemporáneo
Superestrella,Aitana,2000s,Actual,ES,Pop Contemporáneo
Be the One,Dua Lipa,2000s,Actual,EN,Pop Contemporáneo
Levitating,Dua Lipa,2000s,Actual,EN,Pop Contemporáneo
bad guy,Billie Eilish,2000s,Actual,EN,Pop Contemporáneo
Flowers,Miley Cyrus,2000s,Actual,EN,Pop Contemporáneo
As It Was,Harry Styles,2000s,Actual,EN,Pop Contemporáneo
El Son del Dolor,La Cuca,Rock en tu Idioma,90s,ES,Mole de Bar
Dixie,DLD,Rock en tu Idioma,2000s,ES,Mole de Bar
Pide al Tiempo,DLD,Rock en tu Idioma,2000s,ES,Mole de Bar
Mi Vida,DLD,Rock en tu Idioma,2010s,ES,Mole de Bar
Mi Lupita,Pito Pérez,Rock en tu Idioma,2000s,ES,Mole de Bar
Tornasol,La Gusana Ciega,Rock en tu Idioma,90s,ES,Mole de Bar
Nada,Zoé,Rock en tu Idioma,2000s,ES,Mole de Bar
Soñé,Zoé,Rock en tu Idioma,2000s,ES,Mole de Bar
Vía Láctea,Zoé,Rock en tu Idioma,2000s,ES,Mole de Bar
Borracho (fragmento),Genitallica,Rock en tu Idioma,2000s,ES,Mole de Bar
Ven Aquí,Los Bunkers,Rock en tu Idioma,2000s,ES,Mole de Bar
Las Luces de Esta Ciudad,División Minúscula,Rock en tu Idioma,2000s,ES,Mole de Bar
Los Malaventurados No Lloran,PXNDX,Rock en tu Idioma,2000s,ES,Mole de Bar
La Dosis Perfecta,Panteón Rococó,Ska,90s,ES,Set Ska
Arréglame el Alma,Panteón Rococó,Ska,2000s,ES,Set Ska
Mal Bicho,Los Fabulosos Cadillacs,Ska,90s,ES,Set Ska
Amargo Adiós,Inspector,Ska,2000s,ES,Set Ska
Pachuco,Maldita Vecindad,Ska,90s,ES,Set Ska
California Waiting,Kings of Leon,2000s,2000s,EN,Rocksito McCarthy's
Sex on Fire,Kings of Leon,2000s,2000s,EN,Rocksito McCarthy's
Otherside,Red Hot Chili Peppers,2000s,90s,EN,Rocksito McCarthy's
By the Way,Red Hot Chili Peppers,2000s,2000s,EN,Rocksito McCarthy's
Time Is Running Out,Muse,2000s,2000s,EN,Rocksito McCarthy's
Symphony of Destruction,Megadeth,80s/90s,90s,EN,Rocksito McCarthy's
Yellow Ledbetter,Pearl Jam,80s/90s,90s,EN,Rocksito McCarthy's
Even Flow,Pearl Jam,80s/90s,90s,EN,Rocksito McCarthy's
Iris,Goo Goo Dolls,80s/90s,90s,EN,Rocksito McCarthy's
All the Small Things,Blink-182,2000s,90s,EN,Rocksito McCarthy's
Toxicity,System of a Down,2000s,2000s,EN,Rocksito McCarthy's
Like a Stone,Audioslave,2000s,2000s,EN,Rocksito McCarthy's
Be Yourself,Audioslave,2000s,2000s,EN,Rocksito McCarthy's
My Sacrifice,Creed,2000s,2000s,EN,Rocksito McCarthy's
Are You Gonna Be My Girl,Jet,2000s,2000s,EN,Rocksito McCarthy's
Smooth Criminal,Alien Ant Farm,2000s,2000s,EN,Rocksito McCarthy's
Smells Like Teen Spirit,Nirvana,80s/90s,90s,EN,Rocksito McCarthy's
In the End,Linkin Park,2000s,2000s,EN,Rocksito McCarthy's
Bring Me to Life,Evanescence,2000s,2000s,EN,Rocksito McCarthy's
This Love,Maroon 5,2000s,2000s,EN,Rock/Pop Inglés 2000 y otros
Adventure of a Lifetime,Coldplay,2000s,2010s,EN,Rock/Pop Inglés 2000 y otros
Wherever You Will Go,The Calling,2000s,2000s,EN,Rock/Pop Inglés 2000 y otros
Everybody's Changing,Keane,2000s,2000s,EN,Rock/Pop Inglés 2000 y otros
Medley Gagazo: Bad Romance / Toxic / Sweet Dreams,Varios (Pop),2000s,2000s,EN,Rock/Pop Inglés 2000 y otros
Viva la Vida,Coldplay,2000s,2000s,EN,Rock/Pop Inglés 2000 y otros`

export interface OfficialRepertoireSeedRow {
  title: string
  artist: string
  genre: OfficialGenre
  era: string
  language: string
  internalSet: string
}

export interface WhitelistSyncResult {
  csvTotal: number
  activeTotal: number
  createdCount: number
  updatedCount: number
  deleted: Array<{ id: string; title: string; artist: string }>
  deactivated: Array<{ id: string; title: string; artist: string; reason: string }>
  breakdown: Array<{ genre: string; count: number }>
  takeOnMe: Record<string, unknown> | null
  backupPath: string | null
}

export function normalizeSongMatchPart(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’".,!?()\-*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function buildSongMatchKey(title: string, artist: string): string {
  return `${normalizeSongMatchPart(title)}::${normalizeSongMatchPart(artist)}`
}

export function parseOfficialRepertoireCsv(
  csvText: string = OFFICIAL_REPERTOIRE_CSV
): OfficialRepertoireSeedRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length < 2) {
    throw new Error("CSV oficial vacío o sin filas.")
  }

  const header = lines[0]
  if (header !== "title,artist,genre,era,language,internalSet") {
    throw new Error(`Encabezado CSV inesperado: ${header}`)
  }

  const rows: OfficialRepertoireSeedRow[] = []
  const seenKeys = new Set<string>()

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(",").map((p) => p.trim())
    if (parts.length !== 6) {
      throw new Error(`Línea ${i + 1} tiene ${parts.length} columnas en lugar de 6: "${lines[i]}"`)
    }
    const [title, artist, genre, era, language, internalSet] = parts
    if (!title || !artist || !genre || !era || !language || !internalSet) {
      throw new Error(`Línea ${i + 1} contiene campos vacíos: "${lines[i]}"`)
    }
    if (!OFFICIAL_GENRE_SET.has(genre)) {
      throw new Error(`Género no oficial en línea ${i + 1}: "${genre}"`)
    }

    const key = buildSongMatchKey(title, artist)
    if (seenKeys.has(key)) {
      throw new Error(`Canción duplicada en CSV oficial (línea ${i + 1}): "${title}" - "${artist}"`)
    }
    seenKeys.add(key)

    rows.push({
      title,
      artist,
      genre: genre as OfficialGenre,
      era,
      language,
      internalSet,
    })
  }

  const takeOnMe = rows.find((r) => r.title === "Take On Me" && r.artist === "a-ha")
  if (!takeOnMe) {
    throw new Error('Verificación fallida: "Take On Me" (a-ha) no aparece intacto en el CSV.')
  }

  return rows
}

async function ensureInternalSetColumn(client: Client) {
  const info = await client.execute(`PRAGMA table_info("Song");`)
  const hasInternalSet = info.rows.some(
    (r) => String((r as Record<string, unknown>).name ?? "") === "internalSet"
  )
  if (!hasInternalSet) {
    await client.execute(`ALTER TABLE "Song" ADD COLUMN "internalSet" TEXT;`)
  }
}

export async function ensureSeedHistoryTable(client: Client) {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS "_VendettaSeedHistory" ("id" TEXT PRIMARY KEY, "appliedAt" TEXT NOT NULL);`
  )
}

export async function hasWhitelistSeedRun(
  client: Client,
  seedId: string = OFFICIAL_REPERTOIRE_WHITELIST_ID
): Promise<boolean> {
  await ensureSeedHistoryTable(client)
  const res = await client.execute({
    sql: `SELECT 1 AS ok FROM "_VendettaSeedHistory" WHERE id = ? LIMIT 1;`,
    args: [seedId],
  })
  return res.rows.length > 0
}

export async function createSqliteBackupIfPossible(
  client: Client,
  dbUrl: string,
  backupSuffix: string = "bak_whitelist_20261221"
): Promise<string | null> {
  if (!dbUrl.startsWith("file:")) return null
  const rawFile = dbUrl.slice("file:".length)
  if (!rawFile || rawFile === ":memory:") return null
  const resolved = path.isAbsolute(rawFile)
    ? rawFile
    : path.join(/*turbopackIgnore: true*/ process.cwd(), rawFile)
  if (!fs.existsSync(resolved)) return null
  const backupPath = `${resolved}.${backupSuffix}`
  if (fs.existsSync(backupPath)) return backupPath

  const escaped = backupPath.replace(/'/g, "''")
  await client.execute(`VACUUM INTO '${escaped}';`)
  return backupPath
}

export async function syncOfficialRepertoireStrictWithClient(
  client: Client,
  options: { dbUrl?: string; recordHistory?: boolean; seedId?: string } = {}
): Promise<WhitelistSyncResult> {
  const whitelist = parseOfficialRepertoireCsv(OFFICIAL_REPERTOIRE_CSV)
  const whitelistByKey = new Map(
    whitelist.map((row) => [buildSongMatchKey(row.title, row.artist), row])
  )

  await ensureInternalSetColumn(client)
  if (options.recordHistory !== false) {
    await ensureSeedHistoryTable(client)
  }

  let backupPath: string | null = null
  if (options.dbUrl) {
    try {
      backupPath = await createSqliteBackupIfPossible(client, options.dbUrl)
    } catch (backupErr) {
      console.warn("[Repertoire Whitelist] No se pudo generar respaldo previo VACUUM INTO:", backupErr)
    }
  }

  const [songsRes, setlistRefsRes, rehearsalRefsRes, suggestionsRes] = await Promise.all([
    client.execute(`SELECT id, title, artist, status FROM "Song" ORDER BY createdAt ASC, id ASC;`),
    client.execute(`SELECT DISTINCT songId FROM "SetlistSong";`).catch(() => ({ rows: [] })),
    client.execute(`SELECT DISTINCT songId FROM "RehearsalSong";`).catch(() => ({ rows: [] })),
    client.execute(`SELECT title, artist FROM "SongSuggestion";`).catch(() => ({ rows: [] })),
  ])

  const referencedSongIds = new Set<string>()
  for (const r of [...setlistRefsRes.rows, ...rehearsalRefsRes.rows]) {
    const id = String((r as Record<string, unknown>).songId ?? "")
    if (id) referencedSongIds.add(id)
  }

  const suggestionKeys = new Set<string>()
  for (const r of suggestionsRes.rows) {
    const row = r as Record<string, unknown>
    const k = buildSongMatchKey(String(row.title ?? ""), String(row.artist ?? ""))
    if (k !== "::") suggestionKeys.add(k)
  }

  const existingRows = songsRes.rows.map((r) => {
    const row = r as Record<string, unknown>
    return {
      id: String(row.id),
      title: String(row.title ?? ""),
      artist: String(row.artist ?? ""),
      status: String(row.status ?? "active"),
    }
  })

  const existingByKey = new Map<string, typeof existingRows>()
  for (const row of existingRows) {
    const k = buildSongMatchKey(row.title, row.artist)
    const list = existingByKey.get(k)
    if (list) list.push(row)
    else existingByKey.set(k, [row])
  }

  const keptIds = new Set<string>()
  let createdCount = 0
  let updatedCount = 0
  const deleted: Array<{ id: string; title: string; artist: string }> = []
  const deactivated: Array<{ id: string; title: string; artist: string; reason: string }> = []
  const nowIso = new Date().toISOString()

  await client.execute("BEGIN IMMEDIATE;")
  try {
    for (const item of whitelist) {
      const key = buildSongMatchKey(item.title, item.artist)
      const candidates = existingByKey.get(key) || []
      const keeper =
        candidates.find((c) => referencedSongIds.has(c.id)) ||
        candidates.find((c) => c.status === "active") ||
        candidates[0]

      if (keeper) {
        keptIds.add(keeper.id)
        await client.execute({
          sql: `UPDATE "Song"
                SET title = ?, artist = ?, genre = ?, era = ?, language = ?, internalSet = ?, status = 'active', updatedAt = ?
                WHERE id = ?;`,
          args: [
            item.title,
            item.artist,
            item.genre,
            item.era,
            item.language,
            item.internalSet,
            nowIso,
            keeper.id,
          ],
        })
        updatedCount++
      } else {
        const newId = crypto.randomUUID()
        keptIds.add(newId)
        await client.execute({
          sql: `INSERT INTO "Song" (id, title, artist, genre, era, language, internalSet, status, createdAt, updatedAt)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
          args: [
            newId,
            item.title,
            item.artist,
            item.genre,
            item.era,
            item.language,
            item.internalSet,
            nowIso,
            nowIso,
          ],
        })
        createdCount++
      }
    }

    for (const row of existingRows) {
      if (keptIds.has(row.id)) continue
      const key = buildSongMatchKey(row.title, row.artist)
      const hasFkRef = referencedSongIds.has(row.id)
      const hasSuggestionRef = suggestionKeys.has(key)

      if (hasFkRef || hasSuggestionRef) {
        await client.execute({
          sql: `UPDATE "Song" SET status = 'inactive', updatedAt = ? WHERE id = ?;`,
          args: [nowIso, row.id],
        })
        deactivated.push({
          id: row.id,
          title: row.title,
          artist: row.artist,
          reason: hasFkRef ? "Setlist/Rehearsal" : "SongSuggestion",
        })
      } else {
        await client.execute({
          sql: `DELETE FROM "Song" WHERE id = ?;`,
          args: [row.id],
        })
        deleted.push({ id: row.id, title: row.title, artist: row.artist })
      }
    }

    if (options.recordHistory !== false) {
      const seedId = options.seedId || OFFICIAL_REPERTOIRE_WHITELIST_ID
      await client.execute({
        sql: `INSERT OR REPLACE INTO "_VendettaSeedHistory" (id, appliedAt) VALUES (?, ?);`,
        args: [seedId, nowIso],
      })
    }

    await client.execute("COMMIT;")
  } catch (txErr) {
    await client.execute("ROLLBACK;").catch(() => {})
    throw txErr
  }

  const [activeRes, breakdownRes, takeOnMeRes] = await Promise.all([
    client.execute(`SELECT COUNT(*) AS cnt FROM "Song" WHERE status = 'active';`),
    client.execute(
      `SELECT genre, COUNT(*) AS cnt FROM "Song" WHERE status = 'active' GROUP BY genre ORDER BY cnt DESC;`
    ),
    client.execute(
      `SELECT id, title, artist, genre, era, language, internalSet, status FROM "Song" WHERE title = 'Take On Me' AND status = 'active';`
    ),
  ])

  const activeTotal = Number((activeRes.rows[0] as Record<string, unknown>)?.cnt ?? 0)
  if (activeTotal !== whitelistByKey.size) {
    throw new Error(`Discrepancia de conteo: activas=${activeTotal} vs CSV=${whitelistByKey.size}`)
  }

  return {
    csvTotal: whitelist.length,
    activeTotal,
    createdCount,
    updatedCount,
    deleted,
    deactivated,
    breakdown: breakdownRes.rows.map((r) => {
      const row = r as Record<string, unknown>
      return { genre: String(row.genre ?? ""), count: Number(row.cnt ?? 0) }
    }),
    takeOnMe: (takeOnMeRes.rows[0] as Record<string, unknown> | undefined) || null,
    backupPath,
  }
}

export async function syncOfficialRepertoireStrict(dbUrl: string) {
  const client = createClient({ url: dbUrl })
  try {
    await client.execute("PRAGMA journal_mode = WAL;")
    await client.execute("PRAGMA busy_timeout = 5000;")
    const result = await syncOfficialRepertoireStrictWithClient(client, {
      dbUrl,
      recordHistory: true,
    })
    return { dbUrl, ...result }
  } finally {
    client.close()
  }
}
