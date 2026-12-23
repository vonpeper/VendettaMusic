/**
 * Motor Centralizado de Cálculos Financieros de Vendetta Music
 *
 * ÚNICA fuente de verdad para frontend, backend y generación de PDFs (`computeEventFinancials`).
 *
 * Fórmula única y estricta:
 *   showFinalPrice = baseShowPrice (sin reaplicar +20% foráneo si ya viene ajustado)
 *   clientSubtotal = max(0, showFinalPrice + sum(lineItems.clientPrice) + viaticosAmount - discountAmount)
 *   ivaAmount = applyIva ? Math.round(clientSubtotal * 0.16) : 0
 *   clientTotal = clientSubtotal + ivaAmount
 *   depositAmount = depositOverride ?? Math.round(clientTotal * 0.50)
 *   balanceDue = max(0, clientTotal - depositAmount)
 *   bandAndOfficePool = max(0, showFinalPrice - discountAmount) + max(0, lineItems.officeMargin - max(0, discountAmount - showFinalPrice))
 */

export interface ProductionItemDef {
  id: string
  name: string
  providerCost: number
  officeMargin: number
  clientPrice: number
  description: string
}

export const PRODUCTION_CATALOG: ProductionItemDef[] = [
  {
    id: "templete",
    name: "Templete Profesional",
    providerCost: 3500,
    officeMargin: 500,
    clientPrice: 4000,
    description: "Estructura modular antiderrapante para elevación escénica"
  },
  {
    id: "audio_500",
    name: "Audio hasta 500 pax (+ Iluminación)",
    providerCost: 6000,
    officeMargin: 1000,
    clientPrice: 7000,
    description: "Sistema line array profesional con refuerzo sonoro e iluminación de show"
  },
  {
    id: "pista_iluminada",
    name: "Pista Iluminada",
    providerCost: 7500,
    officeMargin: 1000,
    clientPrice: 8500,
    description: "Pista de baile LED con control DMX y patrones interactivos"
  },
  {
    id: "produccion_integral",
    name: "Producción Integral (LED + Iluminación + Templete)",
    providerCost: 16000,
    officeMargin: 2000,
    clientPrice: 18000,
    description: "Montaje completo con pantalla LED, iluminación robótica y templete"
  }
]

export interface EventFinancialLineItemInput {
  id?: string
  description?: string | null
  quantity?: number | null
  unitCost?: number | null
  lineTotal?: number | null
  clientPrice?: number | null
  providerCost?: number | null
  officeMargin?: number | null
}

export interface ComputeEventFinancialsInput {
  baseShowPrice: number | null | undefined
  catalogBasePrice?: number | null | undefined
  isForaneo?: boolean | null | undefined
  viaticosAmount?: number | null | undefined
  discountAmount?: number | null | undefined
  lineItems?: EventFinancialLineItemInput[] | null | undefined
  applyIva?: boolean | null | undefined
  depositOverride?: number | null | undefined
}

export interface EventFinancialsResult {
  showFinalPrice: number
  catalogBasePrice: number
  foraneoSurcharge: number
  isForaneo: boolean
  viaticosAmount: number
  discountAmount: number
  lineItemsClientTotal: number
  lineItemsProviderCost: number
  lineItemsOfficeMargin: number
  subtotalBeforeDiscount: number
  clientSubtotal: number
  ivaAmount: number
  clientTotal: number
  requiredDeposit: number
  depositAmount: number
  balanceDue: number
  bandAndOfficePool: number
  isFullyPaid: boolean
  depositExceedsTotal: boolean
  depositError: string | null
}

export function resolveLineItemFinancials(item: EventFinancialLineItemInput): {
  clientPrice: number
  providerCost: number
  officeMargin: number
} {
  const qty = typeof item.quantity === "number" && item.quantity > 0 ? item.quantity : 1
  const unitCost = Math.max(0, roundCurrency(item.unitCost))
  const explicitClientPrice =
    item.clientPrice !== null && item.clientPrice !== undefined && !isNaN(Number(item.clientPrice))
      ? Math.max(0, roundCurrency(Number(item.clientPrice)))
      : item.lineTotal !== null && item.lineTotal !== undefined && !isNaN(Number(item.lineTotal)) && Number(item.lineTotal) > 0
      ? Math.max(0, roundCurrency(Number(item.lineTotal)))
      : roundCurrency(qty * unitCost)

  const hasExplicitProvider = item.providerCost !== null && item.providerCost !== undefined && !isNaN(Number(item.providerCost))
  const hasExplicitMargin = item.officeMargin !== null && item.officeMargin !== undefined && !isNaN(Number(item.officeMargin))

  if (hasExplicitProvider || hasExplicitMargin) {
    return {
      clientPrice: explicitClientPrice,
      providerCost: hasExplicitProvider ? Math.max(0, roundCurrency(Number(item.providerCost))) : 0,
      officeMargin: hasExplicitMargin ? Math.max(0, roundCurrency(Number(item.officeMargin))) : 0,
    }
  }

  const desc = (item.description || "").toLowerCase()
  const catalogMatch = PRODUCTION_CATALOG.find((cat) => {
    if (cat.id === "produccion_integral") return desc.includes("integral") || desc.includes("led +")
    if (cat.id === "templete") return desc.includes("templete")
    if (cat.id === "pista_iluminada") return desc.includes("pista")
    if (cat.id === "audio_500") return desc.includes("audio") && (desc.includes("500") || desc.includes("iluminación"))
    return false
  })

  if (catalogMatch) {
    return {
      clientPrice: explicitClientPrice > 0 ? explicitClientPrice : catalogMatch.clientPrice,
      providerCost: catalogMatch.providerCost * qty,
      officeMargin: catalogMatch.officeMargin * qty,
    }
  }

  return {
    clientPrice: explicitClientPrice,
    providerCost: 0,
    officeMargin: 0,
  }
}

