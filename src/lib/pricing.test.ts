import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { calculateQuoteTotals, roundCurrency } from "./pricing"

describe("Motor Centralizado de Precios (pricing.ts)", () => {
  it("debe calcular subtotal y total sin adicionales ni factura", () => {
    const result = calculateQuoteTotals({
      basePrice: 15000,
      viaticosAmount: 1200,
      depositAmount: 5000
    })

    assert.equal(result.basePrice, 15000)
    assert.equal(result.viaticosAmount, 1200)
    assert.equal(result.subtotal, 16200)
    assert.equal(result.ivaAmount, 0)
    assert.equal(result.totalAmount, 16200)
    assert.equal(result.depositAmount, 5000)
    assert.equal(result.balanceAmount, 11200)
    assert.equal(result.isFullyPaid, false)
  })

  it("debe calcular IVA del 16% cuando invoice es true", () => {
    const result = calculateQuoteTotals({
      basePrice: 10000,
      viaticosAmount: 0,
      invoice: true,
      depositAmount: 3000
    })

    assert.equal(result.subtotal, 10000)
    assert.equal(result.ivaAmount, 1600)
    assert.equal(result.totalAmount, 11600)
    assert.equal(result.depositAmount, 3000)
    assert.equal(result.balanceAmount, 8600)
  })

  it("debe incluir conceptos adicionales manuales (LineItems)", () => {
    const result = calculateQuoteTotals({
      basePrice: 20000,
      viaticosAmount: 1500,
      additionalItems: [
        { description: "Luces robóticas extra", quantity: 2, unitCost: 1500 },
        { description: "Hora extra DJ", quantity: 1, unitCost: 2000 }
      ],
      discountAmount: 1000,
      invoice: true,
      depositAmount: 10000
    })

    // Adicionales: (2 * 1500) + (1 * 2000) = 5000
    assert.equal(result.additionalItemsTotal, 5000)
    // Subtotal: 20000 + 1500 + 5000 - 1000 = 25500
    assert.equal(result.subtotal, 25500)
    // IVA: 25500 * 0.16 = 4080
    assert.equal(result.ivaAmount, 4080)
    // Total: 25500 + 4080 = 29580
    assert.equal(result.totalAmount, 29580)
    // Saldo: 29580 - 10000 = 19580
    assert.equal(result.balanceAmount, 19580)
  })

  it("debe evitar saldos negativos si el anticipo es igual o superior al total", () => {
    const result = calculateQuoteTotals({
      basePrice: 5000,
      depositAmount: 6000
    })

    assert.equal(result.totalAmount, 5000)
    assert.equal(result.depositAmount, 6000)
    assert.equal(result.balanceAmount, 0)
    assert.equal(result.isFullyPaid, true)
  })

  it("debe manejar valores nulos, indefinidos o vacíos sin producir NaN", () => {
    const result = calculateQuoteTotals({
      basePrice: null,
      viaticosAmount: undefined,
      discountAmount: NaN,
      depositAmount: null
    })

    assert.equal(result.basePrice, 0)
    assert.equal(result.viaticosAmount, 0)
    assert.equal(result.subtotal, 0)
    assert.equal(result.totalAmount, 0)
    assert.equal(result.balanceAmount, 0)
  })

  it("debe redondear correctamente a 2 decimales", () => {
    assert.equal(roundCurrency(10.555), 10.56)
    assert.equal(roundCurrency(10.554), 10.55)
    assert.equal(roundCurrency(null), 0)
    assert.equal(roundCurrency(undefined), 0)
  })

  it("debe calcular correctamente la duración en horas entre horarios 12h y 24h", async () => {
    const { calculateEventHours, parseTimeToMinutes } = await import("./pricing")

    // Formato 12h regular
    assert.equal(parseTimeToMinutes("04:00 PM"), 16 * 60)
    assert.equal(parseTimeToMinutes("09:00 PM"), 21 * 60)
    assert.equal(calculateEventHours("04:00 PM", "09:00 PM"), 5) // Caso Irina Galo

    // Formato medianoche / madrugada
    assert.equal(calculateEventHours("08:00 PM", "01:00 AM"), 5)
    assert.equal(calculateEventHours("08:00 PM", "10:00 PM"), 2) // Estándar 2h

    // Formato 24h
    assert.equal(calculateEventHours("16:00", "21:00"), 5)
    assert.equal(calculateEventHours("20:00", "01:00"), 5)
    assert.equal(calculateEventHours("17:00", "19:00"), 2)

    // Defaults y fallbacks
    assert.equal(calculateEventHours("", ""), 2)
    assert.equal(calculateEventHours(null, null), 2)
    assert.equal(calculateEventHours("00:00", "00:00"), 2) // Tiempos idénticos default a 2h base
    assert.equal(calculateEventHours("21:00", "21:00"), 2)
  })

  it("debe calcular tarifas horarias y costos base por horas según el paquete", async () => {
    const { getShowPackageHourlyRate, calculateShowPackageBasePrice, calculateShowBasePrice } = await import("./pricing")

    // Tarifas horarias referenciales oficiales
    assert.equal(getShowPackageHourlyRate("Essential"), 4250)
    assert.equal(getShowPackageHourlyRate(null), 4250)
    assert.equal(getShowPackageHourlyRate("Experience"), 7750)
    assert.equal(getShowPackageHourlyRate("Festival Premium"), 12750)

    // Curva oficial de precios: Base 2h = $8,500 | Horas adicionales = +$5,000/hr ($1,000/hr x músico)
    assert.equal(calculateShowPackageBasePrice("Essential", 2), 8500)   // 2 horas = $8,500
    assert.equal(calculateShowPackageBasePrice("Essential", 3), 13500)  // 3 horas = $13,500
    assert.equal(calculateShowPackageBasePrice("Essential", 4), 18500)  // 4 horas = $18,500
    assert.equal(calculateShowPackageBasePrice("Essential", 5), 23500)  // 5 horas = $23,500

    // Paquetes Experience y Festival
    assert.equal(calculateShowPackageBasePrice("Experience", 2), 15500)
    assert.equal(calculateShowPackageBasePrice("Experience", 3), 23250)
    assert.equal(calculateShowPackageBasePrice("Festival Premium", 2), 25500)
    assert.equal(calculateShowPackageBasePrice("Festival Premium", 3), 38250)

    // Foráneo (+20%)
    const price5h = calculateShowPackageBasePrice("Essential", 5)
    assert.equal(calculateShowBasePrice(price5h, true), 28200) // 23500 * 1.2 = 28200
    assert.equal(calculateShowBasePrice(8500, true), 10200)   // 8500 * 1.2 = 10200
  })

  it("debe calcular el split de costos y nómina (calculateEventCostBreakdown) para privados y bares", async () => {
    const { calculateEventCostBreakdown } = await import("./pricing")

    // Privado 2 Horas ($8,500): Músicos $1,500 c/u, Staff $600, Vendetta $1,900, Dueño Total $3,400
    const priv2h = calculateEventCostBreakdown(2, "privado")
    assert.equal(priv2h.totalPrice, 8500)
    assert.equal(priv2h.musicianPayEach, 1500)
    assert.equal(priv2h.musiciansTotal, 6000)
    assert.equal(priv2h.staffPay, 600)
    assert.equal(priv2h.audioAndOfficeProfit, 1900)
    assert.equal(priv2h.ownerTotalTakeHome, 3400)

    // Privado 3 Horas ($13,500): Músicos $2,250 c/u ($750/hr), Staff $900, Vendetta $3,600, Dueño Total $5,850
    const priv3h = calculateEventCostBreakdown(3, "privado")
    assert.equal(priv3h.totalPrice, 13500)
    assert.equal(priv3h.musicianPayEach, 2250)
    assert.equal(priv3h.musiciansTotal, 9000)
    assert.equal(priv3h.staffPay, 900)
    assert.equal(priv3h.audioAndOfficeProfit, 3600)
    assert.equal(priv3h.ownerTotalTakeHome, 5850)

    // Privado 5 Horas ($23,500): Músicos $3,750 c/u ($750/hr), Staff $1,500, Vendetta $7,000, Dueño Total $10,750
    const priv5h = calculateEventCostBreakdown(5, "privado")
    assert.equal(priv5h.totalPrice, 23500)
    assert.equal(priv5h.musicianPayEach, 3750)
    assert.equal(priv5h.musiciansTotal, 15000)
    assert.equal(priv5h.staffPay, 1500)
    assert.equal(priv5h.audioAndOfficeProfit, 7000)
    assert.equal(priv5h.ownerTotalTakeHome, 10750)

    // Bar 2 Horas ($3,800): Músicos $850 c/u, Staff $400, Vendetta $0 (0 comisión), Dueño Total $850
    const bar = calculateEventCostBreakdown(2, "bar")
    assert.equal(bar.totalPrice, 3800)
    assert.equal(bar.staffPay, 400)
    assert.equal(bar.musicianPayEach, 850)
    assert.equal(bar.musiciansTotal, 3400)
    assert.equal(bar.audioAndOfficeProfit, 0)
    assert.equal(bar.ownerTotalTakeHome, 850)
  })

  it("debe permitir montos personalizados para músicos y staff y recalcular automáticamente remanentes", async () => {
    const { calculateEventCostBreakdown } = await import("./pricing")

    // Privado 2 Horas ($8,500) con sueldo personalizado por músico ($2,000 c/u) y staff ($700)
    // Músicos: 4 * $2,000 = $8,000
    // Staff: $700
    // Total costos: $8,700 -> Margen oficina: $8,500 - $8,700 = -$200
    // Ingreso dueño: $2,000 (músico) + (-$200) (oficina) = $1,800
    const customPriv = calculateEventCostBreakdown(2, "privado", 8500, 2000, 700)
    assert.equal(customPriv.isCustomMusicianPay, true)
    assert.equal(customPriv.isCustomStaffPay, true)
    assert.equal(customPriv.musicianPayEach, 2000)
    assert.equal(customPriv.musiciansTotal, 8000)
    assert.equal(customPriv.staffPay, 700)
    assert.equal(customPriv.audioAndOfficeProfit, -200)
    assert.equal(customPriv.ownerTotalTakeHome, 1800)

    // Privado 2 Horas ($8,500) con solo sueldo de músico personalizado ($1,500 c/u) y staff por defecto ($600)
    // Músicos: 4 * $1,500 = $6,000
    // Staff: $600
    // Oficina/Audio: $8,500 - $6,600 = $1,900
    // Ingreso dueño: $1,500 + $1,900 = $3,400
    const onlyMusician = calculateEventCostBreakdown(2, "privado", 8500, 1500, null)
    assert.equal(onlyMusician.isCustomMusicianPay, true)
    assert.equal(onlyMusician.isCustomStaffPay, false)
    assert.equal(onlyMusician.musicianPayEach, 1500)
    assert.equal(onlyMusician.musiciansTotal, 6000)
    assert.equal(onlyMusician.staffPay, 600)
    assert.equal(onlyMusician.audioAndOfficeProfit, 1900)
    assert.equal(onlyMusician.ownerTotalTakeHome, 3400)

    // Caso Bar con staff personalizado ($500) y sueldo de músico personalizado ($900 c/u)
    const customBar = calculateEventCostBreakdown(2, "bar", 4500, 900, 500)
    assert.equal(customBar.musicianPayEach, 900)
    assert.equal(customBar.musiciansTotal, 3600)
    assert.equal(customBar.staffPay, 500)
    assert.equal(customBar.audioAndOfficeProfit, 400)
    assert.equal(customBar.ownerTotalTakeHome, 1300)
  })

  it("debe calcular correctamente el caso del screenshot (Base: $10,200, Viáticos: $1,400, Descuento: $1,000 -> Total: $10,600)", () => {
    const result = calculateQuoteTotals({
      basePrice: 10200,
      viaticosAmount: 1400,
      discountAmount: 1000,
      depositAmount: 0,
      invoice: false
    })

    assert.equal(result.subtotal, 10600)
    assert.equal(result.totalAmount, 10600)
    assert.equal(result.balanceAmount, 10600)
    assert.equal(result.requiredDeposit, 5300) // 50% de 10,600 = 5,300
  })

  it("debe calcular exactamente el 50% para anticipo con calculateRequiredDeposit", async () => {
    const { calculateRequiredDeposit } = await import("./pricing")
    assert.equal(calculateRequiredDeposit(10000), 5000)
    assert.equal(calculateRequiredDeposit(10600), 5300)
    assert.equal(calculateRequiredDeposit(8500), 4250)
    assert.equal(calculateRequiredDeposit(23500), 11750)
    assert.equal(calculateRequiredDeposit(0), 0)
    assert.equal(calculateRequiredDeposit(-500), 0)
  })

  it("debe calcular saldo pendiente restando anticipo pagado del total con IVA", () => {
    const withIva = calculateQuoteTotals({
      basePrice: 10000,
      viaticosAmount: 0,
      discountAmount: 0,
      depositAmount: 5800, // Pagó el 50% del total con IVA
      invoice: true
    })

    // Subtotal: 10,000
    // IVA (16%): 1,600
    // Total con IVA: 11,600
    // Anticipo Requerido (50%): 5,800
    // Saldo Pendiente: 11,600 - 5,800 = 5,800
    assert.equal(withIva.subtotal, 10000)
    assert.equal(withIva.ivaAmount, 1600)
    assert.equal(withIva.totalAmount, 11600)
    assert.equal(withIva.requiredDeposit, 5800)
    assert.equal(withIva.balanceAmount, 5800)
  })

  it("caso reportado en pantalla: Total Evento = $8,600 -> Anticipo 50% = $4,300 y Saldo = $4,300", () => {
    // Caso 1: Sin anticipo manual (automático 50%)
    const resAuto = calculateQuoteTotals({
      basePrice: 8600,
      viaticosAmount: 0,
      discountAmount: 0,
      depositAmount: undefined, // automático
      invoice: false
    })

    assert.equal(resAuto.totalAmount, 8600)
    assert.equal(resAuto.requiredDeposit, 4300)
    assert.equal(resAuto.depositAmount, 4300)
    assert.equal(resAuto.balanceAmount, 4300)

    // Caso 2: Total $11,600 -> Anticipo (50%) = $5,800 | Saldo = $5,800 (error $6,728 erradicado)
    const res11600 = calculateQuoteTotals({
      basePrice: 10200,
      viaticosAmount: 1400,
      discountAmount: 0,
      depositAmount: undefined,
      invoice: false
    })
    assert.equal(res11600.totalAmount, 11600)
    assert.equal(res11600.requiredDeposit, 5800)
    assert.equal(res11600.depositAmount, 5800)
    assert.equal(res11600.balanceAmount, 5800)

    // Caso 3: Anticipo manual explícito permitido si el usuario lo define
    const resManual = calculateQuoteTotals({
      basePrice: 8600,
      depositAmount: 4000
    })
    assert.equal(resManual.depositAmount, 4000)
    assert.equal(resManual.balanceAmount, 4600)
  })

  it("debe calcular la utilidad neta de oficina excluyendo viáticos e IVA (caso $11,600 -> $2,200)", async () => {
    const { calculateOfficeProfit } = await import("./pricing")

    // Total Cliente: $11,600
    // Viáticos Reales: -$1,400 (se descuentan íntegros, margen 0)
    // Costos Proveedor Producción: -$0
    // Nómina Banda (4 músicos x $2,000): -$8,000
    // -> UTILIDAD REAL DE OFICINA = $11,600 - $1,400 - $8,000 = $2,200 MXN (19.0% sobre venta total)
    const profit = calculateOfficeProfit({
      subtotal: 11600,
      viaticos: 1400,
      productionProviderCost: 0,
      bandPayroll: 8000
    })

    assert.equal(profit.baseGravableShow, 10200)
    assert.equal(profit.realOfficeProfit, 2200)
    assert.equal(profit.profitMarginPercent, 18.97) // 2200 / 11600 = 18.965... -> 18.97%
  })

  it("debe calcular el tabulador proporcional de pago a músicos y respetar montos personalizados", async () => {
    const { calculateSuggestedMusicianPay } = await import("./pricing")

    // Regla base oficial: 2h = $1,500 base por músico
    assert.equal(calculateSuggestedMusicianPay(2), 1500)
    assert.equal(calculateSuggestedMusicianPay(2, 1500), 1500)

    // Horas adicionales proporcionales ($750/hr):
    // 3h: ($1,500 / 2) * 3 = $2,250
    assert.equal(calculateSuggestedMusicianPay(3), 2250)
    // 4h: ($1,500 / 2) * 4 = $3,000
    assert.equal(calculateSuggestedMusicianPay(4), 3000)
    // 5h: ($1,500 / 2) * 5 = $3,750
    assert.equal(calculateSuggestedMusicianPay(5), 3750)

    // Base custom (ej. $1,800 para 2h -> $900/hr):
    assert.equal(calculateSuggestedMusicianPay(3, 1800), 2700)

    // Custom musician pay directo (sobreescribe la regla proporcional):
    assert.equal(calculateSuggestedMusicianPay(3, 1500, 2200), 2200)
    assert.equal(calculateSuggestedMusicianPay(2, 1500, 1800), 1800)
  })

  it("debe validar la regla de duración de show de la banda (mínimo 2 horas, máximo 4 horas)", async () => {
    const { validateShowDuration, MIN_SHOW_HOURS, MAX_SHOW_HOURS } = await import("./pricing")

    assert.equal(MIN_SHOW_HOURS, 2)
    assert.equal(MAX_SHOW_HOURS, 4)

    // Menor a 2 horas -> Inválido con aviso de regla
    const under = validateShowDuration(1.5)
    assert.equal(under.valid, false)
    assert.match(under.error || "", /mínimo 2 horas/)

    const under1 = validateShowDuration(1)
    assert.equal(under1.valid, false)

    // Entre 2 y 4 horas -> Válido
    assert.equal(validateShowDuration(2).valid, true)
    assert.equal(validateShowDuration(2.5).valid, true)
    assert.equal(validateShowDuration(3).valid, true)
    assert.equal(validateShowDuration(4).valid, true)

    // Mayor a 4 horas -> Inválido con aviso de regla
    const over = validateShowDuration(4.5)
    assert.equal(over.valid, false)
    assert.match(over.error || "", /máximo 4 horas/)

    const over5 = validateShowDuration(5)
    assert.equal(over5.valid, false)
    assert.match(over5.error || "", /máximo 4 horas/)
  })

  it("debe calcular el desglose financiero de 5 niveles con márgenes de producción y nómina", async () => {
    const { calculateEventCostBreakdown } = await import("./pricing")

    // Escenario 1: Show base $15,500, 2 horas, 4 músicos ($1,500 c/u), Staff $1,500, sin adicionales
    // Nivel 1: Base Show = 15,500
    // Nivel 2: Nómina Músicos = 4 * 1,500 = 6,000
    // Nivel 3: Staff = 1,500
    // Nivel 4: Remanente Show = 15,500 - 6,000 - 1,500 = 8,000. Margen producción oficina = 0.
    // Nivel 5: Resumen = 8,000 Audio/Oficina, Dueño = 1,500 + 8,000 = 9,500
    const breakdown1 = calculateEventCostBreakdown(2, "privado", 15500, 1500, 1500, 0, 4)
    assert.equal(breakdown1.totalPrice, 15500)
    assert.equal(breakdown1.musicianPayEach, 1500)
    assert.equal(breakdown1.musiciansTotal, 6000)
    assert.equal(breakdown1.staffPay, 1500)
    assert.equal(breakdown1.showRemainder, 8000)
    assert.equal(breakdown1.productionOfficeMargin, 0)
    assert.equal(breakdown1.audioAndOfficeProfit, 8000)
    assert.equal(breakdown1.ownerTotalTakeHome, 9500)

    // Escenario 2: Con adicionales de producción: Templete (+$500) y Audio 500pax (+$1,000) = +$1,500 margen extra
    // Remanente Show = $8,000 + Margen Extra Oficina $1,500 = $9,500
    const breakdown2 = calculateEventCostBreakdown(2, "privado", 15500, 1500, 1500, 1500, 4)
    assert.equal(breakdown2.totalPrice, 15500)
    assert.equal(breakdown2.musiciansTotal, 6000)
    assert.equal(breakdown2.staffPay, 1500)
    assert.equal(breakdown2.showRemainder, 8000)
    assert.equal(breakdown2.productionOfficeMargin, 1500)
    assert.equal(breakdown2.audioAndOfficeProfit, 9500)
    assert.equal(breakdown2.ownerTotalTakeHome, 11000)

    // Escenario 3: 3 horas de show (tabulador default $2,250 c/u), 4 músicos, Staff $1,800 custom, +$2,000 margen prod integral
    // Base Show = $22,500
    // Nómina = 4 * 2,250 = 9,000
    // Staff = 1,800
    // Remanente Show = 22,500 - 9,000 - 1,800 = 11,700
    // Margen Oficina = 2,000
    // Resumen Neto Final = 11,700 + 2,000 = 13,700
    const breakdown3 = calculateEventCostBreakdown(3, "privado", 22500, undefined, 1800, 2000, 4)
    assert.equal(breakdown3.musicianPayEach, 2250)
    assert.equal(breakdown3.musiciansTotal, 9000)
    assert.equal(breakdown3.staffPay, 1800)
    assert.equal(breakdown3.showRemainder, 11700)
    assert.equal(breakdown3.productionOfficeMargin, 2000)
    assert.equal(breakdown3.audioAndOfficeProfit, 13700)
    assert.equal(breakdown3.ownerTotalTakeHome, 15950)
  })

  it("computeEventFinancials debe ser fuente única determinista sin doble 20% foráneo y aislando bandAndOfficePool", async () => {
    const { computeEventFinancials } = await import("./pricing")

    // 1. Show local sin adicionales ni IVA
    const local = computeEventFinancials({
      baseShowPrice: 8500,
      isForaneo: false,
      viaticosAmount: 0,
      discountAmount: 0,
      lineItems: [],
      applyIva: false,
    })
    assert.equal(local.showFinalPrice, 8500)
    assert.equal(local.foraneoSurcharge, 0)
    assert.equal(local.clientSubtotal, 8500)
    assert.equal(local.ivaAmount, 0)
    assert.equal(local.clientTotal, 8500)
    assert.equal(local.depositAmount, 4250)
    assert.equal(local.balanceDue, 4250)
    assert.equal(local.bandAndOfficePool, 8500)

    // 2. Show foráneo con baseShowPrice ya ajustado (no re-multiplica por 1.20) + viáticos + descuento + IVA
    const foraneo = computeEventFinancials({
      baseShowPrice: 10200,
      catalogBasePrice: 8500,
      isForaneo: true,
      viaticosAmount: 1400,
      discountAmount: 1000,
      lineItems: [],
      applyIva: true,
    })
    assert.equal(foraneo.showFinalPrice, 10200)
    assert.equal(foraneo.catalogBasePrice, 8500)
    assert.equal(foraneo.foraneoSurcharge, 1700)
    assert.equal(foraneo.clientSubtotal, 10600)
    assert.equal(foraneo.ivaAmount, 1696)
    assert.equal(foraneo.clientTotal, 12296)
    assert.equal(foraneo.depositAmount, 6148)
    assert.equal(foraneo.balanceDue, 6148)
    // bandAndOfficePool aísla viáticos e IVA y descuenta cortesía/descuento ($10,200 - $1,000 = $9,200)
    assert.equal(foraneo.bandAndOfficePool, 9200)

    // 3. Adicionales con providerCost/officeMargin y depositOverride=$0 explícito
    const withProduction = computeEventFinancials({
      baseShowPrice: 15500,
      isForaneo: false,
      viaticosAmount: 2000,
      discountAmount: 0,
      lineItems: [
        {
          description: "Escenario / Templete",
          quantity: 1,
          unitCost: 4500,
          clientPrice: 4500,
          providerCost: 3500,
          officeMargin: 1000,
        },
      ],
      applyIva: true,
      depositOverride: 0,
    })
    assert.equal(withProduction.lineItemsClientTotal, 4500)
    assert.equal(withProduction.lineItemsProviderCost, 3500)
    assert.equal(withProduction.lineItemsOfficeMargin, 1000)
    assert.equal(withProduction.clientSubtotal, 22000)
    assert.equal(withProduction.ivaAmount, 3520)
    assert.equal(withProduction.clientTotal, 25520)
    assert.equal(withProduction.depositAmount, 0)
    assert.equal(withProduction.balanceDue, 25520)
    // Aísla providerCost (3500), viáticos (2000) e IVA (3520): solo show (15500) + officeMargin (1000)
    assert.equal(withProduction.bandAndOfficePool, 16500)
  })

  it("calculateNetPayrollPool y calculateEventCostBreakdown deben reducir la bolsa ante descuentos sin revertir a $8,500 en $0", async () => {
    const { calculateNetPayrollPool, calculateEventCostBreakdown } = await import("./pricing")

    // 1. Descuento parcial ($2,000 sobre show $15,500 + margen producción $500 = bolsa $14,000)
    const partial = calculateNetPayrollPool({
      listPrice: 15500,
      discountAmount: 2000,
      productionOfficeMargin: 500,
    })
    assert.equal(partial.netShowPrice, 13500)
    assert.equal(partial.overflowDiscount, 0)
    assert.equal(partial.effectiveProductionMargin, 500)
    assert.equal(partial.bandAndOfficePool, 14000)

    const bdPartial = calculateEventCostBreakdown(2, "privado", partial.netShowPrice, null, null, partial.effectiveProductionMargin, 4)
    assert.equal(bdPartial.totalPrice, 13500)
    // Nómina 4 * 1,500 = 6,000; Staff = 600; Remanente Show = 13,500 - 6,600 = 6,900; + 500 prod = 7,400
    assert.equal(bdPartial.audioAndOfficeProfit, 7400)

    // 2. Descuento 100% ($8,500 sobre show $8,500 -> netShowPrice = $0, NO debe caer a default $8,500)
    const fullDiscount = calculateNetPayrollPool({
      listPrice: 8500,
      discountAmount: 8500,
      productionOfficeMargin: 0,
    })
    assert.equal(fullDiscount.netShowPrice, 0)
    assert.equal(fullDiscount.bandAndOfficePool, 0)

    const bdZero = calculateEventCostBreakdown(2, "privado", fullDiscount.netShowPrice, null, null, fullDiscount.effectiveProductionMargin, 4)
    assert.equal(bdZero.totalPrice, 0)
    assert.equal(bdZero.audioAndOfficeProfit, -6600)

    // 3. Descuento excede show base ($8,500 show + $500 Templete - $8,800 descuento -> $300 excedente reduce margen a $200)
    const overflow = calculateNetPayrollPool({
      listPrice: 8500,
      discountAmount: 8800,
      productionOfficeMargin: 500,
    })
    assert.equal(overflow.netShowPrice, 0)
    assert.equal(overflow.overflowDiscount, 300)
    assert.equal(overflow.effectiveProductionMargin, 200)
    assert.equal(overflow.bandAndOfficePool, 200)

    // 4. Sueldo personalizado en $0 debe respetarse sin revertir a $1,500
    const zeroMusicianPay = calculateEventCostBreakdown(2, "privado", 7500, 0, 600, 0, 4)
    assert.equal(zeroMusicianPay.isCustomMusicianPay, true)
    assert.equal(zeroMusicianPay.musicianPayEach, 0)
    assert.equal(zeroMusicianPay.musiciansTotal, 0)
    assert.equal(zeroMusicianPay.audioAndOfficeProfit, 6900)
  })

  it("debe recalcular tarifas al cambiar duración (+1h) o zona (Local <-> Foráneo) sin duplicar +20%", async () => {
    const { calculateShowPackageBasePrice, recalculateBasePriceForScheduleOrZoneChange } = await import("./pricing")

    assert.equal(calculateShowPackageBasePrice("Show Vendetta - Full Band", 2), 15500)
    assert.equal(calculateShowPackageBasePrice("Show Vendetta - Full Band", 3), 23250)

    // 1. Essential 2h Local ($8,500) -> 3h Local = $13,500
    const essLocal3h = recalculateBasePriceForScheduleOrZoneChange({
      packageName: "Show Vendetta - Essential",
      currentShowBasePrice: 8500,
      oldHours: 2,
      newHours: 3,
      oldIsForaneo: false,
      newIsForaneo: false,
    })
    assert.equal(essLocal3h.newLocalBase, 13500)
    assert.equal(essLocal3h.newShowBasePrice, 13500)

    // 2. Essential 2h Local ($8,500) -> cambia a Foráneo y agrega +1h (3h) = 13,500 * 1.2 = $16,200
    const essForaneo3h = recalculateBasePriceForScheduleOrZoneChange({
      packageName: "Essential",
      currentShowBasePrice: 8500,
      oldHours: 2,
      newHours: 3,
      oldIsForaneo: false,
      newIsForaneo: true,
    })
    assert.equal(essForaneo3h.newLocalBase, 13500)
    assert.equal(essForaneo3h.newShowBasePrice, 16200)

    // 3. Full Band ya Foráneo 2h ($18,600) -> agrega +1h (3h) manteniendo Foráneo (NO multiplica 1.2x doble!)
    const fbForaneo3h = recalculateBasePriceForScheduleOrZoneChange({
      packageName: "Show Vendetta - Full Band",
      currentShowBasePrice: 18600,
      oldHours: 2,
      newHours: 3,
      oldIsForaneo: true,
      newIsForaneo: true,
    })
    assert.equal(fbForaneo3h.oldLocalBase, 15500)
    assert.equal(fbForaneo3h.newLocalBase, 23250)
    assert.equal(fbForaneo3h.newShowBasePrice, 27900)

    // 4. Regreso de Foráneo ($10,200) a Local (2h) = $8,500
    const backLocal = recalculateBasePriceForScheduleOrZoneChange({
      packageName: "Essential",
      currentShowBasePrice: 10200,
      oldHours: 2,
      newHours: 2,
      oldIsForaneo: true,
      newIsForaneo: false,
    })
    assert.equal(backLocal.newShowBasePrice, 8500)

    // 5. Tarifa negociada ($8,000 Essential 2h) + 1 hora -> $13,000 preservando -$500 de descuento base
    const negotiated = recalculateBasePriceForScheduleOrZoneChange({
      packageName: "Essential",
      currentShowBasePrice: 8000,
      oldHours: 2,
      newHours: 3,
      oldIsForaneo: false,
      newIsForaneo: false,
    })
    assert.equal(negotiated.newShowBasePrice, 13000)

    // 6. Nombre genérico ("Show Vendetta", "Paquete Personalizado") con tarifa $8,500 (2h) + 1h -> $13,500
    const { detectCanonicalPackageKind } = await import("./pricing")
    assert.equal(detectCanonicalPackageKind("Show Vendetta", 8500), "essential")
    assert.equal(detectCanonicalPackageKind("Paquete Personalizado", 15500), "full_band")
    const genericEssential3h = recalculateBasePriceForScheduleOrZoneChange({
      packageName: "Show Vendetta",
      currentShowBasePrice: 8500,
      oldHours: 2,
      newHours: 3,
      oldIsForaneo: false,
      newIsForaneo: false,
    })
    assert.equal(genericEssential3h.newShowBasePrice, 13500)
  })
})

