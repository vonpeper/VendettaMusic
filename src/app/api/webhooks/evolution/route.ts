import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import crypto from "crypto"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/webhooks/evolution
 *
 * Receiver de webhooks de Evolution API v2 (Modo Saliente / Confirmaciones).
 * - Actualiza únicamente acuses de entrega/lectura de notificaciones salientes.
 * - La bandeja de entrada (InboxItem / logs inbound) fue retirada en Vendetta 2.0;
 *   los mensajes entrantes se ignoran sin persistirse en BD.
 */
export async function POST(req: NextRequest) {
  const body = await req.text()

  const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })
  const secret = config?.evolutionWebhookSecret || process.env.EVOLUTION_WEBHOOK_SECRET || null

  if (secret) {
    const sig = req.headers.get("x-evolution-signature") || ""
    const sharedKey = req.headers.get("apikey") || ""
    const expected = crypto.createHmac("sha256", secret).update(body).digest("hex")
    const sigOk = sig && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    const keyOk = sharedKey && sharedKey === secret
    if (!sigOk && !keyOk) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }
  }

  let payload: any
  try {
    payload = JSON.parse(body)
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const configuredInstance = config?.evolutionInstance || process.env.EVOLUTION_INSTANCE
  const payloadInstance = payload?.instance || payload?.data?.instance
  if (configuredInstance && payloadInstance && configuredInstance !== payloadInstance) {
    return NextResponse.json({ error: "Instance mismatch" }, { status: 403 })
  }

  const event = (payload?.event || payload?.type || "").toString()

  try {
    if (event === "send.message" || event === "messages.update" || event === "messages.upsert") {
      const rawData = payload?.data || payload
      const items = Array.isArray(rawData) ? rawData : [rawData]
      let lastResult: any = null

      for (const data of items) {
        const key = data?.key || {}
        const messageId: string | undefined = key?.id || data?.id || data?.messageId
        const from: string | undefined = key?.remoteJid || data?.from

        // 1. Actualizar estado de entrega/lectura para notificaciones salientes
        if ((event === "messages.update" || event === "send.message") && messageId) {
          const status = String(data?.status || data?.update?.status || "").toLowerCase()
          if (status) {
            const newStatus =
              status.includes("read") ? "read" :
              status.includes("delivered") ? "delivered" :
              status.includes("server") || status.includes("ack") ? "sent" :
              status.includes("error") || status.includes("fail") ? "failed" :
              null
            if (newStatus) {
              await db.notification.updateMany({
                where: { messageId },
                data: { status: newStatus },
              }).catch(() => null)
            }
          }
        }

        // 2. Mensajes entrantes (Inbound) DESACTIVADOS en Vendetta 2.0 (cero escrituras en BD)
        const isInbound = event === "messages.upsert" && from && key?.fromMe === false
        if (isInbound) {
          if (from.endsWith("@g.us") || from.includes("@g.us") || key?.participant || from.includes("@broadcast")) {
            lastResult = { ignored: true, reason: "group_message" }
          } else {
            lastResult = { ignored: true, reason: "inbound_disabled" }
          }
        }
      }

      if (lastResult) {
        return NextResponse.json(lastResult)
      }
    }

    return NextResponse.json({ received: true })
  } catch (err: any) {
    console.error("Evolution webhook handler error:", err?.message || err)
    return NextResponse.json({ error: "Handler failed" }, { status: 500 })
  }
}
