import type { PrismaClient } from "@prisma/client"
import { cleanPhone, isDummyPhone, toWhatsAppNumber } from "@/lib/phone"

export type CampaignSegment = "musician" | "client"

export interface CampaignRecipient {
  id: string
  name: string
  greetingName: string
  phone: string // normalized 13-digit WhatsApp format: 521XXXXXXXXXX
  rawPhone: string
  segment: CampaignSegment
  roleLabel: string
  sourceTable: "MusicianProfile" | "Substitute" | "ClientProfile" | "BookingRequest" | "ContactInquiry" | "Manual"
  bookingStatus?: string | null
  defaultSelected: boolean
}

export interface SpecialMemberCheck {
  query: string
  found: boolean
  hasPhone: boolean
  matchedName: string | null
  matchedIn: string | null
  phone: string | null
}

export interface NewYearAudienceSnapshot {
  recipients: CampaignRecipient[]
  stats: {
    total: number
    musicians: number
    clients: number
    defaultSelected: number
  }
  specialChecks: {
    kevin: SpecialMemberCheck
    maryx: SpecialMemberCheck
  }
}

export const NEW_YEAR_LANDING_URL = "https://vendetta.mx/feliz-ano-nuevo"

export const DEFAULT_NEW_YEAR_CLIENT_TEMPLATE = `🥂 *¡Feliz Año Nuevo 2027!* ✨
De parte de toda la familia *VENDETTA LIVE MUSIC*

Hola *{nombre}*, queremos agradecerte de corazón por tu preferencia y por habernos permitido ser parte de momentos inolvidables este año. 🎸🔥

Te deseamos un 2027 lleno de salud, éxitos y muchísima música en vivo para seguir celebrando juntos.

👉 Mira nuestro saludo especial de Año Nuevo:
${NEW_YEAR_LANDING_URL}

¡Un abrazo enorme de todo el equipo Vendetta! 🤘`

export const DEFAULT_NEW_YEAR_MUSICIAN_TEMPLATE = `🤘 *¡Feliz Año Nuevo 2027, {nombre}!* 🎸🥂

De parte de *VENDETTA LIVE MUSIC*, gracias totales por tu entrega, tu talento y por dejarlo todo en cada escenario con nosotros este año. Cada show salió increíble gracias a ti. 🔥

Vamos por un 2027 con más fechas, mejor vibra y puro Pop & Rock 100% en vivo al máximo nivel.

👉 Nuestro saludo especial de Año Nuevo:
${NEW_YEAR_LANDING_URL}

¡Fuerte abrazo y feliz 2027, familia Vendetta! 🎶✨`

const KNOWN_TEST_PHONES_10 = new Set(["5500000000", "0000000000", "5577665544"])
// Nota: @vendettadummy.com lo usa el admin de Vendetta al crear músicos/staff reales sin correo propio.
const TEST_EMAIL_RE = /(ejemplo\.com|example\.com|@test\.)/i
const SKIP_DEFAULT_BOOKING_STATUSES = new Set(["cancelado", "canceled", "cancelled"])

export function isCampaignTestContact(phone: string | null | undefined, email?: string | null): boolean {
  if (email && TEST_EMAIL_RE.test(email.trim())) return true
  if (!phone) return true
  if (isDummyPhone(phone)) return true
  const digits = cleanPhone(phone)
  if (KNOWN_TEST_PHONES_10.has(digits.slice(-10))) return true
  return toWhatsAppNumber(phone) === null
}

/**
 * Extracts a natural greeting name without splitting venue/company names awkwardly
 * (e.g. "Terraza 609" stays "Terraza 609", while "Johanna Georgina Ángeles Nava" becomes "Johanna").
 */
export function buildGreetingName(rawName: string | null | undefined): string {
  const cleaned = (rawName || "").replace(/\s+/g, " ").trim()
  if (!cleaned) return "amigo(a)"
  if (/\d/.test(cleaned) || /&/.test(cleaned)) {
    return cleaned
  }
  const tokens = cleaned.split(" ")
  return tokens[0] || cleaned
}

export function renderNewYearMessage(template: string, greetingName: string): string {
  const safeName = greetingName.trim() || "amigo(a)"
  return template.replace(/\{nombre\}|\{firstName\}|\{clientName\}/g, safeName)
}

function normalizeMatchText(value: string | null | undefined): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
}

