export const dynamic = "force-dynamic"
import { db } from "@/lib/db"
import { RepertoireManager } from "@/components/admin/RepertoireManager"
import Link from "next/link"
import { Music, ListMusic, Layers, CheckCircle2 } from "lucide-react"
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { normalizeOfficialGenre, OFFICIAL_GENRES } from "@/lib/repertoire"

export default async function AdminRepertorioPage() {
  const session = await auth()
  if (!session || session.user?.role !== "ADMIN") {
    redirect("/admin")
  }
  const [songs, setlists] = await Promise.all([
    db.song.findMany({
      orderBy: [{ status: "asc" }, { title: "asc" }],
    }),
    db.setlist.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        songs: {
          include: { song: true },
          orderBy: { order: "asc" },
        },
      },
    }),
  ])

  const totalSongs = songs.length
  const activeSongs = songs.filter((s) => s.status === "active").length
  const officialNormalizedCount = songs.filter(
    (s) => s.status === "active" && Boolean(normalizeOfficialGenre(s.genre))
  ).length

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-background min-h-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-foreground tracking-tight">
            Repertorio Maestro
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Administra canciones activas/inactivas, clasifica en los 5 géneros oficiales e importa listas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/repertorio"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl border border-primary/30 bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 transition-colors"
          >
            Ver Link Público (/repertorio)
          </Link>
          <Link
            href="/admin/ensayos"
            className="px-3 py-1.5 rounded-xl border border-border/40 bg-card text-xs font-bold hover:bg-muted transition-colors"
          >
            Ensayos
          </Link>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Music className="w-4 h-4 text-primary" />
            <span className="text-[10px] font-black uppercase tracking-widest">Total / Activas</span>
          </div>
          <div className="text-2xl font-black text-foreground">
            {activeSongs} <span className="text-sm font-semibold text-muted-foreground">/ {totalSongs}</span>
          </div>
        </div>

        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <span className="text-[10px] font-black uppercase tracking-widest">Visibles al Cliente</span>
          </div>
          <div className="text-2xl font-black text-foreground">
            {officialNormalizedCount}
            <span className="text-xs font-medium text-muted-foreground ml-1.5">normalizadas</span>
          </div>
        </div>

        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Layers className="w-4 h-4 text-blue-400" />
            <span className="text-[10px] font-black uppercase tracking-widest">Géneros Oficiales</span>
          </div>
          <div className="text-2xl font-black text-foreground">{OFFICIAL_GENRES.length}</div>
        </div>

        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <ListMusic className="w-4 h-4 text-green-400" />
            <span className="text-[10px] font-black uppercase tracking-widest">Setlists</span>
          </div>
          <div className="text-2xl font-black text-foreground">{setlists.length}</div>
        </div>
      </div>

      <RepertoireManager initialSongs={songs} initialSetlists={setlists} />
    </div>
  )
}
