export const BOT_UA_RE =
  /(googlebot|bingbot|duckduckbot|slurp|baiduspider|yandex|applebot|facebookexternalhit|meta-externalagent|twitterbot|linkedinbot|telegrambot|whatsapp|discordbot|slackbot|embedly|preview|axios|node-fetch|undici|got|link-preview)/i

const PUBLIC_SHARE_AND_OG_PREFIXES = [
  "/c/",
  "/confirmar/",
  "/propuesta/",
  "/status/",
  "/mapa/",
  "/feliz-ano-nuevo",
]

const PUBLIC_SHARE_EXACT = new Set([
  "/c",
  "/confirmar",
  "/propuesta",
  "/status",
  "/mapa",
  "/repertorio",
  "/feliz-ano-nuevo",
])

export function isPublicShareOrOgPath(pathname: string): boolean {
  if (!pathname) return false
  if (PUBLIC_SHARE_EXACT.has(pathname)) return true
  if (PUBLIC_SHARE_AND_OG_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true
  }
  return pathname.endsWith("/opengraph-image") || pathname.endsWith("/twitter-image")
}

export function isGeoBlockedRequest(
  pathname: string,
  country: string | null | undefined,
  userAgent: string | null | undefined
): boolean {
  if (!country || country === "MX") return false
  if (isPublicShareOrOgPath(pathname)) return false
  if (BOT_UA_RE.test(userAgent || "")) return false
  return true
}
