import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"

describe("Auditoría E2E de Integridad de Registros y Operaciones", () => {
  it("elimina fallbacks forzados de CDMX al sincronizar o reparar eventos", () => {
    const eventsSrc = readFileSync(join(process.cwd(), "src/actions/events.ts"), "utf8")
    const adminSrc = readFileSync(join(process.cwd(), "src/actions/admin.ts"), "utf8")
    const manualPageSrc = readFileSync(join(process.cwd(), "src/app/admin/ventas/manual/page.tsx"), "utf8")

    assert.equal(eventsSrc.includes('|| "CDMX"'), false, "events.ts no debe forzar || \"CDMX\"")
    assert.equal(adminSrc.includes('|| "CDMX"'), false, "admin.ts no debe forzar || \"CDMX\"")
    assert.equal(manualPageSrc.includes('"Toluca / CDMX"'), false, "manual/page.tsx no debe sugerir \"Toluca / CDMX\"")
  })

  it("exige autenticación estricta en DELETE /api/booking sin bypass hardcodeado", () => {
    const bookingRouteSrc = readFileSync(join(process.cwd(), "src/app/api/booking/route.ts"), "utf8")
    assert.equal(bookingRouteSrc.includes("bypassIds"), false)
    assert.equal(bookingRouteSrc.includes("requiresAuth"), false)
  })

  it("el cron del día usa límites CDMX (getMexicoDayBounds) e incluye estatus confirmado", () => {
    const cronSrc = readFileSync(join(process.cwd(), "src/app/api/cron/daily/route.ts"), "utf8")
    assert.equal(cronSrc.includes("T00:00:00.000Z"), false, "cron/daily no debe filtrar el día en UTC puro")
    assert.ok(cronSrc.includes("getMexicoDayBounds(0, now)"))
    assert.ok(cronSrc.includes('"confirmado"'))
  })

  it("sendTodayReminderToMusicianAction incluye confirmLink y contract PDF distingue cotizaciones no confirmadas", () => {
    const notifActionsSrc = readFileSync(join(process.cwd(), "src/actions/notifications.ts"), "utf8")
    assert.ok(notifActionsSrc.includes("buildShortConfirmLink("))

    const contractRouteSrc = readFileSync(join(process.cwd(), "src/app/api/admin/contract/[id]/route.ts"), "utf8")
    assert.ok(contractRouteSrc.includes('"propuesta_enviada"'))
    assert.ok(contractRouteSrc.includes('"pendiente_aprobacion"'))
  })
})
