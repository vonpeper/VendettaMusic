export const dynamic = "force-dynamic"
import { db } from "@/lib/db"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { NuevoEventoButton } from "@/components/admin/EventActions"
import { PastShowButton } from "@/components/admin/PastShowModal"
import { MasterEventsTable } from "@/components/admin/MasterEventsTable"
import { autoCompleteConcludedEvents } from "@/lib/events-automation"
import { Info, Bell } from "lucide-react"

const MXN = (v: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(v)

const DRESS_LABELS: Record<string, string> = {
  formal:        "🎩 Formal",
  formal_casual: "👔 Formal Casual",
  rock:          "🎸 Rock",
  nocturno:      "🌙 Nocturno",
}

const STATUS_COLORS: Record<string, string> = {
  pendiente:  "border-yellow-500/40 text-yellow-300 bg-yellow-900/30",
  agendado:   "border-green-500/40 text-green-300 bg-green-900/30",
  completado: "border-blue-500/40 text-blue-300 bg-blue-900/30",
  cancelado:  "border-red-500/40 text-red-300 bg-red-900/30",
}

export default async function AdminEventosPage() {
  // Reconciliar eventos pasados de forma transparente
  await autoCompleteConcludedEvents()

  const [events, clients, locations, packages, musicianProfiles] = await Promise.all([
    db.event.findMany({
      orderBy: { date: "desc" },
      include: {
        client:   { include: { user: true } },
        location: true,
        package:  true,
        bookingRequest: {
          include: {
            lineItems: true,
            sourceInquiry: { select: { message: true } },
          }
        },
        musicians: true,
      }
    }),
    db.clientProfile.findMany({
      include: { user: true },
      orderBy: { user: { name: "asc" } }
    }),
    db.location.findMany({ orderBy: { name: "asc" } }),
    db.package.findMany({ orderBy: { name: "asc" } }),
    db.musicianProfile.findMany({
      where: { status: "active" },
      include: { user: true },
      orderBy: { user: { name: "asc" } }
    }),
  ])

  const clientsMapped = clients.map(c => ({
    id: c.id,
    name: c.user?.name ?? c.user?.email ?? "Sin nombre",
    phone: c.whatsapp || null,
    email: c.user?.email || null,
    city: c.city || null
  }))
  
  // Filtrar solo Ingenieros y Staff para el campo de Audio Engineer
  const staffMapped = musicianProfiles
    .filter(p => 
      p.instrument?.toLowerCase().includes("ingeniero") || 
      p.instrument?.toLowerCase().includes("staff")
    )
    .map(p => ({ id: p.id, name: p.user?.name ?? "Sin nombre" }))

  const allMusiciansMapped = musicianProfiles.map(p => ({ 
    id: p.id, 
    name: p.user?.name ?? "Sin nombre",
    instrument: p.instrument || "Músico",
    isTitular: p.isTitular
  }))

  const now = new Date()

  return (
    <div className="p-8 bg-background min-h-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground tracking-tight">
            Registro Maestro de Eventos
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Shows confirmados — sincronizados automáticamente con Eventualidades e Ingresos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PastShowButton
            musicians={allMusiciansMapped}
            className="border-border/50 bg-card hover:bg-muted/80 text-foreground gap-2 h-10 px-4 rounded-full font-bold text-xs shadow-sm transition-all cursor-pointer"
          />
          <NuevoEventoButton
            variant="compact"
            clients={clientsMapped}
            locations={locations}
            packages={packages}
            staff={staffMapped}
            allMusicians={allMusiciansMapped}
          />
        </div>
      </div>

      <MasterEventsTable 
        events={events}
        clients={clientsMapped}
        locations={locations}
        packages={packages}
        staff={staffMapped}
        allMusicians={allMusiciansMapped}
      />
    </div>
  )
}
