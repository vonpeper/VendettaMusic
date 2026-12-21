"use server"

import { db } from "@/lib/db"
import { auth } from "@/lib/auth"
import { revalidatePath } from "next/cache"
import {
  normalizeOfficialGenre,
  parseBulkSongsInput,
  planBulkCatalogReplacement,
  planLegacyCatalogNormalization,
  type OfficialGenre,
} from "@/lib/repertoire"

async function requireAdminRepertoire() {
  const session = await auth()
  if (!session || session.user?.role !== "ADMIN") {
    return { error: "No autorizado" as const }
  }
  return null
}

function revalidateRepertoirePaths() {
  revalidatePath("/admin/repertorio")
  revalidatePath("/repertorio")
  revalidatePath("/propuesta")
  revalidatePath("/status")
}

export async function importSongsAction(
  songsRaw: string,
  options?: { defaultGenre?: string; swapTitleArtist?: boolean; replaceExisting?: boolean }
) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    const defaultGenre = normalizeOfficialGenre(options?.defaultGenre) || undefined
    const parsedSongs = parseBulkSongsInput(songsRaw, {
      defaultGenre,
      swapTitleArtist: Boolean(options?.swapTitleArtist),
    })

    if (parsedSongs.length === 0) {
      return { success: false, error: "No se detectaron canciones válidas en el texto." }
    }

    if (options?.replaceExisting) {
      const existingRows = await db.song.findMany({
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          _count: { select: { setlistSongs: true, rehearsalSongs: true } },
        },
      })

      const plan = planBulkCatalogReplacement(
        existingRows.map((s) => ({
          id: s.id,
          title: s.title,
          artist: s.artist,
          genre: s.genre,
          era: s.era,
          status: s.status,
          isReferenced: s._count.setlistSongs + s._count.rehearsalSongs > 0,
        })),
        parsedSongs
      )

      await db.$transaction(async (tx) => {
        for (const u of plan.toUpdate) {
          await tx.song.update({
            where: { id: u.id },
            data: {
              title: u.title,
              artist: u.artist,
              genre: u.genre,
              era: u.era,
              status: "active",
            },
          })
        }

        for (const s of plan.toCreate) {
          await tx.song.create({
            data: {
              title: s.title,
              artist: s.artist,
              genre: s.genre,
              era: s.era,
              status: "active",
            },
          })
        }

        if (plan.toDeactivateIds.length > 0) {
          await tx.song.updateMany({
            where: { id: { in: plan.toDeactivateIds } },
            data: { status: "inactive" },
          })
        }

        if (plan.toDeleteIds.length > 0) {
          await tx.song.deleteMany({
            where: { id: { in: plan.toDeleteIds } },
          })
        }
      })

      revalidateRepertoirePaths()
      return {
        success: true,
        replaced: true,
        count: plan.toCreate.length,
        updatedCount: plan.toUpdate.length,
        deletedCount: plan.toDeleteIds.length,
        archivedCount: plan.toDeactivateIds.length,
        skippedDuplicates: plan.skippedDuplicates,
      }
    }

    const existing = await db.song.findMany({
      select: { title: true, artist: true },
    })
    const seenKeys = new Set(
      existing.map((s) => `${s.title.trim().toLowerCase()}::${s.artist.trim().toLowerCase()}`)
    )

    let importedCount = 0
    let skippedDuplicates = 0

    for (const s of parsedSongs) {
      const key = `${s.title.trim().toLowerCase()}::${s.artist.trim().toLowerCase()}`
      if (seenKeys.has(key)) {
        skippedDuplicates++
        continue
      }
      seenKeys.add(key)

      await db.song.create({
        data: {
          title: s.title,
          artist: s.artist,
          genre: s.genre,
          era: s.era,
          status: "active",
        },
      })
      importedCount++
    }

    revalidateRepertoirePaths()
    return { success: true, replaced: false, count: importedCount, skippedDuplicates }
  } catch (error) {
    console.error("Error crítico en importación de repertorio:", error)
    return { success: false, error: "Error interno al procesar la lista" }
  }
}

export async function createSongAction(data: {
  title: string
  artist: string
  genre: string
  era?: string
}) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    const title = (data.title || "").trim()
    const artist = (data.artist || "").trim()
    const genre = normalizeOfficialGenre(data.genre)
    const era = (data.era || "").trim() || null

    if (!title || !artist) {
      return { success: false, error: "Título y artista son obligatorios." }
    }
    if (!genre) {
      return { success: false, error: "Selecciona uno de los 5 géneros oficiales." }
    }

    await db.song.create({
      data: {
        title,
        artist,
        genre,
        era,
        status: "active",
      },
    })

    revalidateRepertoirePaths()
    return { success: true }
  } catch (error) {
    console.error("Error creating song:", error)
    return { success: false, error: "Error al crear la canción" }
  }
}

export async function updateSongAction(
  id: string,
  data: { title?: string; artist?: string; genre?: string; era?: string | null; status?: string }
) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    const updatePayload: Record<string, any> = {}
    if (data.title !== undefined) {
      const t = data.title.trim()
      if (!t) return { success: false, error: "El título no puede estar vacío." }
      updatePayload.title = t
    }
    if (data.artist !== undefined) {
      const a = data.artist.trim()
      if (!a) return { success: false, error: "El artista no puede estar vacío." }
      updatePayload.artist = a
    }
    if (data.genre !== undefined) {
      const official = normalizeOfficialGenre(data.genre)
      if (!official) {
        return { success: false, error: "El género debe ser uno de los 5 oficiales." }
      }
      updatePayload.genre = official
    }
    if (data.era !== undefined) {
      updatePayload.era = data.era?.trim() || null
    }
    if (data.status !== undefined) {
      updatePayload.status = data.status === "inactive" ? "inactive" : "active"
    }

    await db.song.update({
      where: { id },
      data: updatePayload,
    })
    revalidateRepertoirePaths()
    return { success: true }
  } catch (error) {
    console.error("Error updating song:", error)
    return { success: false, error: "Error al actualizar canción" }
  }
}

