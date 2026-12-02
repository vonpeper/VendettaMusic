import { db } from "@/lib/db"
import { Button } from "@/components/ui/button"
import { AttendanceConfirmButtons } from "@/components/musicians/AttendanceConfirmButtons"
import { CheckCircle2, Calendar, MapPin, Clock } from "lucide-react"
import Link from "next/link"
import { Metadata } from "next"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ musicianId: string; eventId: string }>;
}): Promise<Metadata> {
  const { musicianId, eventId } = await params

  const [musician, event] = await Promise.all([
    db.musicianProfile.findUnique({
      where: { id: musicianId },
      include: { user: true },
    }),
    db.event.findUnique({
      where: { id: eventId },
    }),
  ])

  const musicianName = musician?.user?.name || "Músico"
  const eventName = event?.customName || "Show Vendetta"
  
  // Format event date
  const eventDate = event?.date
    ? new Date(event.date).toLocaleDateString("es-MX", { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    : ""

  return {
    title: `Convocatoria: ${musicianName} - ${eventName} | Vendetta Music`,
    description: `Hola ${musicianName}, confirma tu asistencia al show "${eventName}" del ${eventDate}.`,
    icons: {
      other: [
        {
          rel: "image_src",
          url: "https://vendetta.mx/images/opengraph-confirmacion.png?v=3",
        },
      ],
    },
    openGraph: {
      title: `🎸 Convocatoria: ${musicianName}`,
      description: `Show: ${eventName}\n📅 ${eventDate}\nPresiona aquí para confirmar tu asistencia.`,
      url: `https://vendetta.mx/confirmar/${musicianId}/${eventId}`,
      siteName: "Vendetta Music Operations",
      images: [
        {
          url: "https://vendetta.mx/images/opengraph-confirmacion.png?v=3",
          width: 1200,
          height: 630,
          alt: "Convocatoria Vendetta Live Music",
          type: "image/png",
        },
      ],
      locale: "es_MX",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `🎸 Convocatoria: ${musicianName}`,
      description: `Show: ${eventName} • ${eventDate}`,
      images: ["https://vendetta.mx/images/opengraph-confirmacion.png?v=3"],
    },
  }
}


export default async function ConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ musicianId: string; eventId: string }>;
  searchParams: Promise<{ success?: string; rejected?: string; token?: string }>;
}) {
  const { musicianId, eventId } = await params
  const { success: successParam, rejected: rejectedParam, token } = await searchParams

  const [musician, event, existingAssignment] = await Promise.all([
    db.musicianProfile.findUnique({
      where: { id: musicianId },
      include: { user: true },
    }),
    db.event.findUnique({
      where: { id: eventId },
      include: { location: true },
    }),
    db.eventMusician.findFirst({
      where: { eventId, musicianId }
    })
  ])

  const showSuccess = successParam === "true" || existingAssignment?.status === "confirmed"
  const showRejected = rejectedParam === "true" || existingAssignment?.status === "rejected"

  if (!musician || !event) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white mb-2">Enlace no válido</h1>
          <p className="text-gray-400">El evento o el músico no existen en nuestro sistema.</p>
        </div>
      </div>
    )
  }

  if (showSuccess) {
    // ... (existing success view)
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-card border border-green-500/30 rounded-3xl p-8 text-center shadow-2xl">
          <div className="flex justify-center mb-8">
            <img 
              src="/images/logo-vendetta-2026.webp" 
              alt="Vendetta Music" 
              width={380}
              height={116}
              className="h-20 w-auto object-contain"
            />
          </div>
          <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-400" />
          </div>
          <h1 className="text-3xl font-heading font-black text-white mb-2">¡Asistencia Confirmada!</h1>
          <p className="text-gray-400 mb-8">
            Gracias {musician.user?.name || "Músico"}, tu asistencia para el evento con {event.customName || "Vendetta"} ha sido registrada correctamente.
          </p>
          <div className="space-y-4">
             <div className="p-4 bg-white/5 rounded-2xl border border-white/10 text-left">
                <div className="flex items-center gap-3 text-white font-bold mb-2">
                   <Calendar className="w-4 h-4 text-primary" />
                   {event.date.toLocaleDateString("es-MX", { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}
                </div>
                {event.performanceStart && (
                  <div className="flex items-center gap-3 text-gray-300 text-sm mb-2">
                    <Clock className="w-4 h-4 text-primary" />
                    Show: {event.performanceStart} {event.performanceEnd ? ` - ${event.performanceEnd}` : ''}
                  </div>
                )}
                {event.location && (
                  <div className="flex items-center gap-3 text-gray-300 text-sm">
                    <MapPin className="w-4 h-4 text-primary" />
                    {event.location.name}
                  </div>
                )}
             </div>
          </div>
        </div>
      </div>
    )
  }

  if (showRejected) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-card border border-red-500/30 rounded-3xl p-8 text-center shadow-2xl">
          <div className="flex justify-center mb-8">
            <img 
              src="/images/logo-vendetta-2026.webp" 
              alt="Vendetta Music" 
              width={380}
              height={116}
              className="h-20 w-auto object-contain"
            />
          </div>
          <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
             <span className="text-4xl">❌</span>
          </div>
          <h1 className="text-3xl font-heading font-black text-white mb-2">Fecha Rechazada</h1>
          <p className="text-gray-400 mb-8">
            Entendido, {musician.user?.name || "Músico"}. Hemos notificado al administrador que no estás disponible para esta fecha.
          </p>
          <div className="p-4 bg-white/5 rounded-2xl border border-white/10 text-left">
             <div className="text-white font-bold text-sm mb-1">{event.customName || "Evento Vendetta"}</div>
             <div className="text-gray-400 text-xs">
                {event.date.toLocaleDateString("es-MX", { day: 'numeric', month: 'long' })}
             </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-card border border-white/10 rounded-3xl p-8 shadow-2xl">
        <div className="flex justify-center mb-8">
          <img 
            src="/images/logo-vendetta-2026.webp" 
            alt="Vendetta Music" 
            width={380}
            height={116}
            className="h-28 w-auto object-contain"
          />
        </div>
        <div className="text-center mb-8">
          <div className="bg-primary/10 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-primary/20">
             <span className="text-2xl">🤘</span>
          </div>
          <h1 className="text-2xl font-heading font-black text-white">Hola, {musician.user.name}</h1>
          <p className="text-gray-400 mt-2">¿Confirmas tu asistencia para este evento?</p>
        </div>

        <div className="p-5 bg-white/5 rounded-2xl border border-white/10 mb-8 space-y-3">
          <div className="text-lg font-bold text-white flex items-center gap-2">
            <span className="text-primary">●</span> {event.customName || "Show Vendetta"}
          </div>
          <div className="flex items-center gap-3 text-gray-300 text-sm">
            <Calendar className="w-4 h-4 text-primary" />
            {event.date.toLocaleDateString("es-MX", { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })}
          </div>
          {event.performanceStart && (
            <div className="flex items-center gap-3 text-gray-300 text-sm">
              <Clock className="w-4 h-4 text-primary" />
              {event.performanceStart} - {event.performanceEnd || '---'}
            </div>
          )}
          {event.location && (
            <div className="flex items-center gap-3 text-gray-300 text-sm">
              <MapPin className="w-4 h-4 text-primary" />
              {event.location.name}
            </div>
          )}
        </div>

        <AttendanceConfirmButtons musicianId={musicianId} eventId={eventId} token={token} />
        
        <p className="text-[10px] text-muted-foreground text-center mt-6 uppercase tracking-widest">
          Vendetta Operational Dashboard
        </p>
      </div>
    </div>
  )
}


