"use client"

import { useState } from "react"
import { checkEvolutionHealth } from "@/actions/health"
import { AlertCircle, Loader2, RefreshCw } from "lucide-react"

export function EvolutionHealthCheck() {
  const [health, setHealth] = useState<{ status: string; state?: string } | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleManualCheck() {
    setLoading(true)
    try {
      const res = await checkEvolutionHealth()
      setHealth(res)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      {health ? (
        health.status === "online" ? (
          <div className="flex items-center gap-2 text-green-500">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-xs font-bold">Conectado</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-red-500">
            <AlertCircle className="w-4 h-4" />
            <span className="text-xs font-bold">{health.state || "Desconectado"}</span>
          </div>
        )
      ) : (
        <span className="text-xs font-semibold text-muted-foreground">Evolution API (Saliente)</span>
      )}

      <button
        type="button"
        onClick={handleManualCheck}
        disabled={loading}
        className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border border-border/50 hover:bg-muted transition-colors cursor-pointer"
      >
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
        Verificar
      </button>
    </div>
  )
}
