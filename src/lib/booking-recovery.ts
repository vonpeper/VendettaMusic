import crypto from "node:crypto"
import type { Client } from "@libsql/client"
import { computeEventFinancials } from "./pricing"
import { sanitizeMapsUrlInput } from "./locations-shared"
import {
  createSqliteBackupIfPossible,
  ensureSeedHistoryTable,
  hasWhitelistSeedRun,
} from "./official-repertoire-whitelist"

export const EDSEL_JAN16_RECOVERY_ID = "recover_edsel_jan16_20261224_v1"

export interface EdselRecoveryResult {
  alreadyApplied: boolean
  recoveredBookings: number
  recoveredEvents: number
  recoveredBandEvents: number
  backupPath: string | null
  skippedReason?: string
}

function normalizeMatchText(value: unknown): string {
  if (value === null || value === undefined) return ""
  return String(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
}

function parseSqliteDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === "") return null
  if (typeof raw === "number") {
    const ms = raw < 1e11 ? raw * 1000 : raw
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d
  }
  const str = String(raw).trim()
  if (/^\d+$/.test(str)) {
    const num = Number(str)
    const ms = num < 1e11 ? num * 1000 : num
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d
  }
  const d = new Date(str)
  return Number.isNaN(d.getTime()) ? null : d
}

function getMexicoDateParts(date: Date): { year: number; month: number; day: number; ymd: string } {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
  const [y, m, d] = ymd.split("-").map(Number)
  return { year: y, month: m, day: d, ymd }
}

function matchesEdselText(...values: unknown[]): boolean {
  const joined = values.map(normalizeMatchText).filter(Boolean).join(" ")
  if (!joined) return false
  return joined.includes("edsel") || joined.includes("estrad")
}

function isJan16Window(rawDate: unknown): { matches: boolean; year: number; day: number; ymd: string } {
  const parsed = parseSqliteDate(rawDate)
  if (!parsed) return { matches: false, year: 0, day: 0, ymd: "" }
  const parts = getMexicoDateParts(parsed)
  return {
    matches: parts.month === 1 && parts.day >= 15 && parts.day <= 17,
    year: parts.year,
    day: parts.day,
    ymd: parts.ymd,
  }
}

async function getTableColumns(client: Client, table: string): Promise<Set<string>> {
  try {
    const res = await client.execute(`PRAGMA table_info("${table}");`)
    return new Set(
      res.rows
        .map((r) => String((r as Record<string, unknown>).name ?? ""))
        .filter(Boolean)
    )
  } catch {
    return new Set()
  }
}

function isGenericVenueText(value: string): boolean {
  const n = normalizeMatchText(value)
  return (
    !n ||
    n === "por confirmar" ||
    n === "lugar por confirmar" ||
    n === "no especificada" ||
    n === "direccion no especificada" ||
    n === "lugar aun no definido" ||
    n === "por definir"
  )
}

async function resolveOrInsertLocationId(
  client: Client,
  params: {
    address?: string | null
    city?: string | null
    state?: string | null
    mapsLink?: string | null
    clientName: string
    nowIso: string
  }
): Promise<string | null> {
  const locCols = await getTableColumns(client, "Location")
  if (!locCols.has("id") || !locCols.has("name") || !locCols.has("address")) return null

  const cleanAddress = (params.address || "").trim()
  const cleanCity = (params.city || "").trim()
  const cleanState = (params.state || "").trim() || "México"
  if (isGenericVenueText(cleanAddress) && isGenericVenueText(cleanCity)) return null

  const existingRes = await client.execute(
    `SELECT id, name, address, city FROM "Location";`
  )
  const normAddr = normalizeMatchText(cleanAddress)
  const normCity = normalizeMatchText(cleanCity)

  for (const row of existingRes.rows) {
    const rec = row as Record<string, unknown>
    const rowCity = normalizeMatchText(rec.city)
    if (normCity && rowCity && rowCity !== normCity) continue
    if (
      normAddr &&
      (normalizeMatchText(rec.address) === normAddr || normalizeMatchText(rec.name) === normAddr)
    ) {
      return String(rec.id)
    }
  }

  const locId = crypto.randomUUID()
  const locName = !isGenericVenueText(cleanAddress)
    ? cleanAddress.slice(0, 80)
    : `Evento ${params.clientName} (${cleanCity})`
  const finalAddress = !isGenericVenueText(cleanAddress) ? cleanAddress : cleanCity
  const cleanMaps = params.mapsLink ? sanitizeMapsUrlInput(params.mapsLink) || null : null

  await client.execute({
    sql: `INSERT INTO "Location" ("id", "name", "address", "city", "state", "mapsLink", "active", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?);`,
    args: [
      locId,
      locName,
      finalAddress,
      cleanCity || null,
      cleanState,
      cleanMaps,
      params.nowIso,
      params.nowIso,
    ],
  })
  return locId
}

