import type { Metadata } from "next"
import { ConfirmationView } from "@/components/musicians/ConfirmationView"
import { buildMusicianNotificationMetadata } from "@/lib/confirm-resolver"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ musicianId: string; eventId: string }>
}): Promise<Metadata> {
  const { musicianId, eventId } = await params
  return buildMusicianNotificationMetadata({
    musicianId,
    eventId,
    canonicalUrl: `https://vendetta.mx/confirmar/${musicianId}/${eventId}`,
  })
}

export default async function ConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ musicianId: string; eventId: string }>
  searchParams: Promise<{ success?: string; rejected?: string; token?: string }>
}) {
  const { musicianId, eventId } = await params
  const { success, rejected, token } = await searchParams

  return (
    <ConfirmationView
      musicianId={musicianId}
      eventId={eventId}
      success={success}
      rejected={rejected}
      token={token}
    />
  )
}
