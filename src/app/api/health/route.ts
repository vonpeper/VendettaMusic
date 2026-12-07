import { NextResponse } from "next/server"
import { db } from "@/lib/db"

export const dynamic = "force-dynamic"

export async function GET() {
  const startedAt = Date.now()
  try {
    await db.$queryRaw`SELECT 1`
    const config = await db.globalConfig.findUnique({
      where: { id: "global" },
      select: { id: true, evolutionInstance: true },
    })

    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        configReady: Boolean(config),
        evolutionConfigured: Boolean(config?.evolutionInstance || process.env.EVOLUTION_INSTANCE_NAME),
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    )
  } catch (error) {
    console.error("[health] Health check failed:", error)
    return NextResponse.json(
      {
        status: "error",
        database: "unreachable",
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    )
  }
}
