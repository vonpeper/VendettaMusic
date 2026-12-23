import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { toShortGoogleMapsUrl } from "@/lib/locations-shared"

export const dynamic = "force-dynamic"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const raw = decodeURIComponent(id || "").trim()
  const cleanPrefix = raw.replace(/[^a-zA-Z0-9-]/g, "")
  const lower = cleanPrefix.toLowerCase()
  const upper = cleanPrefix.toUpperCase()

  // Privacidad: nunca resolver ni exponer reservas mediante folio de cliente (VND-*)
  if (!cleanPrefix || upper.startsWith("VND-") || lower.length < 6) {
    return NextResponse.redirect("https://vendetta.mx", 307)
  }

  const event = await db.event
    .findFirst({
      where: {
        OR: [
          { id: cleanPrefix },
          { id: { startsWith: lower } },
          { id: { startsWith: upper } },
        ],
      },
      include: {
        location: true,
        bookingRequest: true,
      },
    })
    .catch(() => null)

  if (!event) {
    return NextResponse.redirect("https://vendetta.mx", 307)
  }

  const fallbackAddress = [
    event.location?.address || event.bookingRequest?.address,
    event.location?.city || event.bookingRequest?.city,
    event.location?.state || event.bookingRequest?.state,
  ]
    .filter(Boolean)
    .join(", ")

  const mapsUrl = toShortGoogleMapsUrl(
    event.location?.mapsLink || event.mapsLink || event.bookingRequest?.mapsLink,
    fallbackAddress
  )

  if (!mapsUrl || !mapsUrl.startsWith("http")) {
    return NextResponse.redirect("https://vendetta.mx", 307)
  }

  return NextResponse.redirect(mapsUrl, 307)
}
