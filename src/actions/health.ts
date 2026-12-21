"use server"

import { db } from "@/lib/db"
import { resolveEvolutionConfig } from "@/lib/notifications/evolution-config"

export async function checkEvolutionHealth() {
  try {
    const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })
    const { baseUrl, apiKey, instance: instanceName } = resolveEvolutionConfig(config)

    if (!baseUrl || !apiKey) {
      return { status: "offline", reason: "API URL or Key missing" }
    }

    const res = await fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(instanceName)}`, {
      method: "GET",
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(5000),
    })

    if (!res.ok) {
      return { status: "error", reason: `HTTP ${res.status}` }
    }

    const data = await res.json()
    const state = data?.instance?.state || data?.state

    if (state === "open") {
      return { status: "online", state }
    } else {
      return { status: "disconnected", state: state || "unknown" }
    }
  } catch (error: any) {
    return { status: "offline", reason: error.message }
  }
}
