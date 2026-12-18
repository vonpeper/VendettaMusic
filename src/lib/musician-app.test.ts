import { describe, it, before, after } from "node:test"
import assert from "node:assert/strict"
import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import {
  generateMusicianAppToken,
  getMusicianAppPath,
  getMusicianAppToken,
  isValidMusicianAppToken,
  regenerateMusicianAppToken,
} from "./musician-app"

const TEST_DB_PATH = path.join(process.cwd(), "prisma", "test-musician-app.db")
const TEST_DB_URL = `file:${TEST_DB_PATH}`

let prisma: PrismaClient

describe("App Privada de Músicos: Tokens, Aislamiento y Rotación", () => {
  before(async () => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
    execSync(`npx prisma migrate deploy`, {
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      stdio: "pipe",
    })

    const adapter = new PrismaLibSql({ url: TEST_DB_URL })
    prisma = new PrismaClient({ adapter })
    await prisma.$connect()
  })

  after(async () => {
    if (prisma) await prisma.$disconnect()
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH)
    }
  })

  it("1. generateMusicianAppToken genera tokens URL-safe aleatorios de al menos 24 caracteres", () => {
    const t1 = generateMusicianAppToken()
    const t2 = generateMusicianAppToken()
    assert.ok(t1.length >= 24)
    assert.match(t1, /^[A-Za-z0-9_-]+$/)
    assert.notEqual(t1, t2)
  })

  it("2. getMusicianAppToken aprovisiona e idempotentemente retorna el mismo token", async () => {
    const prevEnv = process.env.MUSICIAN_AGENDA_TOKEN
    delete process.env.MUSICIAN_AGENDA_TOKEN

    try {
      const token1 = await getMusicianAppToken(prisma)
      const token2 = await getMusicianAppToken(prisma)
      const appPath = await getMusicianAppPath(prisma)

      assert.ok(token1.length >= 16)
      assert.equal(token1, token2)
      assert.equal(appPath, `/musicos/${token1}`)
    } finally {
      if (prevEnv !== undefined) {
        process.env.MUSICIAN_AGENDA_TOKEN = prevEnv
      }
    }
  })

  it("3. isValidMusicianAppToken valida estrictamente y rechaza tokens inválidos o vacíos", async () => {
    const activeToken = await getMusicianAppToken(prisma)

    assert.equal(await isValidMusicianAppToken(activeToken, prisma), true)
    assert.equal(await isValidMusicianAppToken(` ${activeToken} `, prisma), true)
    assert.equal(await isValidMusicianAppToken("", prisma), false)
    assert.equal(await isValidMusicianAppToken(null, prisma), false)
    assert.equal(await isValidMusicianAppToken(undefined, prisma), false)
    assert.equal(await isValidMusicianAppToken("invalid-token", prisma), false)
    assert.equal(await isValidMusicianAppToken(activeToken.slice(0, -1) + (activeToken.endsWith("A") ? "B" : "A"), prisma), false)
  })

  it("4. regenerateMusicianAppToken revoca el token anterior y limpia suscripciones Push previas", async () => {
    const oldToken = await getMusicianAppToken(prisma)

    // Simular tabla y registro existente en WebPushSubscription
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS WebPushSubscription (
        id TEXT PRIMARY KEY,
        endpoint TEXT UNIQUE NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        userAgent TEXT,
        role TEXT DEFAULT 'musician',
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `)
    await prisma.$executeRawUnsafe(
      `INSERT INTO WebPushSubscription (id, endpoint, p256dh, auth, userAgent)
       VALUES (?, ?, ?, ?, ?)`,
      "sub-1",
      "https://fcm.googleapis.com/fcm/send/example-endpoint",
      "key-p256dh",
      "key-auth",
      "Android Chrome"
    )

    const newToken = await regenerateMusicianAppToken(
      { clearPushSubscriptions: true },
      prisma
    )

    assert.notEqual(newToken, oldToken)
    assert.equal(await isValidMusicianAppToken(oldToken, prisma), false)
    assert.equal(await isValidMusicianAppToken(newToken, prisma), true)

    const remaining = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
      `SELECT COUNT(*) as total FROM WebPushSubscription`
    )
    assert.equal(Number(remaining[0]?.total ?? -1), 0)
  })
})
