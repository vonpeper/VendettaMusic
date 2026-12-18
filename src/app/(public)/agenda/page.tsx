import { redirect } from "next/navigation"
import { isAdminOrAgent } from "@/lib/auth-guards"
import { getMusicianAppPath } from "@/lib/musician-app"

export const dynamic = "force-dynamic"

export default async function LegacyAgendaPage() {
  if (await isAdminOrAgent()) {
    const privatePath = await getMusicianAppPath()
    redirect(privatePath)
  }

  redirect("/#fechas")
}