/**
 * Calcula la bolsa neta disponible para nómina y oficina descontando cortesías/descuentos
 * de manera determinista (primero reduce el show neto; si el descuento excede el show, reduce el margen extra de producción).
 */
export function calculateNetPayrollPool(params: {
  listPrice: number
  discountAmount?: number | null
  productionOfficeMargin?: number | null
}): {
  listPrice: number
  discountAmount: number
  netShowPrice: number
  overflowDiscount: number
  effectiveProductionMargin: number
  bandAndOfficePool: number
} {
  const listPrice = Math.max(0, roundCurrency(params.listPrice))
  const discountAmount = Math.max(0, roundCurrency(params.discountAmount))
  const rawProdMargin = Math.max(0, roundCurrency(params.productionOfficeMargin))

  const netShowPrice = Math.max(0, roundCurrency(listPrice - discountAmount))
  const overflowDiscount = Math.max(0, roundCurrency(discountAmount - listPrice))
  const effectiveProductionMargin = Math.max(0, roundCurrency(rawProdMargin - overflowDiscount))
  const bandAndOfficePool = roundCurrency(netShowPrice + effectiveProductionMargin)

  return {
    listPrice,
    discountAmount,
    netShowPrice,
    overflowDiscount,
    effectiveProductionMargin,
    bandAndOfficePool,
  }
}

/**
 * Función pura ÚNICA de verdad financiera para frontend, backend y generación de PDFs.
 */
export function computeEventFinancials(input: ComputeEventFinancialsInput): EventFinancialsResult {
  const showFinalPrice = Math.max(0, roundCurrency(input.baseShowPrice))
  const isForaneo = Boolean(input.isForaneo)

  const hasExplicitCatalogBase =
    input.catalogBasePrice !== null &&
    input.catalogBasePrice !== undefined &&
    !isNaN(Number(input.catalogBasePrice)) &&
    Number(input.catalogBasePrice) >= 0

  const catalogBasePrice = hasExplicitCatalogBase
    ? Math.max(0, roundCurrency(Number(input.catalogBasePrice)))
    : isForaneo
    ? Math.round(showFinalPrice / 1.2)
    : showFinalPrice

  const foraneoSurcharge = isForaneo ? Math.max(0, roundCurrency(showFinalPrice - catalogBasePrice)) : 0
  const viaticosAmount = Math.max(0, roundCurrency(input.viaticosAmount))
  const discountAmount = Math.max(0, roundCurrency(input.discountAmount))

  let lineItemsClientTotal = 0
  let lineItemsProviderCost = 0
  let lineItemsOfficeMargin = 0

  if (Array.isArray(input.lineItems)) {
    for (const item of input.lineItems) {
      const resolved = resolveLineItemFinancials(item)
      lineItemsClientTotal += resolved.clientPrice
      lineItemsProviderCost += resolved.providerCost
      lineItemsOfficeMargin += resolved.officeMargin
    }
  }

  lineItemsClientTotal = roundCurrency(lineItemsClientTotal)
  lineItemsProviderCost = roundCurrency(lineItemsProviderCost)
  lineItemsOfficeMargin = roundCurrency(lineItemsOfficeMargin)

  const subtotalBeforeDiscount = roundCurrency(showFinalPrice + lineItemsClientTotal + viaticosAmount)
  const clientSubtotal = Math.max(0, roundCurrency(subtotalBeforeDiscount - discountAmount))
  const ivaAmount = input.applyIva ? Math.round(clientSubtotal * 0.16) : 0
  const clientTotal = roundCurrency(clientSubtotal + ivaAmount)
  const requiredDeposit = Math.round(clientTotal * 0.5)

  const hasDepositOverride =
    input.depositOverride !== null &&
    input.depositOverride !== undefined &&
    !isNaN(Number(input.depositOverride))
  const rawDeposit = hasDepositOverride ? roundCurrency(Number(input.depositOverride)) : requiredDeposit
  const isNegativeDeposit = rawDeposit < 0
  const depositExceedsTotal = isNegativeDeposit || (clientTotal > 0 && rawDeposit > clientTotal)
  const depositError = isNegativeDeposit
    ? "El anticipo solicitado no puede ser negativo"
    : depositExceedsTotal
    ? `El anticipo solicitado ($${rawDeposit.toLocaleString("es-MX")}) no puede superar el total ($${clientTotal.toLocaleString("es-MX")})`
    : null

  const depositAmount = Math.max(0, rawDeposit)
  const balanceDue = Math.max(0, roundCurrency(clientTotal - depositAmount))
  const isFullyPaid = clientTotal > 0 && depositAmount >= clientTotal

  // Pool exclusivo para banda y oficina (aisla providerCost, viaticosAmount e ivaAmount y descuenta cortesías/descuentos)
  const { bandAndOfficePool } = calculateNetPayrollPool({
    listPrice: showFinalPrice,
    discountAmount,
    productionOfficeMargin: lineItemsOfficeMargin,
  })

  return {
    showFinalPrice,
    catalogBasePrice,
    foraneoSurcharge,
    isForaneo,
    viaticosAmount,
    discountAmount,
    lineItemsClientTotal,
    lineItemsProviderCost,
    lineItemsOfficeMargin,
    subtotalBeforeDiscount,
    clientSubtotal,
    ivaAmount,
    clientTotal,
    requiredDeposit,
    depositAmount,
    balanceDue,
    bandAndOfficePool,
    isFullyPaid,
    depositExceedsTotal,
    depositError,
  }
}

