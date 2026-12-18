import type { Metadata } from "next"
import { Lock } from "lucide-react"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Acceso Privado | Vendetta Agenda",
  description: "Se requiere un enlace privado válido para acceder a la agenda de músicos.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  manifest: null,
  openGraph: null,
  twitter: null,
}

export default function MusicianRootLockedPage() {
  return (
    <main className="min-h-screen bg-[#07080D] text-foreground flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-zinc-950/90 border border-white/10 rounded-3xl p-8 text-center shadow-2xl space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-heading font-black text-white uppercase tracking-tight">
          Enlace Privado Requerido
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Abre el enlace privado compartido por el administrador en el grupo oficial para consultar la agenda y activar notificaciones.
        </p>
      </div>
    </main>
  )
}
