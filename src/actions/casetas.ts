"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { requireAdminErr } from "@/lib/auth-guards"
import { clearViaticosCache } from "@/lib/viaticos/googleMaps"
import {
  computeRoundTripTollPerVehicle,
  DEFAULT_VIATICOS_CONFIG,
  normalizeDestinationKey,
  type TollBoothItem,
} from "@/lib/viaticosConfig"

export interface SaveViaticosParamsInput {
  kmPerLiter: number
  fuelPricePerLiter: number
  fallbackTollPerKm: number
  vehicleCount: number
  localRadiusKm: number
}

export async function saveGlobalViaticosParamsAction(input: SaveViaticosParamsInput) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  try {
    const kmPerLiter = Number(input.kmPerLiter)
    const fuelPricePerLiter = Number(input.fuelPricePerLiter)
    const fallbackTollPerKm = Number(input.fallbackTollPerKm)
    const vehicleCount = Math.round(Number(input.vehicleCount))
    const localRadiusKm = Number(input.localRadiusKm)

    if (!kmPerLiter || kmPerLiter <= 0 || kmPerLiter > 50) {
      return { success: false, error: "Rendimiento (km/L) debe ser mayor a 0." }
    }
    if (!fuelPricePerLiter || fuelPricePerLiter <= 0 || fuelPricePerLiter > 200) {
      return { success: false, error: "Precio por litro debe ser mayor a $0." }
    }
    if (isNaN(fallbackTollPerKm) || fallbackTollPerKm < 0 || fallbackTollPerKm > 50) {
      return { success: false, error: "Costo por km de respaldo inválido." }
    }
    if (!vehicleCount || vehicleCount < 1 || vehicleCount > 10) {
      return { success: false, error: "Número de SUVs debe ser entre 1 y 10." }
    }
    if (!localRadiusKm || localRadiusKm < 1 || localRadiusKm > 200) {
      return { success: false, error: "Radio local debe ser mayor a 0 km." }
    }

    await db.globalConfig.upsert({
      where: { id: "vendetta_config" },
      update: {
        viaticosKmPerLiter: kmPerLiter,
        viaticosFuelPricePerLiter: fuelPricePerLiter,
        viaticosFallbackTollPerKm: fallbackTollPerKm,
        viaticosVehicleCount: vehicleCount,
        viaticosLocalRadius: localRadiusKm,
      },
      create: {
        id: "vendetta_config",
        viaticosKmPerLiter: kmPerLiter,
        viaticosFuelPricePerLiter: fuelPricePerLiter,
        viaticosFallbackTollPerKm: fallbackTollPerKm,
        viaticosVehicleCount: vehicleCount,
        viaticosLocalRadius: localRadiusKm,
      },
    })

    clearViaticosCache()
    revalidatePath("/admin/configuracion")
    revalidatePath("/admin/configuracion/casetas")
    revalidatePath("/admin/ventas")

    return { success: true, message: "Parámetros globales guardados" }
  } catch (err: any) {
    console.error("Error guardando parámetros de viáticos:", err)
    return { success: false, error: err?.message || "No se pudo guardar parámetros." }
  }
}

export interface UpsertTollRouteInput {
  id?: string
  destinationKey?: string
  displayName: string
  state: string
  oneWayKm: number
  tollBooths: TollBoothItem[]
  source?: string
  notes?: string | null
  active?: boolean
}

export async function upsertTollRouteAction(input: UpsertTollRouteInput) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  try {
    const displayName = (input.displayName || "").trim()
    const state = (input.state || "México").trim()
    const oneWayKm = Number(input.oneWayKm)
    if (!displayName) {
      return { success: false, error: "El nombre del destino es obligatorio." }
    }
    if (isNaN(oneWayKm) || oneWayKm < 0 || oneWayKm > 5000) {
      return { success: false, error: "Los km de ida deben ser un número válido." }
    }

    const destinationKey = normalizeDestinationKey(input.destinationKey || displayName)
    if (!destinationKey) {
      return { success: false, error: "No se pudo generar clave única de destino." }
    }

    const cleanBooths: TollBoothItem[] = (input.tollBooths || [])
      .map((b) => {
        const name = String(b.name || "").trim()
        const oneWayCost = Math.max(0, Number(b.oneWayCost) || 0)
        const roundTripCost =
          b.roundTripCost !== undefined && b.roundTripCost !== null && !isNaN(Number(b.roundTripCost))
            ? Math.max(0, Number(b.roundTripCost))
            : Math.round(oneWayCost * 2 * 100) / 100
        const notes = b.notes ? String(b.notes).trim() : undefined
        return name ? (notes ? { name, oneWayCost, roundTripCost, notes } : { name, oneWayCost, roundTripCost }) : null
      })
      .filter((x): x is TollBoothItem => Boolean(x))

    const roundTripTollPerVehicle = computeRoundTripTollPerVehicle(cleanBooths)
    const tollBoothsJson = JSON.stringify(cleanBooths)
    const source = input.source?.trim() || "manual_ticket"
    const active = input.active !== undefined ? Boolean(input.active) : true

    if (input.id) {
      await db.tollRoute.update({
        where: { id: input.id },
        data: {
          destinationKey,
          displayName,
          state,
          oneWayKm,
          tollBoothsJson,
          roundTripTollPerVehicle,
          source,
          notes: input.notes?.trim() || null,
          verifiedAt: new Date(),
          active,
        },
      })
    } else {
      await db.tollRoute.upsert({
        where: { destinationKey },
        update: {
          displayName,
          state,
          oneWayKm,
          tollBoothsJson,
          roundTripTollPerVehicle,
          source,
          notes: input.notes?.trim() || null,
          verifiedAt: new Date(),
          active,
        },
        create: {
          destinationKey,
          displayName,
          state,
          oneWayKm,
          tollBoothsJson,
          roundTripTollPerVehicle,
          source,
          notes: input.notes?.trim() || null,
          verifiedAt: new Date(),
          active,
        },
      })
    }

    clearViaticosCache()
    revalidatePath("/admin/configuracion/casetas")
    revalidatePath("/admin/ventas")

    return { success: true, message: "Ruta guardada correctamente" }
  } catch (err: any) {
    console.error("Error guardando TollRoute:", err)
    return {
      success: false,
      error: err?.message?.includes("Unique")
        ? "Ya existe otra ruta con esa misma clave de destino."
        : err?.message || "No se pudo guardar la ruta.",
    }
  }
}

export async function deleteTollRouteAction(id: string) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  try {
    if (!id) return { success: false, error: "ID requerido" }
    await db.tollRoute.delete({ where: { id } })
    clearViaticosCache()
    revalidatePath("/admin/configuracion/casetas")
    return { success: true }
  } catch (err: any) {
    console.error("Error eliminando TollRoute:", err)
    return { success: false, error: err?.message || "No se pudo eliminar la ruta." }
  }
}

export async function resetDefaultViaticosParamsAction() {
  return saveGlobalViaticosParamsAction({ ...DEFAULT_VIATICOS_CONFIG })
}
