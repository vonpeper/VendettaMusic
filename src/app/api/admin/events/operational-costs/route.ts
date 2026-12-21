import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/auth-guards"
import { operationalCostsSchema } from "@/lib/operational-costs-validation"
import { updateEventOperationalCostsAction } from "@/actions/ventas"

export async function POST(req: Request) {
  const unauth = await requireAdminApi()
  if (unauth) return unauth

  try {
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Cuerpo JSON inválido" },
        { status: 400 }
      )
    }

    const parsed = operationalCostsSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Datos inválidos de nómina",
        },
        { status: 400 }
      )
    }

    const { bookingId, customMusicianPay, customStaffPay, customMusiciansCount } = parsed.data
    const result = await updateEventOperationalCostsAction(
      bookingId,
      customMusicianPay,
      customStaffPay,
      customMusiciansCount
    )

    if (!result.success) {
      const status = result.error === "Reserva o evento no encontrado" ? 404 : 400
      return NextResponse.json(result, { status })
    }

    return NextResponse.json(result)
  } catch (error: any) {
    console.error("❌ Error en /api/admin/events/operational-costs:", error)
    return NextResponse.json(
      { success: false, error: error?.message || "Error interno al guardar montos" },
      { status: 500 }
    )
  }
}
