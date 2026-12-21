export interface EvolutionConfigSource {
  evolutionUrl?: string | null
  evolutionApiKey?: string | null
  evolutionInstance?: string | null
  evolutionWebhookSecret?: string | null
}

export interface ResolvedEvolutionConfig {
  baseUrl: string
  apiKey: string
  instance: string
  webhookSecret: string
}

export function resolveEvolutionConfig(
  config?: EvolutionConfigSource | null,
  env: Record<string, string | undefined> = process.env
): ResolvedEvolutionConfig {
  let baseUrl = (config?.evolutionUrl || env.EVOLUTION_BASE_URL || "").trim()
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) {
    baseUrl = `https://${baseUrl}`
  }
  baseUrl = baseUrl.replace(/\/+$/, "")

  const apiKey = (config?.evolutionApiKey || env.EVOLUTION_API_KEY || "").trim()
  const instance = (
    config?.evolutionInstance ||
    env.EVOLUTION_INSTANCE ||
    env.EVOLUTION_INSTANCE_NAME ||
    "vendetta_admin"
  ).trim()

  const webhookSecret = (
    config?.evolutionWebhookSecret ||
    env.EVOLUTION_WEBHOOK_SECRET ||
    "7wLNzmaKAxz5drNNx2coEmgFn4C3jbLbDenALrBv"
  ).trim()

  return { baseUrl, apiKey, instance, webhookSecret }
}

export function findEvolutionInstance(instances: any[], instanceName: string) {
  if (!Array.isArray(instances)) return undefined
  const target = instanceName.trim().toLowerCase()
  return instances.find((inst: any) => {
    const candidate = (
      inst?.name ||
      inst?.instanceName ||
      inst?.instance?.instanceName ||
      ""
    )
      .toString()
      .trim()
      .toLowerCase()
    return candidate === target
  })
}

export function buildEvolutionSendPayload(params: {
  cleanNumber: string
  message: string
  media?: string
  fileName?: string
  linkPreview?: boolean
}) {
  const { cleanNumber, message, media, fileName, linkPreview = true } = params
  const jid = `${cleanNumber}@s.whatsapp.net`

  if (media) {
    return {
      number: jid,
      media,
      mediatype: "document" as const,
      mimetype: "application/pdf" as const,
      fileName: fileName || "Cotizacion_Vendetta.pdf",
      caption: message,
    }
  }

  return {
    number: jid,
    text: message,
    linkPreview,
    options: {
      linkPreview,
    },
  }
}

/**
 * Only retry without linkPreview when a text message timed out or hit a 5xx upstream failure.
 * Never retry 400/401/403/404 responses (CrowdSec hygiene).
 */
export function shouldRetryEvolutionWithoutPreview(
  httpStatus: number | null,
  isNetworkOrTimeoutError: boolean
): boolean {
  if (isNetworkOrTimeoutError) return true
  if (httpStatus !== null && httpStatus >= 500) return true
  return false
}
