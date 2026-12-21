import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/auth-guards"
import { approveAndSendProposalAction, type ApproveProposalInput } from "@/actions/ventas"

export async function POST(req: Request) {
  const unauth = await requireAdminApi()
  if (unauth) return unauth

  try {
    const body = (await req.json().catch(() => null)) as ApproveProposalInput | null
    if (!body || typeof body !== "object" || !body.bookingId) {
      return NextResponse.json(
        { success: false, error: "Datos inválidos de propuesta" },
        { status: 400 }
      )
    }

    const result = await approveAndSendProposalAction(body)
    if (!result.success) {
      const status = result.error?.includes("no encontrada") ? 404 : 400
      return NextResponse.json(result, { status })
    }

    return NextResponse.json(result)
  } catch (error: any) {
    console.error("❌ Error en /api/admin/events/approve-proposal:", error)
    return NextResponse.json(
      { success: false, error: error?.message || "Error interno al procesar la propuesta" },
      { status: 500 }
    )
  }
}