export interface AdditionalLineItem {
  id?: string
  description: string
  quantity: number
  unitCost: number
}

export interface CalculateQuoteInput {
  basePrice: number | null | undefined
  viaticosAmount?: number | null | undefined
  discountAmount?: number | null | undefined
  additionalItems?: AdditionalLineItem[] | null | undefined
  invoice?: boolean | null | undefined
  depositAmount?: number | null | undefined
}

export interface QuoteTotalsResult {
  basePrice: number
  viaticosAmount: number
  additionalItemsTotal: number
  discountAmount: number
  subtotalBeforeDiscount: number
  subtotal: number
  ivaAmount: number
  totalAmount: number
  requiredDeposit: number
  depositAmount: number
  balanceAmount: number
  isFullyPaid: boolean
  depositExceedsTotal: boolean
  depositError: string | null
}

/**
 * Calcula el anticipo oficial requerido por Vendetta Music (exactamente el 50% del Total Final).
 */
export function calculateRequiredDeposit(totalAmount: number): number {
  return Math.round(Math.max(0, roundCurrency(totalAmount)) * 0.5)
}

export interface OfficeProfitInput {
  subtotal: number
  viaticos: number
  productionProviderCost?: number
  bandPayroll: number
}

export interface OfficeProfitResult {
  baseGravableShow: number
  realOfficeProfit: number
  profitMarginPercent: number
}

/**
 * Calcula la Utilidad Neta Real de Oficina excluyendo viáticos e IVA:
 * - Viáticos y fletes son costos de paso al 100% (margen 0).
 * - El IVA facturado es pasivo fiscal para el SAT y no forma parte del margen.
 * - BaseGravableShow = SubtotalCliente - ViáticosTotales - CostosProveedorProduccion
 * - UtilidadOficina = BaseGravableShow - NóminaTotalBanda
 */
export function calculateOfficeProfit({
  subtotal,
  viaticos,
  productionProviderCost = 0,
  bandPayroll
}: OfficeProfitInput): OfficeProfitResult {
  const safeSubtotal = Math.max(0, roundCurrency(subtotal))
  const safeViaticos = Math.max(0, roundCurrency(viaticos))
  const safeProduction = Math.max(0, roundCurrency(productionProviderCost))
  const safePayroll = Math.max(0, roundCurrency(bandPayroll))

  const baseGravableShow = safeSubtotal - safeViaticos - safeProduction
  const realOfficeProfit = baseGravableShow - safePayroll
  const profitMarginPercent = safeSubtotal > 0
    ? roundCurrency((realOfficeProfit / safeSubtotal) * 100)
    : 0

  return {
    baseGravableShow,
    realOfficeProfit,
    profitMarginPercent
  }
}

/**
 * Valida que el anticipo solicitado sea coherente con el total del evento
 */
export function validatePlannedDeposit(depositAmount: number, totalAmount: number): { isValid: boolean; error?: string } {
  const dep = roundCurrency(depositAmount)
  const tot = roundCurrency(totalAmount)

  if (dep < 0) {
    return { isValid: false, error: "El anticipo solicitado no puede ser negativo" }
  }
  if (dep > tot && tot > 0) {
    return { isValid: false, error: `El anticipo solicitado ($${dep.toLocaleString("es-MX")}) no puede superar el total del evento ($${tot.toLocaleString("es-MX")})` }
  }
  return { isValid: true }
}

