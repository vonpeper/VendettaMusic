"use client"

import { useState, useEffect } from "react"
import {
  Bell,
  BellRing,
  BellOff,
  Check,
  Loader2,
  Send,
  X,
  ShieldCheck,
  MapPin,
  Clock,
  Shirt,
  Smartphone,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { motion, AnimatePresence } from "framer-motion"

const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  "BNed5hz80wadrpiAoeOqHQ5SWOa5Fgw_OJepWU8zomvD9HLPObjZGM_oc4L219jhAicmbUiG4dgct3gRCm24R-U"

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

interface NavigatorStandalone {
  standalone?: boolean
}

interface PushNotificationButtonProps {
  musicianToken?: string
}

export function PushNotificationButton({ musicianToken }: PushNotificationButtonProps) {
  const [isSupported, setIsSupported] = useState<boolean>(false)
  const [isIOS, setIsIOS] = useState<boolean>(false)
  const [isStandalone, setIsStandalone] = useState<boolean>(false)
  const [isSubscribing, setIsSubscribing] = useState<boolean>(false)
  const [isSendingTest, setIsSendingTest] = useState<boolean>(false)
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false)
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false)

  useEffect(() => {
    async function checkSubscription() {
      if (typeof window === "undefined") return

      const ua = window.navigator.userAgent.toLowerCase()
      const ios = /iphone|ipad|ipod/.test(ua)
      setIsIOS(ios)

      const nav = window.navigator as Navigator & NavigatorStandalone
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        nav.standalone === true ||
        Boolean(document.referrer && document.referrer.includes("android-app://"))
      setIsStandalone(standalone)

      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        return
      }
      setIsSupported(true)

      try {
        const reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        })
        await navigator.serviceWorker.ready
        const existingSub = await reg.pushManager.getSubscription()

        if (existingSub) {
          setIsSubscribed(true)
          await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              subscription: existingSub.toJSON(),
              token: musicianToken,
            }),
          }).catch(() => null)
        } else if (Notification.permission === "granted") {
          try {
            const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
            const newSub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey,
            })
            if (newSub) {
              await fetch("/api/push/subscribe", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  subscription: newSub.toJSON(),
                  token: musicianToken,
                }),
              }).catch(() => null)
              setIsSubscribed(true)
            }
          } catch (autoErr) {
            console.warn("Auto-subscribe on mount failed:", autoErr)
            setIsSubscribed(false)
          }
        } else {
          setIsSubscribed(false)
        }
      } catch (err) {
        console.error("Error checking subscription:", err)
      }
    }

    checkSubscription()
  }, [musicianToken])

  const registerServiceWorker = async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      })
      await navigator.serviceWorker.ready
      return reg
    } catch (err) {
      console.error("Service worker registration error:", err)
      return null
    }
  }

  const handleSubscribe = async () => {
    if (!isSupported) {
      if (isIOS && !isStandalone) {
        toast.info("En iPhone, primero instala la app en tu pantalla de inicio y ábrela desde ahí.")
      } else {
        toast.error("Tu navegador no soporta notificaciones push")
      }
      return
    }

    setIsSubscribing(true)

    try {
      const result = await Notification.requestPermission()

      if (result !== "granted") {
        toast.error("Permiso de notificaciones denegado. Habilítalo en los ajustes de tu navegador.")
        setIsSubscribing(false)
        return
      }

      const reg = await registerServiceWorker()
      if (!reg) {
        toast.error("No se pudo iniciar el servicio de notificaciones")
        setIsSubscribing(false)
        return
      }

      let pushSubscription = null
      if (reg.pushManager) {
        try {
          pushSubscription = await reg.pushManager.getSubscription()
          if (!pushSubscription) {
            const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
            pushSubscription = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey,
            })
          }
        } catch (e) {
          console.error("PushManager subscribe error:", e)
        }
      }

      if (pushSubscription) {
        const subJSON = pushSubscription.toJSON()
        const resp = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: subJSON,
            token: musicianToken,
          }),
        })
        if (!resp.ok) {
          throw new Error("No se pudo vincular el dispositivo en el servidor")
        }
      }

      setIsSubscribed(true)
      toast.success("¡Recordatorios de shows activados exitosamente!")
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Desconocido"
      console.error("Subscription error:", err)
      toast.error(`Error al activar: ${msg}`)
    } finally {
      setIsSubscribing(false)
    }
  }

  const handleUnsubscribe = async () => {
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        const endpoint = sub.endpoint
        await sub.unsubscribe()
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint, token: musicianToken }),
        }).catch(() => null)
      }
      setIsSubscribed(false)
      toast.info("Alertas desactivadas en este dispositivo")
    } catch (err) {
      console.error("Unsubscribe error:", err)
      toast.error("No se pudieron desactivar las alertas")
    }
  }

  const handleSendTest = async () => {
    setIsSendingTest(true)
    try {
      if (typeof window === "undefined" || !("Notification" in window)) {
        toast.error("Tu navegador no soporta notificaciones")
        return
      }

      if (Notification.permission !== "granted") {
        const perm = await Notification.requestPermission()
        if (perm !== "granted") {
          toast.error("Por favor concede permiso de notificaciones en tu navegador.")
          return
        }
      }

      const reg = await navigator.serviceWorker.ready
      const currentSub = await reg.pushManager.getSubscription()

      const res = await fetch("/api/push/send-reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          test: true,
          token: musicianToken,
          subscription: currentSub?.toJSON(),
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success) {
        toast.success("¡Notificación push enviada directamente a tu dispositivo!")
      } else if (reg?.showNotification) {
        const targetPath = musicianToken ? `/musicos/${musicianToken}` : "/musicos"
        await reg.showNotification("⚡ VENDETTA | ¡HOY HAY SHOW!", {
          body: "🎸 Notificación local de prueba — Así verás tus llamados en pantalla.",
          icon: "/icon.png",
          badge: "/icon.png",
          vibrate: [200, 100, 200],
          tag: "vendetta-show-demo",
          renotify: true,
          data: { url: targetPath },
        } as NotificationOptions)
        toast.info("Notificación de prueba mostrada en tu dispositivo")
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Desconocido"
      console.error("Test notification error:", err)
      toast.error(`Error al enviar prueba: ${msg}`)
    } finally {
      setIsSendingTest(false)
    }
  }

  const needsIOSInstallFirst = !isSupported && isIOS && !isStandalone
  if (!isSupported && !needsIOSInstallFirst) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        title={isSubscribed ? "Notificaciones activadas (Toca para configurar)" : "Activar recordatorios de shows"}
        className={`relative inline-flex items-center gap-2 h-9 sm:h-10 px-3 sm:px-3.5 rounded-xl border text-xs font-bold transition-all cursor-pointer select-none ${
          isSubscribed
            ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60 hover:border-emerald-400"
            : "bg-purple-950/30 border-purple-500/40 text-purple-300 hover:bg-purple-900/50 hover:border-purple-400"
        }`}
      >
        {isSubscribed ? (
          <BellRing className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : (
          <Bell className="w-4 h-4 text-purple-400 shrink-0" />
        )}

        <span className="hidden sm:inline">
          {isSubscribed ? "Alertas ON" : "Alertas"}
        </span>

        <span className="relative flex h-2 w-2">
          {isSubscribed ? (
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
          ) : (
            <>
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-500" />
            </>
          )}
        </span>
      </button>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="relative w-full max-w-sm sm:max-w-md bg-zinc-950/95 border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl z-10 space-y-4 my-auto backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                      isSubscribed
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                        : "bg-purple-500/10 border-purple-500/30 text-purple-400"
                    }`}
                  >
                    {isSubscribed ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-heading font-black text-white uppercase tracking-tight">
                      Alertas de Shows
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {isSubscribed
                        ? "Notificaciones push activas"
                        : needsIOSInstallFirst
                        ? "Requiere instalar app en iPhone"
                        : "Recordatorios push para la banda"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
                  title="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {needsIOSInstallFirst ? (
                <div className="p-4 rounded-2xl border bg-amber-950/30 border-amber-500/30 text-amber-100 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-black text-amber-300 uppercase tracking-wider">
                    <Smartphone className="w-4 h-4" /> Paso necesario en iPhone
                  </div>
                  <p className="text-xs text-gray-200 leading-relaxed">
                    Apple habilita las notificaciones push únicamente dentro de la app instalada. Toca <strong className="text-white">Compartir</strong> en Safari → <strong className="text-white">Agregar a pantalla de inicio</strong>, abre el ícono de Vendetta y vuelve aquí para activar alertas.
                  </p>
                </div>
              ) : isSubscribed ? (
                <div className="p-3.5 rounded-2xl border bg-emerald-950/30 border-emerald-500/30 text-emerald-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" /> Dispositivo Vinculado
                    </span>
                    <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      <Check className="w-2.5 h-2.5" /> Activo
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Recibirás notificaciones en tu pantalla cuando se confirme un show, cada lunes con la agenda semanal y el día del evento con horarios y vestimenta.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl border bg-white/[0.03] border-white/10 space-y-2.5">
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Activa los avisos para recibir notificaciones automáticas en la pantalla de tu teléfono:
                  </p>

                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-200">
                      <Clock className="w-3 h-3 text-primary" /> Horarios de llamado
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-200">
                      <MapPin className="w-3 h-3 text-blue-400" /> GPS / Waze
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-200">
                      <Shirt className="w-3 h-3 text-indigo-400" /> Vestimenta
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-1 space-y-2">
                {!needsIOSInstallFirst && (
                  isSubscribed ? (
                    <>
                      <Button
                        onClick={handleSendTest}
                        disabled={isSendingTest}
                        className="w-full h-12 sm:h-13 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm uppercase tracking-wider gap-2 shadow-xl shadow-emerald-600/30 cursor-pointer active:scale-[0.98] transition-all"
                      >
                        {isSendingTest ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Send className="w-4 h-4 shrink-0" />
                        )}
                        Probar en mi Teléfono
                      </Button>
                      <button
                        type="button"
                        onClick={handleUnsubscribe}
                        className="w-full py-2 text-center text-xs font-semibold text-red-400/80 hover:text-red-300 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <BellOff className="w-3.5 h-3.5" /> Desactivar en este dispositivo
                      </button>
                    </>
                  ) : (
                    <Button
                      onClick={handleSubscribe}
                      disabled={isSubscribing}
                      className="w-full h-12 sm:h-13 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-sm uppercase tracking-wider gap-2.5 shadow-xl shadow-purple-600/40 cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50"
                    >
                      {isSubscribing ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin shrink-0" /> Activando...
                        </>
                      ) : (
                        <>
                          <BellRing className="w-5 h-5 shrink-0" /> Activar
                        </>
                      )}
                    </Button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-full py-2 text-center text-xs font-bold text-muted-foreground hover:text-white transition-colors cursor-pointer"
                >
                  {isSubscribed || needsIOSInstallFirst ? "Cerrar" : "Ahora no, cerrar"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}

export const PushNotificationBanner = PushNotificationButton
