"use server"

import { db } from "@/lib/db"
import { auth } from "@/lib/auth"
import { revalidatePath } from "next/cache"
import { z } from "zod"

const BandMemberSchema = z.object({
  name: z.string().min(1, "El nombre es obligatorio"),
  role: z.string().min(1, "El rol es obligatorio"),
  emoji: z.string().min(1),
  img: z.string().min(1, "La foto es obligatoria"),
  shortBio: z.string(),
  fullBio: z.string(),
  ig: z.string().nullable().optional(),
  order: z.number().default(0),
})

function parseBandMemberFormData(formData: FormData) {
  const rawIg = formData.get("ig")?.toString().trim()
  const ig = rawIg && rawIg !== "#" ? rawIg : null

  return BandMemberSchema.parse({
    name: formData.get("name")?.toString().trim() || "",
    role: formData.get("role")?.toString().trim() || "",
    emoji: formData.get("emoji")?.toString().trim() || "🎸",
    img: formData.get("img")?.toString().trim() || "/images/branding/logo-vendetta.png",
    shortBio: formData.get("shortBio")?.toString().trim() || "",
    fullBio: formData.get("fullBio")?.toString().trim() || "",
    ig,
    order: Number(formData.get("order")) || 0,
  })
}

export async function createBandMemberAction(formData: FormData) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado" }
    }

    const valid = parseBandMemberFormData(formData)
    const member = await db.publicBandMember.create({ data: valid })

    revalidatePath("/")
    revalidatePath("/admin/media")
    return { success: true, member }
  } catch (err: unknown) {
    console.error(err)
    return { success: false, error: "No se pudo crear el integrante" }
  }
}

export async function updateBandMemberAction(id: string, formData: FormData) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado" }
    }

    const targetId = formData.get("targetId")?.toString().trim()
    if (targetId && targetId !== id) {
      return {
        success: false,
        error: "Conflicto de identidad al actualizar integrante. Vuelve a seleccionarlo.",
      }
    }

    const existing = await db.publicBandMember.findUnique({ where: { id } })
    if (!existing) {
      return { success: false, error: "El integrante seleccionado ya no existe" }
    }

    const valid = parseBandMemberFormData(formData)
    const member = await db.publicBandMember.update({ where: { id }, data: valid })

    revalidatePath("/")
    revalidatePath("/admin/media")
    return { success: true, member }
  } catch (err: unknown) {
    console.error(err)
    return { success: false, error: "No se pudo actualizar el integrante" }
  }
}

export async function deleteBandMemberAction(id: string) {
  try {
    const session = await auth()
    if (!session || session.user?.role !== "ADMIN") {
      return { success: false, error: "No autorizado" }
    }

    await db.publicBandMember.delete({ where: { id } })
    revalidatePath("/")
    revalidatePath("/admin/media")
    return { success: true }
  } catch (err: unknown) {
    console.error(err)
    return { success: false, error: "No se pudo eliminar el integrante" }
  }
}
