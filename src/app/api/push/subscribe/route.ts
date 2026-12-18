import { NextRequest, NextResponse } from "next/server"
import { isAdminOrAgent } from "@/lib/auth-guards"
import { isValidMusicianAppToken } from "@/lib/musician-app"
import { removeWebPushSubscription, saveWebPushSubscription } from "@/lib/webpush"

async function hasSubscribeAuthorization(req: NextRequest, token?: string | null): Promise<boolean> {
  if (await isValidMusicianAppToken(token)) return true
  if (await isAdminOrAgent()) return true
  const headerToken = req.headers.get("x-musician-token")?.trim()
  if (await isValidMusicianAppToken(headerToken)) return true
  return false
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { subscription, token } = body

    const authorized = await hasSubscribeAuthorization(req, token)
    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!subscription || !subscription.endpoint || !subscription.keys) {
      return NextResponse.json({ error: "Invalid subscription" }, { status: 400 })
    }

    const userAgent = req.headers.get("user-agent") || undefined
    const res = await saveWebPushSubscription(subscription, userAgent)

    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 500 })
    }

    return NextResponse.json({ success: true, message: "Notificaciones activadas exitosamente" })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido"
    console.error("Error in /api/push/subscribe:", err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { endpoint, token } = body

    const authorized = await hasSubscribeAuthorization(req, token)
    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!endpoint || typeof endpoint !== "string") {
      return NextResponse.json({ error: "Invalid endpoint" }, { status: 400 })
    }

    await removeWebPushSubscription(endpoint)
    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
