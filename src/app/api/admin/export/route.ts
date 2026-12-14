import { db } from "@/lib/db"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getMexicoCalendarParts, resolveEventFinancialSummary } from "@/lib/financial-helpers"

const ADMIN_ROLES = new Set(["ADMIN", "AGENTE"])

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session?.user || !ADMIN_ROLES.has(session.user.role as string)) {
    return new Response("Unauthorized", { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const type = searchParams.get("type") // "bookings" | "clients"

  try {
    let data: any[] = []
    let fileName = "export.xlsx"

    if (type === "bookings") {
      const bookings = await db.bookingRequest.findMany({
        orderBy: { createdAt: "desc" },
        include: { client: true }
      })
      
      data = bookings.map(b => ({
        "Folio": b.shortId || "S/F",
        "Fecha Registro": b.createdAt.toLocaleDateString('es-MX'),
        "Fecha Evento": b.requestedDate.toLocaleDateString('es-MX'),
        "Cliente": b.clientName,
        "Teléfono": b.clientPhone,
        "Email": b.clientEmail || "N/A",
        "Paquete": b.packageName,
        "Monto Base": b.baseAmount,
        "Viáticos": b.viaticosAmount,
        "Descuento": b.discountAmount || 0,
        "Total": Math.max(0, b.baseAmount + (b.viaticosAmount || 0) - (b.discountAmount || 0)),
        "Anticipo": b.depositAmount,
        "Estado": b.status.toUpperCase(),
        "Ubicación": b.address,
        "Municipio": b.city,
        "Notas Admin": b.adminNote || ""
      }))
      fileName = `Vendetta_Ventas_${new Date().toISOString().split('T')[0]}.xlsx`
    } 
    else if (type === "clients") {
      const clients = await db.clientProfile.findMany({
        include: { user: true },
        orderBy: { createdAt: "desc" }
      })
      
      data = clients.map(c => ({
        "Nombre": c.user?.name || "N/A",
        "Email": c.user?.email || "N/A",
        "WhatsApp": c.whatsapp || "N/A",
        "Ciudad": c.city || "N/A",
        "Estado": c.state || "N/A",
        "Empresa": c.company || "N/A",
        "Tipo": c.type || "N/A",
        "RFC": c.rfc || "N/A",
        "Notas": c.notes || "",
        "Fecha Registro": c.createdAt.toLocaleDateString('es-MX')
      }))
      fileName = `Vendetta_Clientes_${new Date().toISOString().split('T')[0]}.xlsx`
    }
    else if (type === "events") {
      const months = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"]
      
      const [newEvents, legacyEvents] = await Promise.all([
        db.event.findMany({
          orderBy: { date: "desc" },
          include: {
            location: true,
            client: { include: { user: true } },
            payments: true,
            bookingRequest: {
              include: {
                lineItems: true,
                payments: true,
              }
            }
          }
        }),
        db.bandEvent.findMany({
          orderBy: [{ eventYear: "desc" }, { eventDate: "desc" }]
        })
      ])

      const mappedNew = newEvents.map(e => {
        const fin = resolveEventFinancialSummary(e)
        const cal = getMexicoCalendarParts(e.date)
        return {
          "Fecha": e.date.toLocaleDateString('es-MX'),
          "Mes": cal.monthName,
          "Año": cal.year,
          "Cliente": e.customName || e.bookingRequest?.clientName || e.client?.user?.name || "Sin Nombre",
          "Ingreso Base": fin.baseIncome,
          "Viáticos": fin.viaticos,
          "IVA": fin.ivaAmount,
          "Total": fin.totalIncome,
          "Anticipo": fin.deposit,
          "Saldo": fin.balance,
          "Tipo": e.ceremonyType || "Show",
          "Estado": e.status.toUpperCase(),
          "Ubicación": e.location?.name || e.bookingRequest?.address || e.mapsLink || "N/A",
          "Método Pago": e.paymentMethod || e.depositMethod || "N/A",
          "Factura": fin.invoice ? "Sí" : "No",
          "Notas": e.musicianNotes || "",
          "Fuente": e.source === "post_show" ? "Registro Histórico (Post-Show)" : (e.source || "Manual")
        }
      })

      const mappedLegacy = legacyEvents.map(e => ({
        "Fecha": e.eventDate.toLocaleDateString('es-MX'),
        "Mes": e.eventMonth,
        "Año": e.eventYear,
        "Cliente": e.clientName,
        "Ingreso Base": e.baseIncome,
        "Viáticos": 0,
        "IVA": e.ivaAmount,
        "Total": e.totalIncome,
        "Anticipo": 0,
        "Saldo": 0,
        "Tipo": e.eventType,
        "Estado": e.status.toUpperCase(),
        "Ubicación": e.location,
        "Método Pago": e.paymentMethod,
        "Factura": e.invoice ? "Sí" : "No",
        "Notas": e.notes || "",
        "Fuente": e.source || "Legacy"
      }))

      const mappedCombined = [
        ...newEvents.map((e, idx) => ({ sortTs: e.date.getTime(), row: mappedNew[idx] })),
        ...legacyEvents.map((e, idx) => ({ sortTs: e.eventDate.getTime(), row: mappedLegacy[idx] })),
      ]
        .sort((a, b) => b.sortTs - a.sortTs)
        .map(item => item.row)

      data = mappedCombined

      // Añadir fila de Totales
      const totalBase = data.reduce((acc, curr) => acc + (curr["Ingreso Base"] || 0), 0)
      const totalViaticos = data.reduce((acc, curr) => acc + (curr["Viáticos"] || 0), 0)
      const totalIva = data.reduce((acc, curr) => acc + (curr["IVA"] || 0), 0)
      const totalFinal = data.reduce((acc, curr) => acc + (curr["Total"] || 0), 0)
      const totalDeposit = data.reduce((acc, curr) => acc + (curr["Anticipo"] || 0), 0)
      const totalBalance = data.reduce((acc, curr) => acc + (curr["Saldo"] || 0), 0)

      data.push({
        "Fecha": "---",
        "Mes": "TOTALES",
        "Año": "---",
        "Cliente": "---",
        "Ingreso Base": totalBase,
        "Viáticos": totalViaticos,
        "IVA": totalIva,
        "Total": totalFinal,
        "Anticipo": totalDeposit,
        "Saldo": totalBalance,
        "Tipo": "---",
        "Estado": "---",
        "Ubicación": "---",
        "Método Pago": "---",
        "Factura": "---",
        "Notas": "Sumatoria final del periodo",
        "Fuente": "---"
      })
      
      fileName = `Vendetta_Ingresos_${new Date().toISOString().split('T')[0]}.xlsx`
    }

    // Crear Workbook y Worksheet
    const ExcelJS = (await import("exceljs")).default
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet("Datos")

    if (data.length > 0) {
      const keys = Object.keys(data[0])
      worksheet.columns = keys.map(key => ({ header: key, key }))
      worksheet.addRows(data)
    }

    // Generar Buffer
    const buf = await workbook.xlsx.writeBuffer()

    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    })
  } catch (error) {
    console.error("Export error:", error)
    return NextResponse.json({ error: "Export failed" }, { status: 500 })
  }
}