/**
 * Normaliza valores numéricos garantizando redondeo a 2 decimales y evitando NaN
 */
export function roundCurrency(amount: number | null | undefined): number {
  if (amount === null || amount === undefined || isNaN(amount) || !isFinite(amount)) {
    return 0
  }
  return Math.round(amount * 100) / 100
}

/**
 * Calcula los totales consolidados de una cotización o evento (delegando a `computeEventFinancials`).
 */
export function calculateQuoteTotals(input: CalculateQuoteInput): QuoteTotalsResult {
  const res = computeEventFinancials({
    baseShowPrice: input.basePrice,
    viaticosAmount: input.viaticosAmount,
    discountAmount: input.discountAmount,
    lineItems: input.additionalItems?.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: item.quantity,
      unitCost: item.unitCost,
    })),
    applyIva: Boolean(input.invoice),
    depositOverride: input.depositAmount,
  })

  return {
    basePrice: res.showFinalPrice,
    viaticosAmount: res.viaticosAmount,
    additionalItemsTotal: res.lineItemsClientTotal,
    discountAmount: res.discountAmount,
    subtotalBeforeDiscount: res.subtotalBeforeDiscount,
    subtotal: res.clientSubtotal,
    ivaAmount: res.ivaAmount,
    totalAmount: res.clientTotal,
    requiredDeposit: res.requiredDeposit,
    depositAmount: res.depositAmount,
    balanceAmount: res.balanceDue,
    isFullyPaid: res.isFullyPaid,
    depositExceedsTotal: res.depositExceedsTotal,
    depositError: res.depositError,
  }
}

/**
 * Formatea un monto numérico a formato moneda mexicana (ej. $12,500.00 MXN)
 */
export function formatCurrencyMXN(amount: number | null | undefined, includeDecimals = true): string {
  const value = roundCurrency(amount)
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: includeDecimals ? 2 : 0,
    maximumFractionDigits: includeDecimals ? 2 : 0
  }).format(value)
}

/**
 * Calcula el costo base del show aplicando la regla foránea (+20% si el destino está fuera de la zona local).
 *
 * Regla de negocio oficial de Vendetta Music:
 * - Local (Metepec / Toluca <= 25km): baseLocalPrice ($8,500 para Essential 2h)
 * - Foráneo (> 25km o fuera de zona local): baseLocalPrice * 1.20 ($10,200 para Essential 2h)
 */
export function calculateShowBasePrice(baseLocalPrice: number, isOutsideZone: boolean): number {
  const price = Math.max(0, roundCurrency(baseLocalPrice))
  if (!isOutsideZone) {
    return price
  }
  return Math.round(price * 1.2)
}

/**
 * Parsea un string de hora en formato 12h ("04:00 PM", "8:30 am") o 24h ("16:00", "04:30") a minutos desde medianoche.
 */
export function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr) return null
  const clean = timeStr.trim().toUpperCase()

  // Formato 12 horas: HH:MM AM/PM
  const match12 = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/)
  if (match12) {
    let hours = parseInt(match12[1], 10)
    const minutes = parseInt(match12[2], 10)
    const modifier = match12[3]

    if (hours === 12) {
      hours = modifier === "AM" ? 0 : 12
    } else if (modifier === "PM") {
      hours += 12
    }
    return hours * 60 + minutes
  }

  // Formato 24 horas: HH:MM
  const match24 = clean.match(/^(\d{1,2}):(\d{2})$/)
  if (match24) {
    const hours = parseInt(match24[1], 10)
    const minutes = parseInt(match24[2], 10)
    return hours * 60 + minutes
  }

  return null
}

/**
 * Calcula la duración en horas entre dos horarios. Si cruza medianoche, suma 24 horas.
 * Si los horarios son iguales (ej. 00:00 y 00:00 o no definidos), devuelve 2 horas base.
 * Devuelve como mínimo 1 hora y redondea a 1 decimal.
 */
export function calculateEventHours(startTimeStr?: string | null, endTimeStr?: string | null): number {
  if (!startTimeStr || !endTimeStr) return 2

  const startMins = parseTimeToMinutes(startTimeStr)
  const endMins = parseTimeToMinutes(endTimeStr)

  if (startMins === null || endMins === null || startMins === endMins) {
    return 2
  }

  let diffMins = endMins - startMins
  if (diffMins < 0) {
    diffMins += 24 * 60
  }

  const hours = diffMins / 60
  const rounded = Math.round(hours * 10) / 10
  return Math.max(1, rounded)
}

/**
 * Reglas de Duración Oficial de Show en Vivo (Vendetta Music):
 * - Mínimo obligatorio: 2 horas
 * - Máximo permitido: 4 horas
 */
export const MIN_SHOW_HOURS = 2
export const MAX_SHOW_HOURS = 4

