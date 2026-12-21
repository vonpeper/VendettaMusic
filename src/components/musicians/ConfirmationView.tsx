import { Button } from "@/components/ui/button"
import { AttendanceConfirmButtons } from "@/components/musicians/AttendanceConfirmButtons"
import { loadConfirmationContext } from "@/lib/confirm-resolver"
import { resolveMusicianGigTemplateData } from "@/lib/notifications/musician-gig-payload"
import { CheckCircle2, Calendar, MapPin, Clock, Sparkles, Shirt, ExternalLink, Volume2, Music2 } from "lucide-react"

interface ConfirmationViewProps {
  musicianId: string
  eventId: string
  success?: string
  rejected?: string
  token?: string
}

export async function ConfirmationView({
  musicianId,
  eventId,
  success: successParam,
  rejected: rejectedParam,
  token,
}: ConfirmationViewProps) {
  const { musician, event, existingAssignment, songsById } = await loadConfirmationContext(musicianId, eventId)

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

  const gigSummary = resolveMusicianGigTemplateData({
    musicianName: musician.user?.name || "Músico",
    formattedDate: event.date.toLocaleDateString("es-MX", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "America/Mexico_City",
    }),
    event,
    booking: event.bookingRequest || null,
    songsById,
  })

  if (showSuccess) {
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
            <div className="p-4 bg-white/5 rounded-2xl border border-white/10 text-left space-y-2">
              <div className="flex items-center gap-3 text-white font-bold">
                <Calendar className="w-4 h-4 text-primary shrink-0" />
                {event.date.toLocaleDateString("es-MX", {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                  timeZone: "America/Mexico_City",
                })}
              </div>
              <div className="flex items-center gap-3 text-gray-300 text-sm">
                <Sparkles className="w-4 h-4 text-primary shrink-0" />
                <span>{gigSummary.ceremony} · Vestimenta: {gigSummary.dressCode}</span>
              </div>
              <div
                className={`flex items-center gap-2.5 text-xs font-bold px-3 py-2 rounded-xl border ${
                  gigSummary.audioMode === "client"
                    ? "bg-amber-500/15 border-amber-500/30 text-amber-200"
                    : "bg-emerald-500/10 border-emerald-500/25 text-emerald-200"
                }`}
              >
                <Volume2 className="w-4 h-4 shrink-0" />
                <span>{gigSummary.audioLabel}</span>
              </div>
              {(gigSummary.preferredGenresLabel || gigSummary.mustPlaySummary || gigSummary.doNotPlaySummary) && (
                <div className="text-xs text-slate-200 bg-white/5 border border-white/10 rounded-xl p-3 space-y-1">
                  <div className="font-bold text-primary flex items-center gap-1.5">
                    <Music2 className="w-3.5 h-3.5" /> Preferencias Musicales del Cliente
                  </div>
                  {gigSummary.preferredGenresLabel && <div>• Géneros: {gigSummary.preferredGenresLabel}</div>}
                  {gigSummary.mustPlaySummary && <div>• Imperdibles: {gigSummary.mustPlaySummary}</div>}
                  {gigSummary.doNotPlaySummary && <div>• No tocar: {gigSummary.doNotPlaySummary}</div>}
                </div>
              )}
              <div className="flex items-start gap-3 text-gray-300 text-sm">
                <Clock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div>Cita y Montaje: {gigSummary.arrivalTime} hrs · Soundcheck: {gigSummary.setupTime} hrs</div>
                  <div>Show en Vivo: {gigSummary.performanceStart} - {gigSummary.performanceEnd} hrs</div>
                </div>
              </div>
              <div className="flex items-start gap-3 text-gray-300 text-sm">
                <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <div className="font-semibold text-white">{gigSummary.location}</div>
                  {gigSummary.address !== "Por confirmar" && gigSummary.address !== gigSummary.location && (
                    <div className="text-xs text-gray-400">{gigSummary.address}</div>
                  )}
                  {gigSummary.mapsLink !== "Por confirmar" && (
                    <Button asChild size="sm" className="mt-2 w-full h-10 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl gap-2">
                      <a href={gigSummary.mapsLink} target="_blank" rel="noopener noreferrer">
                        <MapPin className="w-4 h-4" />
                        Abrir en Google Maps
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </Button>
                  )}
                </div>
              </div>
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
              {event.date.toLocaleDateString("es-MX", {
                day: "numeric",
                month: "long",
                timeZone: "America/Mexico_City",
              })}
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
            <Calendar className="w-4 h-4 text-primary shrink-0" />
            {event.date.toLocaleDateString("es-MX", {
              weekday: "short",
              year: "numeric",
              month: "short",
              day: "numeric",
              timeZone: "America/Mexico_City",
            })}
          </div>
          <div className="flex items-center gap-3 text-gray-300 text-sm">
            <Sparkles className="w-4 h-4 text-primary shrink-0" />
            <span>Tipo: {gigSummary.ceremony}</span>
          </div>
          <div className="flex items-center gap-3 text-gray-300 text-sm">
            <Shirt className="w-4 h-4 text-primary shrink-0" />
            <span>Vestimenta: {gigSummary.dressCode}</span>
          </div>
          <div
            className={`flex items-center gap-2.5 text-xs font-bold px-3 py-2 rounded-xl border ${
              gigSummary.audioMode === "client"
                ? "bg-amber-500/15 border-amber-500/30 text-amber-200"
                : "bg-emerald-500/10 border-emerald-500/25 text-emerald-200"
            }`}
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <span>{gigSummary.audioLabel}</span>
          </div>
          {(gigSummary.preferredGenresLabel || gigSummary.mustPlaySummary || gigSummary.doNotPlaySummary) && (
            <div className="text-xs text-slate-200 bg-white/5 border border-white/10 rounded-xl p-3 space-y-1">
              <div className="font-bold text-primary flex items-center gap-1.5">
                <Music2 className="w-3.5 h-3.5" /> Preferencias Musicales del Cliente
              </div>
              {gigSummary.preferredGenresLabel && <div>• Géneros: {gigSummary.preferredGenresLabel}</div>}
              {gigSummary.mustPlaySummary && <div>• Imperdibles: {gigSummary.mustPlaySummary}</div>}
              {gigSummary.doNotPlaySummary && <div>• No tocar: {gigSummary.doNotPlaySummary}</div>}
            </div>
          )}
          <div className="flex items-start gap-3 text-gray-300 text-sm">
            <Clock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div>Cita y Montaje: {gigSummary.arrivalTime} hrs · Soundcheck: {gigSummary.setupTime} hrs</div>
              <div>Show en Vivo: {gigSummary.performanceStart} - {gigSummary.performanceEnd} hrs</div>
            </div>
          </div>
          <div className="flex items-start gap-3 text-gray-300 text-sm">
            <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <div className="font-medium text-white">{gigSummary.location}</div>
              {gigSummary.address !== "Por confirmar" && gigSummary.address !== gigSummary.location && (
                <div className="text-xs text-gray-400">{gigSummary.address}</div>
              )}
              {gigSummary.mapsLink !== "Por confirmar" && (
                <Button asChild className="mt-2 w-full h-11 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl gap-2">
                  <a href={gigSummary.mapsLink} target="_blank" rel="noopener noreferrer">
                    <MapPin className="w-4 h-4" />
                    Abrir en Google Maps
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </Button>
              )}
            </div>
          </div>
          {gigSummary.notes && gigSummary.notes !== "Ninguna" && (
            <div className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
              📝 <strong>Notas:</strong> {gigSummary.notes}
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
