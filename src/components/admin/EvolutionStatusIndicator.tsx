"use client"

import { useState } from "react"
import { Loader2, RefreshCw } from "lucide-react"
import { testEvolutionConnectionAction } from "@/actions/config"

export function EvolutionStatusIndicator() {
  const [status, setStatus] = useState<"idle" | "loading" | "connected" | "disconnected" | "error">("idle")
  const [message, setMessage] = useState("Sin verificar")

  async function checkConnection() {
    setStatus("loading")
    try {
      const res = await testEvolutionConnectionAction()
      if (res.success && res.state === "open") {
        setStatus("connected")
        setMessage("Conectado")
      } else if (res.state === "connecting") {
        setStatus("loading")
        setMessage("Conectando...")
      } else {
        setStatus("disconnected")
        setMessage(res.message || "Desconectado")
      }
    } catch {
      setStatus("error")
      setMessage("Error de red")
    }
  }

  return (
    <div className="flex items-center gap-2">
      {status === "loading" && <Loader2 className="w-3 h-3 text-muted-foreground animate-spin" />}
      {status === "connected" && <div className="w-2 h-2 rounded-full bg-green-500" />}
      {(status === "disconnected" || status === "error") && <div className="w-2 h-2 rounded-full bg-amber-500" />}
      <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">
        {message}
      </span>
      <button
        type="button"
        onClick={checkConnection}
        disabled={status === "loading"}
        className="text-[10px] font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
      >
        <RefreshCw className="w-3 h-3" /> Probar
      </button>
    </div>
  )
}