export const SHOW_DURATION_RULE_MSG_MIN =
  "Regla oficial de show: La banda no realiza presentaciones menores a 2 horas (mínimo 2 horas de show en vivo)."

export const SHOW_DURATION_RULE_MSG_MAX =
  "Regla oficial de show: La banda no tocará más de 4 horas de show en vivo (máximo 4 horas por evento)."

export function validateShowDuration(durationHours: number): { valid: boolean; error?: string } {
  if (durationHours < MIN_SHOW_HOURS) {
    return { valid: false, error: SHOW_DURATION_RULE_MSG_MIN }
  }
  if (durationHours > MAX_SHOW_HOURS) {
    return { valid: false, error: SHOW_DURATION_RULE_MSG_MAX }
  }
  return { valid: true }
}

/**
 * Tabulador oficial de pago a músicos (Vendetta Music):
 * - Duración base = 2 horas -> $1,500 MXN base por músico (o base configurada).
 * - Duración > 2 horas: cálculo proporcional:
 *   suggestedMusicianPay = Math.round((baseMusicianPay / 2) * durationHours)
 *   * 2h: ($1,500 / 2) * 2 = $1,500 por músico
 *   * 3h: ($1,500 / 2) * 3 = $2,250 por músico
 *   * 4h: ($1,500 / 2) * 4 = $3,000 por músico
 *   * 5h: ($1,500 / 2) * 5 = $3,750 por músico
 * - Si customMusicianPay está provisto (> 0), se respeta el monto manual.
 */
export function calculateSuggestedMusicianPay(
  durationHours: number = 2,
  baseMusicianPay: number = 1500,
  customMusicianPay?: number | null
): number {
  if (customMusicianPay !== undefined && customMusicianPay !== null && !isNaN(customMusicianPay) && customMusicianPay > 0) {
    return Math.round(customMusicianPay)
  }
  const h = Math.max(1, durationHours)
  const base = Math.max(0, baseMusicianPay)
  return Math.max(base, Math.round((base / 2) * h))
}

/**
 * Retorna la tarifa horaria base referencial según el paquete (catálogo oficial Vendetta).
 * - Essential: $4,250 MXN/hr (min 2 hrs = $8,500)
 * - Experience: $7,750 MXN/hr (min 2 hrs = $15,500)
 * - Festival Premium: $12,750 MXN/hr (min 2 hrs = $25,500)
 */
export function getShowPackageHourlyRate(packageName?: string | null): number {
  const name = (packageName || "").toLowerCase()
  if (name.includes("festival")) return 12750
  if (name.includes("experience") || name.includes("full")) return 7750
  return 4250 // Essential / Show Pop Rock por defecto
}

/**
 * Calcula el precio base del paquete musical según la duración en horas.
 * 
 * Reglas de Negocio Oficiales (tarifa proporcional = base 2h / 2 * horas):
 * - Essential / Show Pop Rock ($4,250/hr):
 *   - Base 2 Horas: $8,500 MXN
 *   - 3 hrs = $12,750 | 4 hrs = $17,000 | 5 hrs = $21,250.
 * - Experience / Full Band ($7,750/hr):
 *   - Base 2 Horas: $15,500 MXN | 3 hrs = $23,250 | 4 hrs = $31,000.
 * - Festival Premium ($12,750/hr):
 *   - Base 2 Horas: $25,500 MXN | 3 hrs = $38,250 | 4 hrs = $51,000.
 */
export function calculateShowPackageBasePrice(packageName?: string | null, hours: number = 2): number {
  const h = Math.max(2, hours)
  const name = (packageName || "").toLowerCase()

  if (name.includes("festival")) {
    return h <= 2 ? 25500 : Math.round((25500 / 2) * h)
  }
  if (name.includes("experience") || name.includes("full")) {
    return h <= 2 ? 15500 : Math.round((15500 / 2) * h)
  }

  // Essential / Show Pop Rock estándar: $8,500 / 2 * h ($4,250/hr)
  return h <= 2 ? 8500 : Math.round((8500 / 2) * h)
}

export type CanonicalPackageKind = "essential" | "full_band" | "festival" | "custom"

/**
 * Clasifica un nombre de paquete en su categoría oficial de tabulador Vendetta,
 * reconociendo nombres genéricos ("Show Vendetta", "Paquete Personalizado")
 * cuando la tarifa local base coincide con Essential ($8,500 2h) o Full Band ($15,500 2h).
 */
export function detectCanonicalPackageKind(
  packageName?: string | null,
  localBaseAmount?: number | null
): CanonicalPackageKind {
  const n = (packageName || "").toLowerCase().trim()
  if (n.includes("festival")) return "festival"
  if (n.includes("full") || n.includes("experience")) return "full_band"
  if (n.includes("essential") || n.includes("pop rock")) return "essential"

  const amt = localBaseAmount !== null && localBaseAmount !== undefined ? Math.round(Number(localBaseAmount)) : 0
  if (
    !n ||
    n.includes("vendetta") ||
    n.includes("por definir") ||
    n.includes("personalizado") ||
    n.includes("show")
  ) {
    if (amt === 8500 || amt === 12750 || amt === 17000 || amt === 21250) return "essential"
    if (amt === 15500 || amt === 23250 || amt === 31000) return "full_band"
    if (amt === 25500 || amt === 38250 || amt === 51000) return "festival"
  }

  return "custom"
}

