"use server"

import { db } from "@/lib/db"
import { requireAdminErr } from "@/lib/auth-guards"
import { sendWhatsApp } from "@/lib/notifications/whatsapp"
import { toWhatsAppNumber } from "@/lib/phone"
import {
  isCampaignTestContact,
  renderNewYearMessage,
  type CampaignSegment,
} from "@/lib/campaigns/new-year-recipients"
import { revalidatePath } from "next/cache"

export interface CampaignBatchRecipientInput {
  id: string
  name: string
  greetingName: string
  phone: string
  segment: CampaignSegment
}

export interface CampaignBatchResultItem {
  id: string
  name: string
  phone: string
  status: "sent" | "failed" | "skipped"
  detail: string
}

const THROTTLE_MS = 900

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function sendNewYearCampaignTestAction(input: {
  segment: CampaignSegment
  template: string
  sampleName?: string
}) {
  const denied = await requireAdminErr()
  if (denied) return denied

  const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })
  const adminPhone = config?.adminWhatsapp
  if (!adminPhone || !toWhatsAppNumber(adminPhone)) {
    return {
      success: false as const,
      error: "No hay un número de WhatsApp administrador válido configurado en GlobalConfig.",
    }
  }

  const normalizedAdmin = toWhatsAppNumber(adminPhone)!
  const message = renderNewYearMessage(input.template, input.sampleName || "Pepe")
  const previewText = `[MUESTRA ${input.segment === "musician" ? "MÚSICOS" : "CLIENTES"} · AÑO NUEVO]\n\n${message}`

  const { messageId, error } = await sendWhatsApp(
    normalizedAdmin,
    previewText,
    `Muestra Año Nuevo (${input.segment})`
  )

  await db.notification.create({
    data: {
      type: "NEW_YEAR_GREETING",
      channel: "whatsapp",
      category: "campaign_test",
      recipient: normalizedAdmin,
      message: previewText,
      status: error ? "failed" : "sent",
      messageId: messageId || undefined,
      errorDetails: error || undefined,
    },
  })

  revalidatePath("/admin/notificaciones")

  if (error) {
    return { success: false as const, error }
  }

  return {
    success: true as const,
    message: `Muestra enviada a tu WhatsApp (${normalizedAdmin}). Verifica la tarjeta OpenGraph antes de lanzar el envío masivo.`,
  }
}

export async function sendNewYearCampaignBatchAction(input: {
  recipients: CampaignBatchRecipientInput[]
  clientTemplate: string
  musicianTemplate: string
}) {
  const denied = await requireAdminErr()
  if (denied) return denied

  if (!input.recipients || input.recipients.length === 0) {
    return { success: false as const, error: "Selecciona al menos un destinatario." }
  }

  const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } })
  const isSandbox = Boolean(config?.isSandbox)
  const sandboxTarget = config?.adminWhatsapp ? toWhatsAppNumber(config.adminWhatsapp) : null

  if (isSandbox && !sandboxTarget) {
    return {
      success: false as const,
      error: "Modo Sandbox activo, pero falta adminWhatsapp válido para recibir las pruebas.",
    }
  }

  const seenPhones = new Set<string>()
  const results: CampaignBatchResultItem[] = []
  let sentCount = 0
  let failedCount = 0
  let skippedCount = 0

  for (let i = 0; i < input.recipients.length; i++) {
    const recipient = input.recipients[i]

    if (isCampaignTestContact(recipient.phone)) {
      skippedCount++
      results.push({
        id: recipient.id,
        name: recipient.name,
        phone: recipient.phone,
        status: "skipped",
        detail: "Número inválido o de prueba omitido",
      })
      continue
    }

    const normalized = toWhatsAppNumber(recipient.phone)
    if (!normalized) {
      skippedCount++
      results.push({
        id: recipient.id,
        name: recipient.name,
        phone: recipient.phone,
        status: "skipped",
        detail: "Teléfono no normalizable a WhatsApp MX",
      })
      continue
    }

    if (seenPhones.has(normalized)) {
      skippedCount++
      results.push({
        id: recipient.id,
        name: recipient.name,
        phone: normalized,
        status: "skipped",
        detail: "Duplicado omitido en el lote",
      })
      continue
    }
    seenPhones.add(normalized)

    const template =
      recipient.segment === "musician" ? input.musicianTemplate : input.clientTemplate
    const body = renderNewYearMessage(template, recipient.greetingName)
    const targetNumber = isSandbox && sandboxTarget ? sandboxTarget : normalized
    const finalMessage = isSandbox
      ? `[SANDBOX - Destinatario: ${recipient.name} (${normalized})]\n\n${body}`
      : body

    const { messageId, error } = await sendWhatsApp(
      targetNumber,
      finalMessage,
      `${recipient.name} (${recipient.segment})`
    )

    await db.notification.create({
      data: {
        type: "NEW_YEAR_GREETING",
        channel: "whatsapp",
        category: "campaign",
        recipient: targetNumber,
        message: finalMessage,
        status: error ? "failed" : "sent",
        messageId: messageId || undefined,
        errorDetails: error
          ? error
          : isSandbox
            ? `SANDBOX: destinatario real ${recipient.name} (${normalized})`
            : undefined,
      },
    })

    if (error) {
      failedCount++
      results.push({
        id: recipient.id,
        name: recipient.name,
        phone: normalized,
        status: "failed",
        detail: error,
      })
    } else {
      sentCount++
      results.push({
        id: recipient.id,
        name: recipient.name,
        phone: normalized,
        status: "sent",
        detail: isSandbox ? `Sandbox → ${targetNumber}` : `Enviado (${messageId || "ok"})`,
      })
    }

    if (i < input.recipients.length - 1) {
      await sleep(THROTTLE_MS)
    }
  }

  revalidatePath("/admin/notificaciones")

  return {
    success: true as const,
    isSandbox,
    sentCount,
    failedCount,
    skippedCount,
    results,
  }
}
