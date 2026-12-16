import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { db } from "@/lib/db"
import {
  formatEventWeekdayDateMX,
  resolveMusicianGigTemplateData,
} from "@/lib/notifications/musician-gig-payload"

export const alt = "Convocatoria Oficial | Vendetta Live Music"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"
export const dynamic = "force-dynamic"

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1).trim()}…`
}

export default async function Image({
  params,
}: {
  params: Promise<{ musicianId: string; eventId: string }>
}) {
  const { musicianId, eventId } = await params

  const [logoBuffer, fontBold, fontRegular, musician, event] = await Promise.all([
    readFile(join(process.cwd(), "public", "images", "logo-vendetta-horizontal.png")).catch(() => null),
    readFile(join(process.cwd(), "public", "fonts", "Montserrat-Bold.ttf")).catch(() => null),
    readFile(join(process.cwd(), "public", "fonts", "Montserrat-Regular.ttf")).catch(() => null),
    db.musicianProfile
      .findUnique({
        where: { id: musicianId },
        include: { user: true },
      })
      .catch(() => null),
    db.event
      .findUnique({
        where: { id: eventId },
        include: {
          location: true,
          client: { include: { user: true } },
          bookingRequest: {
            include: { sourceInquiry: { select: { message: true } } },
          },
        },
      })
      .catch(() => null),
  ])

  const logoSrc = logoBuffer ? `data:image/png;base64,${logoBuffer.toString("base64")}` : null
  const musicianName = musician?.user?.name || "Músico Vendetta"
  const formattedDate = formatEventWeekdayDateMX(event?.date)

  const gigSummary = resolveMusicianGigTemplateData({
    musicianName,
    formattedDate,
    event,
    booking: event?.bookingRequest || null,
  })

  const rawTitle =
    gigSummary.ceremony && gigSummary.clientName && gigSummary.clientName !== "Sin Nombre"
      ? `${gigSummary.ceremony.replace(/^[\p{Emoji}\u200d\ufe0f\s]+/u, "")} — ${gigSummary.clientName}`
      : gigSummary.eventName

  const headline = truncateText(rawTitle || "Show Vendetta Live Music", 56)
  const locationText = truncateText(gigSummary.location || "Por confirmar", 42)
  const scheduleText = `${gigSummary.arrivalTime} hrs Montaje • ${gigSummary.performanceStart} - ${gigSummary.performanceEnd} hrs Show`

  const fonts: Array<{
    name: string
    data: Buffer
    style: "normal"
    weight: 400 | 700
  }> = []
  if (fontRegular) {
    fonts.push({ name: "Montserrat", data: fontRegular, style: "normal", weight: 400 })
  }
  if (fontBold) {
    fonts.push({ name: "Montserrat", data: fontBold, style: "normal", weight: 700 })
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "52px 60px",
          background: "linear-gradient(135deg, #09090b 0%, #1d0710 52%, #0b0b0f 100%)",
          color: "#ffffff",
          fontFamily: fonts.length > 0 ? "Montserrat" : "sans-serif",
          position: "relative",
        }}
      >
        {/* Top Bar: Official Logo & Convocatoria Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          {logoSrc ? (
            <img
              src={logoSrc}
              alt="Vendetta Live Music"
              width={200}
              height={112}
              style={{ objectFit: "contain" }}
            />
          ) : (
            <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "0.08em", color: "#ffffff" }}>
              VENDETTA LIVE MUSIC
            </div>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "rgba(185, 28, 72, 0.22)",
              border: "2px solid #e11d48",
              borderRadius: "999px",
              padding: "12px 28px",
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.14em",
              color: "#fda4af",
            }}
          >
            CONVOCATORIA OFICIAL
          </div>
        </div>

        {/* Center Hero: Musician & Show Title */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            marginTop: "8px",
            marginBottom: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 22,
              fontWeight: 700,
              color: "#fda4af",
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            PASE DE LISTA PARA: {truncateText(musicianName, 34)}
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 50,
              fontWeight: 700,
              lineHeight: 1.15,
              color: "#ffffff",
            }}
          >
            {headline}
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 22,
              fontWeight: 400,
              color: "#d4d4d8",
            }}
          >
            {scheduleText}
          </div>
        </div>

        {/* Bottom Metadata Row */}
        <div
          style={{
            display: "flex",
            alignItems: "stretch",
            justifyContent: "space-between",
            gap: "20px",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              borderRadius: "20px",
              padding: "20px 24px",
              gap: "6px",
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, color: "#a1a1aa", letterSpacing: "0.1em" }}>
              FECHA DEL SHOW
            </div>
            <div style={{ fontSize: 26, fontWeight: 700, color: "#ffffff" }}>
              {formattedDate}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1.25,
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              borderRadius: "20px",
              padding: "20px 24px",
              gap: "6px",
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, color: "#a1a1aa", letterSpacing: "0.1em" }}>
              LUGAR
            </div>
            <div style={{ fontSize: 26, fontWeight: 700, color: "#ffffff" }}>
              {locationText}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              backgroundColor: "#e11d48",
              borderRadius: "20px",
              padding: "20px 30px",
              gap: "4px",
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 700, color: "#ffffff", textAlign: "center" }}>
              Confirma tu
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#ffffff", textAlign: "center" }}>
              asistencia
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
    }
  )
}
