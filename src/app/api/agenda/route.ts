export const dynamic = 'force-dynamic'
export const revalidate = 0

import { NextRequest, NextResponse } from 'next/server'
import { getAgendaEventsAction } from '@/actions/agenda'
import { isAdminOrAgent } from '@/lib/auth-guards'
import { isValidMusicianAppToken } from '@/lib/musician-app'

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const authHeader = req.headers.get('authorization') || ''
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
    const token =
      url.searchParams.get('token')?.trim() ||
      req.headers.get('x-musician-token')?.trim() ||
      bearerToken

    const hasMusicianToken = await isValidMusicianAppToken(token)
    const hasAdminAccess = hasMusicianToken ? false : await isAdminOrAgent()

    if (!hasMusicianToken && !hasAdminAccess) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const events = await getAgendaEventsAction()
    return NextResponse.json(
      {
        success: true,
        events,
        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    )
  } catch (error: unknown) {
    console.error('Error fetching live agenda events:', error)
    const errorMessage = error instanceof Error ? error.message : 'Error al obtener agenda'
    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: 500 }
    )
  }
}
