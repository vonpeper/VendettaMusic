import { NextResponse } from "next/server"
import { isValidMusicianAppToken } from "@/lib/musician-app"

export const dynamic = "force-dynamic"

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params
  const valid = await isValidMusicianAppToken(token)

  if (!valid) {
    return NextResponse.json(
      { error: "Enlace privado inválido" },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "X-Robots-Tag": "noindex, nofollow, noarchive",
        },
      }
    )
  }

  const startUrl = `/musicos/${token}`
  const manifestData = {
    id: startUrl,
    name: "Vendetta Agenda",
    short_name: "Vendetta",
    description:
      "Agenda privada de shows, horarios y notificaciones en vivo para músicos de Vendetta.",
    start_url: startUrl,
    scope: startUrl,
    display: "standalone",
    orientation: "portrait",
    background_color: "#07080D",
    theme_color: "#07080D",
    icons: [
      {
        src: "/icon.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/images/branding/logo-vendetta.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "Agenda de Shows",
        short_name: "Agenda",
        description: "Consultar fechas y horarios en vivo",
        url: startUrl,
        icons: [{ src: "/icon.png", sizes: "192x192" }],
      },
    ],
  }

  return new NextResponse(JSON.stringify(manifestData), {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  })
}
