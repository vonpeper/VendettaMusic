export const dynamic = "force-dynamic"

import { db } from "@/lib/db"
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Plus, Download } from "lucide-react"
import { VentasTableClient } from "@/components/admin/VentasTableClient"
import Link from "next/link"

const MXN = (v: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(v)

export default async function AdminVentasPage() {
  const [bookings, quotesCount, expiredStats, config, pendingInquiries] = await Promise.all([
    db.bookingRequest.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        client: { include: { user: true } },
        lineItems: true,
        payments: true,
        event: {
          include: {
            location: true,
            musicians: true,
            contracts: true,
          },
        },
      },
    }),
    db.quote.count(),
    db.bookingRequest.aggregate({
      _count: true,
      _sum: { baseAmount: true },
      where: { status: { in: ["EXPIRED", "expirado", "cancelado"] } },
    }),
    db.globalConfig.findUnique({ where: { id: "vendetta_config" } }),
    db.contactInquiry.findMany({
      where: {
        convertedBooking: null,
        status: { notIn: ["discarded", "closed", "converted"] },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        requestedDate: true,
        eventType: true,
        message: true,
        status: true,
        createdAt: true,
      },
    }),
  ])

  const bookingIds = bookings.map(b => b.id)
  const notifications = await db.notification.findMany({
    where: { bookingRequestId: { in: bookingIds } },
    select: { bookingRequestId: true, type: true, status: true },
    orderBy: { createdAt: "desc" },
  })

  const itemsWithNotifications = bookings.map(b => {
    const bNotifs = notifications.filter(n => n.bookingRequestId === b.id)
    return {
      ...b,
      notifications: {
        admin: bNotifs.find(n => n.type === "ADMIN_NEW_BOOKING")?.status || "none",
        client: bNotifs.find(n => n.type === "CLIENT_FOLLOWUP" || n.type === "CLIENT_CONFIRMED")?.status || "none",
        musicians: bNotifs.find(n => n.type === "MUSICIAN_GIG_ANNOUNCE")?.status || "none",
      },
      contractStatus: b.event?.contracts?.[0]?.status || "pending",
    }
  })

  const serializedPendingInquiries = pendingInquiries.map((inq) => ({
    ...inq,
    phone: inq.phone || "",
    message: inq.message || "",
    requestedDate: inq.requestedDate ? inq.requestedDate.toISOString() : null,
    createdAt: inq.createdAt.toISOString(),
  }))

  const confirmedCount = itemsWithNotifications.filter(b =>
    ["agendado", "confirmado", "completado"].includes((b.status || "").toLowerCase())
  ).length
  const quotedCount = itemsWithNotifications.filter(b =>
    ["propuesta_enviada", "cotizado"].includes((b.status || "").toLowerCase())
  ).length
  const potentialLoss = expiredStats._sum.baseAmount || 0

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-background min-h-screen min-w-0">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 mb-6 sm:mb-8 min-w-0">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-4xl font-heading font-black text-foreground tracking-tight">
            Centro de <span className="text-blue-600">Ventas</span>
          </h1>
          <p className="text-muted-foreground mt-1 text-xs sm:text-sm break-words">
            Embudo unificado de leads, cotizaciones, contratos y agenda.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2.5 w-full md:w-auto shrink-0">
          <Button
            variant="outline"
            asChild
            className="w-full sm:w-auto border-border/40 hover:bg-muted gap-2 h-10 sm:h-11 px-4 sm:px-5 rounded-xl font-bold text-xs sm:text-sm shadow-sm"
          >
            <a href="/api/admin/export?type=bookings" download>
              <Download className="w-4 h-4 shrink-0" />
              Exportar Excel
            </a>
          </Button>
          <Link href="/admin/ventas/manual" className="w-full sm:w-auto">
            <Button className="w-full bg-blue-600 hover:bg-blue-700 gap-2 h-10 sm:h-11 px-4 sm:px-5 rounded-xl font-bold text-xs sm:text-sm shadow-lg shadow-blue-600/20 text-white">
              <Plus className="w-4 h-4 shrink-0" />
              Nueva Cotización
            </Button>
          </Link>
        </div>
      </div>

      {/* Métricas Rápidas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 mb-6 sm:mb-8 min-w-0">
        <Card className="bg-card border-border/20 backdrop-blur-sm min-w-0">
          <CardHeader className="pb-1.5">
            <CardDescription className="text-[10px] font-bold uppercase tracking-widest text-cyan-500">
              Cotizados en Seguimiento
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl sm:text-3xl font-black text-foreground">{quotedCount}</div>
            <p className="text-xs text-muted-foreground mt-1">Propuestas enviadas activas</p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border/20 backdrop-blur-sm min-w-0">
          <CardHeader className="pb-1.5">
            <CardDescription className="text-[10px] font-bold uppercase tracking-widest text-blue-600">
              Conversión Funnel
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl sm:text-3xl font-black text-foreground">
              {Math.round((confirmedCount / (bookings.length || 1)) * 100)}%
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {confirmedCount} eventos apartados en Agenda
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border/20 backdrop-blur-sm min-w-0">
          <CardHeader className="pb-1.5">
            <CardDescription className="text-[10px] font-bold uppercase tracking-widest text-red-400">
              Archivo / Vencidos
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl sm:text-3xl font-black text-foreground">{MXN(potentialLoss)}</div>
            <p className="text-xs text-muted-foreground mt-1">Oportunidades cerradas o vencidas</p>
          </CardContent>
        </Card>
      </div>

      <VentasTableClient
        items={itemsWithNotifications as any}
        inquiries={serializedPendingInquiries}
        followUpTemplate={config?.msgTemplateFollowUp}
      />

      {quotesCount > 0 && (
        <div className="mt-8 bg-card/50 border border-border/30 rounded-xl p-3.5 text-xs text-muted-foreground">
          Registros históricos legacy en tabla `Quote`: {quotesCount}.
        </div>
      )}
    </div>
  )
}