export async function toggleSongStatusAction(id: string, nextStatus: "active" | "inactive") {
  return updateSongAction(id, { status: nextStatus })
}

export async function bulkAssignGenreAction(ids: string[], genreInput: string) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  const genre = normalizeOfficialGenre(genreInput) as OfficialGenre | null
  if (!genre || ids.length === 0) {
    return { success: false, error: "Selecciona canciones y un género oficial válido." }
  }

  try {
    const res = await db.song.updateMany({
      where: { id: { in: ids } },
      data: { genre },
    })
    revalidateRepertoirePaths()
    return { success: true, count: res.count }
  } catch (error) {
    console.error("Error bulk assigning genre:", error)
    return { success: false, error: "No se pudo asignar el género." }
  }
}

export async function swapSongTitleArtistAction(ids: string[]) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  if (!ids || ids.length === 0) {
    return { success: false, error: "Selecciona al menos una canción para invertir." }
  }

  try {
    const songs = await db.song.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true, artist: true },
    })

    await db.$transaction(
      songs.map((s) =>
        db.song.update({
          where: { id: s.id },
          data: {
            title: s.artist.trim(),
            artist: s.title.trim(),
          },
        })
      )
    )

    revalidateRepertoirePaths()
    return { success: true, count: songs.length }
  } catch (error) {
    console.error("Error swapping title/artist:", error)
    return { success: false, error: "Error al invertir título y artista." }
  }
}

export async function deduplicateSongsAction() {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    const allSongs = await db.song.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "asc" }],
      include: {
        _count: { select: { setlistSongs: true, rehearsalSongs: true } },
      },
    })

    const keeperByKey = new Map<string, typeof allSongs[number]>()
    const duplicateIds: string[] = []

    for (const song of allSongs) {
      const key = `${song.title.trim().toLowerCase()}::${song.artist.trim().toLowerCase()}`
      const existing = keeperByKey.get(key)
      if (!existing) {
        keeperByKey.set(key, song)
        continue
      }

      const existingScore =
        (normalizeOfficialGenre(existing.genre) ? 4 : 0) +
        (existing.status === "active" ? 2 : 0) +
        (existing._count.setlistSongs + existing._count.rehearsalSongs > 0 ? 1 : 0)
      const currentScore =
        (normalizeOfficialGenre(song.genre) ? 4 : 0) +
        (song.status === "active" ? 2 : 0) +
        (song._count.setlistSongs + song._count.rehearsalSongs > 0 ? 1 : 0)

      if (currentScore > existingScore) {
        duplicateIds.push(existing.id)
        keeperByKey.set(key, song)
      } else {
        duplicateIds.push(song.id)
      }
    }

    if (duplicateIds.length === 0) {
      return { success: true, removedCount: 0 }
    }

    await db.song.deleteMany({
      where: { id: { in: duplicateIds } },
    })

    revalidateRepertoirePaths()
    return { success: true, removedCount: duplicateIds.length }
  } catch (error) {
    console.error("Error deduplicating songs:", error)
    return { success: false, error: "Error al depurar duplicados." }
  }
}

export async function createSetlistAction(name: string, songIds: string[]) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    const setlist = await db.setlist.create({
      data: {
        name,
        songs: {
          create: songIds.map((id, index) => ({
            songId: id,
            order: index,
          })),
        },
      },
    })

    revalidatePath("/admin/repertorio")
    return { success: true, id: setlist.id }
  } catch (error) {
    console.error("Error creating setlist:", error)
    return { success: false, error: "Error al crear setlist" }
  }
}

export async function deleteSetlistAction(id: string) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    await db.setlist.delete({ where: { id } })
    revalidatePath("/admin/repertorio")
    return { success: true }
  } catch {
    return { success: false, error: "Error al eliminar setlist" }
  }
}

export async function deleteSongsAction(ids: string[]) {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    await db.song.deleteMany({
      where: {
        id: { in: ids },
      },
    })
    revalidateRepertoirePaths()
    return { success: true }
  } catch {
    return { success: false, error: "Error al eliminar canciones" }
  }
}

export async function autoNormalizeCatalogAction() {
  const unauth = await requireAdminRepertoire()
  if (unauth) return { success: false, error: unauth.error }

  try {
    const songs = await db.song.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: {
        _count: { select: { setlistSongs: true, rehearsalSongs: true } },
      },
    })

    const plan = planLegacyCatalogNormalization(
      songs.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist,
        genre: s.genre,
        era: s.era,
        status: s.status,
        isReferenced: s._count.setlistSongs + s._count.rehearsalSongs > 0,
      }))
    )

    await db.$transaction(async (tx) => {
      for (const u of plan.updates) {
        await tx.song.update({
          where: { id: u.id },
          data: {
            title: u.title,
            artist: u.artist,
            genre: u.genre,
            era: u.era,
            status: u.status,
          },
        })
      }
      if (plan.deleteIds.length > 0) {
        await tx.song.deleteMany({
          where: { id: { in: plan.deleteIds } },
        })
      }
    })

    revalidateRepertoirePaths()
    return {
      success: true,
      updatedCount: plan.updates.length,
      removedCount: plan.deleteIds.length,
    }
  } catch (error) {
    console.error("Error normalizing repertoire catalog:", error)
    return { success: false, error: "No se pudo normalizar el catálogo." }
  }
}
