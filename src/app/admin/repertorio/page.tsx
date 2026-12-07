export const dynamic = "force-dynamic"
import { db } from "@/lib/db"
import { RepertoireManager } from "@/components/admin/RepertoireManager"
import Link from "next/link"
import { Music, ListMusic, Layers, Radio } from "lucide-react"
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"

export default async function AdminRepertorioPage() {
  const session = await auth()
  if (!session || session.user?.role !== "ADMIN") {
    redirect("/admin")
  }
  const [songs, setlists] = await Promise.all([
    db.song.findMany({ 
      orderBy: { title: "asc" },
      where: { status: "active" }
    }),
    db.setlist.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        songs: {
          include: { song: true },
          orderBy: { order: "asc" }
        }
      }
    })
  ])

  // Categorization metrics
  const totalSongs = songs.length
  const genres = Array.from(new Set(songs.map(s => s.genre).filter(Boolean))).length
  const eras = Array.from(new Set(songs.map(s => s.era).filter(Boolean))).length

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-background min-h-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-foreground tracking-tight">Repertorio Maestro</h1>
          <p className="text-muted-foreground mt-1 text-sm">Gestiona la biblioteca de canciones, importa material y crea setlists dinámicos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/ensayos" className="px-3 py-1.5 rounded-xl border border-border/40 bg-card text-xs font-bold hover:bg-muted transition-colors">
            Ensayos
          </Link>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Music className="w-4 h-4 text-primary" />
            <span className="text-[10px] font-black uppercase tracking-widest">Total Canciones</span>
          </div>
          <div className="text-2xl font-black text-foreground">{totalSongs}</div>
        </div>
        
        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Layers className="w-4 h-4 text-blue-400" />
            <span className="text-[10px] font-black uppercase tracking-widest">Géneros</span>
          </div>
          <div className="text-2xl font-black text-foreground">{genres}</div>
        </div>

        <div className="bg-card border border-border/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Radio className="w-4 h-4 text-purple-400" />
            <span className="text-[10px] font-black uppercase tracking-widest">Épocas</span>
          </div>
          <div className="text-2xl font-black text-foreground">{eras}</div>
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
