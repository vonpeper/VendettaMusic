"use client"

import { useState } from "react"
import { CheckCircle2, Clock, XCircle, User, Music, Send, Loader2, Bell } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { resendIndividualMusicianNotificationAction, sendTodayReminderToMusicianAction } from "@/actions/notifications"

export function MusicianStatusList({ 
  musicians, 
  eventId, 
  bookingId,
  isToday = false,
}: { 
  musicians: any[]; 
  eventId: string; 
  bookingId: string;
  isToday?: boolean;
}) {
  const [loading, setLoading] = useState<string | null>(null)

  if (!musicians || musicians.length === 0) {
    return (
      <div className="text-center py-6 text-muted-foreground italic text-sm">
        No hay músicos asignados a este evento.
      </div>
    )
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "confirmed":
        return <CheckCircle2 className="w-4 h-4 text-green-500" />
      case "rejected":
        return <XCircle className="w-4 h-4 text-red-500" />
      default:
        return <Clock className="w-4 h-4 text-yellow-500" />
    }
  }

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "confirmed":
        return "Confirmado"
      case "rejected":
        return "Rechazado"
      default:
        return "Pendiente"
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "confirmed":
        return "bg-green-500/10 text-green-500 border-green-500/20"
      case "rejected":
        return "bg-red-500/10 text-red-500 border-red-500/20"
      default:
        return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20"
    }
  }

  const handleResend = async (musicianId: string) => {
    if (!eventId || !bookingId) {
      toast.error("Información de evento o reserva faltante")
      return
    }

    setLoading(`resend-${musicianId}`)
    try {
      const res = await resendIndividualMusicianNotificationAction(musicianId, eventId, bookingId)
      if (res.success) toast.success(res.message)
      else toast.error(res.error)
    } catch (err) {
      toast.error("Error de conexión")
    } finally {
      setLoading(null)
    }
  }

  const handleTodayReminder = async (musicianId: string, name: string) => {
    setLoading(`today-${musicianId}`)
    try {
      const res = await sendTodayReminderToMusicianAction(musicianId, eventId)
      if (res.success) toast.success(res.message || `Recordatorio enviado a ${name}`)
      else toast.error(res.error)
    } catch (err) {
      toast.error("Error de conexión")
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="space-y-3 min-w-0 max-w-full">
      {musicians.map((m: any) => (
        <div 
          key={m.id} 
          className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-muted/30 border border-border/40 min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-full bg-blue-600/10 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-blue-600" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-foreground break-words">
                {m.musician?.user?.name || "Músico"}
              </div>
              <div className="text-[10px] text-muted-foreground flex items-center gap-1 min-w-0">
                <Music className="w-3 h-3 shrink-0" />
                <span className="break-words">{m.musician?.instrument || "Instrumento no especificado"}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Badge variant="outline" className={`text-[9px] font-black uppercase tracking-tighter ${getStatusColor(m.status)}`}>
              {getStatusIcon(m.status)}
              <span className="ml-1.5">{getStatusLabel(m.status)}</span>
            </Badge>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-primary transition-colors"
              disabled={loading === `resend-${m.musicianId}`}
              onClick={() => handleResend(m.musicianId)}
              title="Re-notificar convocatoria por WhatsApp"
            >
              {loading === `resend-${m.musicianId}` ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
            </Button>

            {isToday && m.status !== "rejected" && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-amber-500 hover:text-amber-400 transition-colors"
                disabled={loading === `today-${m.musicianId}`}
                onClick={() => handleTodayReminder(m.musicianId, m.musician?.user?.name || "músico")}
                title="Enviar recordatorio de show de HOY"
              >
                {loading === `today-${m.musicianId}` ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Bell className="w-3 h-3" />
                )}
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