/**
 * Recuperación única e idempotente (Zero-Contact) del evento de Edsel (16 de enero):
 * Si quedó cerrado automáticamente (`no_cerrado`/`expirado`) o sin `Event` vinculado en Agenda,
 * lo restaura a `agendado` (Confirmado) creando/vinculando su `Event` sin enviar mensajes al cliente.
 */
export async function recoverEdselJan16BookingWithClient(
  client: Client,
  options: { dbUrl?: string } = {}
): Promise<EdselRecoveryResult> {
  const result: EdselRecoveryResult = {
    alreadyApplied: false,
    recoveredBookings: 0,
    recoveredEvents: 0,
    recoveredBandEvents: 0,
    backupPath: null,
  }

  const [brCols, evCols] = await Promise.all([
    getTableColumns(client, "BookingRequest"),
    getTableColumns(client, "Event"),
  ])

  const requiredBr = ["id", "clientName", "requestedDate", "status", "eventId", "baseAmount", "depositAmount"]
  const requiredEv = ["id", "date", "status", "amount", "deposit", "balance", "totalIncome"]
  if (
    requiredBr.some((c) => !brCols.has(c)) ||
    requiredEv.some((c) => !evCols.has(c))
  ) {
    result.skippedReason = "incomplete_schema"
    return result
  }

  await ensureSeedHistoryTable(client)
  if (await hasWhitelistSeedRun(client, EDSEL_JAN16_RECOVERY_ID)) {
    result.alreadyApplied = true
    return result
  }

  const hasUserCols = (await getTableColumns(client, "User")).has("name")
  const hasCpCols = (await getTableColumns(client, "ClientProfile")).has("userId")

  const brSql =
    hasUserCols && hasCpCols
      ? `SELECT br.*, u.name AS _userName
         FROM "BookingRequest" br
         LEFT JOIN "ClientProfile" cp ON cp.id = br."clientId"
         LEFT JOIN "User" u ON u.id = cp."userId";`
      : `SELECT br.*, NULL AS _userName FROM "BookingRequest" br;`

  const evSql =
    hasUserCols && hasCpCols
      ? `SELECT ev.*, u.name AS _userName
         FROM "Event" ev
         LEFT JOIN "ClientProfile" cp ON cp.id = ev."clientId"
         LEFT JOIN "User" u ON u.id = cp."userId";`
      : `SELECT ev.*, NULL AS _userName FROM "Event" ev;`

  const beCols = await getTableColumns(client, "BandEvent")
  const bePromise =
    beCols.has("id") && beCols.has("clientName") && beCols.has("eventDate") && beCols.has("status")
      ? client.execute(`SELECT * FROM "BandEvent";`)
      : Promise.resolve({ rows: [] as Record<string, unknown>[] })

  const [brRes, evRes, beRes] = await Promise.all([
    client.execute(brSql),
    client.execute(evSql),
    bePromise,
  ])

  const allBookings = brRes.rows.map((r) => r as Record<string, unknown>)
  const allEvents = evRes.rows.map((r) => r as Record<string, unknown>)
  const allBandEvents = beRes.rows.map((r) => r as Record<string, unknown>)

  // Excluir clones de revisión -V1/-V2 cuando existe el registro principal
  const matchedBookingsRaw = allBookings.filter((br) => {
    const win = isJan16Window(br.requestedDate)
    if (!win.matches) return false
    if (!matchesEdselText(br.clientName, br.customName, br._userName, br.adminNote)) return false
    const st = normalizeMatchText(br.status)
    if (win.year < 2027 && st === "completado") return false
    return true
  })

  const nonVersionedBookings = matchedBookingsRaw.filter(
    (br) => !/-V\d+$/i.test(String(br.shortId ?? ""))
  )
  const targetBookings =
    nonVersionedBookings.length > 0 ? nonVersionedBookings : matchedBookingsRaw

  // Preferir año >= 2027 si existen coincidencias en más de un año
  const hasFuture2027Booking = targetBookings.some(
    (br) => isJan16Window(br.requestedDate).year >= 2027
  )
  const scopedBookings = hasFuture2027Booking
    ? targetBookings.filter((br) => isJan16Window(br.requestedDate).year >= 2027)
    : targetBookings

  const linkedEventIdsFromBookings = new Set(
    scopedBookings.map((br) => String(br.eventId ?? "")).filter(Boolean)
  )

  const standaloneEvents = allEvents.filter((ev) => {
    if (linkedEventIdsFromBookings.has(String(ev.id ?? ""))) return false
    const win = isJan16Window(ev.date)
    if (!win.matches) return false
    if (!matchesEdselText(ev.customName, ev._userName, ev.musicianNotes)) return false
    const st = normalizeMatchText(ev.status)
    if (win.year < 2027 && st === "completado") return false
    return st !== "agendado"
  })

  const matchedBandEvents = allBandEvents.filter((be) => {
    const win = isJan16Window(be.eventDate)
    if (!win.matches) return false
    if (!matchesEdselText(be.clientName, be.notes)) return false
    const st = normalizeMatchText(be.status)
    if (win.year < 2027 && st === "completado") return false
    return st !== "agendado"
  })

  const hasAnyTarget =
    scopedBookings.length > 0 ||
    standaloneEvents.length > 0 ||
    matchedBandEvents.length > 0

  if (hasAnyTarget && options.dbUrl) {
    try {
      result.backupPath = await createSqliteBackupIfPossible(
        client,
        options.dbUrl,
        "bak_edsel_20261224"
      )
    } catch (backupErr) {
      console.warn("[Booking Recovery] No se pudo generar respaldo previo VACUUM INTO:", backupErr)
    }
  }

  const nowIso = new Date().toISOString()

  for (const br of scopedBookings) {
    const brId = String(br.id)
    const clientName = String(br.clientName || br._userName || "Cliente").trim()
    const win = isJan16Window(br.requestedDate)
    const eventNoonIso = win.ymd
      ? new Date(`${win.ymd}T18:00:00.000Z`).toISOString()
      : String(br.requestedDate)

    let targetEventId: string | null = br.eventId ? String(br.eventId) : null
    if (targetEventId) {
      const existsEv = allEvents.some((ev) => String(ev.id) === targetEventId)
      if (!existsEv) targetEventId = null
    }

    if (!targetEventId) {
      const matchedUnlinkedEv = allEvents.find((ev) => {
        const evWin = isJan16Window(ev.date)
        if (!evWin.matches) return false
        const sameClient = br.clientId && ev.clientId && String(br.clientId) === String(ev.clientId)
        const sameName = matchesEdselText(ev.customName, ev._userName)
        if (!sameClient && !sameName) return false
        // Verificar que otro BookingRequest distinto no sea dueño de este Event
        const ownedByAnother = allBookings.some(
          (other) => String(other.id) !== brId && String(other.eventId ?? "") === String(ev.id)
        )
        return !ownedByAnother
      })
      if (matchedUnlinkedEv) {
        targetEventId = String(matchedUnlinkedEv.id)
      }
    }

    if (targetEventId) {
      await client.execute({
        sql: `UPDATE "Event" SET "status" = 'agendado', "updatedAt" = ? WHERE "id" = ?;`,
        args: [nowIso, targetEventId],
      })
    } else {
      // Construir cifras exactas desde el BookingRequest y lineItems/payments reales
      const lineItemsRes = await client
        .execute({
          sql: `SELECT quantity, unitCost, lineTotal FROM "BookingLineItem" WHERE "bookingRequestId" = ?;`,
          args: [brId],
        })
        .catch(() => ({ rows: [] as Record<string, unknown>[] }))

      const paymentsRes = await client
        .execute({
          sql: `SELECT amount, status FROM "Payment" WHERE "bookingRequestId" = ?;`,
          args: [brId],
        })
        .catch(() => ({ rows: [] as Record<string, unknown>[] }))

      const lineItems = lineItemsRes.rows.map((li) => {
        const rec = li as Record<string, unknown>
        return {
          quantity: Number(rec.quantity ?? 1),
          unitCost: Number(rec.unitCost ?? 0),
          lineTotal: Number(rec.lineTotal ?? 0),
        }
      })

      const paidSum = paymentsRes.rows.reduce((sum, p) => {
        const rec = p as Record<string, unknown>
        const st = normalizeMatchText(rec.status)
        if (st === "completed" || st === "paid") {
          return sum + Math.max(0, Number(rec.amount ?? 0))
        }
        return sum
      }, 0)

      const hasDepositValue = br.depositAmount !== null && br.depositAmount !== undefined
      const fin = computeEventFinancials({
        baseShowPrice: Number(br.baseAmount ?? 0),
        isForaneo: Boolean(br.isOutsideZone),
        viaticosAmount: Number(br.viaticosAmount ?? 0),
        discountAmount: Number(br.discountAmount ?? 0),
        lineItems,
        applyIva: Boolean(br.invoice),
        depositOverride: hasDepositValue ? Number(br.depositAmount) : undefined,
      })

      const isPaidBr = normalizeMatchText(br.paymentStatus) === "paid"
      const effectivePaid = paidSum > 0 ? paidSum : isPaidBr ? fin.depositAmount : 0
      const eventBalance = Math.max(0, fin.clientTotal - effectivePaid)

      let validClientId: string | null = null
      if (br.clientId) {
        const cpCheck = await client.execute({
          sql: `SELECT id FROM "ClientProfile" WHERE id = ? LIMIT 1;`,
          args: [String(br.clientId)],
        })
        if (cpCheck.rows.length > 0) validClientId = String(br.clientId)
      }

      let validPackageId: string | null = null
      if (br.packageId) {
        const pkgCheck = await client.execute({
          sql: `SELECT id FROM "Package" WHERE id = ? LIMIT 1;`,
          args: [String(br.packageId)],
        })
        if (pkgCheck.rows.length > 0) validPackageId = String(br.packageId)
      }

      const validLocationId = await resolveOrInsertLocationId(client, {
        address: br.address ? String(br.address) : null,
        city: br.city ? String(br.city) : br.municipio ? String(br.municipio) : null,
        state: br.state ? String(br.state) : null,
        mapsLink: br.mapsLink ? String(br.mapsLink) : null,
        clientName,
        nowIso,
      })

      const newEventId = crypto.randomUUID()
      const startTime = br.startTime ? String(br.startTime) : "21:00"
      const endTime = br.endTime ? String(br.endTime) : "23:00"
      const customName = br.customName ? String(br.customName).trim() : `Evento ${clientName}`
      const source = br.source ? String(br.source) : "manual"

      await client.execute({
        sql: `INSERT INTO "Event" (
          "id", "clientId", "locationId", "date", "startTime", "packageId",
          "amount", "deposit", "balance", "ivaAmount", "totalIncome", "totalWithTax",
          "paymentMethod", "invoice", "guestCount", "ceremonyType", "venueType",
          "performanceStart", "performanceEnd", "arrivalTime", "setupTime",
          "dressCode", "musicianNotes", "status", "customName", "mapsLink",
          "isPublic", "clientProvidesAudio", "clientProvidesContract", "source",
          "customMusicianPay", "customStaffPay", "customMusiciansCount",
          "createdAt", "updatedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agendado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        args: [
          newEventId,
          validClientId,
          validLocationId,
          eventNoonIso,
          startTime,
          validPackageId,
          fin.clientSubtotal,
          fin.depositAmount,
          eventBalance,
          fin.ivaAmount,
          fin.clientTotal,
          fin.clientTotal,
          br.paymentMethod ? String(br.paymentMethod) : null,
          br.invoice ? 1 : 0,
          Number(br.guestCount ?? 0),
          br.ceremonyType ? String(br.ceremonyType) : br.venueType ? String(br.venueType) : "privado",
          br.venueType ? String(br.venueType) : null,
          startTime,
          endTime,
          br.arrivalTime ? String(br.arrivalTime) : null,
          br.setupTime ? String(br.setupTime) : null,
          br.dressCode ? String(br.dressCode) : null,
          br.musicianNotes ? String(br.musicianNotes) : null,
          customName,
          br.mapsLink ? sanitizeMapsUrlInput(String(br.mapsLink)) || null : null,
          br.isPublic ? 1 : 0,
          br.clientProvidesAudio ? 1 : 0,
          br.clientProvidesContract ? 1 : 0,
          source,
          br.customMusicianPay !== null && br.customMusicianPay !== undefined
            ? Number(br.customMusicianPay)
            : null,
          br.customStaffPay !== null && br.customStaffPay !== undefined
            ? Number(br.customStaffPay)
            : null,
          br.customMusiciansCount !== null && br.customMusiciansCount !== undefined
            ? Number(br.customMusiciansCount)
            : null,
          nowIso,
          nowIso,
        ],
      })

      targetEventId = newEventId
      allEvents.push({ id: newEventId, date: eventNoonIso, status: "agendado", clientId: validClientId })
    }

    const nextFollowUpCount = Math.max(Number(br.followUpCount ?? 0), 2)
    await client.execute({
      sql: `UPDATE "BookingRequest"
            SET "status" = 'agendado',
                "eventId" = ?,
                "closedAt" = NULL,
                "cancellationReason" = NULL,
                "followUpCount" = ?,
                "updatedAt" = ?
            WHERE "id" = ?;`,
      args: [targetEventId, nextFollowUpCount, nowIso, brId],
    })
    result.recoveredBookings++
  }

  for (const ev of standaloneEvents) {
    await client.execute({
      sql: `UPDATE "Event" SET "status" = 'agendado', "updatedAt" = ? WHERE "id" = ?;`,
      args: [nowIso, String(ev.id)],
    })
    result.recoveredEvents++
  }

  for (const be of matchedBandEvents) {
    await client.execute({
      sql: `UPDATE "BandEvent" SET "status" = 'agendado', "updatedAt" = ? WHERE "id" = ?;`,
      args: [nowIso, String(be.id)],
    })
    result.recoveredBandEvents++
  }

  await client.execute({
    sql: `INSERT OR REPLACE INTO "_VendettaSeedHistory" ("id", "appliedAt") VALUES (?, ?);`,
    args: [EDSEL_JAN16_RECOVERY_ID, nowIso],
  })

  return result
}
