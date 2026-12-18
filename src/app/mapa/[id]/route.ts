import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getValidMapsLink } from "@/lib/locations-shared"

export const dynamic = "force-dynamic"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const raw = decodeURIComponent(id || "").trim()
  const upper = raw.toUpperCase()
  const lower = raw.toLowerCase()

  if (!raw) {
    return NextResponse.redirect("https://vendetta.mx", 307)
  }

  const normalizedShortId = upper.startsWith("VND-") ? upper : `VND-${upper.replace(/^-+/, "")}`

  const event = await db.event
    .findFirst({
      where: {
        OR: [
          { id: raw },
          { id: { startsWith: lower } },
          { bookingRequest: { shortId: upper } },
          { bookingRequest: { shortId: normalizedShortId } },
        ],
      },
      include: {
        location: true,
        bookingRequest: true,
      },
    })
    .catch(() => null)

  let mapsUrl = ""
  if (event) {
    const fallbackAddress = [
      event.location?.address || event.bookingRequest?.address,
      event.location?.city || event.bookingRequest?.city,
      event.location?.state || event.bookingRequest?.state,
    ]
      .filter(Boolean)
      .join(", ")

    mapsUrl = getValidMapsLink(
      event.location?.mapsLink || event.mapsLink || event.bookingRequest?.mapsLink,
      fallbackAddress
    )
  } else {
    const booking = await db.bookingRequest
      .findFirst({
        where: {
          OR: [{ shortId: upper }, { shortId: normalizedShortId }, { id: raw }],
        },
        select: {
          mapsLink: true,
          address: true,
          city: true,
          state: true,
        },
      })
      .catch(() => null)

    if (booking) {
      mapsUrl = getValidMapsLink(
        booking.mapsLink,
        [booking.address, booking.city, booking.state].filter(Boolean).join(", ")
      )
    }
  }

  if (!mapsUrl || !mapsUrl.startsWith("http")) {
    return NextResponse.redirect("https://vendetta.mx", 307)
  }

  return NextResponse.redirect(mapsUrl, 307)
}
