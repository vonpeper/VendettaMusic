import { computeEventFinancials } from "./pricing"

export const MEXICO_MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
] as const

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/**
 * Normaliza fechas guardadas en UTC 00:00 (sin hora) al mediodía UTC
 * para evitar desfases de día/mes al proyectarlas a America/Mexico_City.
 */
function toMexicoSafeDate(dateInput: Date | string): Date | null {
  const d = typeof dateInput === "string" ? new Date(dateInput) : new Date(dateInput.getTime())
  if (isNaN(d.getTime())) return null
  if (d.getUTCHours() < 10) {
    d.setUTCHours(12, 0, 0, 0)
  }
  return d
}

/**
 * Devuelve año, índice de mes (0-11), nombre de mes y día en zona America/Mexico_City.
 */
export function getMexicoCalendarParts(dateInput: Date | string): {
  year: number
  monthIndex: number
  monthName: string
  day: number
} {
  const safe = toMexicoSafeDate(dateInput)
  if (!safe) {
    return { year: 0, monthIndex: 0, monthName: MEXICO_MONTHS[0], day: 1 }
  }
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(safe)
  const [yStr, mStr, dStr] = formatted.split("-")
  const year = parseInt(yStr, 10)
  const monthIndex = Math.max(0, Math.min(11, parseInt(mStr, 10) - 1))
  const day = parseInt(dStr, 10)
  return {
    year,
    monthIndex,
    monthName: MEXICO_MONTHS[monthIndex],
    day,
  }
}

/**
 * Devuelve el inicio del día actual en America/Mexico_City (UTC-6) y sus componentes de calendario.
 */
export function getMexicoTodayBounds(now: Date = new Date()) {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
  const [yStr, mStr, dStr] = formatted.split("-")
  const year = parseInt(yStr, 10)
  const monthIndex = Math.max(0, Math.min(11, parseInt(mStr, 10) - 1))
  const day = parseInt(dStr, 10)
  const startOfTodayMX = new Date(`${formatted}T00:00:00-06:00`)

  return {
    dateStr: formatted,
    year,
    monthIndex,
    monthName: MEXICO_MONTHS[monthIndex],
    day,
    startOfTodayMX,
  }
}

/**
 * Formatea una fecha a YYYY-MM-DD usando calendario de America/Mexico_City.
 */
export function formatMexicoDateKey(dateInput: Date | string): string {
  const { year, monthIndex, day } = getMexicoCalendarParts(dateInput)
  if (!year) return ""
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/**
 * Parsea una fecha YYYY-MM-DD (o ISO/Date) al mediodía local de México (`YYYY-MM-DDT12:00:00-06:00`),
 * garantizando que tanto en UTC (18:00Z) como en America/Mexico_City (12:00) el día calendario
 * sea exactamente el mismo y nunca se desplace un día por conversión UTC.
 */
export function parseMexicoNoonDate(dateInput: Date | string): Date | null {
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return null
    const key = formatMexicoDateKey(dateInput)
    return key ? new Date(`${key}T12:00:00-06:00`) : null
  }
  const raw = String(dateInput || "").trim()
  if (!raw) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = new Date(`${raw}T12:00:00-06:00`)
    return isNaN(parsed.getTime()) ? null : parsed
  }
  const parsed = new Date(raw)
  if (isNaN(parsed.getTime())) return null
  const key = formatMexicoDateKey(parsed)
  return key ? new Date(`${key}T12:00:00-06:00`) : parsed
}

/**
 * Devuelve inicio (00:00:00-06:00) y fin (23:59:59.999-06:00) de un día calendario
 * en America/Mexico_City desplazado `offsetDays` respecto a `now`.
 */
export function getMexicoDayBounds(offsetDays: number = 0, now: Date = new Date()) {
  const today = getMexicoTodayBounds(now)
  const shiftedNoonUTC = new Date(Date.UTC(today.year, today.monthIndex, today.day + offsetDays, 12, 0, 0))
  const dateStr = shiftedNoonUTC.toISOString().slice(0, 10)
  return {
    dateStr,
    start: new Date(`${dateStr}T00:00:00-06:00`),
    end: new Date(`${dateStr}T23:59:59.999-06:00`),
  }
}

const CONFIRMED_EVENT_STATUSES = new Set([
  "agendado",
  "confirmed",
  "confirmado",
  "scheduled",
])

const ACTIVE_FINANCIAL_EVENT_STATUSES = new Set([
  "agendado",
  "confirmed",
  "confirmado",
  "scheduled",
  "completado",
  "completed",
])

export function isConfirmedOrScheduledEventStatus(status: string | null | undefined): boolean {
  if (!status) return false
  return CONFIRMED_EVENT_STATUSES.has(status.toLowerCase().trim())
}

export function isActiveFinancialEventStatus(status: string | null | undefined): boolean {
  if (!status) return false
  return ACTIVE_FINANCIAL_EVENT_STATUSES.has(status.toLowerCase().trim())
}

export interface FinancialPaymentLike {
  id?: string
  amount: number
  status: string
}

export interface FinancialLineItemLike {
  quantity?: number | null
  unitCost?: number | null
  lineTotal?: number | null
}

export interface FinancialBookingLike {
  baseAmount?: number | null
  viaticosAmount?: number | null
  discountAmount?: number | null
  depositAmount?: number | null
  paymentStatus?: string | null
  invoice?: boolean | null
  status?: string | null
  lineItems?: FinancialLineItemLike[] | null
  payments?: FinancialPaymentLike[] | null
}

