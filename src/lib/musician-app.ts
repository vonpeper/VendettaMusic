import crypto from "crypto"
import type { Prisma, PrismaClient } from "@prisma/client"
import { db } from "./db"

type DbLike = PrismaClient | Prisma.TransactionClient

const DEFAULT_ROW_ID = "default"
const TOKEN_BYTES = 18 // 24 base64url characters (144 bits of entropy)

/**
 * Generates a cryptographically strong, URL-safe token for the private musician PWA.
 */
export function generateMusicianAppToken(): string {
  return crypto.randomBytes(TOKEN_BYTES).toString("base64url")
}

/**
 * Ensures the MusicianAppConfig table exists idempotently in SQLite.
 */
export async function ensureMusicianAppTable(dbClient: DbLike = db): Promise<void> {
  await dbClient.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS MusicianAppConfig (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)
}

/**
 * Returns the active private musician app token, provisioning one on first access.
 */
export async function getMusicianAppToken(dbClient: DbLike = db): Promise<string> {
  await ensureMusicianAppTable(dbClient)

  const rows = await dbClient.$queryRawUnsafe<Array<{ token: string }>>(
    `SELECT token FROM MusicianAppConfig WHERE id = ? LIMIT 1`,
    DEFAULT_ROW_ID
  )

  const existing = rows?.[0]?.token?.trim()
  if (existing && existing.length >= 16) {
    return existing
  }

  const seedToken =
    process.env.MUSICIAN_AGENDA_TOKEN?.trim() || generateMusicianAppToken()

  await dbClient.$executeRawUnsafe(
    `INSERT INTO MusicianAppConfig (id, token, updatedAt)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(id) DO UPDATE SET
       token = excluded.token,
       updatedAt = CURRENT_TIMESTAMP`,
    DEFAULT_ROW_ID,
    seedToken
  )

  return seedToken
}

/**
 * Returns the relative private route path for the musician agenda PWA.
 */
export async function getMusicianAppPath(dbClient: DbLike = db): Promise<string> {
  const token = await getMusicianAppToken(dbClient)
  return `/musicos/${token}`
}

/**
 * Constant-time token validation against the active private musician token.
 */
export async function isValidMusicianAppToken(
  candidate?: string | null,
  dbClient: DbLike = db
): Promise<boolean> {
  if (!candidate || typeof candidate !== "string") return false
  const cleanCandidate = candidate.trim()
  if (!cleanCandidate || cleanCandidate.length > 128) return false

  const activeToken = await getMusicianAppToken(dbClient)
  const bufA = Buffer.from(cleanCandidate, "utf8")
  const bufB = Buffer.from(activeToken, "utf8")

  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Rotates the private musician link token to revoke previously shared links.
 * Optionally clears WebPush subscriptions so revoked devices also stop receiving notifications.
 */
export async function regenerateMusicianAppToken(
  options: { clearPushSubscriptions?: boolean } = {},
  dbClient: DbLike = db
): Promise<string> {
  const { clearPushSubscriptions = true } = options
  await ensureMusicianAppTable(dbClient)

  const nextToken = generateMusicianAppToken()

  await dbClient.$executeRawUnsafe(
    `INSERT INTO MusicianAppConfig (id, token, updatedAt)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(id) DO UPDATE SET
       token = excluded.token,
       updatedAt = CURRENT_TIMESTAMP`,
    DEFAULT_ROW_ID,
    nextToken
  )

  if (clearPushSubscriptions) {
    await dbClient
      .$executeRawUnsafe(`DELETE FROM WebPushSubscription`)
      .catch(() => null)
  }

  return nextToken
}
