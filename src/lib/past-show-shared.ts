import { z } from "zod"
import { computeEventFinancials, calculateOfficeProfit, calculateSuggestedMusicianPay } from "./pricing"

export const PAST_SHOW_SOURCE = "post_show" as const
export const PAST_SHOW_CITIES = ["Metepec", "Toluca", "CDMX", "Valle de Bravo", "Otro"] as const
export const PAST_SHOW_DURATIONS = [2, 3, 4, 5] as const
export const PAST_SHOW_BASE_MUSICIAN_PAY_2H = 1200
export const PAST_SHOW_STAFF_RATE_PER_HOUR = 300

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/**
 * Calcula la nómina sugerida por músico para un show pasado:
 * Base histórica: $1,200 MXN por 2 horas ($600/hr proporcional).
 */
export function calculatePastShowDefaultMusicianPay(durationHours: number = 2): number {
  return calculateSuggestedMusicianPay(durationHours, PAST_SHOW_BASE_MUSICIAN_PAY_2H)
}

/**
 * Calcula la nómina sugerida de staff técnico para un show pasado ($300/hr base).
 */
export function calculatePastShowDefaultStaffPay(durationHours: number = 2): number {
  const h = Math.max(1, Number(durationHours) || 2)
  return Math.round(h * PAST_SHOW_STAFF_RATE_PER_HOUR)
}

export const createPastShowSchema = z.object({
  clientName: z.string().trim().min(2, "Ingresa el nombre del cliente, festejo o sede"),
  clientPhone: z.string().optional().nullable(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha válida (YYYY-MM-DD)"),
  durationHours: z.coerce.number().min(1, "Mínimo 1 hora").max(12, "Máximo 12 horas").default(2),
  city: z.string().trim().min(1, "Selecciona o escribe una ciudad").default("Metepec"),
  customLocation: z.string().trim().optional().nullable(),
  eventType: z.string().trim().optional().default("show"),
  clientChargedAmount: z.coerce.number().min(0, "El monto cobrado no puede ser negativo"),
  hasPendingBalance: z.boolean().optional().default(false),
  pendingBalance: z.coerce.number().min(0, "El saldo pendiente no puede ser negativo").optional().default(0),
  viaticosAmount: z.coerce.number().min(0, "Los viáticos no pueden ser negativos").optional().default(0),
  externalProviderCost: z.coerce.number().min(0, "El costo de proveedor no puede ser negativo").optional().default(0),
  applyIva: z.boolean().optional().default(false),
  musicianPayEach: z.coerce.number().min(0, "El pago por músico no puede ser negativo").optional(),
  staffPay: z.coerce.number().min(0, "El pago de staff no puede ser negativo").optional(),
  musicianIds: z.array(z.string().trim().min(1)).optional().default([]),
  paymentMethod: z.string().trim().optional().default("TRANSFER"),
  notes: z.string().trim().optional().nullable(),
})

export type CreatePastShowInput = z.infer<typeof createPastShowSchema>

export interface PastShowFinancialBreakdown {
  durationHours: number
  musiciansCount: number
  musicianPayEach: number
  musiciansTotal: number
  staffPay: number
  totalPayroll: number
  baseShowAmount: number
  viaticosAmount: number
  externalProviderCost: number
  discountAmount: number
  subtotal: number
  ivaAmount: number
  totalAmount: number
  paidAmount: number
  pendingBalance: number
  isFullyPaid: boolean
  baseGravableShow: number
  realOfficeProfit: number
  profitMarginPercent: number
}

/**
 * Calcula de forma determinista el desglose financiero y de nómina de un Show Pasado
 * reutilizando `computeEventFinancials` y `calculateOfficeProfit`.
 */
export function calculatePastShowBreakdown(input: {
  clientChargedAmount: number
  viaticosAmount?: number
  externalProviderCost?: number
  applyIva?: boolean
  hasPendingBalance?: boolean
  pendingBalance?: number
  durationHours?: number
  musicianPayEach?: number
  musiciansCount?: number
  staffPay?: number
  isOutsideZone?: boolean
}): PastShowFinancialBreakdown {
  const durationHours = Math.max(1, Number(input.durationHours) || 2)
  const musiciansCount = Math.max(1, Number(input.musiciansCount) || 4)
  const musicianPayEach =
    input.musicianPayEach !== undefined && input.musicianPayEach !== null && !isNaN(Number(input.musicianPayEach))
      ? Math.max(0, Math.round(Number(input.musicianPayEach)))
      : calculatePastShowDefaultMusicianPay(durationHours)
  const staffPay =
    input.staffPay !== undefined && input.staffPay !== null && !isNaN(Number(input.staffPay))
      ? Math.max(0, Math.round(Number(input.staffPay)))
      : calculatePastShowDefaultStaffPay(durationHours)

  const chargedAmount = Math.max(0, round2(input.clientChargedAmount))
  const viaticosAmount = Math.max(0, round2(input.viaticosAmount || 0))
  const externalProviderCost = Math.max(0, round2(input.externalProviderCost || 0))

  // Separar viáticos y costos de proveedores externos de la bolsa base de show/oficina
  const passThroughCosts = round2(viaticosAmount + externalProviderCost)
  const baseShowAmount = Math.max(0, round2(chargedAmount - passThroughCosts))
  const discountAmount = passThroughCosts > chargedAmount ? round2(passThroughCosts - chargedAmount) : 0

  const lineItems =
    externalProviderCost > 0
      ? [
          {
            description: "Costos de Proveedores Externos (Producción)",
            quantity: 1,
            unitCost: externalProviderCost,
            lineTotal: externalProviderCost,
            providerCost: 0,
            officeMargin: 0,
          },
        ]
      : []

  const financials = computeEventFinancials({
    baseShowPrice: baseShowAmount,
    isForaneo: Boolean(input.isOutsideZone),
    viaticosAmount,
    discountAmount,
    lineItems,
    applyIva: Boolean(input.applyIva),
    depositOverride: 0,
  })

  const totalAmount = financials.clientTotal
  const pendingBalance = input.hasPendingBalance
    ? Math.min(totalAmount, Math.max(0, round2(input.pendingBalance || 0)))
    : 0
  const paidAmount = Math.max(0, round2(totalAmount - pendingBalance))
  const isFullyPaid = pendingBalance <= 0

  const musiciansTotal = Math.round(musicianPayEach * musiciansCount)
  const totalPayroll = musiciansTotal + staffPay

  const office = calculateOfficeProfit({
    subtotal: financials.clientSubtotal,
    viaticos: viaticosAmount,
    productionProviderCost: externalProviderCost,
    bandPayroll: totalPayroll,
  })

  return {
    durationHours,
    musiciansCount,
    musicianPayEach,
    musiciansTotal,
    staffPay,
    totalPayroll,
    baseShowAmount: financials.showFinalPrice,
    viaticosAmount: financials.viaticosAmount,
    externalProviderCost,
    discountAmount: financials.discountAmount,
    subtotal: financials.clientSubtotal,
    ivaAmount: financials.ivaAmount,
    totalAmount,
    paidAmount,
    pendingBalance,
    isFullyPaid,
    baseGravableShow: office.baseGravableShow,
    realOfficeProfit: office.realOfficeProfit,
    profitMarginPercent: office.profitMarginPercent,
  }
}
