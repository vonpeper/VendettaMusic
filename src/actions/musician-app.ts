"use server"

import { revalidatePath } from "next/cache"
import { requireAdminErr } from "@/lib/auth-guards"
import { regenerateMusicianAppToken } from "@/lib/musician-app"

/**
 * Regenerates the private musician link token and revokes the previous URL + push subscriptions.
 */
export async function regenerateMusicianLinkAction() {
  const denied = await requireAdminErr()
  if (denied) return denied

  try {
    const newToken = await regenerateMusicianAppToken({ clearPushSubscriptions: true })
    revalidatePath("/admin/configuracion")
    revalidatePath("/admin/banda")

    return {
      success: true,
      token: newToken,
      path: `/musicos/${newToken}`,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error regenerando el enlace privado"
    return { success: false, error: msg }
  }
}
