import { z } from "zod"

export const operationalCostsSchema = z.object({
  bookingId: z.string().trim().min(1, "ID de reserva no proporcionado"),
  customMusicianPay: z
    .number()
    .finite("Sueldo de músico inválido")
    .min(0, "El sueldo de músico no puede ser negativo")
    .nullable(),
  customStaffPay: z
    .number()
    .finite("Sueldo de staff inválido")
    .min(0, "El sueldo de staff no puede ser negativo")
    .nullable(),
  customMusiciansCount: z
    .number()
    .int("La cantidad de músicos debe ser entera")
    .min(1, "La cantidad mínima de músicos es 1")
    .max(30, "La cantidad máxima de músicos es 30")
    .nullable()
    .optional(),
})

export type OperationalCostsPayload = z.infer<typeof operationalCostsSchema>