export function getCanonicalCatalogName(kind: CanonicalPackageKind): string {
  if (kind === "full_band") return "Full Band"
  if (kind === "festival") return "Festival Premium"
  return "Essential"
}

/**
 * Recalcula de manera determinista la tarifa del show cuando cambian las horas
 * (startTime/endTime) o la zona (Local <-> Foráneo +20%), sin duplicar el +20%
 * y preservando cualquier descuento/ajuste negociado respecto al catálogo base.
 */
export function recalculateBasePriceForScheduleOrZoneChange(params: {
  packageName?: string | null
  currentShowBasePrice: number
  oldHours: number
  newHours: number
  oldIsForaneo: boolean
  newIsForaneo: boolean
}): {
  oldLocalBase: number
  newLocalBase: number
  newShowBasePrice: number
  hoursDelta: number
  tariffChanged: boolean
} {
  const safeOldHours = Math.max(1, params.oldHours || 2)
  const safeNewHours = Math.max(1, params.newHours || 2)
  const currentShow = Math.max(0, roundCurrency(params.currentShowBasePrice))

  const rawLocalBase = params.oldIsForaneo ? Math.round(currentShow / 1.2) : currentShow
  const kind = detectCanonicalPackageKind(params.packageName, rawLocalBase)
  const isCatalogPackage = kind !== "custom"

  if (currentShow <= 0) {
    const fallbackLocal = isCatalogPackage
      ? calculateShowPackageBasePrice(getCanonicalCatalogName(kind), safeNewHours)
      : 0
    const newShowBasePrice = params.newIsForaneo ? Math.round(fallbackLocal * 1.2) : fallbackLocal
    return {
      oldLocalBase: 0,
      newLocalBase: fallbackLocal,
      newShowBasePrice,
      hoursDelta: safeNewHours - safeOldHours,
      tariffChanged: newShowBasePrice !== currentShow,
    }
  }

  const oldLocalBase = rawLocalBase
  let newLocalBase = oldLocalBase

  if (safeNewHours !== safeOldHours) {
    if (isCatalogPackage) {
      const catalogName = getCanonicalCatalogName(kind)
      const oldCatalog = calculateShowPackageBasePrice(catalogName, safeOldHours)
      const newCatalog = calculateShowPackageBasePrice(catalogName, safeNewHours)
      newLocalBase = Math.max(0, Math.round(oldLocalBase + (newCatalog - oldCatalog)))
    } else {
      const hourlyRate = Math.round(oldLocalBase / safeOldHours)
      newLocalBase = Math.max(0, Math.round(oldLocalBase + (safeNewHours - safeOldHours) * hourlyRate))
    }
  }

  const newShowBasePrice = params.newIsForaneo ? Math.round(newLocalBase * 1.2) : newLocalBase

  return {
    oldLocalBase,
    newLocalBase,
    newShowBasePrice,
    hoursDelta: safeNewHours - safeOldHours,
    tariffChanged: newShowBasePrice !== currentShow,
  }
}

export interface EventCostBreakdown {
  hours: number
  eventType: "privado" | "bar"
  totalPrice: number
  musiciansCount: number
  musicianPayEach: number
  musiciansTotal: number
  staffPay: number
  showRemainder: number
  productionOfficeMargin: number
  audioAndOfficeProfit: number
  ownerTotalTakeHome: number
  notes: string
  isCustomMusicianPay?: boolean
  isCustomStaffPay?: boolean
  defaultMusicianPayEach?: number
  defaultStaffPay?: number
}

/**
 * Calcula el desglose interno de nómina y margen para Vendetta.
 * 
 * - Evento Privado (4 músicos + 1 staff + audio propio):
 *   - Músicos: $750/hr c/u ($1,500 c/u mínimo por llamado de 2h).
 *   - Staff Técnico: $300/hr ($600 en 2h).
 *   - Vendetta (Renta de Audio + Margen Oficina): Lo restante del show ($1,900 en 2h base $8,500; +$1,700 por hora extra).
 *   - Ingreso Personal Dueño (Músico + Audio/Oficina): $3,400 en 2h, $5,850 en 3h, etc.
 * 
 * - Evento Bar (Showcase / Vitrina a $3,800 con 4 músicos y staff):
 *   - Staff Técnico: $400 (2h @ $200/hr).
 *   - Músicos: $3,400 ÷ 4 = $850 c/u.
 *   - Vendetta: $0 (0 comisión para maximizar la motivación y lealtad del equipo).
 *   - Ingreso Personal Dueño (como Músico): $850 en bar.
 *
 * Permite montos personalizados opcionales (customMusicianPay y customStaffPay)
 * y margen adicional de producción (productionOfficeMargin), recalculando
 * automáticamente el remanente de Audio/Oficina y el ingreso del dueño.
 */
