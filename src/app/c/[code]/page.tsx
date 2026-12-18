import type { Metadata } from "next"
import { ConfirmationView } from "@/components/musicians/ConfirmationView"
import {
  buildMusicianNotificationMetadata,
  resolveConfirmationIdsFromShortCode,
} from "@/lib/confirm-resolver"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>
}): Promise<Metadata> {
  const { code } = await params
  const resolved = await resolveConfirmationIdsFromShortCode(code)
  if (!resolved) {
    return {
      title: "Notificación | Vendetta Live Music",
      description: "Convocatoria oficial de show Vendetta Live Music.",
    }
  }
  return buildMusicianNotificationMetadata({
    musicianId: resolved.musicianId,
    eventId: resolved.eventId,
    canonicalUrl: `https://vendetta.mx/c/${code}`,
  })
}

export default async function ShortConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>
  searchParams: Promise<{ success?: string; rejected?: string; token?: string }>
}) {
  const { code } = await params
  const { success, rejected, token } = await searchParams
  const resolved = await resolveConfirmationIdsFromShortCode(code)

  if (!resolved) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white mb-2">Enlace no válido</h1>
          <p className="text-gray-400">El evento o el músico no existen en nuestro sistema.</p>
        </div>
      </div>
    )
  }

  return (
    <ConfirmationView
      musicianId={resolved.musicianId}
      eventId={resolved.eventId}
      success={success}
      rejected={rejected}
      token={token}
    />
  )
}
