import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { db } from "@/lib/db"
import { AdminSidebar } from "@/components/admin/AdminSidebar"
import { ThemeManager } from "@/components/admin/ThemeManager"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()

  if (!session) {
    redirect("/auth/login")
  }

  const isAdmin = session.user?.role === "ADMIN"
  const isAgent = session.user?.role === "AGENTE"

  if (!isAdmin && !isAgent) {
    redirect("/")
  }

  const [pendingBookingsCount, orphanInquiriesCount, pendingReviewsCount] = await Promise.all([
    db.bookingRequest.count({
      where: {
        status: { in: ["requiere_llamada", "pendiente", "pending", "pendiente_aprobacion"] }
      }
    }).catch(() => 0),
    db.contactInquiry.count({
      where: {
        convertedBooking: null,
        status: { notIn: ["discarded", "closed"] }
      }
    }).catch(() => 0),
    db.review.count({
      where: { status: "pending" }
    }).catch(() => 0)
  ])

  const pendingLeads = (pendingBookingsCount || 0) + (orphanInquiriesCount || 0)

  return (
    <div className="admin-theme flex flex-col md:flex-row min-h-screen bg-background text-foreground p-3 sm:p-4 pt-20 pb-24 md:pt-4 md:pb-4 gap-4 overflow-x-hidden">
      <ThemeManager />
      <div className="fixed top-0 left-0 right-0 h-1 bg-red-600 z-[99999] pointer-events-none" />
      {/* Sidebar - Floating style */}
      <AdminSidebar 
        user={{ name: session.user?.name, role: session.user?.role }} 
        pendingLeads={pendingLeads}
        pendingReviews={pendingReviewsCount || 0}
      />

      {/* Main Content */}
      <main className="flex-1 min-w-0 overflow-x-hidden overflow-y-auto rounded-3xl bg-transparent">
        <div className="h-full min-w-0">
          {children}
        </div>
      </main>
    </div>
  )
}
