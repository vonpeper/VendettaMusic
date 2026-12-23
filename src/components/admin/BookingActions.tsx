"use client"

import { useState } from "react"
import { Button }   from "@/components/ui/button"
import { Check, X, Loader2, Users, Send } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { sendAutomatedClientWhatsAppAction } from "@/actions/notifications"
import { MessageSquare, Zap } from "lucide-react"

export function BookingActions({ 
  bookingId, 
  clientName, 
  musicians = [],
  forceSync = false,
  isAlreadyScheduled = false,
  currentMusicianIds = [],
  eventMusicians = [],
  notifications = []
}: { 
  bookingId: string; 
  clientName: string;
  musicians?: any[];
  forceSync?: boolean;
  isAlreadyScheduled?: boolean;
  currentMusicianIds?: string[];
  eventMusicians?: any[];
  notifications?: any[];
}) {
  const [note,    setNote]    = useState("")
  const [loading, setLoading] = useState<"confirm" | "reject" | "sync" | "whatsapp" | null>(null)
  const [done,    setDone]    = useState(false)
  const [selectedMusicians, setSelectedMusicians] = useState<string[]>(
    (currentMusicianIds.length > 0 
      ? currentMusicianIds.filter(id => {
          const em = eventMusicians.find(e => e.musicianId === id);
          return em?.status !== "REJECTED";
        })
      : musicians
          // Default automatically selected to titular musicians only
          .filter(m => m.isTitular && m.status === "active" && !["Proveedor"].includes(m.instrument || ""))
          .map(m => m.id)
    ).filter(id => musicians.some(m => m.id === id))
  )
  const router = useRouter()

  const handleAutomatedWhatsApp = async () => {
    setLoading("whatsapp")
    try {
      const res = await sendAutomatedClientWhatsAppAction(bookingId)
      if (res.success) toast.success(res.message)
      else toast.error(res.error)
    } catch (err) {
      toast.error("Error de conexión")
    } finally {
      setLoading(null)
    }
  }

  const toggleMusician = (id: string) => {
    setSelectedMusicians(prev => 
      prev.includes(id) ? prev.filter(mid => mid !== id) : [...prev, id]
    )
  }

  async function handleAction(action: "confirm" | "reject" | "sync") {
    const actionToApi = action === "sync" ? "confirm" : action
    setLoading(action)
    try {
      const res  = await fetch("/api/booking", {
        method:  "PATCH",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ 
          bookingId, 
          action: actionToApi, 
          adminNote: note,
          musicianIds: action === "confirm" ? selectedMusicians : undefined
        })
      })
      const json = await res.json()
      if (json.success) {
        setDone(true)
        const msg = action === "sync" ? "Sincronización exitosa" : `Acción ${action === 'confirm' ? 'confirmada' : 'rechazada'} con éxito`
        toast.success(msg)
        router.refresh()
      } else {
        toast.error("Error al procesar la acción")
      }
    } catch (err) {
      toast.error("Error de conexión")
    } finally {
      setLoading(null)
    }
  }

  if (done) return (
    <div className="text-xs text-green-700 font-bold flex items-center gap-1.5 p-4 bg-green-900/10 border border-green-500/20 rounded-xl">
      <Check className="w-3.5 h-3.5" /> Acción realizada. Recargando datos...
    </div>
  )

  if (forceSync) {
    return (
      <Button
        onClick={() => handleAction("sync")}
        disabled={loading !== null}
        className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] bg-orange-600 hover:bg-orange-500 gap-2 font-bold rounded-xl"
      >
        {loading === "sync"
          ? <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          : <Check className="w-4 h-4 shrink-0" />
        }
        <span>Publicar Show</span>
      </Button>
    )
  }

  return (
    <div className="space-y-4 min-w-0 max-w-full">

      <div className="space-y-3 pb-2 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 min-w-0">
          <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-2 min-w-0">
            <Users className="w-3 h-3 shrink-0" /> Convocar Músicos
          </label>
          <span className="text-[10px] font-bold text-blue-600 shrink-0">{selectedMusicians.length} Seleccionados</span>
        </div>
        <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1 scrollbar-hide min-w-0">
          {musicians.map(m => {
            const isSelected = selectedMusicians.includes(m.id)
            const mPhone = m.whatsapp || ""
            const nNotif = notifications?.find(n => n.type === "musician_gig" && n.recipient === mPhone)
            const isSent = nNotif?.status === "sent" || nNotif?.status === "successful"
            const isFailed = nNotif?.status === "failed"
            const evMus = eventMusicians.find(em => em.musicianId === m.id)
            const isRejected = evMus?.status === "REJECTED"

            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (isRejected) return; // Prevent selection if rejected
                  toggleMusician(m.id)
                }}
                disabled={isRejected}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-[10px] font-bold transition-all max-w-full min-w-0 whitespace-normal text-left leading-tight",
                  isRejected 
                    ? "bg-red-900/10 border-red-500/20 text-red-500 opacity-50 cursor-not-allowed line-through"
                    : isSelected 
                      ? (isSent ? "bg-green-600/20 border-green-600 text-green-700" : isFailed ? "bg-red-600/20 border-red-600 text-red-600" : "bg-blue-600/20 border-blue-600 text-blue-600")
                      : "bg-background border-border/40 text-muted-foreground opacity-60 hover:opacity-100"
                )}
              >
                <span className="break-words">{m.name.split(' ')[0]}</span>
                <span className="opacity-60 font-normal break-words">({m.instrument || 'Músico'})</span>
                {isSelected && !isSent && !isFailed && !isRejected && <Check className="w-2.5 h-2.5 shrink-0" />}
                {isSent && !isRejected && <span title="Enviado" className="shrink-0"><Check className="w-2.5 h-2.5 text-green-600" /></span>}
                {isFailed && !isRejected && <span title="Falló" className="shrink-0"><X className="w-2.5 h-2.5 text-red-600" /></span>}
                {isRejected && <span title="Rechazado" className="shrink-0"><X className="w-2.5 h-2.5" /></span>}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2 min-w-0">
        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest pl-1">Notas Administrativas</label>
        <textarea
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Ej: Ya hablé con el cliente por WA, todo listo para el montaje."
          rows={3}
          className="w-full text-sm bg-background border border-border/40 rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-blue-600/50 resize-none transition-all min-w-0"
        />
      </div>
      <div className="flex flex-col sm:flex-row gap-2.5 min-w-0">
        <Button
          onClick={() => handleAction("confirm")}
          disabled={loading !== null}
          className="w-full sm:w-auto sm:flex-1 min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] bg-green-600 hover:bg-green-500 gap-2 font-bold rounded-xl text-white uppercase text-[10px] tracking-widest"
        >
          {loading === "confirm"
            ? <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            : <Check className="w-4 h-4 shrink-0" />
          }
          <span>{isAlreadyScheduled ? "Actualizar Staff" : "Confirmar"}</span>
        </Button>
        <Button
          onClick={() => handleAction("reject")}
          disabled={loading !== null}
          variant="outline"
          className="w-full sm:w-auto sm:flex-1 min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] border-red-900/50 text-red-500 hover:bg-red-900/30 gap-2 font-bold rounded-xl uppercase text-[10px] tracking-widest"
        >
          {loading === "reject"
            ? <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            : <X className="w-4 h-4 shrink-0" />
          }
          <span>Rechazar</span>
        </Button>
      </div>
    </div>
  )
}
