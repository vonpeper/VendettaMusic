"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Check, X, Trash2, Clock, Star, Pencil, Loader2 } from "lucide-react"
import {
  updateReviewAction,
  updateReviewStatusAction,
  deleteReviewAction,
} from "@/actions/admin-reviews"
import type { ReviewStatus } from "@/lib/admin-reviews-validation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { formatDateMX } from "@/lib/utils"

interface Review {
  id: string
  name: string
  event?: string | null
  stars: number
  text: string
  status: string
  createdAt: Date | string
}

const STAR_LABELS: Record<number, string> = {
  1: "1 estrella",
  2: "2 estrellas",
  3: "3 estrellas",
  4: "4 estrellas",
  5: "5 estrellas (Excelente)",
}

export function ReviewList({ initialReviews }: { initialReviews: Review[] }) {
  const router = useRouter()
  const dialogRef = useRef<HTMLDialogElement>(null)

  const [reviews, setReviews] = useState(initialReviews)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [editingReview, setEditingReview] = useState<Review | null>(null)

  const [editName, setEditName] = useState("")
  const [editEvent, setEditEvent] = useState("")
  const [editStars, setEditStars] = useState(5)
  const [editText, setEditText] = useState("")
  const [editStatus, setEditStatus] = useState<ReviewStatus>("approved")
  const [editError, setEditError] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  useEffect(() => {
    setReviews(initialReviews)
  }, [initialReviews])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if ("closedBy" in HTMLDialogElement.prototype) return

    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && !savingEdit) {
        dialog.close()
      }
    }

    dialog.addEventListener("pointerdown", onPointerDown)
    dialog.addEventListener("pointerup", onPointerUp)
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown)
      dialog.removeEventListener("pointerup", onPointerUp)
    }
  }, [savingEdit])

  function openEditModal(review: Review) {
    setEditingReview(review)
    setEditName(review.name)
    setEditEvent(review.event || "")
    setEditStars(Math.max(1, Math.min(5, review.stars || 5)))
    setEditText(review.text)
    setEditStatus(
      review.status === "pending" || review.status === "rejected" ? review.status : "approved"
    )
    setEditError(null)
    dialogRef.current?.showModal()
  }

  function closeEditModal() {
    if (savingEdit) return
    dialogRef.current?.close()
    setEditingReview(null)
    setEditError(null)
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editingReview) return

    setSavingEdit(true)
    setEditError(null)

    const res = await updateReviewAction({
      id: editingReview.id,
      name: editName,
      event: editEvent,
      stars: editStars,
      text: editText,
      status: editStatus,
    })

    setSavingEdit(false)

    if (!res.success) {
      setEditError(res.error || "No se pudo actualizar el testimonial")
      return
    }

    setReviews((prev) =>
      prev.map((r) => (r.id === editingReview.id ? { ...r, ...res.review } : r))
    )
    dialogRef.current?.close()
    setEditingReview(null)
    router.refresh()
  }

  async function handleStatus(id: string, status: string) {
    setLoadingId(id)
    const res = await updateReviewStatusAction(id, status)
    if (res.success) {
      setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)))
      router.refresh()
    }
    setLoadingId(null)
  }

  async function handleDelete(id: string) {
    if (!confirm("¿Estás seguro de eliminar este testimonio definitivamente?")) return

    setLoadingId(id)
    const res = await deleteReviewAction(id)
    if (res.success) {
      setReviews((prev) => prev.filter((r) => r.id !== id))
      router.refresh()
    }
    setLoadingId(null)
  }

  // Separar pendientes de historial/aprobados
  const pending = reviews.filter((r) => r.status === "pending")
  const rest = reviews.filter((r) => r.status !== "pending")

  return (
    <div className="space-y-12">
      {/* Pendientes */}
      {pending.length > 0 && (
        <section>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <h2 className="text-xl font-black text-foreground uppercase tracking-tight">
              Pendientes de Revisión
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {pending.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                loading={loadingId === r.id}
                onEdit={() => openEditModal(r)}
                onApprove={() => handleStatus(r.id, "approved")}
                onReject={() => handleStatus(r.id, "rejected")}
                onDelete={() => handleDelete(r.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* El Resto */}
      <section>
        <h2 className="text-xl font-black text-muted-foreground uppercase tracking-tight mb-6">
          Historial y Aprobados
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {rest.map((r) => (
            <ReviewCard
              key={r.id}
              review={r}
              loading={loadingId === r.id}
              onEdit={() => openEditModal(r)}
              onApprove={r.status !== "approved" ? () => handleStatus(r.id, "approved") : undefined}
              onReject={r.status !== "rejected" ? () => handleStatus(r.id, "rejected") : undefined}
              onDelete={() => handleDelete(r.id)}
            />
          ))}
        </div>
      </section>

      <dialog
        ref={dialogRef}
        {...({ closedby: savingEdit ? "none" : "any" } as Record<string, string>)}
        onClose={() => {
          setEditingReview(null)
          setEditError(null)
        }}
        aria-labelledby="edit-review-title"
        className="m-auto w-[calc(100%-1.5rem)] max-w-lg max-h-[90dvh] rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      >
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <h1 id="edit-review-title" className="text-lg font-black uppercase tracking-tight">
                Editar Testimonial
              </h1>
              <p className="text-xs text-muted-foreground">
                Corrige calificación en estrellas, texto, evento o estado de publicación.
              </p>
            </div>
            <button
              type="button"
              onClick={closeEditModal}
              disabled={savingEdit}
              aria-label="Cerrar editor de testimonial"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSaveEdit} className="space-y-5 overflow-y-auto p-6">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                Calificación (Estrellas)
              </span>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((value) => {
                  const active = value <= editStars
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setEditStars(value)}
                      aria-label={`Asignar ${value} ${value === 1 ? "estrella" : "estrellas"}`}
                      aria-pressed={editStars === value}
                      className="rounded-lg p-1.5 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Star
                        className={`h-7 w-7 transition-colors ${
                          active
                            ? "fill-amber-500 text-amber-500"
                            : "text-muted-foreground/40 hover:text-amber-400"
                        }`}
                      />
                    </button>
                  )
                })}
                <span className="ml-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                  {STAR_LABELS[editStars] || `${editStars} estrellas`}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-review-name"
                className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
              >
                Nombre / Cliente
              </label>
              <Input
                id="edit-review-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                disabled={savingEdit}
                placeholder="Ej. Cumpleaños Luisa"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-review-event"
                className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
              >
                Evento / Sede (opcional)
              </label>
              <Input
                id="edit-review-event"
                value={editEvent}
                onChange={(e) => setEditEvent(e.target.value)}
                disabled={savingEdit}
                placeholder="Ej. Cumpleaños en Metepec"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-review-text"
                className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
              >
                Testimonio
              </label>
              <Textarea
                id="edit-review-text"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                required
                disabled={savingEdit}
                rows={4}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-review-status"
                className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
              >
                Estado
              </label>
              <select
                id="edit-review-status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as ReviewStatus)}
                disabled={savingEdit}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="approved">Aprobado (Visible en la página)</option>
                <option value="pending">Pendiente de revisión</option>
                <option value="rejected">Rechazado (Oculto)</option>
              </select>
            </div>

            {editError && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                {editError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={closeEditModal}
                disabled={savingEdit}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  "Guardar cambios"
                )}
              </Button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  )
}

