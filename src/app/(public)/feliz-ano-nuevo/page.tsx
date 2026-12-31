import type { Metadata } from "next"
import Link from "next/link"
import { Sparkles, Music2, ArrowRight, HeartHandshake } from "lucide-react"
import { RockBackground } from "@/components/funnel/RockBackground"
import { Button } from "@/components/ui/button"

const OG_IMAGE_URL = "https://vendetta.mx/images/og/vendetta-feliz-ano-nuevo-2027.jpg?v=20270101"

export const metadata: Metadata = {
  title: "¡Feliz Año Nuevo 2027! | Vendetta Live Music",
  description:
    "Gracias por tu preferencia y por compartir la música en vivo con nosotros. De parte de toda la familia Vendetta, te deseamos un gran 2027.",
  robots: {
    index: false,
    follow: false,
    nocache: false,
  },
  openGraph: {
    title: "¡Feliz Año Nuevo 2027! — Vendetta Live Music",
    description:
      "Gracias por tu preferencia y por vivir la música Pop & Rock 100% en vivo con nosotros. ¡Que el 2027 venga lleno de celebración y grandes momentos!",
    url: "https://vendetta.mx/feliz-ano-nuevo",
    siteName: "Vendetta Live Music",
    locale: "es_MX",
    type: "website",
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "¡Feliz Año Nuevo 2027! — Vendetta Live Music",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "¡Feliz Año Nuevo 2027! — Vendetta Live Music",
    description:
      "Gracias por tu preferencia y por vivir la música en vivo con nosotros.",
    images: [OG_IMAGE_URL],
  },
}

export default function FelizAnoNuevoPage() {
  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#07080D] text-white">
      <RockBackground />

      <main className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-4 py-14 sm:px-6 sm:py-20">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-[#6F0D2B]/60 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-amber-200">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          2026 · 2027 · Mensaje Especial
        </div>

        <div className="w-full overflow-hidden rounded-2xl border border-amber-300/25 bg-black/50 shadow-2xl shadow-black/70">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/og/vendetta-feliz-ano-nuevo-2027.jpg?v=20270101"
            alt="¡Feliz Año Nuevo 2027! — Vendetta Live Music"
            className="h-auto w-full object-cover"
          />
        </div>

        <div className="mt-8 w-full rounded-2xl border border-white/10 bg-zinc-950/80 p-6 text-center backdrop-blur-md sm:p-10">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/30 bg-[#6F0D2B]/70 text-amber-200">
            <HeartHandshake className="h-6 w-6" />
          </div>

          <h1 className="font-heading text-2xl font-black tracking-tight text-white sm:text-4xl">
            Gracias por ser parte de nuestra música
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
            Cerramos el año agradeciendo profundamente a quienes nos abrieron las puertas de sus bodas, eventos corporativos y celebraciones, y a cada músico, vocalista e ingeniero que deja el alma en el escenario con <strong className="text-white">Vendetta</strong>.
          </p>

          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-amber-100/90">
            Que este 2027 venga cargado de salud, proyectos increíbles y noches inolvidables con Pop &amp; Rock 100% en vivo.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              className="h-auto w-full min-w-0 whitespace-normal bg-[#6F0D2B] px-5 py-3 text-center font-bold leading-tight text-white hover:bg-[#891337] sm:w-auto"
            >
              <Link href="/cotizar" className="inline-flex items-center justify-center gap-2">
                <span>Cotizar 2027</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              className="h-auto w-full min-w-0 whitespace-normal border-white/20 bg-white/5 px-5 py-3 text-center font-semibold leading-tight text-white hover:bg-white/10 sm:w-auto"
            >
              <Link href="/repertorio" className="inline-flex items-center justify-center gap-2">
                <Music2 className="h-4 w-4 shrink-0 text-amber-300" />
                <span>Ver Repertorio</span>
              </Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
