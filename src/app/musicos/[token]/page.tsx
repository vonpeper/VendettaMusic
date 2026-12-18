import type { Metadata } from "next"
import { Lock } from "lucide-react"
import { getAgendaEventsAction } from "@/actions/agenda"
import { AgendaCalendarView } from "@/components/agenda/AgendaCalendarView"
import { isValidMusicianAppToken } from "@/lib/musician-app"

export const dynamic = "force-dynamic"
export const revalidate = 0

function RestrictedMusicianView() {
  return (
    <main className="min-h-screen bg-[#07080D] text-foreground flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-zinc-950/90 border border-white/10 rounded-3xl p-8 text-center shadow-2xl space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-heading font-black text-white uppercase tracking-tight">
          Acceso Privado Restringido
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Este enlace de agenda para músicos no es válido o fue revocado. Solicita el enlace actualizado al administrador de Vendetta.
        </p>
      </div>
    </main>
  )
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const valid = await isValidMusicianAppToken(token)

  if (!valid) {
    return {
      title: "Acceso Restringido | Vendetta",
      description: "Acceso privado exclusivo para músicos de Vendetta.",
      robots: {
        index: false,
        follow: false,
        nocache: true,
      },
      manifest: null,
      openGraph: null,
      twitter: null,
    }
  }

  return {
    title: "Vendetta Agenda | App Músicos",
    description: "Agenda operativa privada y alertas de shows para músicos de Vendetta.",
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
    manifest: `/musicos/${token}/manifest.webmanifest`,
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: "Vendetta",
    },
    openGraph: {
      title: "🎸 Vendetta Agenda | App Músicos",
      description: "Acceso privado al calendario de fechas y alertas de shows de Vendetta.",
      siteName: "Vendetta Agenda",
      locale: "es_MX",
      type: "website",
    },
    twitter: {
      card: "summary",
      title: "🎸 Vendetta Agenda | App Músicos",
      description: "Acceso privado al calendario de fechas y alertas de shows.",
    },
  }
}

export default async function MusicianPrivateAgendaPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const valid = await isValidMusicianAppToken(token)

  if (!valid) {
    return <RestrictedMusicianView />
  }

  const events = await getAgendaEventsAction()

  return (
    <AgendaCalendarView
      events={events}
      mode="musician"
      musicianToken={token}
    />
  )
}
