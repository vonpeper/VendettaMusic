"use server"

import { db } from "@/lib/db"
import { auth } from "@/lib/auth"
import { revalidatePath } from "next/cache"
import { writeFile, unlink, mkdir } from "fs/promises"
import path from "path"
import { randomUUID } from "crypto"

async function ensureAdminSession() {
  const session = await auth()
  return Boolean(session && session.user?.role === "ADMIN")
}

export async function getMediaBySection(section: string) {
  return await db.siteMedia.findMany({
    where: { section }
  })
}

export async function uploadMedia(formData: FormData) {
  try {
    if (!(await ensureAdminSession())) {
      return { success: false, error: "No autorizado" }
    }
    const file = formData.get("file") as File
    const section = formData.get("section") as string
    const type = formData.get("type") as string || "image"

    if (!file || !section) return { success: false, error: "Faltan datos obligatorios" }

    // Generar nombre de archivo único
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const uniqueSuffix = randomUUID() + path.extname(file.name)
    const uploadDir = path.join(process.cwd(), "public", "images", "uploads")
    await mkdir(uploadDir, { recursive: true })
    const filepath = path.join(uploadDir, uniqueSuffix)

    // Guardar en el filesystem local
    await writeFile(filepath, buffer)
    const url = `/api/uploads/${uniqueSuffix}`

    // Guardar en SQLite V12 (puente)
    // Si la seccion es "hero", "mentiras" o "arma_tu_show", debemos limpiar los anteriores para que sea el principal
    if (["hero", "mentiras", "arma_tu_show"].includes(section)) {
        await db.$executeRawUnsafe(`DELETE FROM SiteMedia WHERE section = ?`, section)
    }

    await db.siteMedia.create({
      data: {
        section,
        type,
        url,
        title: file.name
      }
    })

    revalidatePath("/")
    revalidatePath("/admin/media")
    return { success: true, url }
  } catch (error: any) {
    console.error("Upload error:", error)
    return { success: false, error: error.message }
  }
}

export async function deleteMedia(id: string) {
  try {
    if (!(await ensureAdminSession())) {
      return { success: false, error: "No autorizado" }
    }
    const media = await db.siteMedia.findUnique({ where: { id } })
    if (!media) return { success: false, error: "Media no encontrada" }

    // Eliminar registro DB
    await db.siteMedia.delete({ where: { id } })

    // Eliminar archivo
    let relPath = media.url
    if (relPath.startsWith("/api/uploads/")) {
      relPath = relPath.replace("/api/uploads/", "/images/uploads/")
    }
    if (relPath.startsWith("/images/uploads/")) {
       const filepath = path.join(process.cwd(), "public", relPath)
       await unlink(filepath).catch(e => console.error("No se pudo borrar archivo físico:", e))
    }

    revalidatePath("/")
    revalidatePath("/admin/media")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function saveVideoLink(section: string, url: string) {
  try {
    if (!(await ensureAdminSession())) {
      return { success: false, error: "No autorizado" }
    }
    await db.$executeRawUnsafe(`DELETE FROM SiteMedia WHERE section = ?`, section)
    await db.siteMedia.create({
      data: {
        section,
        type: "video",
        url,
        title: "Video Link"
      }
    })
    revalidatePath("/")
    revalidatePath("/admin/media")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function uploadMusicianPhoto(formData: FormData) {
  try {
    if (!(await ensureAdminSession())) {
      return { success: false, error: "No autorizado" }
    }
    const file = formData.get("file") as File
    if (!file) return { success: false, error: "Archivo no encontrado" }

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const uniqueSuffix = `musician-${randomUUID()}${path.extname(file.name)}`
    const uploadDir = path.join(process.cwd(), "public", "images", "uploads")
    await mkdir(uploadDir, { recursive: true })
    const filepath = path.join(uploadDir, uniqueSuffix)

    await writeFile(filepath, buffer)
    const url = `/api/uploads/${uniqueSuffix}`

    return { success: true, url }
  } catch (error: any) {
    console.error("Musician upload error:", error)
    return { success: false, error: error.message }
  }
}
