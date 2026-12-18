"use client"

import { useState, useTransition, useEffect } from "react"
import { Button } from "@/components/ui/button"
import {
  Copy,
  Check,
  ExternalLink,
  Lock,
  RefreshCw,
  Bell,
  Send,
  Smartphone,
  MessageCircle,
  Loader2,
} from "lucide-react"
import { toast } from "sonner"
import { regenerateMusicianLinkAction } from "@/actions/musician-app"

interface AgendaLinkShareProps {
  initialToken: string
  initialSubscribersCount: number
}

export function AgendaLinkShare({
  initialToken,
  initialSubscribersCount,
}: AgendaLinkShareProps) {
  const [token, setToken] = useState(initialToken)
  const [subscribersCount, setSubscribersCount] = useState(initialSubscribersCount)
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [isRotating, startRotate] = useTransition()
  const [isSendingPush, setIsSendingPush] = useState(false)
  const [origin, setOrigin] = useState("https://vendetta.mx")

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin)
    }
  }, [])

  const path = `/musicos/${token}`

  const getFullUrl = (relPath: string) => `${origin}${relPath}`

  const handleCopyLink = () => {
    const url = getFullUrl(path)
    navigator.clipboard.writeText(url)
    setCopiedLink(true)
    toast.success("Enlace privado de músicos copiado")
    setTimeout(() => setCopiedLink(false), 2000)
  }

  const handleCopyWhatsappInvite = () => {
    const url = getFullUrl(path)
    const message = [
      "🎸 *App Oficial de Agenda Vendetta (Acceso Privado Músicos)*",
      "",
      "Abre este enlace privado en tu celular para consultar las fechas de shows, horarios de llamado y mapas:",
      `👉 ${url}`,
      "",
      "📲 *Cómo instalarla como App (sin entrar a la web ni al panel):*",
      "• *Android (Chrome):* Abre el link → Toca *Instalar App* (o menú ⋮ → Agregar a pantalla principal).",
      "• *iPhone (Safari):* Abre el link → Toca *Compartir* → *Agregar a pantalla de inicio* → Ábrela desde el ícono.",
      "",
      "🔔 *Importante:* Una vez instalada, toca el botón *Alertas* dentro de la app para recibir recordatorios automáticos de cada show.",
    ].join("\n")

    navigator.clipboard.writeText(message)
    setCopiedInvite(true)
    toast.success("Invitación para WhatsApp copiada al portapapeles")
    setTimeout(() => setCopiedInvite(false), 2500)
  }

  const handleRegenerate = () => {
    const confirmed = window.confirm(
      "¿Regenerar el enlace privado de músicos?\n\nEsto invalidará de inmediato el enlace anterior y desconectará las alertas push antiguas para que tengas que compartir el nuevo link en el grupo."
    )
    if (!confirmed) return

    startRotate(async () => {
      const res = await regenerateMusicianLinkAction()
      if (res.success && "token" in res && res.token) {
        setToken(res.token)
        setSubscribersCount(0)
        toast.success("Enlace privado regenerado y link anterior revocado")
      } else {
        toast.error(("error" in res && res.error) || "No se pudo regenerar el enlace")
      }
    })
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-purple-950/30 to-indigo-950/20 border border-purple-500/30 rounded-2xl p-6 space-y-5">
        <div>
          <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
            <div className="flex items-center gap-2 text-purple-400">
              <Lock className="w-5 h-5" />
              <span className="text-xs font-black uppercase tracking-widest">
                Acceso Privado Exclusivo Músicos
              </span>
            </div>

            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <Smartphone className="w-3.5 h-3.5" />
              {subscribersCount} {subscribersCount === 1 ? "dispositivo vinculado" : "dispositivos vinculados"}
            </span>
          </div>

          <h3 className="text-xl font-heading font-black text-white mb-2">
            App Instalable de Agenda (Sin Admin ni Landing)
          </h3>
          <p className="text-xs md:text-sm text-gray-300 leading-relaxed">
            Comparte este link privado con tus músicos para que instalen la app directamente en Android o iPhone. La app abre únicamente la agenda de shows y notificaciones push — sin acceso al panel administrativo ni a la página comercial.
          </p>
        </div>

        {/* Link Card */}
        <div className="bg-black/50 border border-white/10 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] text-muted-foreground uppercase font-black tracking-wider">
              Enlace Privado Activo
            </div>
            <span className="text-[10px] font-bold text-amber-400/90 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
              Token Secreto · No indexable
            </span>
          </div>

          <code className="text-xs sm:text-sm font-black text-primary font-mono block truncate bg-black/60 border border-white/10 rounded-lg px-3 py-2.5 select-all">
            {getFullUrl(path)}
          </code>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyLink}
              className="border-white/15 hover:bg-white/10 text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? "¡Link Copiado!" : "Copiar Enlace"}
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleCopyWhatsappInvite}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />}
              {copiedInvite ? "¡Mensaje Copiado!" : "Copiar Invitación WhatsApp"}
            </Button>

            <Button
              size="sm"
              asChild
              className="bg-primary hover:bg-primary/90 text-white text-xs font-bold gap-1.5 h-9 px-3.5"
            >
              <a href={path} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="w-3.5 h-3.5" /> Abrir App
              </a>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isRotating}
              onClick={handleRegenerate}
              className="ml-auto text-xs font-bold text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 gap-1.5 h-9 px-3 cursor-pointer"
            >
              {isRotating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Regenerar / Revocar Link
            </Button>
          </div>
        </div>

        {/* Broadcast Push Reminder Controls */}
        <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-purple-400" /> Notificaciones Push a la Banda
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Envía un recordatorio del próximo show o una prueba a todos los músicos que instalaron y activaron alertas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSendingPush}
              onClick={async () => {
                setIsSendingPush(true)
                try {
                  const { testPushBroadcastAction } = await import("@/actions/push")
                  const res = await testPushBroadcastAction()
                  if (res.success) {
                    toast.success(res.message)
                  } else {
                    toast.error(res.message)
                  }
                } finally {
                  setIsSendingPush(false)
                }
              }}
              className="border-purple-500/40 text-purple-300 hover:bg-purple-500/10 text-xs font-bold h-9 px-3.5 rounded-xl cursor-pointer gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Probar Push
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={isSendingPush}
              onClick={async () => {
                setIsSendingPush(true)
                try {
                  const { sendTodayShowReminderAction } = await import("@/actions/push")
                  const res = await sendTodayShowReminderAction()
                  if (res.success) {
                    toast.success(res.message)
                  } else {
                    toast.error(res.message)
                  }
                } finally {
                  setIsSendingPush(false)
                }
              }}
              className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold h-9 px-4 rounded-xl shadow-md cursor-pointer"
            >
              Enviar Recordatorio Show
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