function ReviewCard({
  review,
  loading,
  onEdit,
  onApprove,
  onReject,
  onDelete,
}: {
  review: Review
  loading: boolean
  onEdit: () => void
  onApprove?: () => void
  onReject?: () => void
  onDelete: () => void
}) {
  return (
    <div
      className={`group relative bg-card border border-border/40 rounded-[2rem] p-6 transition-all duration-300 ${
        review.status === "pending"
          ? "border-primary/20 bg-primary/10 shadow-xl shadow-primary/5"
          : ""
      }`}
    >
      <div className="flex justify-between items-start gap-2 mb-4">
        <div className="flex gap-1 pt-1">
          {[...Array(5)].map((_, i) => (
            <Star
              key={i}
              className={`w-3.5 h-3.5 ${
                i < review.stars ? "fill-amber-500 text-amber-500" : "text-muted-foreground"
              }`}
            />
          ))}
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={onEdit}
            className="p-2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500 hover:text-white transition-all"
            title="Editar testimonial y estrellas"
            aria-label={`Editar testimonial de ${review.name}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          {onApprove && (
            <button
              type="button"
              disabled={loading}
              onClick={onApprove}
              className="p-2 rounded-full bg-green-500/10 text-green-600 dark:text-green-400 hover:bg-green-500 hover:text-white transition-all"
              title="Aprobar"
              aria-label={`Aprobar testimonial de ${review.name}`}
            >
              <Check className="w-4 h-4" />
            </button>
          )}
          {onReject && (
            <button
              type="button"
              disabled={loading}
              onClick={onReject}
              className="p-2 rounded-full bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 hover:bg-yellow-500 hover:text-white transition-all"
              title="Rechazar"
              aria-label={`Rechazar testimonial de ${review.name}`}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={onDelete}
            className="p-2 rounded-full bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white transition-all"
            title="Eliminar"
            aria-label={`Eliminar testimonial de ${review.name}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <p className="text-sm font-medium text-foreground mb-4 leading-relaxed italic">
        &ldquo;{review.text}&rdquo;
      </p>

      <div className="flex items-center gap-3 pt-4 border-t border-border/40">
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-xs font-black text-primary">
          {review.name.charAt(0).toUpperCase()}
        </div>
        <div>
          <div className="text-xs font-black text-foreground uppercase tracking-tight">
            {review.name}
          </div>
          {review.event && (
            <div className="text-[9px] text-primary font-black uppercase tracking-widest leading-none mt-0.5">
              {review.event}
            </div>
          )}
          <div className="flex items-center gap-2 mt-1.5">
            <Clock className="w-2.5 h-2.5 text-muted-foreground" />
            <span className="text-[10px] text-muted-foreground font-medium">
              {formatDateMX(review.createdAt, "d MMM, HH:mm")}
            </span>
            <span
              className={`text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase tracking-widest ${
                review.status === "approved"
                  ? "bg-green-400/10 text-green-500"
                  : review.status === "pending"
                  ? "bg-primary/10 text-primary"
                  : "bg-gray-500/10 text-muted-foreground"
              }`}
            >
              {review.status}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