export function calculateEventCostBreakdown(
  hours: number = 2,
  eventType: "privado" | "bar" = "privado",
  customTotalPrice?: number,
  customMusicianPay?: number | null,
  customStaffPay?: number | null,
  productionOfficeMargin: number = 0,
  musiciansCount: number = 4
): EventCostBreakdown {
  const h = Math.max(1, hours)
  const count = Math.max(1, musiciansCount || 4)
  const safeProdMargin = Math.max(0, Number(productionOfficeMargin) || 0)

  const isCustomMusician = customMusicianPay !== undefined && customMusicianPay !== null && !isNaN(customMusicianPay) && customMusicianPay >= 0
  const isCustomStaff = customStaffPay !== undefined && customStaffPay !== null && !isNaN(customStaffPay) && customStaffPay >= 0

  if (eventType === "bar") {
    const barTotal = customTotalPrice ?? 3800
    const defaultStaffPay = Math.round(h * 200)
    const staffPay = isCustomStaff ? Math.round(customStaffPay!) : defaultStaffPay
    const remainingForMusicians = Math.max(0, barTotal - staffPay)
    const defaultMusicianPayEach = Math.round(remainingForMusicians / count)
    const musicianPayEach = isCustomMusician ? Math.round(customMusicianPay!) : defaultMusicianPayEach
    const musiciansTotal = musicianPayEach * count
    const showRemainder = barTotal - (musiciansTotal + staffPay)
    const audioAndOfficeProfit = showRemainder + safeProdMargin
    const ownerTotalTakeHome = musicianPayEach + audioAndOfficeProfit

    const notes = (isCustomMusician || isCustomStaff)
      ? "Desglose con nómina ajustada manualmente (cálculo de remanente y dueño automático)."
      : "Bar: 100% distribuido entre músicos y staff ($0 comisión de show Vendetta para motivar al equipo)."

    return {
      hours: h,
      eventType: "bar",
      totalPrice: barTotal,
      musiciansCount: count,
      musicianPayEach,
      musiciansTotal,
      staffPay,
      showRemainder,
      productionOfficeMargin: safeProdMargin,
      audioAndOfficeProfit,
      ownerTotalTakeHome,
      notes,
      isCustomMusicianPay: isCustomMusician,
      isCustomStaffPay: isCustomStaff,
      defaultMusicianPayEach,
      defaultStaffPay,
    }
  }

  // Evento Privado
  const basePrice = customTotalPrice ?? calculateShowPackageBasePrice("Essential", h)
  const defaultMusicianPayEach = Math.max(1500, Math.round(h * 750))
  const musicianPayEach = isCustomMusician ? Math.round(customMusicianPay!) : defaultMusicianPayEach
  const musiciansTotal = musicianPayEach * count
  const defaultStaffPay = Math.round(h * 300)
  const staffPay = isCustomStaff ? Math.round(customStaffPay!) : defaultStaffPay
  const showRemainder = basePrice - (musiciansTotal + staffPay)
  const audioAndOfficeProfit = showRemainder + safeProdMargin
  const ownerTotalTakeHome = musicianPayEach + audioAndOfficeProfit

  const notes = (isCustomMusician || isCustomStaff)
    ? "Desglose con nómina ajustada manualmente (cálculo de remanente y dueño automático)."
    : "Privado: Músicos $750/hr (mínimo $1,500 por 2h); Staff $300/hr; Remanente de show para Audio y Oficina Vendetta."

  return {
    hours: h,
    eventType: "privado",
    totalPrice: basePrice,
    musiciansCount: count,
    musicianPayEach,
    musiciansTotal,
    staffPay,
    showRemainder,
    productionOfficeMargin: safeProdMargin,
    audioAndOfficeProfit,
    ownerTotalTakeHome,
    notes,
    isCustomMusicianPay: isCustomMusician,
    isCustomStaffPay: isCustomStaff,
    defaultMusicianPayEach,
    defaultStaffPay,
  }
}

export interface ConfirmedPricingSummarySnapshot {
  showBase: number
  viaticos: number
  clientTotal: number
  isOutsideZone: boolean
  hours: number
}

/**
 * Protege el acuerdo comercial en eventos CONFIRMADOS: si una edición de mapa,
 * zona o horario alteraría el monto aprobado, exige confirmación explícita antes
 * de modificar tarifas o viáticos (permitiendo guardar solo logística si se elige conservar).
 */
