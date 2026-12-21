"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { requireAdminErr } from "@/lib/auth-guards"
import {
  REVIEW_STATUSES,
  updateReviewSchema,
  type ReviewStatus,
  type UpdateReviewInput,
} from "@/lib/admin-reviews-validation"

export async function getReviewsAction() {
  const unauth = await requireAdminErr()
  if (unauth) return unauth
  try {
    const reviews = await db.review.findMany({
      orderBy: { createdAt: "desc" },
    })
    return { success: true as const, reviews }
  } catch (error) {
    console.error("Error fetching reviews:", error)
    return { success: false as const, error: "Error al obtener testimoniales" }
  }
}

export async function updateReviewStatusAction(id: string, status: string) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth
  if (!REVIEW_STATUSES.includes(status as ReviewStatus)) {
    return { success: false as const, error: "Estado inválido" }
  }
  try {
    await db.review.update({
      where: { id },
      data: { status },
    })
    revalidatePath("/")
    revalidatePath("/admin")
    revalidatePath("/admin/testimoniales")
    return { success: true as const }
  } catch (error) {
    console.error("Error updating review status:", error)
    return { success: false as const, error: "Error al actualizar estado del testimonial" }
  }
}

export async function updateReviewAction(input: UpdateReviewInput) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth

  const parsed = updateReviewSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Datos inválidos",
    }
  }

  const { id, name, event, stars, text, status } = parsed.data

  try {
    const updated = await db.review.update({
      where: { id },
      data: {
        name,
        event,
        stars,
        text,
        ...(status ? { status } : {}),
      },
    })
    revalidatePath("/")
    revalidatePath("/admin")
    revalidatePath("/admin/testimoniales")
    return { success: true as const, review: updated }
  } catch (error) {
    console.error("Error updating review:", error)
    return { success: false as const, error: "No se pudo guardar el testimonial" }
  }
}

export async function deleteReviewAction(id: string) {
  const unauth = await requireAdminErr()
  if (unauth) return unauth
  try {
    await db.review.delete({
      where: { id },
    })
    revalidatePath("/")
    revalidatePath("/admin")
    revalidatePath("/admin/testimoniales")
    return { success: true as const }
  } catch (error) {
    console.error("Error deleting review:", error)
    return { success: false as const, error: "Error al eliminar el testimonial" }
  }
}
