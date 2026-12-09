import { NextResponse } from "next/server"
import { db } from "@/lib/db"

export const dynamic = "force-dynamic"

export async function GET() {
  const startedAt = Date.now()
  try {
    await db.$queryRaw`SELECT 1`
    const config = await db.globalConfig.findUnique({
      where: { id: "vendetta_config" },
      select: {
        id: true,
        evolutionInstance: true,
        evolutionUrl: true,
        evolutionApiKey: true,
      },
    })

    const hasEvolutionUrl = Boolean(config?.evolutionUrl || process.env.EVOLUTION_BASE_URL)
    const hasEvolutionKey = Boolean(config?.evolutionApiKey || process.env.EVOLUTION_API_KEY)
    const hasEvolutionInstance = Boolean(config?.evolutionInstance || process.env.EVOLUTION_INSTANCE_NAME)

    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        configReady: Boolean(config),
        evolutionConfigured: hasEvolutionInstance && hasEvolutionUrl && hasEvolutionKey,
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
