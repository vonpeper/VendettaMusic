import { NextRequest, NextResponse } from "next/server"
import { isAdminOrAgent } from "@/lib/auth-guards"
import { getMusicianAppPath, isValidMusicianAppToken } from "@/lib/musician-app"
import { saveWebPushSubscription, sendWebPush } from "@/lib/webpush"
import {
  runTestPushBroadcast,
  runTodayShowReminder,
  runWeekShowsReminder,
} from "@/lib/push-reminders"

export const dynamic = "force-dynamic"

function hasValidCronSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return false

  const url = new URL(req.url)
  const queryToken = url.searchParams.get("token")?.trim()
  const authHeader = req.headers.get("authorization") || ""
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null
  const provided = queryToken || bearerToken
  return Boolean(provided && provided === secret)
}

export async function GET(req: NextRequest) {
  try {
    if (!hasValidCronSecret(req) && !(await isAdminOrAgent())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const isTest = searchParams.get("test") === "true"
    const isWeek = searchParams.get("type") === "week" || searchParams.get("week") === "true"

    if (isTest) {
      return NextResponse.json(await runTestPushBroadcast())
    }

    if (isWeek) {
      return NextResponse.json(await runWeekShowsReminder())
    }

    return NextResponse.json(await runTodayShowReminder())
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const isTest = body.test === true
    const isWeek = body.type === "week" || body.week === true
    const subscription = body.subscription
    const musicianToken = typeof body.token === "string" ? body.token : null

    // Self-test from an authorized musician device sends ONLY to that device
    if (
      isTest &&
      subscription?.endpoint &&
      subscription?.keys?.p256dh &&
      subscription?.keys?.auth &&
      ((await isValidMusicianAppToken(musicianToken)) || (await isAdminOrAgent()))
    ) {
      const userAgent = req.headers.get("user-agent") || undefined
      await saveWebPushSubscription(subscription, userAgent).catch(() => null)
      const agendaUrl = await getMusicianAppPath()
      const singleRes = await sendWebPush(subscription, {
        title: "⚡ VENDETTA MUSIC | Notificación de Prueba",
        body: "🎸 Tus recordatorios de shows están activos y funcionando en este dispositivo.",
        url: agendaUrl,
      })

      if (!singleRes.success) {
        return NextResponse.json({ success: false, error: singleRes.error }, { status: 500 })
      }
      return NextResponse.json({
        success: true,
        message: "Notificación de prueba enviada a tu dispositivo.",
      })
    }

    if (!hasValidCronSecret(req) && !(await isAdminOrAgent())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (isTest) {
      return NextResponse.json(await runTestPushBroadcast())
    }

    if (isWeek) {
      return NextResponse.json(await runWeekShowsReminder())
    }

    return NextResponse.json(await runTodayShowReminder())
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
