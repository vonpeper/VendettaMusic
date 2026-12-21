import type { Metadata } from "next"
import Link from "next/link"
import { Music2, ArrowRight } from "lucide-react"
import { db } from "@/lib/db"
import { ensureSqliteSchemaReady } from "@/lib/db-bootstrap"
import { normalizeOfficialGenre, OFFICIAL_GENRES } from "@/lib/repertoire"
import { RockBackground } from "@/components/funnel/RockBackground"
import { OfficialRepertoireContent } from "@/components/quote/OfficialRepertoireDialogs"
import { Button } from "@/components/ui/button"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Repertorio Oficial | Vendetta Live Music",
  description:
    "Consulta el catálogo oficial de Vendetta: banda 100% Pop & Rock en vivo (Rock en tu Idioma, 80s/90s, Ska, Disco y 2000s). Sin pistas ni formato versátil.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
}

export default async function PublicRepertorioPage() {
  await ensureSqliteSchemaReady()
  const rawActiveSongs = await db.song.findMany({
    where: {
      status: "active",
      genre: { in: [...OFFICIAL_GENRES] },
    },
    orderBy: [{ genre: "asc" }, { title: "asc" }],
    select: { id: true, title: true, artist: true, genre: true, era: true },
  })

  const officialSongs = rawActiveSongs
    .map((s) => {
      const genre = normalizeOfficialGenre(s.genre)
      return genre ? { ...s, genre } : null
    })
    .filter((s): s is NonNullable<typeof s> => s !== null)

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-950 relative overflow-x-hidden font-sans selection:bg-red-600 selection:text-white">
      <RockBackground intensity="subtle" />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-28 pb-16 relative z-10 space-y-6">
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-lg shadow-slate-200/50 overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-500" />
          <div className="p-6 sm:p-8 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-red-600">
                <Music2 className="w-3.5 h-3.5" /> Consulta de Clientes
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-950">
                Repertorio Oficial 100% Pop &amp; Rock en Vivo
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
                5 géneros oficiales en inglés y español · Cero pistas pregrabadas · No somos grupo versátil.
              </p>
            </div>
            <Button
              asChild
              className="h-11 px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs uppercase tracking-wider shrink-0 shadow-md shadow-red-600/20"
            >
              <Link href="/cotizar">
                Cotizar Mi Fecha
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Link>
            </Button>
          </div>

          <div className="p-6 sm:p-8">
            <OfficialRepertoireContent songs={officialSongs} />
          </div>
        </div>
      </div>
    </div>
  )
}
