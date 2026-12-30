export const dynamic = "force-dynamic"

import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { getViaticosParamsFromDb } from "@/lib/viaticos/googleMaps"
import { CasetasManagerClient } from "@/components/admin/CasetasManagerClient"

export default async function AdminCasetasPage() {
  const session = await auth()
  if (!session || session.user?.role !== "ADMIN") {
    redirect("/admin")
  }

  const [{ params }, routes] = await Promise.all([
    getViaticosParamsFromDb(db),
    db.tollRoute.findMany({
      orderBy: [{ oneWayKm: "asc" }, { displayName: "asc" }],
    }),
  ])

  const formattedRoutes = routes.map((r) => ({
    id: r.id,
    destinationKey: r.destinationKey,
    displayName: r.displayName,
    state: r.state,
    oneWayKm: r.oneWayKm,
    tollBoothsJson: r.tollBoothsJson,
    roundTripTollPerVehicle: r.roundTripTollPerVehicle,
    source: r.source,
    notes: r.notes,
    active: r.active,
  }))

  return <CasetasManagerClient initialParams={params} initialRoutes={formattedRoutes} />
}
