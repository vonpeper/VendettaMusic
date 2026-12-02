import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  getMexicoCalendarParts,
  isConfirmedOrScheduledEventStatus,
  isActiveFinancialEventStatus,
  resolveEventFinancialSummary,
} from "./financial-helpers"

describe("Consistencia Financiera Unificada (Eventualidades, Finanzas y Dashboard)", () => {
  it("resolveEventFinancialSummary calcula Base, Viáticos, IVA, Total, Anticipo y Saldo sin doble resta", () => {
    const summary = resolveEventFinancialSummary({
      amount: 10500,
      deposit: 6090,
      balance: 6090,
      ivaAmount: 1680,
      totalWithTax: 12180,
      totalIncome: 0, // simula evento donde totalIncome quedó en 0
      invoice: true,
      status: "agendado",
      bookingRequest: {
        baseAmount: 10000,
        viaticosAmount: 1500,
        discountAmount: 1000,
        depositAmount: 6090,
        paymentStatus: "paid",
        invoice: true,
        lineItems: [],
      },
    })

    assert.equal(summary.viaticos, 1500)
    assert.equal(summary.subtotal, 10500)
    assert.equal(summary.baseIncome, 9000) // 10000 - 1000 descuento
    assert.equal(summary.ivaAmount, 1680)
    assert.equal(summary.totalIncome, 12180)
    assert.equal(summary.baseIncome + summary.viaticos + summary.ivaAmount, summary.totalIncome)
    assert.equal(summary.deposit, 6090)
    assert.equal(summary.balance, 6090)
  })

  it("resolveEventFinancialSummary recupera el anticipo desde Payment o BookingRequest pagado si Event.deposit quedó en 0", () => {
    const fromPayment = resolveEventFinancialSummary({
      amount: 8500,
      deposit: 0,
      status: "scheduled",
      payments: [{ id: "p1", amount: 4250, status: "completed" }],
      bookingRequest: {
        baseAmount: 8500,
        viaticosAmount: 0,
        discountAmount: 0,
        depositAmount: 4250,
        paymentStatus: "pending",
        invoice: false,
      },
    })
    assert.equal(fromPayment.deposit, 4250)
    assert.equal(fromPayment.balance, 4250)

    const fromPaidBooking = resolveEventFinancialSummary({
      amount: 8500,
      deposit: 0,
      status: "agendado",
      payments: [],
      bookingRequest: {
        baseAmount: 8500,
        viaticosAmount: 0,
        discountAmount: 0,
        depositAmount: 5000,
        paymentStatus: "paid",
        invoice: false,
      },
    })
    assert.equal(fromPaidBooking.deposit, 5000)
    assert.equal(fromPaidBooking.balance, 3500)
  })

  it("resolveEventFinancialSummary evita duplicar pagos si aparecen tanto en Event.payments como en BookingRequest.payments", () => {
    const summary = resolveEventFinancialSummary({
      amount: 10000,
      deposit: 0,
      status: "agendado",
      payments: [{ id: "pay-1", amount: 5000, status: "completed" }],
      bookingRequest: {
        baseAmount: 10000,
        depositAmount: 5000,
        paymentStatus: "paid",
        payments: [{ id: "pay-1", amount: 5000, status: "completed" }],
      },
    })
    assert.equal(summary.deposit, 5000)
    assert.equal(summary.balance, 5000)
  })

  it("getMexicoCalendarParts no desfasa fechas de diciembre guardadas en medianoche UTC", () => {
    const dec1Utc = getMexicoCalendarParts("2026-12-01T00:00:00.000Z")
    assert.equal(dec1Utc.year, 2026)
    assert.equal(dec1Utc.monthIndex, 11)
    assert.equal(dec1Utc.monthName, "Diciembre")
    assert.equal(dec1Utc.day, 1)
  })

  it("isConfirmedOrScheduledEventStatus e isActiveFinancialEventStatus incluyen scheduled y agendado", () => {
    assert.equal(isConfirmedOrScheduledEventStatus("agendado"), true)
    assert.equal(isConfirmedOrScheduledEventStatus("scheduled"), true)
    assert.equal(isConfirmedOrScheduledEventStatus("confirmed"), true)
    assert.equal(isConfirmedOrScheduledEventStatus("completado"), false)
    assert.equal(isActiveFinancialEventStatus("scheduled"), true)
    assert.equal(isActiveFinancialEventStatus("completado"), true)
    assert.equal(isActiveFinancialEventStatus("cancelado"), false)
    assert.equal(isActiveFinancialEventStatus("propuesta_enviada"), false)
  })
})
