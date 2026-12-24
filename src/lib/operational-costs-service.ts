import type { Prisma, PrismaClient } from "@prisma/client"
import { operationalCostsSchema } from "./operational-costs-validation"

export interface OperationalCostsUpdateInput {
  bookingId: string
  customMusicianPay: number | null
  customStaffPay: number | null
  customMusiciansCount?: number | null
}

export async function persistOperationalCostsUpdate(
  input: OperationalCostsUpdateInput,
  prisma: PrismaClient
): Promise<
  | { success: true; matchedType: "booking" | "quote"; shortId?: string | null; id?: string }
  | { success: false; error: string }
> {
  const parsed = operationalCostsSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Datos inválidos de nómina",
    }
  }

  const trimmedId = parsed.data.bookingId
  const cleanMusicianPay =
    parsed.data.customMusicianPay !== null ? Math.max(0, parsed.data.customMusicianPay) : null
  const cleanStaffPay =
    parsed.data.customStaffPay !== null ? Math.max(0, parsed.data.customStaffPay) : null
  const hasCustomCountParam = parsed.data.customMusiciansCount !== undefined
  const cleanMusiciansCount =
    parsed.data.customMusiciansCount !== null && parsed.data.customMusiciansCount !== undefined
      ? Math.max(1, Math.min(30, Math.round(parsed.data.customMusiciansCount)))
      : null

  const booking = await prisma.bookingRequest.findFirst({
    where: {
      OR: [{ id: trimmedId }, { shortId: trimmedId.toUpperCase() }],
    },
    include: { event: true },
  })

  if (booking) {
    await prisma.$transaction(async (tx) => {
      await tx.bookingRequest.update({
        where: { id: booking.id },
        data: {
          customMusicianPay: cleanMusicianPay,
          customStaffPay: cleanStaffPay,
          ...(hasCustomCountParam ? { customMusiciansCount: cleanMusiciansCount } : {}),
        },
      })

      const eventMatches: Prisma.EventWhereInput[] = [
        { bookingRequest: { is: { id: booking.id } } },
      ]
      if (booking.eventId) {
        eventMatches.push({ id: booking.eventId })
      }

      await tx.event.updateMany({
        where: { OR: eventMatches },
        data: {
          customMusicianPay: cleanMusicianPay,
          customStaffPay: cleanStaffPay,
          ...(hasCustomCountParam ? { customMusiciansCount: cleanMusiciansCount } : {}),
        },
      })
    })

    return {
      success: true,
      matchedType: "booking",
      id: booking.id,
      shortId: booking.shortId,
    }
  }

  const quote = await prisma.quote.findFirst({
    where: { id: trimmedId },
    include: { event: true },
  })

  if (quote && quote.event) {
    await prisma.event.updateMany({
      where: { id: quote.event.id },
      data: {
        customMusicianPay: cleanMusicianPay,
        customStaffPay: cleanStaffPay,
        ...(hasCustomCountParam ? { customMusiciansCount: cleanMusiciansCount } : {}),
      },
    })

    return { success: true, matchedType: "quote" }
  }

  return { success: false, error: "Reserva o evento no encontrado" }
}
