import { db } from "@/lib/db"
import { DirectQuoteForm } from "@/components/public/DirectQuoteForm"
import { PublicFaqSection } from "@/components/public/PublicFaqSection"
import { Metadata } from "next"
import { Sparkles, ShieldCheck, MapPin, Music, Star } from "lucide-react"

const ogImage = "https://vendetta.mx/images/opengraph-cotizar.png?v=3"

export const metadata: Metadata = {
  title: "Personaliza tu Propuesta | Vendetta Live Music",
  description:
    "Cotiza en 30 segundos tu evento con Vendetta Live Music en CDMX, Metepec, Toluca, Valle de Bravo, Cuernavaca, Querétaro y San Miguel de Allende.",
  alternates: {
    canonical: "/cotizar",
  },
  icons: {
    other: [
      {
        rel: "image_src",
        url: ogImage,
      },
    ],
  },
  openGraph: {
    title: "🎸 Cotiza tu Show en Vivo | Vendetta Live Music",
    description:
      "Personaliza tu paquete musical, verifica disponibilidad en tiempo real y recibe tu propuesta oficial por WhatsApp.",
    url: "https://vendetta.mx/cotizar",
    siteName: "Vendetta Live Music",
    locale: "es_MX",
    type: "website",
    images: [
      {
        url: ogImage,
        secureUrl: ogImage,
        width: 1200,
        height: 630,
        alt: "Cotizar Evento en Vivo - Vendetta Live Music",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "🎸 Cotiza tu Show en Vivo | Vendetta Live Music",
    description:
      "Personaliza tu paquete musical, verifica disponibilidad en tiempo real y recibe tu propuesta oficial por WhatsApp.",
    images: [ogImage],
  },
}

export const dynamic = "force-dynamic"

interface CotizarPageProps {
  searchParams?: Promise<{
    paquete?: string
    package?: string
    motivo?: string
    estado?: string
    municipio?: string
  }>
}

function getPackageSummary(rawPkg?: string | null) {
  if (!rawPkg) return null
  const p = rawPkg.toLowerCase()
  if (p.includes("essential")) {
    return {
      label: "Paquete Essential",
      subtitle: "Formato compacto 2 hrs · Ideal para fiestas privadas y bodas boutique",
    }
  }
  if (p.includes("festival")) {
    return {
      label: "Paquete Festival Premium",
      subtitle: "Escenario, templete y pantalla LED · Convenciones, bodas grandes y festivales",
    }
  }
  return {
    label: "Paquete Experience (Más Solicitado)",
    subtitle: "Full Band, audio e iluminación · Ideal para bodas, haciendas y corporativos",
  }
}

export default async function CotizarPage({ searchParams }: CotizarPageProps) {
  const resolvedParams = searchParams ? await searchParams : undefined
  const initialPackage = resolvedParams?.paquete || resolvedParams?.package || null
  const initialMotivo = resolvedParams?.motivo || null
  const initialEstado = resolvedParams?.estado || null
  const initialMunicipio = resolvedParams?.municipio || null
  const selectedPackageInfo = getPackageSummary(initialPackage)

  const config = await db.globalConfig
    .findUnique({
      where: { id: "vendetta_config" },
      select: { adminWhatsapp: true },
    })
    .catch(() => null)

  const adminWhatsapp =
    config?.adminWhatsapp ||
    process.env.ADMIN_WHATSAPP_NUMBER ||
    process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ||
    "527222417045"

  return (
    <div className="min-h-screen bg-[#070709] text-foreground pb-24 overflow-x-hidden min-w-0 max-w-full">
      {/* Header del Cotizador */}
      <section className="relative pt-28 md:pt-36 pb-10 overflow-hidden border-b border-white/10 bg-gradient-to-b from-black via-zinc-950 to-[#070709] min-w-0 max-w-full">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 md:w-[600px] h-36 bg-primary/20 blur-[120px] pointer-events-none rounded-full" />

        <div className="container mx-auto px-4 max-w-3xl text-center relative z-10 min-w-0">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-primary/40 bg-primary/10 text-primary text-xs font-black uppercase tracking-[0.18em] mb-4 shadow-sm max-w-full">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="break-words">Propuesta en 30 Segundos</span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-heading font-black text-white uppercase tracking-tight leading-tight">
            Cotiza tu Show en Vivo con <span className="text-primary italic">Vendetta</span>
          </h1>

          <p className="text-muted-foreground text-sm sm:text-base mt-3 max-w-xl mx-auto leading-relaxed">
            Verifica disponibilidad y viáticos en tiempo real y recibe tu propuesta formal por WhatsApp sin compromiso.
          </p>

          {selectedPackageInfo && (
            <div className="mt-5 inline-flex flex-col sm:flex-row items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#6F0D2B]/30 border border-[#FF5A5F]/40 text-left">
              <span className="text-xs font-black uppercase tracking-wider text-[#FF5A5F]">
                {selectedPackageInfo.label}
              </span>
              <span className="hidden sm:inline text-white/30">•</span>
              <span className="text-xs text-gray-200">{selectedPackageInfo.subtitle}</span>
            </div>
          )}

          {/* Badges rápidos de confianza y cobertura extendida */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 mt-6 text-xs text-gray-300 font-medium">
            <span className="flex items-center gap-1.5 text-amber-300 font-bold">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> 5.0 (+500 eventos)
            </span>
            <span className="text-white/20">•</span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> Facturación CFDI 4.0
            </span>
            <span className="text-white/20">•</span>
            <span className="flex items-center gap-1.5">
              <Music className="w-4 h-4 text-amber-400" /> Bodas, Corporativos &amp; Privados
            </span>
          </div>
          <p className="mt-2.5 text-[11px] text-gray-400 flex items-center justify-center gap-1.5 flex-wrap">
            <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              Sedes principales: <strong className="text-gray-200">CDMX, Metepec, Toluca y Valle de Bravo</strong> · Destinos: Cuernavaca, Tepoztlán, Malinalco, Ixtapan de la Sal, Querétaro y San Miguel de Allende.
            </span>
          </p>
        </div>
      </section>

      {/* Contenedor del Formulario Progresivo + FAQ */}
      <main className="container mx-auto px-4 max-w-2xl mt-8 min-w-0 space-y-8">
        <DirectQuoteForm
          adminWhatsapp={adminWhatsapp}
          initialPackage={initialPackage}
          initialMotivo={initialMotivo}
          initialEstado={initialEstado}
          initialMunicipio={initialMunicipio}
        />

        <PublicFaqSection compact />
      </main>
    </div>
  )
}