export async function collectNewYearRecipients(db: PrismaClient): Promise<NewYearAudienceSnapshot> {
  const [musicians, substitutes, bandMembers, clients, bookings, inquiries] = await Promise.all([
    db.musicianProfile.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.substitute.findMany({
      where: { status: "active" },
      include: { musician: { select: { role: true, instrument: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.publicBandMember.findMany({
      select: { name: true, role: true },
      orderBy: { order: "asc" },
    }),
    db.clientProfile.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.bookingRequest.findMany({
      select: {
        id: true,
        clientName: true,
        clientPhone: true,
        clientEmail: true,
        status: true,
        requestedDate: true,
      },
      orderBy: { requestedDate: "desc" },
    }),
    db.contactInquiry.findMany({
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        status: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ])

  // Block numbers belonging to inactive musicians (mirrors sendWhatsApp failsafe)
  const blockedInactive10 = new Set<string>()
  for (const m of musicians) {
    if (m.status !== "active" && m.whatsapp) {
      const normalized = toWhatsAppNumber(m.whatsapp)
      if (normalized) blockedInactive10.add(normalized.slice(-10))
    }
  }

  const byPhone = new Map<string, CampaignRecipient>()

  // 1. Active Musicians & Staff (highest priority for deduplication)
  for (const m of musicians) {
    if (m.status !== "active") continue
    if (isCampaignTestContact(m.whatsapp, m.user?.email)) continue
    const normalized = toWhatsAppNumber(m.whatsapp!)
    if (!normalized || blockedInactive10.has(normalized.slice(-10))) continue
    if (byPhone.has(normalized)) continue

    const name = (m.user?.name || "Músico Vendetta").trim()
    const roleDetail = m.instrument || m.role || (m.isTitular ? "Titular Vendetta" : "Equipo Vendetta")
    byPhone.set(normalized, {
      id: `musician:${m.id}`,
      name,
      greetingName: buildGreetingName(name),
      phone: normalized,
      rawPhone: m.whatsapp!,
      segment: "musician",
      roleLabel: m.isTitular ? `${roleDetail} (Titular)` : roleDetail,
      sourceTable: "MusicianProfile",
      defaultSelected: true,
    })
  }

  // 2. Active Substitutes / Alternates
  for (const sub of substitutes) {
    if (isCampaignTestContact(sub.whatsapp)) continue
    const normalized = toWhatsAppNumber(sub.whatsapp)
    if (!normalized || blockedInactive10.has(normalized.slice(-10))) continue
    if (byPhone.has(normalized)) continue

    const name = sub.name.trim()
    const parentRole = sub.musician?.instrument || sub.musician?.role || "Suplente"
    byPhone.set(normalized, {
      id: `sub:${sub.id}`,
      name,
      greetingName: buildGreetingName(name),
      phone: normalized,
      rawPhone: sub.whatsapp,
      segment: "musician",
      roleLabel: `Suplente · ${parentRole}`,
      sourceTable: "Substitute",
      defaultSelected: true,
    })
  }

  // 3. Client Profiles
  for (const cp of clients) {
    if (isCampaignTestContact(cp.whatsapp, cp.user?.email)) continue
    const normalized = toWhatsAppNumber(cp.whatsapp!)
    if (!normalized || blockedInactive10.has(normalized.slice(-10))) continue
    if (byPhone.has(normalized)) continue

    const name = (cp.user?.name || cp.company || "Cliente Vendetta").trim()
    byPhone.set(normalized, {
      id: `client:${cp.id}`,
      name,
      greetingName: buildGreetingName(name),
      phone: normalized,
      rawPhone: cp.whatsapp!,
      segment: "client",
      roleLabel: cp.company ? `Cliente · ${cp.company}` : "Cliente registrado",
      sourceTable: "ClientProfile",
      defaultSelected: true,
    })
  }

  // 4. BookingRequests (prefer human names over venue duplicates; skip cancelled/expired by default selection only, or keep selectable)
  for (const b of bookings) {
    if (isCampaignTestContact(b.clientPhone, b.clientEmail)) continue
    const normalized = toWhatsAppNumber(b.clientPhone)
    if (!normalized || blockedInactive10.has(normalized.slice(-10))) continue
    if (byPhone.has(normalized)) continue

    const name = b.clientName.trim()
    const statusLower = (b.status || "").toLowerCase()
    const defaultSelected = !SKIP_DEFAULT_BOOKING_STATUSES.has(statusLower)
    byPhone.set(normalized, {
      id: `booking:${b.id}`,
      name,
      greetingName: buildGreetingName(name),
      phone: normalized,
      rawPhone: b.clientPhone,
      segment: "client",
      roleLabel: `Evento (${b.status})`,
      sourceTable: "BookingRequest",
      bookingStatus: b.status,
      defaultSelected,
    })
  }

  // 5. ContactInquiries (valid phones not already registered)
  for (const inq of inquiries) {
    if (isCampaignTestContact(inq.phone, inq.email)) continue
    const normalized = toWhatsAppNumber(inq.phone!)
    if (!normalized || blockedInactive10.has(normalized.slice(-10))) continue
    if (byPhone.has(normalized)) continue

    const name = inq.name.trim()
    byPhone.set(normalized, {
      id: `inquiry:${inq.id}`,
      name,
      greetingName: buildGreetingName(name),
      phone: normalized,
      rawPhone: inq.phone!,
      segment: "client",
      roleLabel: `Contacto (${inq.status})`,
      sourceTable: "ContactInquiry",
      bookingStatus: inq.status,
      defaultSelected: false,
    })
  }

  const recipients = Array.from(byPhone.values()).sort((a, b) => {
    if (a.segment !== b.segment) return a.segment === "musician" ? -1 : 1
    return a.name.localeCompare(b.name, "es")
  })

  const checkPerson = (term: string): SpecialMemberCheck => {
    const recipientMatch = recipients.find((r) => normalizeMatchText(r.name).includes(term))
    if (recipientMatch) {
      return {
        query: term,
        found: true,
        hasPhone: true,
        matchedName: recipientMatch.name,
        matchedIn: recipientMatch.sourceTable,
        phone: recipientMatch.phone,
      }
    }
    const bandMemberMatch = bandMembers.find((m) => normalizeMatchText(m.name).includes(term))
    if (bandMemberMatch) {
      return {
        query: term,
        found: true,
        hasPhone: false,
        matchedName: bandMemberMatch.name,
        matchedIn: "PublicBandMember (sin teléfono)",
        phone: null,
      }
    }
    return {
      query: term,
      found: false,
      hasPhone: false,
      matchedName: null,
      matchedIn: null,
      phone: null,
    }
  }

  const musicianCount = recipients.filter((r) => r.segment === "musician").length
  const clientCount = recipients.filter((r) => r.segment === "client").length

  return {
    recipients,
    stats: {
      total: recipients.length,
      musicians: musicianCount,
      clients: clientCount,
      defaultSelected: recipients.filter((r) => r.defaultSelected).length,
    },
    specialChecks: {
      kevin: checkPerson("kevin"),
      maryx: checkPerson("maryx"),
    },
  }
}
