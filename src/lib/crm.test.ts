import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { calculateQuoteTotals, evaluateConfirmedBookingPricingGuard } from "./pricing"

describe("Validaciones de Negocio CRM (crm.test.ts)", () => {
  it("debe evitar montos negativos en subtotal cuando el descuento es mayor al precio base", () => {
    const result = calculateQuoteTotals({
      basePrice: 5000,
      discountAmount: 8000,
      viaticosAmount: 0
    })

    assert.equal(result.subtotal, 0)
    assert.equal(result.totalAmount, 0)
    assert.equal(result.balanceAmount, 0)
  })

  it("debe sumar viáticos y adicionales correctamente al subtotal", () => {
    const result = calculateQuoteTotals({
      basePrice: 12000,
      viaticosAmount: 2500,
      additionalItems: [
        { description: "Luces arquitectónicas", quantity: 1, unitCost: 3500 },
        { description: "Hora extra", quantity: 2, unitCost: 4000 }
      ],
      discountAmount: 1500,
      invoice: false
    })

    // Adicionales: 3500 + 8000 = 11500
    // Subtotal: 12000 + 2500 + 11500 - 1500 = 24500
    assert.equal(result.additionalItemsTotal, 11500)
    assert.equal(result.subtotal, 24500)
    assert.equal(result.totalAmount, 24500)
  })

  it("debe calcular el saldo remanente con anticipo parcial", () => {
    const result = calculateQuoteTotals({
      basePrice: 30000,
      depositAmount: 10000,
      invoice: false
    })

    assert.equal(result.totalAmount, 30000)
    assert.equal(result.depositAmount, 10000)
    assert.equal(result.balanceAmount, 20000)
    assert.equal(result.isFullyPaid, false)
  })

  it("debe marcar isFullyPaid cuando el anticipo cubre el 100% del total", () => {
    const result = calculateQuoteTotals({
      basePrice: 20000,
      depositAmount: 20000
    })

    assert.equal(result.balanceAmount, 0)
    assert.equal(result.isFullyPaid, true)
  })

  it("debe redondear viáticos estrictamente en múltiplos superiores de $100 (Opción A)", () => {
    const { roundTo100, roundTo500 } = require("./viaticos/googleMaps")
    // Casos reales aprobados por el usuario
    assert.equal(roundTo100(1467), 1500)
    assert.equal(roundTo100(1965), 2000)
    assert.equal(roundTo100(2007), 2100) // Caso Imelda Subiaur: $2,007 redondeado a $2,100
    assert.equal(roundTo100(3180), 3200) // Caso Querétaro: $3,180 redondeado a $3,200
    assert.equal(roundTo100(1654), 1700)
    assert.equal(roundTo100(0), 0)
    assert.equal(roundTo100(100), 100)
    assert.equal(roundTo100(101), 200)
    assert.equal(roundTo100(2000), 2000)

    // Alias retrocompatible roundTo500 debe ejecutar la misma lógica de roundTo100
    assert.equal(roundTo500(2007), 2100)
  })

  it("debe aplicar regla de costo base show local ($8,500) y foráneo (+20% -> $10,200)", () => {
    const { calculateShowBasePrice } = require("./pricing")
    const { isLocalCity } = require("./viaticos")

    // Validación de zona local
    assert.equal(isLocalCity("Metepec"), true)
    assert.equal(isLocalCity("Toluca"), true)
    assert.equal(isLocalCity("San Mateo Atenco"), true)
    assert.equal(isLocalCity("Querétaro"), false)
    assert.equal(isLocalCity("Ciudad de México"), false)
    assert.equal(isLocalCity("Iztapalapa"), false)

    // Essential base 2 horas = $8,500 MXN
    const essentialLocal = 8500
    assert.equal(calculateShowBasePrice(essentialLocal, false), 8500)

    // Foráneo: sube 20% (8,500 * 1.20 = 10,200 MXN)
    assert.equal(calculateShowBasePrice(essentialLocal, true), 10200)

    // Otro paquete (ej. $15,000)
    assert.equal(calculateShowBasePrice(15000, true), 18000)
  })

  it("protege el monto aprobado en eventos confirmados salvo confirmación explícita", () => {
    const current = {
      showBase: 17000,
      viaticos: 1500,
      clientTotal: 18500,
      isOutsideZone: false,
      hours: 2,
    }
    const proposed = {
      showBase: 20400,
      viaticos: 2600,
      clientTotal: 23000,
      isOutsideZone: true,
      hours: 2,
    }

    const askFirst = evaluateConfirmedBookingPricingGuard({
      isConfirmedStatus: true,
      current,
      proposed,
    })
    assert.equal(askFirst.action, "require_confirmation")

    const keepApproved = evaluateConfirmedBookingPricingGuard({
      isConfirmedStatus: true,
      recalculateConfirmedPricing: false,
      current,
      proposed,
    })
    assert.deepEqual(keepApproved, { action: "keep_approved", applyRecalculation: false })

    const approveChange = evaluateConfirmedBookingPricingGuard({
      isConfirmedStatus: true,
      recalculateConfirmedPricing: true,
      current,
      proposed,
    })
    assert.deepEqual(approveChange, { action: "apply_recalculation", applyRecalculation: true })

    // Si aún está cotizado/pendiente (no confirmado), recalcula sin bloquear
    const draftRecalc = evaluateConfirmedBookingPricingGuard({
      isConfirmedStatus: false,
      current,
      proposed,
    })
    assert.deepEqual(draftRecalc, { action: "apply_recalculation", applyRecalculation: true })
  })

  it("calcula el anticipo acreditado real y saldo restante en la ficha pública del cliente", async () => {
    const { computeClientPaymentSummary } = await import("./pricing")
    const { sanitizeBookingForPublicView } = await import("./public-quote-sanitizer")

    // Caso 1: Admin confirmó el anticipo del 50% ($15,000 de $30,000), lo que marca paymentStatus="paid"
    const partialDepositSummary = computeClientPaymentSummary({
      totalAmount: 30000,
      scheduledDeposit: 15000,
      bookingStatus: "agendado",
      eventStatus: "agendado",
      paymentStatus: "paid",
      payments: [{ id: "pay-1", amount: 15000, status: "completed" }],
    })
    assert.equal(partialDepositSummary.creditedDepositAmount, 15000)
    assert.equal(partialDepositSummary.outstandingBalance, 15000)
    assert.equal(partialDepositSummary.hasCreditedDeposit, true)
    assert.equal(partialDepositSummary.isFullySettled, false)

    // Caso 2: Pagos vinculados por eventId y bookingRequestId se fusionan sin duplicarse
    const sanitized = sanitizeBookingForPublicView({
      id: "bk-1",
      shortId: "VND-TEST",
      payments: [{ id: "pay-1", amount: 15000, status: "completed" }],
      event: {
        id: "ev-1",
        status: "agendado",
        payments: [
          { id: "pay-1", amount: 15000, status: "completed" },
          { id: "pay-2", amount: 5000, status: "completed" },
        ],
      },
    })
    const mergedSummary = computeClientPaymentSummary({
      totalAmount: 30000,
      scheduledDeposit: 15000,
      bookingStatus: "agendado",
      eventStatus: sanitized?.event?.status,
      paymentStatus: "paid",
      payments: sanitized?.payments,
    })
    assert.equal(mergedSummary.creditedDepositAmount, 20000)
    assert.equal(mergedSummary.outstandingBalance, 10000)
    assert.equal(mergedSummary.isFullySettled, false)

    // Caso 3: Evento liquidado y marcado completado
    const settledSummary = computeClientPaymentSummary({
      totalAmount: 30000,
      scheduledDeposit: 15000,
      bookingStatus: "completado",
      eventStatus: "completado",
      paymentStatus: "paid",
      payments: [{ id: "pay-1", amount: 30000, status: "completed" }],
    })
    assert.equal(settledSummary.creditedDepositAmount, 30000)
    assert.equal(settledSummary.outstandingBalance, 0)
    assert.equal(settledSummary.isFullySettled, true)

    // Caso 4: Sin pago acreditado aún (cotizado / solo firmado sin depósito)
    const unpaidSummary = computeClientPaymentSummary({
      totalAmount: 30000,
      scheduledDeposit: 15000,
      bookingStatus: "agendado",
      paymentStatus: "pending",
      payments: [],
    })
    assert.equal(unpaidSummary.creditedDepositAmount, 0)
    assert.equal(unpaidSummary.outstandingBalance, 30000)
    assert.equal(unpaidSummary.hasCreditedDeposit, false)
    assert.equal(unpaidSummary.isFullySettled, false)
  })
})