export interface FinancialEventLike {
  amount?: number | null
  deposit?: number | null
  balance?: number | null
  ivaAmount?: number | null
  totalWithTax?: number | null
  totalIncome?: number | null
  invoice?: boolean | null
  status?: string | null
  payments?: FinancialPaymentLike[] | null
  bookingRequest?: FinancialBookingLike | null
}

export interface ResolvedEventFinancials {
  baseIncome: number
  viaticos: number
  additionalItemsTotal: number
  discountAmount: number
  subtotal: number
  ivaAmount: number
  totalIncome: number
  deposit: number
  balance: number
  invoice: boolean
}

function sumCompletedPayments(
  eventPayments?: FinancialPaymentLike[] | null,
  bookingPayments?: FinancialPaymentLike[] | null
): number {
  const seen = new Set<string>()
  const combined: FinancialPaymentLike[] = []
  for (const p of [...(eventPayments || []), ...(bookingPayments || [])]) {
    if (p.id) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
    }
    combined.push(p)
  }
  return round2(
    combined
      .filter((p) => {
        const s = (p.status || "").toLowerCase()
        return s === "completed" || s === "paid"
      })
      .reduce((acc, p) => acc + Math.max(0, Number(p.amount) || 0), 0)
  )
}

/**
 * Resuelve de forma única y consistente las cifras financieras de un Evento
 * (o BookingRequest vinculado) para Dashboard, Eventualidades, Finanzas y Exportación.
 */
export function resolveEventFinancialSummary(event: FinancialEventLike): ResolvedEventFinancials {
  const br = event.bookingRequest || null
  const paidPaymentsTotal = sumCompletedPayments(event.payments, br?.payments)

  if (br) {
    const lineItems = (br.lineItems || []).map((it) => ({
      quantity: it.quantity,
      unitCost: it.unitCost,
      lineTotal: it.lineTotal,
    }))
    const rawBase = Math.max(0, round2(Number(br.baseAmount || 0)))
    const viaticos = Math.max(0, round2(Number(br.viaticosAmount || 0)))
    const discountAmount = Math.max(0, round2(Number(br.discountAmount || 0)))
    const hasInvoice = Boolean(event.invoice || br.invoice || Number(event.ivaAmount || 0) > 0)

    const hasBrAmounts = rawBase > 0 || lineItems.length > 0
    const fin = computeEventFinancials({
      baseShowPrice: hasBrAmounts ? rawBase : Math.max(0, round2(Number(event.amount || 0))),
      viaticosAmount: hasBrAmounts ? viaticos : 0,
      discountAmount: hasBrAmounts ? discountAmount : 0,
      lineItems: hasBrAmounts ? lineItems : [],
      applyIva: hasInvoice,
      depositOverride: 0,
    })

    const subtotal = fin.clientSubtotal
    const ivaAmount = fin.ivaAmount
    const totalIncome = fin.clientTotal

    const brPaid = (br.paymentStatus || "").toLowerCase() === "paid"
    const eventDeposit = Math.max(0, round2(Number(event.deposit || 0)))
    const brDeposit = Math.max(0, round2(Number(br.depositAmount || 0)))
    const deposit = eventDeposit > 0
      ? eventDeposit
      : paidPaymentsTotal > 0
      ? paidPaymentsTotal
      : (brPaid && brDeposit > 0 ? brDeposit : 0)

    const normStatus = (event.status || "").toLowerCase()
    const isCompleted = normStatus === "completado" || normStatus === "completed"
    const hasExplicitPendingBalance =
      (br.paymentStatus || "").toLowerCase() === "pending" && Number(event.balance || 0) > 0
    const balance =
      isCompleted && !hasExplicitPendingBalance ? 0 : Math.max(0, round2(totalIncome - deposit))
    const baseIncome = Math.max(0, round2(subtotal - viaticos))

    return {
      baseIncome,
      viaticos,
      additionalItemsTotal: fin.lineItemsClientTotal,
      discountAmount,
      subtotal,
      ivaAmount,
      totalIncome,
      deposit,
      balance,
      invoice: hasInvoice,
    }
  }

  const subtotal = Math.max(0, round2(Number(event.amount || 0)))
  const hasInvoice = Boolean(event.invoice || Number(event.ivaAmount || 0) > 0)
  const ivaAmount = hasInvoice
    ? (Number(event.ivaAmount || 0) > 0 ? round2(Number(event.ivaAmount)) : round2(subtotal * 0.16))
    : 0
  const explicitTotal = Number(event.totalWithTax || 0) > 0
    ? round2(Number(event.totalWithTax))
    : (Number(event.totalIncome || 0) > 0 ? round2(Number(event.totalIncome)) : round2(subtotal + ivaAmount))

  const eventDeposit = Math.max(0, round2(Number(event.deposit || 0)))
  const deposit = eventDeposit > 0 ? eventDeposit : paidPaymentsTotal
  const normStatus = (event.status || "").toLowerCase()
  const isCompleted = normStatus === "completado" || normStatus === "completed"
  const balance = isCompleted ? 0 : Math.max(0, round2(explicitTotal - deposit))

  return {
    baseIncome: subtotal,
    viaticos: 0,
    additionalItemsTotal: 0,
    discountAmount: 0,
    subtotal,
    ivaAmount,
    totalIncome: explicitTotal,
    deposit,
    balance,
    invoice: hasInvoice,
  }
}