export function evaluateConfirmedBookingPricingGuard(input: {
  isConfirmedStatus: boolean
  recalculateConfirmedPricing?: boolean
  current: ConfirmedPricingSummarySnapshot
  proposed: ConfirmedPricingSummarySnapshot
}):
  | {
      action: "require_confirmation"
      currentFinancials: ConfirmedPricingSummarySnapshot
      proposedFinancials: ConfirmedPricingSummarySnapshot
    }
  | { action: "keep_approved"; applyRecalculation: false }
  | { action: "apply_recalculation"; applyRecalculation: true } {
  if (!input.isConfirmedStatus) {
    return { action: "apply_recalculation", applyRecalculation: true }
  }

  const pricingChanged =
    Math.round(input.current.showBase) !== Math.round(input.proposed.showBase) ||
    Math.round(input.current.viaticos) !== Math.round(input.proposed.viaticos) ||
    Math.round(input.current.clientTotal) !== Math.round(input.proposed.clientTotal) ||
    input.current.isOutsideZone !== input.proposed.isOutsideZone

  if (!pricingChanged) {
    return { action: "keep_approved", applyRecalculation: false }
  }

  if (input.recalculateConfirmedPricing === undefined) {
    return {
      action: "require_confirmation",
      currentFinancials: input.current,
      proposedFinancials: input.proposed,
    }
  }

  if (input.recalculateConfirmedPricing === false) {
    return { action: "keep_approved", applyRecalculation: false }
  }

  return { action: "apply_recalculation", applyRecalculation: true }
}

export interface ClientPaymentSummaryInput {
  totalAmount: number
  scheduledDeposit: number
  bookingStatus?: string | null
  eventStatus?: string | null
  paymentStatus?: string | null
  payments?: Array<{
    id?: string | null
    amount?: number | string | null
    status?: string | null
  }> | null
}

export interface ClientPaymentSummaryResult {
  completedPaymentsTotal: number
  creditedDepositAmount: number
  outstandingBalance: number
  hasCreditedDeposit: boolean
  isFullySettled: boolean
  isReviewPending: boolean
  paymentProgressPercent: number
}

/**
 * Calcula de forma determinista el anticipo acreditado real y el saldo pendiente
 * para la ficha pública del cliente (`/status/[id]` y `/propuesta/[id]`),
 * distinguiendo un anticipo acreditado (`paymentStatus: "paid"` con 50% en Payment)
 * de una liquidación total al 100%.
 */
export function computeClientPaymentSummary(
  input: ClientPaymentSummaryInput
): ClientPaymentSummaryResult {
  const total = Math.max(0, roundCurrency(input.totalAmount))
  const scheduled = Math.max(0, roundCurrency(input.scheduledDeposit))
  const pStatus = String(input.paymentStatus || "").toLowerCase().trim()
  const bStatus = String(input.bookingStatus || "").toLowerCase().trim()
  const eStatus = String(input.eventStatus || "").toLowerCase().trim()

  const isReviewPending = pStatus === "review" || pStatus === "revisar"
  const isBookingCompleted =
    bStatus === "completado" ||
    bStatus === "completed" ||
    eStatus === "completado" ||
    eStatus === "completed"

  const seenPaymentIds = new Set<string>()
  const completedPaymentsTotal = roundCurrency(
    (input.payments || []).reduce((sum, p) => {
      if (!p) return sum
      const pid = p.id ? String(p.id) : null
      if (pid) {
        if (seenPaymentIds.has(pid)) return sum
        seenPaymentIds.add(pid)
      }
      const st = String(p.status || "").toLowerCase().trim()
      if (st !== "completed" && st !== "paid") return sum
      return sum + Math.max(0, Number(p.amount || 0))
    }, 0)
  )

  let creditedDepositAmount = 0
  let outstandingBalance = total

  if (isBookingCompleted) {
    creditedDepositAmount = total > 0 ? Math.max(total, completedPaymentsTotal) : completedPaymentsTotal
    outstandingBalance = 0
  } else if (completedPaymentsTotal > 0) {
    creditedDepositAmount = completedPaymentsTotal
    outstandingBalance = Math.max(0, roundCurrency(total - creditedDepositAmount))
  } else if (pStatus === "paid" || pStatus === "partial") {
    if (scheduled > 0) {
      creditedDepositAmount = total > 0 ? Math.min(total, scheduled) : scheduled
      outstandingBalance = Math.max(0, roundCurrency(total - creditedDepositAmount))
    } else if (pStatus === "paid") {
      creditedDepositAmount = total
      outstandingBalance = 0
    }
  }

  const hasCreditedDeposit = creditedDepositAmount > 0
  const isFullySettled = total > 0 ? outstandingBalance <= 0 && hasCreditedDeposit : isBookingCompleted
  const paymentProgressPercent =
    total > 0 ? Math.min(100, Math.round((creditedDepositAmount / total) * 100)) : 0

  return {
    completedPaymentsTotal,
    creditedDepositAmount,
    outstandingBalance,
    hasCreditedDeposit,
    isFullySettled,
    isReviewPending,
    paymentProgressPercent,
  }
}


