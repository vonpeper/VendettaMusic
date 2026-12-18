import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import sharp from "sharp"
import { db } from "@/lib/db"

export const alt = "Notificación | Vendetta Live Music"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"
export const dynamic = "force-dynamic"

async function readLocalPhotoBuffer(rawImageUrl?: string | null): Promise<Buffer | null> {
  const clean = (rawImageUrl || "").trim()
  if (!clean) return null

  const candidatePaths: string[] = []
  if (clean.startsWith("/api/uploads/")) {
    const filename = clean.replace(/^\/api\/uploads\//, "").split("?")[0]
    if (filename && !filename.includes("..")) {
      candidatePaths.push(join(process.cwd(), "public", "images", "uploads", filename))
    }
  } else if (clean.startsWith("/")) {
    const relPath = clean.replace(/^\/+/, "").split("?")[0]
    if (relPath && !relPath.includes("..")) {
      candidatePaths.push(join(process.cwd(), "public", relPath))
    }
  } else if (clean.startsWith("http://") || clean.startsWith("https://")) {
    try {
      const res = await fetch(clean, { signal: AbortSignal.timeout(2500) })
      if (res.ok) {
        const arr = await res.arrayBuffer()
        return Buffer.from(arr)
      }
    } catch {
      return null
    }
  }

  for (const pathCandidate of candidatePaths) {
    try {
      const buf = await readFile(pathCandidate)
      if (buf.length > 0) return buf
    } catch {
      // probar siguiente ruta candidata
    }
  }
  return null
}

async function preparePortraitDataUri(rawImageUrl?: string | null): Promise<string | null> {
  const rawBuffer =
    (await readLocalPhotoBuffer(rawImageUrl)) ||
    (await readFile(join(process.cwd(), "public", "images", "og-vendetta.jpg")).catch(() => null))

  if (!rawBuffer) return null

  try {
    const normalizedJpeg = await sharp(rawBuffer)
      .rotate()
      .resize(936, 1132, { fit: "cover", position: "top" })
      .jpeg({ quality: 88 })
      .toBuffer()
    return `data:image/jpeg;base64,${normalizedJpeg.toString("base64")}`
  } catch {
    return null
  }
}

export default async function Image({
  params,
}: {
  params: Promise<{ musicianId: string; eventId: string }>
}) {
  const { musicianId } = await params

  const [logoBuffer, fontBold, musician] = await Promise.all([
    readFile(join(process.cwd(), "public", "images", "logo-vendetta-horizontal.png")).catch(() => null),
    readFile(join(process.cwd(), "public", "fonts", "Montserrat-Bold.ttf")).catch(() => null),
    db.musicianProfile
      .findUnique({
        where: { id: musicianId },
        include: { user: true },
      })
      .catch(() => null),
  ])

  const [logoSrc, photoSrc] = await Promise.all([
    Promise.resolve(logoBuffer ? `data:image/png;base64,${logoBuffer.toString("base64")}` : null),
    preparePortraitDataUri(musician?.user?.image),
  ])

  const fonts: Array<{
    name: string
    data: Buffer
    style: "normal"
    weight: 700
  }> = []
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
          position: "relative",
          backgroundColor: "#07070a",
          color: "#ffffff",
          fontFamily: fonts.length > 0 ? "Montserrat" : "sans-serif",
          overflow: "hidden",
        }}
      >
        {/* Fondo oscuro Vendetta */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            background: "linear-gradient(135deg, #07070a 0%, #190713 55%, #07070a 100%)",
          }}
        />

        {/* Halo sutil púrpura/carmesí detrás del logo */}
        <div
          style={{
            position: "absolute",
            top: "-60px",
            left: "40px",
            width: "600px",
            height: "600px",
            borderRadius: "9999px",
            background:
              "radial-gradient(circle, rgba(168, 85, 247, 0.24) 0%, rgba(185, 28, 72, 0.12) 45%, rgba(7, 7, 10, 0) 72%)",
            display: "flex",
          }}
        />

        {/* Izquierda: únicamente Logo Oficial Vendetta + NOTIFICACIÓN */}
        <div
          style={{
            position: "relative",
            width: "680px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "48px",
            gap: "12px",
          }}
        >
          {logoSrc ? (
            <img
              src={logoSrc}
              alt="Vendetta Live Music"
              width={420}
              height={235}
              style={{ objectFit: "contain" }}
            />
          ) : (
            <div style={{ fontSize: 42, fontWeight: 700, letterSpacing: "0.08em", color: "#ffffff" }}>
              VENDETTA
            </div>
          )}
          <div
            style={{
              display: "flex",
              fontSize: 44,
              fontWeight: 700,
              letterSpacing: "0.34em",
              color: "#ffffff",
              marginTop: "-8px",
              paddingLeft: "14px",
            }}
          >
            NOTIFICACIÓN
          </div>
        </div>

        {/* Derecha: únicamente Foto del Músico sin texto encima */}
        <div
          style={{
            position: "relative",
            width: "520px",
            height: "630px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "32px 36px 32px 0px",
          }}
        >
          {photoSrc && (
            <img
              src={photoSrc}
              alt="Músico Vendetta"
              width={468}
              height={566}
              style={{
                width: "468px",
                height: "566px",
                objectFit: "cover",
                objectPosition: "50% 14%",
                borderRadius: "28px",
                border: "2px solid rgba(255, 255, 255, 0.14)",
              }}
            />
          )}
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
    }
  )
}
