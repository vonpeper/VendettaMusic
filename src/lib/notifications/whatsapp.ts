import { toWhatsAppNumber } from "../phone"
import {
  buildEvolutionSendPayload,
  resolveEvolutionConfig,
  shouldRetryEvolutionWithoutPreview,
} from "./evolution-config"

export async function sendWhatsApp(
  to: string,
  message: string,
  label?: string,
  media?: string,
  fileName?: string
): Promise<{ messageId: string | null; error: string | null }> {
  const { db } = await import("../db")
  const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })

  // Failsafe de Seguridad: No enviar a músicos inactivos
  if (to) {
    const normalizedTarget = toWhatsAppNumber(to)
    if (normalizedTarget) {
      const cleanTarget = normalizedTarget.replace(/\D+/g, "")
      const inactiveMusicians = await db.musicianProfile.findMany({
        where: {
          status: { not: "active" },
          whatsapp: { not: null },
        },
      })
      const isInactive = inactiveMusicians.some((m: any) => {
        if (!m.whatsapp) return false
        const cleanM = m.whatsapp.replace(/\D+/g, "")
        return cleanM.slice(-10) === cleanTarget.slice(-10)
      })

      if (isInactive) {
        console.warn(
          `🛑 [FAILSAFE SENDWHATSAPP] Bloqueado envío a ${to} porque pertenece a un músico INACTIVO / ELIMINADO.`
        )
        return { messageId: null, error: "Blocked: Recipient is an inactive musician." }
      }
    }
  }

  const { baseUrl, apiKey, instance } = resolveEvolutionConfig(config)
  if (!baseUrl || !apiKey || !to) {
    return { messageId: null, error: "Faltan credenciales de Evolution API o destinatario" }
  }

  // Normalización Inteligente — usa toWhatsAppNumber() de phone.ts
  const normalized = toWhatsAppNumber(to)
  if (!normalized) {
    console.warn(`⚠️ Número inválido o no normalizable: "${to}" — abortando envío.`)
    return { messageId: null, error: `Número inválido: ${to}` }
  }
  const cleanNumber = normalized

  const isMedia = !!media
  const endpoint = isMedia ? "sendMedia" : "sendText"
  const url = `${baseUrl}/message/${endpoint}/${encodeURIComponent(instance)}`

  console.log(`📡 Llamando a Evolution API (${endpoint}): ${url}`)
  console.log(`📱 Destino: ${label || "Desconocido"} (${cleanNumber})`)

  const attemptSend = async (
    linkPreview: boolean,
    timeoutMs: number
  ): Promise<{
    messageId: string | null
    error: string | null
    httpStatus: number | null
    isTransient: boolean
  }> => {
    try {
      const body = buildEvolutionSendPayload({
        cleanNumber,
        message,
        media,
        fileName,
        linkPreview,
      })

      const res = await fetch(url, {
        method: "POST",
        headers: { apikey: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })

      if (res.ok) {
        const data = await res.json().catch(() => ({}))
        const msgId = data.key?.id || data.messageId || "sent_ok"
        console.log(`✅ WhatsApp Enviado con éxito. ID: ${msgId}`)
        return { messageId: msgId, error: null, httpStatus: res.status, isTransient: false }
      }

      const errorBody = await res.text().catch(() => "Sin cuerpo de error")
      console.error(`❌ RECHAZO DE API [${res.status}]: ${errorBody}`)
      return {
        messageId: null,
        error: `[HTTP ${res.status}] ${errorBody}`,
        httpStatus: res.status,
        isTransient: false,
      }
    } catch (err: any) {
      console.error("❌ Evolution API Error:", err)
      return {
        messageId: null,
        error: err?.message || "Error de red desconocido",
        httpStatus: null,
        isTransient: true,
      }
    }
  }

  const firstAttempt = await attemptSend(true, isMedia ? 25000 : 15000)
  if (firstAttempt.messageId) {
    return { messageId: firstAttempt.messageId, error: null }
  }

  // Si sendText falló por timeout o 5xx al generar linkPreview, reintenta una sola vez sin preview.
  if (
    !isMedia &&
    shouldRetryEvolutionWithoutPreview(firstAttempt.httpStatus, firstAttempt.isTransient)
  ) {
    console.warn(`⚠️ Reintentando sendText a ${cleanNumber} con linkPreview: false tras fallo: ${firstAttempt.error}`)
    const fallbackAttempt = await attemptSend(false, 12000)
    return { messageId: fallbackAttempt.messageId, error: fallbackAttempt.error }
  }

  return { messageId: null, error: firstAttempt.error }
}
