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
import { FileX2, Loader2, AlertTriangle } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { deleteContractAction } from "@/actions/ventas"

interface DeleteContractButtonProps {
  bookingId: string
  shortId: string
}

export function DeleteContractButton({ bookingId, shortId }: DeleteContractButtonProps) {
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const router = useRouter()

  async function handleDelete() {
    setLoading(true)
    try {
      const res = await deleteContractAction(bookingId)
      if (res.success) {
        toast.success("Contrato eliminado correctamente")
        setOpen(false)
        router.refresh()
      } else {
        toast.error("Error: " + (res.error || "Desconocido"))
      }
    } catch {
      toast.error("Error de conexión al servidor")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="w-full min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto min-h-[44px] border-orange-500/30 text-orange-500 hover:bg-orange-500 hover:text-white transition-all rounded-xl gap-2 font-black text-xs uppercase tracking-widest"
        >
          <FileX2 className="w-4 h-4 shrink-0" />
          <span>Eliminar Contrato</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-card border-border/40 backdrop-blur-xl admin-theme text-foreground w-[calc(100%-1.5rem)] max-w-md min-w-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-orange-500">
            <AlertTriangle className="w-5 h-5 shrink-0" /> ¿Eliminar contrato?
          </DialogTitle>
          <DialogDescription className="text-muted-foreground pt-2 space-y-2">
            <span className="block">
              Se borrarán las <strong>firmas digitales</strong> y el registro de contrato del folio{" "}
              <strong>{shortId}</strong>.
            </span>
            <span className="block text-orange-400 font-semibold text-xs">
              El evento y los pagos no se verán afectados. Podrás generar un nuevo contrato en cualquier momento.
            </span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-4 flex-col-reverse sm:flex-row gap-2 min-w-0">
          <DialogClose asChild>
            <Button variant="ghost" className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto rounded-xl border border-border/40">
              Cancelar
            </Button>
          </DialogClose>
          <Button
            onClick={handleDelete}
            className="w-full sm:w-auto min-w-0 whitespace-normal text-center leading-tight px-3 py-2.5 h-auto bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-bold gap-2"
            disabled={loading}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span>Confirmar Borrado</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
