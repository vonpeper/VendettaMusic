"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog"
import { Trash2, Loader2, AlertTriangle } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

interface CancelBookingButtonProps {
  bookingId: string;
  shortId: string;
  hasEvent?: boolean;
  className?: string;
  variant?: "link" | "default" | "destructive" | "outline" | "secondary" | "ghost";
  label?: string;
  redirectOnSuccess?: boolean;
}

export function CancelBookingButton({ 
  bookingId, 
  shortId, 
  hasEvent = false,
  className,
  variant = "outline",
  label = "Eliminar",
  redirectOnSuccess = false
}: CancelBookingButtonProps) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleCancel() {
    console.log(`[DELETE BOOKING] ${bookingId}`);
    setLoading(true);
    try {
      const res = await fetch(`/api/booking?id=${encodeURIComponent(bookingId)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      console.log(`[DELETE BOOKING RESULT]`, json);
      if (json.success) {
        toast.success("Solicitud/Evento cancelado con éxito");
        setOpen(false)
        if (redirectOnSuccess || hasEvent) {
          router.push("/admin/ventas");
        } else {
          // En caso de borrar desde modal o tabla, refresh
          router.refresh()
        }
      } else {
        toast.error("Error al cancelar: " + (json.error || "Desconocido"));
      }
    } catch (err) {
      toast.error("Error de conexión al servidor");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger 
        render={(triggerProps) => (
          <Button 
            {...triggerProps}
            variant={variant} 
            className={className || "w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] border-red-500/30 text-red-500 hover:bg-red-500 hover:text-foreground transition-all rounded-xl gap-2 font-black text-xs uppercase tracking-widest"}
          >
            <Trash2 className="w-4 h-4 shrink-0" /> {label}
          </Button>
        )}
      />
      <DialogContent showCloseButton={false} className="bg-card border-border/40 backdrop-blur-xl admin-theme text-foreground w-[calc(100%-1.5rem)] max-w-md min-w-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-500">
            <AlertTriangle className="w-5 h-5 shrink-0" /> ¿Estás completamente seguro?
          </DialogTitle>
          <DialogDescription className="text-muted-foreground pt-2">
            Esta acción es irreversible. Se eliminará el registro <strong>{shortId}</strong> permanentemente. 
            {hasEvent && (
              <span className="block mt-2 font-bold text-red-700">
                ADVERTENCIA: Esto también eliminará el evento de la agenda vinculada, pagos registrados y la sincronización con Google Calendar.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-4 flex-col-reverse sm:flex-row gap-2 min-w-0">
          <DialogClose render={<Button variant="ghost" className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl border-border/40" />}>
            Conservar
          </DialogClose>
          <Button 
            onClick={e => {
              e.preventDefault()
              handleCancel()
            }}
            className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto bg-red-600 hover:bg-red-500 text-foreground rounded-xl font-bold gap-2"
            disabled={loading}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : null}
            <span>Confirmar</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
