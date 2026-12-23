"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Check, Disc3, Music2, Search, ShieldAlert, Sparkles, X, Ban } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { saveClientMusicPreferencesAction } from "@/actions/proposal"
import {
  MAX_DO_NOT_PLAY_SONGS,
  MAX_MUST_PLAY_SONGS,
  NON_VERSATILE_EXCLUSIONS,
  OFFICIAL_GENRES,
  OFFICIAL_GENRE_DESCRIPTIONS,
  normalizeOfficialGenre,
  parseStoredMusicPreferences,
  type OfficialGenre,
} from "@/lib/repertoire"
import { toast } from "sonner"

export interface OfficialRepertoireSong {
  id: string
  title: string
  artist: string
  genre: OfficialGenre
  era?: string | null
}

interface OfficialRepertoireContentProps {
  songs: OfficialRepertoireSong[]
}

export function OfficialRepertoireContent({ songs }: OfficialRepertoireContentProps) {
  const [selectedGenre, setSelectedGenre] = useState<OfficialGenre | "ALL">("ALL")
  const [searchQuery, setSearchQuery] = useState("")

  const groupedByGenre = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const map = new Map<OfficialGenre, OfficialRepertoireSong[]>()
    for (const g of OFFICIAL_GENRES) {
      map.set(g, [])
    }
    for (const song of songs) {
      const g = normalizeOfficialGenre(song.genre)
      if (!g) continue
      if (q && !song.title.toLowerCase().includes(q) && !song.artist.toLowerCase().includes(q)) {
        continue
      }
      map.get(g)!.push(song)
    }
    return map
  }, [songs, searchQuery])

  const visibleGenres = selectedGenre === "ALL" ? [...OFFICIAL_GENRES] : [selectedGenre]

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 leading-relaxed space-y-1.5">
        <p>
          <strong className="text-slate-950">Catálogo de referencia en vivo:</strong> nuestro repertorio es dinámico y se adapta al ritmo de tu evento (sin compromiso de setlist fijo canción por canción).
        </p>
        <p className="text-[11px] text-slate-600">
          <strong className="text-red-700">No ejecutamos géneros ajenos:</strong>{" "}
          {NON_VERSATILE_EXCLUSIONS.join(" • ")}.
        </p>
      </div>

      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar canción o artista en el catálogo oficial..."
            className="pl-9 h-10 bg-white border-slate-200 text-sm rounded-xl text-slate-950"
          />
        </div>

        <div className="flex flex-wrap gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSelectedGenre("ALL")}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer min-w-0 whitespace-normal text-center leading-tight ${
              selectedGenre === "ALL"
                ? "bg-red-600 text-white border-red-600"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            Todos ({songs.length})
          </button>
          {OFFICIAL_GENRES.map((genre) => {
            const count = groupedByGenre.get(genre)?.length || 0
            return (
              <button
                key={genre}
                type="button"
                onClick={() => setSelectedGenre(genre)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer min-w-0 whitespace-normal text-center leading-tight ${
                  selectedGenre === genre
                    ? "bg-red-600 text-white border-red-600"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {genre} ({count})
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-4">
        {visibleGenres.map((genre) => {
          const genreSongs = groupedByGenre.get(genre) || []
          return (
            <section
              key={genre}
              className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2.5"
            >
              <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <h3 className="text-sm font-black text-slate-950 flex items-center gap-1.5">
                    <Disc3 className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    {genre}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {OFFICIAL_GENRE_DESCRIPTIONS[genre]}
                  </p>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500 shrink-0">
                  {genreSongs.length} temas
                </span>
              </div>

              {genreSongs.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-1">
                  {searchQuery.trim()
                    ? "Sin coincidencias en este género."
                    : "Catálogo curado de este género disponible en la programación en vivo."}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {genreSongs.map((song) => (
                    <div
                      key={song.id}
                      className="flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 text-xs"
                    >
                      <span className="font-bold text-slate-900 truncate">{song.title}</span>
                      <span className="text-slate-500 truncate shrink-0 max-w-[45%]">
                        {song.artist}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

interface OfficialRepertoireModalProps {
  open: boolean
  onClose: () => void
  songs: OfficialRepertoireSong[]
}

export function OfficialRepertoireModal({ open, onClose, songs }: OfficialRepertoireModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as any)}
      aria-labelledby="official-repertoire-title"
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideDialog(e)
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideDialog(e)) {
          onClose()
        }
        pressedOutsideRef.current = false
      }}
      className="w-[calc(100%-1.5rem)] max-w-2xl max-h-[88dvh] m-auto rounded-3xl bg-white p-0 text-slate-950 shadow-2xl border border-slate-200 overflow-hidden backdrop:bg-slate-950/65 backdrop:backdrop-blur-xs open:flex open:flex-col"
    >
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-600 shrink-0">
            <Music2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 id="official-repertoire-title" className="text-base sm:text-lg font-black text-slate-950 truncate">
              Repertorio Oficial Pop &amp; Rock en Vivo
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              5 géneros oficiales • Cero pistas • No somos grupo versátil
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar repertorio"
          className="p-2 rounded-xl text-slate-500 hover:text-slate-950 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {open && (
        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar-slate">
          <OfficialRepertoireContent songs={songs} />
        </div>
      )}
    </dialog>
  )
}

interface ClientMusicPreferencesCardProps {
  bookingId: string
  officialSongs: OfficialRepertoireSong[]
  initialPreferredGenres?: string | null
  initialMustPlaySongIds?: string | null
  initialDoNotPlaySongIds?: string | null
  updatedAt?: Date | string | null
}

export function ClientMusicPreferencesCard({
  bookingId,
  officialSongs,
  initialPreferredGenres,
  initialMustPlaySongIds,
  initialDoNotPlaySongIds,
  updatedAt,
}: ClientMusicPreferencesCardProps) {
  const initialParsed = useMemo(
    () =>
      parseStoredMusicPreferences({
        preferredGenres: initialPreferredGenres,
        mustPlaySongIds: initialMustPlaySongIds,
        doNotPlaySongIds: initialDoNotPlaySongIds,
      }),
    [initialPreferredGenres, initialMustPlaySongIds, initialDoNotPlaySongIds]
  )

  const [preferredGenres, setPreferredGenres] = useState<OfficialGenre[]>(
    initialParsed.preferredGenres
  )
  const [mustPlayIds, setMustPlayIds] = useState<string[]>(initialParsed.mustPlaySongIds)
  const [doNotPlayIds, setDoNotPlayIds] = useState<string[]>(initialParsed.doNotPlaySongIds)
  const [songSearch, setSongSearch] = useState("")
  const [activeMode, setActiveMode] = useState<"must" | "avoid">("must")
  const [saving, setSaving] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    updatedAt ? new Date(updatedAt).toISOString() : null
  )

  const songsById = useMemo(
    () => new Map(officialSongs.map((s) => [s.id, s])),
    [officialSongs]
  )

  const filteredSongs = useMemo(() => {
    const q = songSearch.trim().toLowerCase()
    if (!q) return officialSongs.slice(0, 40)
    return officialSongs
      .filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.artist.toLowerCase().includes(q) ||
          s.genre.toLowerCase().includes(q)
      )
      .slice(0, 40)
  }, [officialSongs, songSearch])

  const toggleGenre = (genre: OfficialGenre) => {
    setPreferredGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    )
  }

  const toggleMustPlay = (songId: string) => {
    setDoNotPlayIds((prev) => prev.filter((id) => id !== songId))
    setMustPlayIds((prev) => {
      if (prev.includes(songId)) return prev.filter((id) => id !== songId)
      if (prev.length >= MAX_MUST_PLAY_SONGS) {
        toast.info(`Puedes elegir hasta ${MAX_MUST_PLAY_SONGS} canciones imperdibles.`)
        return prev
      }
      return [...prev, songId]
    })
  }

  const toggleDoNotPlay = (songId: string) => {
    setMustPlayIds((prev) => prev.filter((id) => id !== songId))
    setDoNotPlayIds((prev) => {
      if (prev.includes(songId)) return prev.filter((id) => id !== songId)
      if (prev.length >= MAX_DO_NOT_PLAY_SONGS) {
        toast.info(`Límite de ${MAX_DO_NOT_PLAY_SONGS} canciones en "No tocar".`)
        return prev
      }
      return [...prev, songId]
    })
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await saveClientMusicPreferencesAction({
        bookingId,
        preferredGenres,
        mustPlaySongIds: mustPlayIds,
        doNotPlaySongIds: doNotPlayIds,
      })
      if (res.success) {
        setLastSavedAt(res.updatedAt || new Date().toISOString())
        toast.success("Preferencias musicales guardadas y enviadas a la banda.")
      } else {
        toast.error(res.error || "No se pudieron guardar tus preferencias.")
      }
    } catch {
      toast.error("Error de conexión al guardar preferencias.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-3xl bg-white border border-slate-200/90 shadow-lg shadow-slate-200/50 p-5 sm:p-8 space-y-6 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <span className="text-[11px] font-black uppercase tracking-[0.16em] text-red-600 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Personalización Post-Firma
          </span>
          <h2 className="text-lg sm:text-xl font-black text-slate-950 mt-0.5">
            Preferencias de tu Show Pop &amp; Rock
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Prioriza tus géneros favoritos y selecciona hasta {MAX_MUST_PLAY_SONGS} canciones imperdibles de nuestro catálogo oficial en vivo.
          </p>
        </div>
        {lastSavedAt && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
            <Check className="w-3 h-3" /> Guardado para la banda
          </span>
        )}
      </div>

      {/* 1. Priorizar géneros oficiales */}
      <div className="space-y-2.5 min-w-0">
        <span className="text-xs font-black uppercase tracking-wider text-slate-900 block">
          1. Géneros que quieres priorizar
        </span>
        <div className="flex flex-wrap gap-2 min-w-0">
          {OFFICIAL_GENRES.map((genre) => {
            const active = preferredGenres.includes(genre)
            return (
              <button
                key={genre}
                type="button"
                onClick={() => toggleGenre(genre)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 min-w-0 whitespace-normal text-left leading-tight ${
                  active
                    ? "bg-red-600 text-white border-red-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-red-300"
                }`}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span className="break-words">{genre}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Selector exclusivo de catálogo activo */}
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <span className="text-xs font-black uppercase tracking-wider text-slate-900 break-words">
            2. Catálogo Oficial ({officialSongs.length} activas)
          </span>
          <div className="flex flex-wrap rounded-xl bg-slate-100 p-1 border border-slate-200 gap-1 max-w-full min-w-0">
            <button
              type="button"
              onClick={() => setActiveMode("must")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-normal leading-tight ${
                activeMode === "must" ? "bg-white text-red-700 shadow-xs" : "text-slate-600"
              }`}
            >
              Imperdibles ({mustPlayIds.length}/{MAX_MUST_PLAY_SONGS})
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("avoid")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-normal leading-tight ${
                activeMode === "avoid" ? "bg-white text-slate-950 shadow-xs" : "text-slate-600"
              }`}
            >
              No tocar ({doNotPlayIds.length})
            </button>
          </div>
        </div>

        {(mustPlayIds.length > 0 || doNotPlayIds.length > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {mustPlayIds.length > 0 && (
              <div className="rounded-2xl bg-red-50/70 border border-red-200/80 p-3 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-red-700 block">
                  Tus Imperdibles ({mustPlayIds.length}/{MAX_MUST_PLAY_SONGS})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {mustPlayIds.map((id) => {
                    const s = songsById.get(id)
                    if (!s) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleMustPlay(id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-slate-900 hover:bg-red-100 cursor-pointer"
                      >
                        <span>{s.title}</span>
                        <X className="w-3 h-3 text-red-600" />
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {doNotPlayIds.length > 0 && (
              <div className="rounded-2xl bg-slate-100 border border-slate-200 p-3 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 block">
                  Evitar / No Tocar ({doNotPlayIds.length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {doNotPlayIds.map((id) => {
                    const s = songsById.get(id)
                    if (!s) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleDoNotPlay(id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-800 hover:bg-slate-200 cursor-pointer"
                      >
                        <span>{s.title}</span>
                        <X className="w-3 h-3 text-slate-500" />
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {officialSongs.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            El catálogo oficial por canción se está actualizando; ya puedes guardar tus géneros prioritarios arriba.
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={songSearch}
                onChange={(e) => setSongSearch(e.target.value)}
                placeholder="Buscar canción oficial por título, artista o género..."
                className="pl-9 h-10 bg-slate-50 border-slate-200 text-xs sm:text-sm rounded-xl"
              />
            </div>

            <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100 custom-scrollbar-slate">
              {filteredSongs.map((song) => {
                const isMust = mustPlayIds.includes(song.id)
                const isAvoid = doNotPlayIds.includes(song.id)
                const isActivePick = activeMode === "must" ? isMust : isAvoid

                return (
                  <button
                    key={song.id}
                    type="button"
                    onClick={() =>
                      activeMode === "must" ? toggleMustPlay(song.id) : toggleDoNotPlay(song.id)
                    }
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                      isActivePick
                        ? activeMode === "must"
                          ? "bg-red-50 text-slate-950"
                          : "bg-slate-100 text-slate-950"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 block truncate">{song.title}</span>
                      <span className="text-[11px] text-slate-500 block truncate">
                        {song.artist} · {song.genre}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                        isMust
                          ? "bg-red-600 text-white"
                          : isAvoid
                            ? "bg-slate-800 text-white"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                      }`}
                    >
                      {isMust ? (
                        "Imperdible"
                      ) : isAvoid ? (
                        <span className="inline-flex items-center gap-1">
                          <Ban className="w-3 h-3" /> No tocar
                        </span>
                      ) : activeMode === "must" ? (
                        "+ Imperdible"
                      ) : (
                        "+ No tocar"
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <p className="text-[11px] text-slate-500 break-words">
          Esta guía orienta la dinámica en vivo de la banda respetando siempre el formato Pop &amp; Rock.
        </p>
        <Button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          {saving ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </section>
  )
}
