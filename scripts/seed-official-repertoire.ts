#!/usr/bin/env npx tsx
/**
 * Sincronización estricta (modo lista blanca) del Catálogo Oficial de Vendetta.
 *
 * Uso:
 *   npx tsx scripts/seed-official-repertoire.ts
 *   npx tsx scripts/seed-official-repertoire.ts --db /opt/stacks/vendetta/data/prisma/prod.db
 */
import path from "node:path"
import {
  buildSongMatchKey,
  normalizeSongMatchPart,
  OFFICIAL_REPERTOIRE_CSV,
  parseOfficialRepertoireCsv,
  syncOfficialRepertoireStrict,
  type OfficialRepertoireSeedRow,
} from "../src/lib/official-repertoire-whitelist"

export {
  buildSongMatchKey,
  normalizeSongMatchPart,
  OFFICIAL_REPERTOIRE_CSV,
  parseOfficialRepertoireCsv,
  syncOfficialRepertoireStrict,
  type OfficialRepertoireSeedRow,
}

function resolveDatabaseUrl(argv: string[]): string {
  const dbFlagIndex = argv.findIndex((a) => a === "--db" || a.startsWith("--db="))
  if (dbFlagIndex !== -1) {
    const arg = argv[dbFlagIndex]
    const rawPath = arg.includes("=") ? arg.slice("--db=".length) : argv[dbFlagIndex + 1]
    if (!rawPath) {
      throw new Error("Uso: --db <ruta_sqlite>")
    }
    return rawPath.startsWith("file:") ? rawPath : `file:${path.resolve(rawPath)}`
  }

  const envUrl = process.env.DATABASE_URL?.trim()
  if (envUrl) {
    return envUrl.startsWith("file:") ? envUrl : `file:${path.resolve(envUrl)}`
  }

  return `file:${path.resolve(process.cwd(), "prisma", "prod.db")}`
}

async function main() {
  const dbUrl = resolveDatabaseUrl(process.argv.slice(2))
  const result = await syncOfficialRepertoireStrict(dbUrl)

  console.log(`\n=== SINCRONIZACIÓN ESTRICTA COMPLETADA ===`)
  console.log(`DB: ${result.dbUrl}`)
  if (result.backupPath) {
    console.log(`Respaldo: ${result.backupPath}`)
  }
  console.log(`CSV oficial: ${result.csvTotal} canciones`)
  console.log(`Insertadas: ${result.createdCount} | Actualizadas: ${result.updatedCount}`)
  console.log(`Activas en BD: ${result.activeTotal}`)
  console.log(`\nDesglose por género:`)
  for (const b of result.breakdown) {
    console.log(`  - ${b.genre}: ${b.count}`)
  }
  console.log(`\nVerificación "Take On Me":`, JSON.stringify(result.takeOnMe))
  console.log(`\nEliminadas (${result.deleted.length}):`)
  for (const d of result.deleted) {
    console.log(`  - ${d.title} — ${d.artist}`)
  }
  console.log(`\nDesactivadas por referencia (${result.deactivated.length}):`)
  for (const d of result.deactivated) {
    console.log(`  - ${d.title} — ${d.artist} (${d.reason})`)
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Error fatal en seed-official-repertoire:", err)
    process.exit(1)
  })
}
