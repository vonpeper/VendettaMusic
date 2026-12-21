import { z } from "zod"

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const
export type ReviewStatus = (typeof REVIEW_STATUSES)[number]

export const updateReviewSchema = z.object({
  id: z.string().trim().min(1, "ID de testimonial inválido"),
  name: z.string().trim().min(1, "El nombre es obligatorio").max(160, "El nombre es demasiado largo"),
  event: z
    .string()
    .trim()
    .max(160, "El evento es demasiado largo")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  stars: z.coerce
    .number()
    .int("Las estrellas deben ser un número entero")
    .min(1, "La calificación mínima es 1 estrella")
    .max(5, "La calificación máxima es 5 estrellas"),
  text: z.string().trim().min(1, "El texto del testimonial es obligatorio").max(2000, "El texto es demasiado largo"),
  status: z.enum(REVIEW_STATUSES).optional(),
})

export type UpdateReviewInput = z.input<typeof updateReviewSchema>
export type ParsedUpdateReviewInput = z.output<typeof updateReviewSchema>
