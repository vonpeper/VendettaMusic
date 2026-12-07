import { PrismaClient } from "@prisma/client"
import { PrismaLibSql } from "@prisma/adapter-libsql"
import { ensureSqliteSchemaReady, resolveDbUrl } from "./db-bootstrap"

const dbUrl = resolveDbUrl()

const globalForPrisma = globalThis as unknown as { 
  prisma?: PrismaClient
  pragmasConfigured?: boolean 
}

if (!globalForPrisma.pragmasConfigured) {
  globalForPrisma.pragmasConfigured = true
  ensureSqliteSchemaReady().catch((err) => {
    console.error("Error al configurar pragmas de SQLite:", err)
  })
}

// In Prisma 7, PrismaLibSql is a factory that can be passed as the adapter
const adapter = new PrismaLibSql({ 
  url: dbUrl 
})

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  })

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db
