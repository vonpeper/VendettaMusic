"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Music,
  Upload,
  Plus,
  Send,
  Search,
  Trash2,
  ListMusic,
  ArrowLeftRight,
  Power,
  Sparkles,
  AlertTriangle,
} from "lucide-react"
import {
  importSongsAction,
  createSongAction,
  createSetlistAction,
  deleteSetlistAction,
  updateSongAction,
  deleteSongsAction,
  toggleSongStatusAction,
  swapSongTitleArtistAction,
  deduplicateSongsAction,
  bulkAssignGenreAction,
  autoNormalizeCatalogAction,
} from "@/actions/repertoire"
import { normalizeOfficialGenre, OFFICIAL_GENRES } from "@/lib/repertoire"
import { toast } from "sonner"

export function RepertoireManager({
  initialSongs,
  initialSetlists,
}: {
  initialSongs: any[]
  initialSetlists: any[]
}) {
  const router = useRouter()
  const songs = initialSongs
  const setlists = initialSetlists

  const [search, setSearch] = useState("")
  const [genreFilter, setGenreFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")
  const [isPending, startTransition] = useTransition()
  const [importOpen, setImportOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [setlistOpen, setSetlistOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editingSong, setEditingSong] = useState<any>(null)
  const [selectedSongs, setSelectedSongs] = useState<string[]>([])
  const [bulkGenreTarget, setBulkGenreTarget] = useState<string>(OFFICIAL_GENRES[0])

  const duplicateCount = useMemo(() => {
    const seen = new Set<string>()
    let dupes = 0
    for (const s of songs) {
      const k = `${(s.title || "").trim().toLowerCase()}::${(s.artist || "").trim().toLowerCase()}`
      if (seen.has(k)) dupes++
      else seen.add(k)
    }
    return dupes
  }, [songs])

  const unnormalizedCount = useMemo(
    () => songs.filter((s) => !normalizeOfficialGenre(s.genre)).length,
    [songs]
  )

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return songs.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false
      if (genreFilter === "unnormalized") {
        if (normalizeOfficialGenre(s.genre)) return false
      } else if (genreFilter !== "all") {
        if (normalizeOfficialGenre(s.genre) !== genreFilter) return false
      }
      if (!q) return true
      return (
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        (s.genre && s.genre.toLowerCase().includes(q))
      )
    })
  }, [songs, search, genreFilter, statusFilter])

  const handleImport = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const raw = formData.get("songs") as string
    const defaultGenre = (formData.get("defaultGenre") as string) || ""
    const swapTitleArtist = formData.get("swapTitleArtist") === "on"
    const replaceExisting = formData.get("replaceExisting") === "on"

    startTransition(async () => {
      const res = await importSongsAction(raw, { defaultGenre, swapTitleArtist, replaceExisting })
      if (res.success) {
        setImportOpen(false)
        if (res.replaced) {
          toast.success(
            `Catálogo reemplazado: ${res.count} nuevas, ${res.updatedCount} conservadas, ${res.deletedCount} eliminadas${res.archivedCount ? `, ${res.archivedCount} archivadas` : ""}`
          )
        } else {
          toast.success(
            `Importadas ${res.count} canciones${res.skippedDuplicates ? ` (${res.skippedDuplicates} duplicadas omitidas)` : ""}`
          )
        }
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleCreateSong = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const data = {
      title: formData.get("title") as string,
      artist: formData.get("artist") as string,
      genre: formData.get("genre") as string,
      era: (formData.get("era") as string) || undefined,
    }

    startTransition(async () => {
      const res = await createSongAction(data)
      if (res.success) {
        setCreateOpen(false)
        toast.success("Canción agregada al catálogo oficial")
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleCreateSetlist = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const name = formData.get("name") as string

    if (selectedSongs.length === 0) {
      toast.error("Selecciona al menos una canción")
      return
    }

    startTransition(async () => {
      const res = await createSetlistAction(name, selectedSongs)
      if (res.success) {
        setSetlistOpen(false)
        setSelectedSongs([])
        toast.success("Setlist creado con éxito")
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleDeleteSelected = async () => {
    if (!confirm(`¿Estás seguro de eliminar ${selectedSongs.length} canciones?`)) return

    startTransition(async () => {
      const res = await deleteSongsAction(selectedSongs)
      if (res.success) {
        setSelectedSongs([])
        toast.success("Canciones eliminadas")
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleSwapSelected = async () => {
    if (selectedSongs.length === 0) return
    startTransition(async () => {
      const res = await swapSongTitleArtistAction(selectedSongs)
      if (res.success) {
        setSelectedSongs([])
        toast.success(`Invertido Título ↔ Artista en ${res.count} canciones`)
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleBulkGenre = async () => {
    if (selectedSongs.length === 0) return
    startTransition(async () => {
      const res = await bulkAssignGenreAction(selectedSongs, bulkGenreTarget)
      if (res.success) {
        setSelectedSongs([])
        toast.success(`Género "${bulkGenreTarget}" aplicado a ${res.count} canciones`)
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleDeduplicate = async () => {
    if (!confirm(`Se detectaron ${duplicateCount} canciones duplicadas. ¿Eliminar duplicados ahora?`)) return
    startTransition(async () => {
      const res = await deduplicateSongsAction()
      if (res.success) {
        setSelectedSongs([])
        toast.success(`Depuradas ${res.removedCount} canciones duplicadas`)
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const handleAutoNormalize = async () => {
    if (
      !confirm(
        "Se clasificarán las canciones sin normalizar en los 5 géneros oficiales, corrigiendo Título ↔ Artista y depurando duplicados. ¿Continuar?"
      )
    )
      return
    startTransition(async () => {
      const res = await autoNormalizeCatalogAction()
      if (res.success) {
        setSelectedSongs([])
        setGenreFilter("all")
        toast.success(
          `Catálogo normalizado (${res.updatedCount} actualizadas, ${res.removedCount} duplicadas eliminadas)`
        )
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const toggleAll = () => {
    if (selectedSongs.length === filteredSongs.length) {
      setSelectedSongs([])
    } else {
      setSelectedSongs(filteredSongs.map((s) => s.id))
    }
  }

  const toggleSongSelection = (id: string) => {
    setSelectedSongs((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    )
  }

  const sendToBand = (setlist: any) => {
    const text =
      `🎸 *SETLIST: ${setlist.name}*\n\n` +
      setlist.songs.map((ss: any, i: number) => `${i + 1}. ${ss.song.title} - ${ss.song.artist}`).join("\n")

    const url = `https://wa.me/?text=${encodeURIComponent(text)}`
    window.open(url, "_blank")
  }

  const handleEditSong = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const data = {
      title: formData.get("title") as string,
      artist: formData.get("artist") as string,
      genre: formData.get("genre") as string,
      era: (formData.get("era") as string) || null,
      status: formData.get("status") as string,
    }

    startTransition(async () => {
      const res = await updateSongAction(editingSong.id, data)
      if (res.success) {
        setEditOpen(false)
        setEditingSong(null)
        toast.success("Canción actualizada")
        router.refresh()
      } else {
        toast.error(res.error)
      }
    })
  }

  const openEdit = (song: any) => {
    setEditingSong(song)
    setEditOpen(true)
  }

  return (
    <div className="space-y-5">
      {(unnormalizedCount > 0 || duplicateCount > 0) && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold">Saneamiento pendiente del catálogo:</strong>{" "}
              {unnormalizedCount > 0 && (
                <span>
                  {unnormalizedCount} canciones tienen género fuera de los 5 oficiales (no se mostrarán en el catálogo público hasta normalizarlas).{" "}
                </span>
              )}
              {duplicateCount > 0 && <span>{duplicateCount} registros duplicados detectados.</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {unnormalizedCount > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={isPending}
                onClick={handleAutoNormalize}
                className="h-8 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                Auto-normalizar Catálogo ({unnormalizedCount})
              </Button>
            )}
            {unnormalizedCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setGenreFilter("unnormalized")}
                className="h-8 rounded-xl text-xs font-bold border-amber-500/40"
              >
                Ver sin normalizar ({unnormalizedCount})
              </Button>
            )}
            {duplicateCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={handleDeduplicate}
                className="h-8 rounded-xl text-xs font-bold border-amber-500/40"
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                Depurar Duplicados ({duplicateCount})
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="relative flex-1 min-w-[220px] lg:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar por título, artista o género..."
              className="w-full pl-9 pr-4 py-2 bg-card border border-border/40 rounded-xl text-sm focus:outline-none focus:border-primary"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filtrar por estatus"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
            className="h-10 px-3 bg-card border border-border/40 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:border-primary"
          >
            <option value="all">Todas ({songs.length})</option>
            <option value="active">Activas</option>
            <option value="inactive">Inactivas</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2 w-full lg:w-auto">
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="rounded-xl gap-2 h-10 px-4 whitespace-nowrap font-bold">
                <Plus className="w-4 h-4" /> Nueva Canción
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[440px]">
              <DialogHeader>
                <DialogTitle>Agregar Canción Oficial</DialogTitle>
                <DialogDescription>
                  Solo se permiten canciones dentro de los 5 géneros oficiales Pop &amp; Rock en vivo.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateSong} className="space-y-4 pt-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider">Título *</label>
                  <Input name="title" placeholder="Ej. Persiana Americana" required />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider">Artista *</label>
                  <Input name="artist" placeholder="Ej. Soda Stereo" required />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider">Género Oficial *</label>
                    <select
                      name="genre"
                      required
                      defaultValue={OFFICIAL_GENRES[0]}
                      className="w-full h-10 px-3 bg-background border border-border rounded-md text-sm"
                    >
                      {OFFICIAL_GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider">Época</label>
                    <Input name="era" placeholder="Ej. 80s/90s" />
                  </div>
                </div>
                <Button type="submit" disabled={isPending} className="w-full text-white font-bold">
                  {isPending ? "Guardando..." : "Agregar al Catálogo"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={importOpen} onOpenChange={setImportOpen}>
            <DialogTrigger asChild>
              <Button variant="secondary" className="rounded-xl gap-2 h-10 px-4 whitespace-nowrap font-bold">
                <Upload className="w-4 h-4" /> Importar CSV / Lista
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[540px]">
              <DialogHeader>
                <DialogTitle>Importación Masiva (CSV o Texto)</DialogTitle>
                <DialogDescription>
                  Una canción por línea en formato{" "}
                  <span className="font-bold">Título - Artista</span> o CSV{" "}
                  <span className="font-bold">Título,Artista,Género</span>.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleImport} className="space-y-4 pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-wider">Género por defecto</label>
                    <select
                      name="defaultGenre"
                      defaultValue=""
                      className="w-full h-10 px-3 bg-background border border-border rounded-md text-xs font-semibold"
                    >
                      <option value="">Auto-clasificar en 5 oficiales</option>
                      {OFFICIAL_GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer pt-5 min-h-[44px]">
                    <input
                      type="checkbox"
                      name="swapTitleArtist"
                      className="w-4 h-4 rounded accent-red-600"
                    />
                    Invertir (si viene Artista - Título)
                  </label>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    name="replaceExisting"
                    className="w-4 h-4 mt-0.5 rounded accent-red-600 shrink-0"
                  />
                  <span className="leading-relaxed">
                    <strong className="font-bold text-foreground">Reemplazar catálogo completo:</strong> elimina las canciones anteriores que no estén en esta nueva lista (o las archiva si ya pertenecen a un ensayo/setlist).
                  </span>
                </label>

                <textarea
                  name="songs"
                  rows={9}
                  required
                  placeholder={
                    "Ej:\nPersiana Americana,Soda Stereo,Rock en tu Idioma\nTake On Me - a-ha\nMatador,Los Fabulosos Cadillacs,Ska"
                  }
                  className="w-full bg-background border border-border/40 rounded-xl p-4 text-sm font-mono focus:ring-1 focus:ring-primary outline-none"
                />
                <Button type="submit" disabled={isPending} className="w-full text-white font-bold">
                  {isPending ? "Procesando..." : "Importar y Normalizar"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={editOpen} onOpenChange={setEditOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Editar Canción</DialogTitle>
              </DialogHeader>
              {editingSong && (
                <form onSubmit={handleEditSong} className="space-y-4 pt-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider">Título</label>
                    <Input name="title" defaultValue={editingSong.title} required />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider">Artista</label>
                    <Input name="artist" defaultValue={editingSong.artist} required />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider">Género Oficial</label>
                      <select
                        name="genre"
                        required
                        defaultValue={normalizeOfficialGenre(editingSong.genre) || OFFICIAL_GENRES[0]}
                        className="w-full h-10 px-3 bg-background border border-border rounded-md text-xs font-semibold"
                      >
                        {OFFICIAL_GENRES.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider">Época</label>
                      <Input name="era" defaultValue={editingSong.era || ""} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider">Estatus</label>
                      <select
                        name="status"
                        defaultValue={editingSong.status || "active"}
                        className="w-full h-10 px-3 bg-background border border-border rounded-md text-xs font-semibold"
                      >
                        <option value="active">Activa</option>
                        <option value="inactive">Inactiva</option>
                      </select>
                    </div>
                  </div>
                  <Button type="submit" disabled={isPending} className="w-full text-white font-bold">
                    {isPending ? "Guardando..." : "Guardar Cambios"}
                  </Button>
                </form>
              )}
            </DialogContent>
          </Dialog>

          <Dialog open={setlistOpen} onOpenChange={setSetlistOpen}>
            <DialogTrigger asChild>
              <Button className="rounded-xl gap-2 h-10 px-4 text-white font-bold whitespace-nowrap">
                <Plus className="w-4 h-4" /> Crear Setlist
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Nuevo Setlist</DialogTitle>
                <DialogDescription>
                  Has seleccionado <span className="font-black text-primary">{selectedSongs.length}</span> canciones.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateSetlist} className="space-y-4 pt-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Nombre del Setlist</label>
                  <Input name="name" placeholder="Ej. Setlist Boda Civil - Pop 80s" required />
                </div>
                <Button
                  type="submit"
                  disabled={isPending || selectedSongs.length === 0}
                  className="w-full text-white font-bold"
                >
                  {isPending ? "Guardando..." : "Guardar Setlist"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Filtros rápidos por los 5 géneros oficiales */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setGenreFilter("all")}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            genreFilter === "all"
              ? "bg-primary text-white border-primary"
              : "bg-card text-muted-foreground border-border/50 hover:text-foreground"
          }`}
        >
          Todos ({songs.length})
        </button>
        {OFFICIAL_GENRES.map((g) => {
          const count = songs.filter((s) => normalizeOfficialGenre(s.genre) === g).length
          return (
            <button
              key={g}
              type="button"
              onClick={() => setGenreFilter(g)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                genreFilter === g
                  ? "bg-primary text-white border-primary"
                  : "bg-card text-muted-foreground border-border/50 hover:text-foreground"
              }`}
            >
              {g} ({count})
            </button>
          )
        })}
        {unnormalizedCount > 0 && (
          <button
            type="button"
            onClick={() => setGenreFilter("unnormalized")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              genreFilter === "unnormalized"
                ? "bg-amber-600 text-white border-amber-600"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
            }`}
          >
            Sin normalizar ({unnormalizedCount})
          </button>
        )}
      </div>

      {/* Barra de acciones masivas cuando hay selección */}
      {selectedSongs.length > 0 && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-black text-foreground">
            {selectedSongs.length} seleccionada(s)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Género masivo"
                value={bulkGenreTarget}
                onChange={(e) => setBulkGenreTarget(e.target.value)}
                className="h-8 px-2.5 bg-background border border-border rounded-lg text-xs font-semibold"
              >
                {OFFICIAL_GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={handleBulkGenre}
                className="h-8 rounded-lg text-xs font-bold"
              >
                Asignar Género
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={handleSwapSelected}
              className="h-8 rounded-lg text-xs font-bold gap-1.5"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Invertir Título ↔ Artista
            </Button>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isPending}
              className="h-8 rounded-lg gap-1.5 text-xs font-bold"
              onClick={handleDeleteSelected}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Borrar ({selectedSongs.length})
            </Button>
          </div>
        </div>
      )}

      <Tabs defaultValue="biblioteca" className="w-full">
        <TabsList className="bg-card border border-border/40 mb-6">
          <TabsTrigger value="biblioteca" className="font-bold">
            Biblioteca ({filteredSongs.length})
          </TabsTrigger>
          <TabsTrigger value="setlists" className="font-bold">
            Setlists Guardados ({setlists.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="biblioteca">
          <div className="bg-card border border-border/40 rounded-2xl overflow-hidden shadow-sm">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent border-border/40">
                  <TableHead className="w-[50px]">
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todas"
                      className="rounded border-border/40 text-primary focus:ring-primary"
                      checked={selectedSongs.length === filteredSongs.length && filteredSongs.length > 0}
                      onChange={toggleAll}
                    />
                  </TableHead>
                  <TableHead className="font-bold">Título</TableHead>
                  <TableHead className="font-bold">Artista</TableHead>
                  <TableHead className="font-bold">Género</TableHead>
                  <TableHead className="font-bold">Estatus</TableHead>
                  <TableHead className="font-bold text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSongs.map((song) => {
                  const isOfficial = Boolean(normalizeOfficialGenre(song.genre))
                  const isActive = song.status === "active"
                  return (
                    <TableRow
                      key={song.id}
                      className={`border-border/40 transition-colors cursor-pointer ${
                        selectedSongs.includes(song.id)
                          ? "bg-primary/10"
                          : !isActive
                            ? "opacity-55 hover:opacity-90"
                            : "hover:bg-muted/30"
                      }`}
                      onClick={() => toggleSongSelection(song.id)}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${song.title}`}
                          checked={selectedSongs.includes(song.id)}
                          onChange={() => toggleSongSelection(song.id)}
                          className="rounded border-border/40 text-primary focus:ring-primary"
                        />
                      </TableCell>
                      <TableCell className="font-bold text-foreground">{song.title}</TableCell>
                      <TableCell className="text-muted-foreground">{song.artist}</TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-black uppercase rounded border ${
                            isOfficial
                              ? "bg-primary/10 text-primary border-primary/20"
                              : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {song.genre || "Sin género"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-full border ${
                            isActive
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {isActive ? "Activa" : "Inactiva"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title={isActive ? "Desactivar canción" : "Activar canción"}
                            className={`h-8 w-8 ${
                              isActive
                                ? "text-emerald-600 hover:bg-emerald-500/10"
                                : "text-muted-foreground hover:text-emerald-600 hover:bg-emerald-500/10"
                            }`}
                            disabled={isPending}
                            onClick={() => {
                              startTransition(async () => {
                                const next = isActive ? "inactive" : "active"
                                const res = await toggleSongStatusAction(song.id, next)
                                if (res.success) {
                                  toast.success(next === "active" ? "Canción activada" : "Canción desactivada")
                                  router.refresh()
                                } else {
                                  toast.error(res.error)
                                }
                              })
                            }}
                          >
                            <Power className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Editar canción"
                            className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                            onClick={() => openEdit(song)}
                          >
                            <Music className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Eliminar canción"
                            className="h-8 w-8 text-muted-foreground hover:text-red-500 hover:bg-red-50"
                            onClick={() => {
                              if (confirm("¿Borrar esta canción?")) {
                                startTransition(async () => {
                                  await deleteSongsAction([song.id])
                                  toast.success("Canción eliminada")
                                  router.refresh()
                                })
                              }
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="setlists">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {setlists.map((setlist) => (
              <div
                key={setlist.id}
                className="bg-card border border-border/40 rounded-2xl p-6 shadow-sm hover:border-primary/40 transition-all"
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="bg-primary/10 p-3 rounded-xl">
                    <ListMusic className="w-6 h-6 text-primary" />
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => sendToBand(setlist)}>
                      <Send className="w-4 h-4 text-green-500" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-red-500/50 hover:text-red-500"
                      onClick={() => {
                        if (confirm("¿Borrar este setlist?")) {
                          startTransition(async () => {
                            await deleteSetlistAction(setlist.id)
                            toast.success("Setlist eliminado")
                            router.refresh()
                          })
                        }
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                <h3 className="font-black text-xl text-foreground mb-1">{setlist.name}</h3>
                <p className="text-xs text-muted-foreground uppercase font-bold tracking-widest mb-4">
                  {setlist.songs.length} Canciones
                </p>

                <div className="space-y-2 border-t border-border/40 pt-4">
                  {setlist.songs.slice(0, 3).map((ss: any) => (
                    <div key={ss.id} className="text-sm flex items-center gap-2 text-muted-foreground">
                      <div className="w-1 h-1 rounded-full bg-primary" />
                      <span className="truncate">{ss.song.title}</span>
                    </div>
                  ))}
                  {setlist.songs.length > 3 && (
                    <p className="text-xs text-primary font-bold">+{setlist.songs.length - 3} más...</p>
                  )}
                </div>

                <Button className="w-full mt-6 bg-primary/10 hover:bg-primary text-foreground hover:text-white border-none rounded-xl font-bold">
                  Ver y Editar
                </Button>
              </div>
            ))}

            {setlists.length === 0 && (
              <div className="col-span-full p-12 text-center border border-dashed border-border/40 rounded-3xl bg-card">
                <p className="text-muted-foreground">
                  No tienes setlists guardados. Selecciona canciones en la biblioteca para crear uno.
                </p>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
