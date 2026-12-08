"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { submitContactInquiry } from "@/actions/contact"
import { trackGoogleEvent } from "@/components/public/GoogleAnalytics"
import { CheckCircle2, Loader2, ShieldCheck, ArrowRight } from "lucide-react"

export function ContactFormClient() {
  const [isPending, setIsPending] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsPending(true)
    setError(null)

    const formData = new FormData(e.currentTarget)
    const res = await submitContactInquiry(formData)

    setIsPending(false)
    if (res.success) {
      setSubmitted(true)
      trackGoogleEvent("generate_lead", { form: "contact" })
    } else {
      setError(res.error || "Ocurrió un error al enviar el formulario")
    }
  }

  if (submitted) {
    return (
      <div className="p-8 text-center bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-4">
        <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
        <h3 className="text-xl font-bold text-white">¡Mensaje Recibido!</h3>
        <p className="text-sm text-gray-300">
          Nuestro equipo revisará los detalles y te responderá en menos de 2 horas hábiles.
        </p>
        <Button asChild size="sm" variant="outline" className="border-emerald-500/40 text-emerald-300">
          <Link href="/cotizar">¿Ya tienes fecha exacta? Cotiza en 30 seg</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="p-3.5 rounded-xl bg-primary/10 border border-primary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <span className="text-gray-200 font-medium">
          ¿Ya tienes fecha y ciudad para tu evento? Calcula disponibilidad al instante.
        </span>
        <Link
          href="/cotizar"
          onClick={() => trackGoogleEvent("cta_quote_click", { location: "contact_banner" })}
          className="inline-flex items-center gap-1 font-bold text-primary hover:underline shrink-0"
        >
          Ir al Cotizador <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="p-3 text-xs bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="nombre">Nombre Completo *</Label>
            <Input
              id="nombre"
              name="nombre"
              autoComplete="name"
              required
              placeholder="Ej. Mariana González"
              className="bg-background h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Correo Electrónico *</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="Ej. mariana@empresa.com"
              className="bg-background h-11"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="telefono">WhatsApp / Teléfono (Opcional)</Label>
            <Input
              id="telefono"
              name="telefono"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="10 dígitos (para respuesta más rápida)"
              className="bg-background h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tipo">Tipo de Evento (Opcional)</Label>
            <Input
              id="tipo"
              name="tipo"
              placeholder="Ej. Boda, Corporativo, Cumpleaños"
              className="bg-background h-11"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="mensaje">Cuéntanos sobre tu evento *</Label>
          <textarea
            id="mensaje"
            name="mensaje"
            required
            className="flex min-h-[110px] w-full rounded-md border border-border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            placeholder="Ciudad/hacienda, fecha tentativa, número aproximado de invitados..."
          />
        </div>

        <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          Respuesta en menos de 2 horas hábiles · Tus datos no se comparten con terceros.
        </p>

        <Button type="submit" disabled={isPending} size="lg" className="w-full h-12 font-bold">
          {isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
          Enviar Consulta Sin Compromiso
        </Button>
      </form>
    </div>
  )
}
