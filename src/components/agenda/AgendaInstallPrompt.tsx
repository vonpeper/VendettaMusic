"use client"

import { useState, useEffect } from "react"
import { Download, Share, PlusSquare, X, Smartphone, MoreVertical } from "lucide-react"
import { Button } from "@/components/ui/button"

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

interface NavigatorStandalone {
  standalone?: boolean
}

export function AgendaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isIOS, setIsIOS] = useState<boolean>(false)
  const [isStandalone, setIsStandalone] = useState<boolean>(true)
  const [showBanner, setShowBanner] = useState<boolean>(false)
  const [showGuide, setShowGuide] = useState<boolean>(false)

  useEffect(() => {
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
    if (standalone) return

    const dismissed = localStorage.getItem("vendetta_musician_install_dismissed")
    const recentlyDismissed = Boolean(
      dismissed && Date.now() - parseInt(dismissed, 10) < 1000 * 60 * 60 * 24 * 3
    )

    if (!recentlyDismissed) {
      setShowBanner(true)
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      if (!recentlyDismissed) {
        setShowBanner(true)
      }
    }

    const handleAppInstalled = () => {
      setIsStandalone(true)
      setShowBanner(false)
      setDeferredPrompt(null)
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall)
    window.addEventListener("appinstalled", handleAppInstalled)

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall)
      window.removeEventListener("appinstalled", handleAppInstalled)
    }
  }, [])

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowGuide((prev) => !prev)
      return
    }

    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === "accepted") {
        setShowBanner(false)
        setIsStandalone(true)
      }
      setDeferredPrompt(null)
      return
    }

    setShowGuide((prev) => !prev)
  }

  const handleDismiss = () => {
    setShowBanner(false)
    setShowGuide(false)
    try {
      localStorage.setItem("vendetta_musician_install_dismissed", Date.now().toString())
    } catch {}
  }

  if (isStandalone) return null

  if (!showBanner) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setShowBanner(true)
            if (!deferredPrompt) setShowGuide(true)
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-300 hover:text-white transition-all cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-primary" />
          <span>Instalar App en Celular</span>
        </button>
      </div>
    )
  }

  return (
    <div className="relative p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-red-950/40 via-zinc-900/90 to-black border border-primary/40 shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-top-4 duration-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center text-primary shrink-0 mt-0.5">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-primary mb-0.5">
              📲 App Exclusiva Músicos
            </div>
            <h4 className="text-sm sm:text-base font-bold text-white leading-tight">
              Instala la Agenda en tu Pantalla de Inicio
            </h4>
            <p className="text-xs text-muted-foreground mt-0.5 max-w-md leading-relaxed">
              Ábrela directo como app para consultar horarios y recibir notificaciones push de tus shows.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Ocultar aviso de instalación"
          className="text-muted-foreground hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3.5 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
        <Button
          size="sm"
          onClick={handleInstallClick}
          className="bg-primary hover:bg-primary/90 text-white font-bold text-xs h-9 px-4 rounded-xl shadow-lg shadow-primary/20 cursor-pointer flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {isIOS
            ? "¿Cómo Instalar en iPhone?"
            : deferredPrompt
            ? "Instalar App Ahora"
            : "¿Cómo Instalar en Android?"}
        </Button>
        <button
          type="button"
          onClick={handleDismiss}
          className="text-xs text-muted-foreground hover:text-white px-2 py-1.5 transition-colors cursor-pointer"
        >
          Más tarde
        </button>
      </div>

      {showGuide && isIOS && (
        <div className="mt-4 p-3.5 rounded-xl bg-black/80 border border-white/15 text-xs space-y-2 animate-in fade-in duration-200">
          <p className="font-bold flex items-center gap-1.5 text-xs text-primary">
            🍎 Pasos para instalar en iPhone (Safari):
          </p>
          <ol className="space-y-1.5 text-gray-300 pl-1 text-[11px] list-decimal list-inside">
            <li>
              Toca el botón{" "}
              <strong className="text-white inline-flex items-center gap-1">
                <Share className="w-3 h-3 text-primary inline" /> Compartir
              </strong>{" "}
              en Safari.
            </li>
            <li>
              Desliza y toca{" "}
              <strong className="text-white inline-flex items-center gap-1">
                <PlusSquare className="w-3 h-3 text-primary inline" /> Agregar a pantalla de inicio
              </strong>
              .
            </li>
            <li>
              Confirma con <strong className="text-white">Agregar</strong> y abre el ícono para activar notificaciones.
            </li>
          </ol>
        </div>
      )}

      {showGuide && !isIOS && (
        <div className="mt-4 p-3.5 rounded-xl bg-black/80 border border-white/15 text-xs space-y-2 animate-in fade-in duration-200">
          <p className="font-bold flex items-center gap-1.5 text-xs text-emerald-400">
            🤖 Pasos para instalar en Android (Chrome):
          </p>
          <ol className="space-y-1.5 text-gray-300 pl-1 text-[11px] list-decimal list-inside">
            <li>
              Toca el menú{" "}
              <strong className="text-white inline-flex items-center gap-0.5">
                <MoreVertical className="w-3.5 h-3.5 text-emerald-400 inline" /> (tres puntos)
              </strong>{" "}
              arriba a la derecha.
            </li>
            <li>
              Selecciona <strong className="text-white">Agregar a la pantalla principal</strong> o{" "}
              <strong className="text-white">Instalar aplicación</strong>.
            </li>
            <li>
              Toca <strong className="text-white">Instalar</strong> y luego activa <strong className="text-white">Alertas</strong> arriba.
            </li>
          </ol>
        </div>
      )}
    </div>
  )
}
