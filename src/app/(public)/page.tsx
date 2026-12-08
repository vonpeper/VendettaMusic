import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Volume2,
  Music2,
  Star,
  Clock,
  ChevronRight,
  Zap,
  Loader2,
  MapPin,
  ShieldCheck,
  Award,
} from "lucide-react"
import { UpcomingGigs } from "@/components/public/UpcomingGigs"
import { PaquetesSection } from "@/components/public/PaquetesSection"
import { NeonBorder } from "@/components/public/NeonBorder"
import { TrackedCtaLink } from "@/components/public/TrackedCtaLink"
import { PublicFaqSection } from "@/components/public/PublicFaqSection"
import {
  ConcertAtmosphere,
  VinylShowcase,
  InstagramReelsSection,
  PhotoGallery,
  MusiciansSection,
} from "@/components/public/ClientVisuals"
import { Suspense } from "react"
import Image from "next/image"
import { db } from "@/lib/db"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Vendetta | Banda Pop & Rock en Vivo para Bodas, Corporativos y Fiestas",
  description:
    "Banda profesional de pop & rock 100% en vivo en inglés y español para bodas, eventos corporativos y fiestas privadas en CDMX, Metepec, Toluca, Valle de Bravo, Cuernavaca, Querétaro y San Miguel de Allende.",
  keywords: [
    "banda pop rock en vivo",
    "banda para bodas cdmx metepec toluca",
    "musica en vivo eventos corporativos",
    "banda en vivo valle de bravo avandaro",
    "musica para bodas cuernavaca queretaro san miguel de allende",
  ],
  alternates: {
    canonical: "/",
  },
  verification: {
    google: "xjvpyyI3SwGAqhLJVUhNf23uPakHwn4fkJ82NMkpNpY",
  },
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    other: [
      {
        rel: "image_src",
        url: "https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3",
      },
    ],
  },
  openGraph: {
    title: "Vendetta | Banda Pop & Rock en Vivo para Bodas y Corporativos",
    description:
      "Música 100% en vivo con sonido de festival en CDMX, Metepec, Toluca, Valle de Bravo, Cuernavaca, Querétaro y San Miguel de Allende.",
    url: "https://vendetta.mx",
    siteName: "Vendetta Live Music",
    images: [
      {
        url: "https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3",
        secureUrl: "https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3",
        width: 1200,
        height: 630,
        alt: "Banda de pop y rock en vivo Vendetta",
        type: "image/jpeg",
      },
    ],
    locale: "es_MX",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vendetta | Show de Pop & Rock en Vivo",
    description: "Experiencia musical en vivo para bodas, eventos corporativos y fiestas privadas.",
    images: ["https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3"],
  },
}

export const revalidate = 120

const FALLBACK_TESTIMONIALS = [
  {
    id: "t1",
    name: "Sofía & Alejandro",
    event: "Boda en Avándaro, Valle de Bravo",
    text: "Todos nuestros invitados terminaron en la pista cantando a todo pulmón con energía de concierto real.",
  },
  {
    id: "t2",
    name: "Lic. Roberto Galindo",
    event: "Gala Corporativa · WTC CDMX",
    text: "Nivel técnico altísimo, facturación impecable y conexión inmediata con toda nuestra audiencia empresarial.",
  },
  {
    id: "t3",
    name: "Mariana Treviño",
    event: "Fiesta Privada · Metepec",
    text: "Sonido brutal, puntualidad absoluta y un repertorio 80s–2000s que mantuvo a todos bailando de inicio a fin.",
  },
]

const TRUSTED_VENUES = [
  "WTC México (CDMX)",
  "Bruma (Valle de Bravo)",
  "Harley Davidson",
  "COMEXANE A.C.",
  "Teatro Quimera (Metepec)",
  "Bistró Mecha (Toluca)",
]

const SEO_DESTINATIONS = [
  { label: "CDMX (Polanco · Santa Fe · Lomas)", href: "/musica-para-eventos/cdmx", main: true },
  { label: "Metepec", href: "/musica-para-eventos/metepec", main: true },
  { label: "Toluca", href: "/musica-para-eventos/toluca", main: true },
  { label: "Valle de Bravo", href: "/musica-para-eventos/valle-de-bravo", main: true },
  { label: "Avándaro", href: "/musica-para-eventos/avandaro", main: false },
  { label: "Cuernavaca", href: "/musica-para-eventos/cuernavaca", main: false },
  { label: "Tepoztlán", href: "/musica-para-eventos/tepoztlan", main: false },
  { label: "Malinalco", href: "/musica-para-eventos/malinalco", main: false },
  { label: "Ixtapan de la Sal", href: "/musica-para-eventos/ixtapan-de-la-sal", main: false },
  { label: "Querétaro", href: "/musica-para-eventos/queretaro", main: false },
  { label: "San Miguel de Allende", href: "/musica-para-eventos/san-miguel-de-allende", main: false },
  { label: "Puebla", href: "/musica-para-eventos/puebla", main: false },
]

export default async function HomePage() {
  const [config, allMedia, liveDbReviews, liveMusicians, dbPackages] = await Promise.all([
    db.globalConfig.findUnique({ where: { id: "vendetta_config" } }),
    db.siteMedia.findMany(),
    db.review.findMany({
      where: { status: "approved" },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    db.publicBandMember.findMany({
      orderBy: { order: "asc" },
    }),
    db.package.findMany({
      where: { NOT: { isCustom: true } },
      include: { serviceItems: { orderBy: { order: "asc" } } },
      orderBy: { baseCostPerHour: "asc" },
    }),
  ])

  const mediaMap = {
    hero:
      allMedia.find((m: any) => m.section === "hero")?.url ||
      "https://images.unsplash.com/photo-1468359601543-843bfaef291a?q=80&w=2074&auto=format&fit=crop",
    reels: allMedia.filter((m: any) => (m.section === "reels" || m.section === "instagram") && m.url),
    galeria: allMedia
      .filter((m: any) => m.section === "galeria" && m.url && !m.url.includes("_n.jpg"))
      .map((m: any) => m.url as string),
  }

  const topTestimonials =
    liveDbReviews && liveDbReviews.length >= 3
      ? liveDbReviews.slice(0, 3).map((r: any) => ({
          id: r.id,
          name: r.name,
          event: r.event || "Evento Vendetta",
          text: r.text,
        }))
      : FALLBACK_TESTIMONIALS

  return (
    <div className="flex flex-col min-h-screen w-full relative">
      <NeonBorder />
      <ConcertAtmosphere />

      {/* 1. HERO PRINCIPAL (CLARIDAD 5s + H1 SEO SEMÁNTICO + CTA DIRECTO) */}
      <section
        id="inicio"
        className="relative min-h-screen flex items-center justify-start overflow-hidden bg-gradient-to-br from-[#07080D] via-[#15152B] to-[#42112D] pt-24 pb-12 lg:py-0"
      >
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="aurora-layer-1 -top-20 left-10 animate-aurora-drift opacity-70" />
          <div className="aurora-layer-2 bottom-10 right-20 animate-aurora-reverse opacity-60" />
          <div className="aurora-layer-3 top-1/2 left-1/3 opacity-40" />
          <div className="absolute inset-0 stage-grid-overlay opacity-30" />
        </div>

        {mediaMap.hero && (
          <div
            className="absolute inset-0 z-0 pointer-events-none opacity-20 mix-blend-overlay hidden lg:block bg-cover bg-center"
            style={{ backgroundImage: `url(${mediaMap.hero})` }}
          />
        )}

        <div className="absolute right-0 top-0 bottom-0 w-full lg:w-[62%] xl:w-[66%] 2xl:w-[70%] z-0 select-none pointer-events-none hidden lg:block">
          <Image
            src="/images/vendetta-web-assets/vendetta-hero-ultra-4k.webp"
            alt="Banda de pop y rock en vivo Vendetta para bodas y eventos corporativos"
            fill
            quality={75}
            sizes="(min-width: 1024px) 66vw, 1200px"
            className="opacity-95 object-contain object-right"
          />
          <div className="absolute inset-y-0 left-0 w-44 bg-gradient-to-r from-[#07080D] via-[#07080D]/85 to-transparent z-10" />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#07080D]/90 via-[#07080D]/50 to-transparent z-10" />
          <div className="absolute inset-x-0 bottom-0 h-20 sm:h-24 bg-gradient-to-t from-[#07080D] to-transparent z-10" />
        </div>

        <div className="container relative z-20 px-4 md:px-8 lg:px-16 mx-auto flex items-center w-full">
          <div className="w-full lg:max-w-[500px] xl:max-w-[560px] text-left flex flex-col items-start pt-6 lg:pt-0">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/15 bg-white/5 backdrop-blur-md text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[#F2F0EB] mb-4 animate-hero-line-1 max-w-full flex-wrap">
              <span className="w-2.5 h-2.5 rounded-full amp-jewel-ruby shrink-0" />
              <span>POP &amp; ROCK 100% EN VIVO · BODAS Y CORPORATIVOS</span>
            </div>

            <h1 className="font-sans font-black uppercase text-left tracking-tight leading-[0.98] mb-5 select-none drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] max-w-full break-words">
              <span className="block text-[11px] sm:text-xs font-bold tracking-[0.2em] text-[#FF5A5F] mb-2">
                BANDA DE POP &amp; ROCK EN VIVO · INGLÉS Y ESPAÑOL
              </span>
              <span className="block text-[clamp(1.75rem,6.8vw,4.1rem)] animate-hero-line-1 sm:whitespace-nowrap">
                <span className="text-[#F2F0EB]">EL </span>
                <span className="text-gradient-encore">SOUNDTRACK</span>
              </span>
              <span className="block text-[clamp(1.75rem,6.8vw,4.1rem)] text-[#F2F0EB] mt-1 sm:mt-1.5 animate-hero-line-2 lg:whitespace-nowrap">
                <span className="block lg:inline">DE TU MEJOR </span>
                <span className="block lg:inline">NOCHE</span>
              </span>
            </h1>

            <div className="w-full relative my-4 rounded-3xl overflow-hidden aspect-[16/9] border border-white/20 shadow-2xl lg:hidden backdrop-blur-xl">
              <Image
                src="/images/vendetta-web-assets/vendetta-hero-mobile-384.webp"
                alt="Show de pop y rock en vivo Vendetta para bodas, corporativos y fiestas privadas"
                fill
                priority={true}
                fetchPriority="high"
                unoptimized
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07080D]/70 via-transparent to-transparent pointer-events-none" />
            </div>

            <div className="animate-hero-cta flex flex-col items-start w-full">
              <p className="text-sm md:text-base text-[#F2F0EB]/85 max-w-lg mb-6 md:mb-7 font-sans font-normal leading-relaxed text-left">
                Energía real de festival con metales, voces estelares y producción profesional para{" "}
                <strong>bodas, eventos corporativos, cumpleaños VIP y fiestas privadas</strong>.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 w-full sm:w-auto">
                <TrackedCtaLink
                  href="/cotizar"
                  eventName="cta_quote_click"
                  eventParams={{ location: "hero" }}
                  className="w-full sm:w-auto"
                >
                  <Button
                    size="lg"
                    className="w-full sm:w-auto font-sans font-bold text-xs md:text-sm px-8 h-12 md:h-14 rounded-xl uppercase tracking-wider bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] hover:from-[#7e1032] hover:to-[#ff6d72] text-[#F2F0EB] shadow-xl shadow-[#FF5A5F]/25 hover:shadow-[#FF5A5F]/40 hover:scale-[1.02] transition-all duration-300 cursor-pointer border border-white/20"
                  >
                    COTIZAR MI FECHA (30 SEG)
                  </Button>
                </TrackedCtaLink>
                <a href="#reels" className="w-full sm:w-auto">
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full sm:w-auto font-sans font-semibold text-xs md:text-sm px-7 h-12 md:h-14 rounded-xl uppercase tracking-wider glass-card hover:bg-white/10 text-[#F2F0EB] flex items-center justify-center gap-2 border border-white/20 hover:border-[#FF5A5F]/50 transition-all duration-300 cursor-pointer"
                  >
                    VER SHOW EN VIVO
                    <ChevronRight className="w-4 h-4 text-[#FF5A5F]" />
                  </Button>
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-3 mt-4 text-[11px] text-[#F2F0EB]/75 font-medium">
                <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> 5.0 (+500 eventos)
                </span>
                <span className="text-white/25">•</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Facturación CFDI 4.0 · Propuesta por WhatsApp
                </span>
              </div>

              <div className="mt-6 md:mt-8 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[10px] md:text-xs font-sans font-bold uppercase tracking-[0.18em] text-[#F2F0EB]/85">
                  <MapPin className="w-4 h-4 text-[#FF5A5F] shrink-0" />
                  <span>CDMX</span>
                  <span className="text-[#FF5A5F] font-bold">•</span>
                  <span>METEPEC</span>
                  <span className="text-[#FF5A5F] font-bold">•</span>
                  <span>TOLUCA</span>
                  <span className="text-[#FF5A5F] font-bold">•</span>
                  <span>VALLE DE BRAVO</span>
                </div>
                <p className="text-[11px] text-[#F2F0EB]/60 max-w-lg leading-snug">
                  Bodas en haciendas y eventos corporativos también en Avándaro, Cuernavaca, Tepoztlán, Malinalco, Ixtapan de la Sal, Querétaro, San Miguel de Allende y Puebla.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. AUTORIDAD INMEDIATA: RECINTOS REALES + 3 TESTIMONIOS CLAVE */}
      <section id="testimonios" className="relative z-20 bg-[#07080D] border-y border-white/10 py-10 scroll-mt-20">
        <div className="container mx-auto px-4 max-w-6xl space-y-6">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pb-5 border-b border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/45 inline-flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#FF5A5F]" /> Respaldo en Recintos y Marcas:
            </span>
            {TRUSTED_VENUES.map((venue) => (
              <span key={venue} className="text-xs font-bold text-[#F2F0EB]/75 tracking-wide">
                {venue}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {topTestimonials.map((rev: any) => (
              <div
                key={rev.id}
                className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
                  ★★★★★ <span className="text-white/55 font-normal ml-1 truncate">{rev.event}</span>
                </div>
                <p className="text-xs text-[#F2F0EB]/85 leading-relaxed">&ldquo;{rev.text}&rdquo;</p>
                <span className="text-[11px] font-bold text-[#FF5A5F]">{rev.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. PRUEBA SENSORIAL INMEDIATA: VIDEOS REALES EN VIVO ANTES DE COTIZAR */}
      <InstagramReelsSection reels={mediaMap.reels} />

      {/* 4. PAQUETES DE SHOW (SIN FAQ ADENTRO PARA MANTENER FLUJO ÁGIL) */}
      <PaquetesSection
        dbPackages={dbPackages as any}
        adminWhatsapp={
          config?.adminWhatsapp ||
          process.env.ADMIN_WHATSAPP_NUMBER ||
          process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ||
          process.env.NEXT_PUBLIC_ADMIN_WA ||
          null
        }
        showFaq={false}
      />

      {/* 5. POR QUÉ VENDETTA + AUDIO DEMO + MÚSICOS (SIN JERGA TÉCNICA) */}
      <section id="servicios" className="py-20 md:py-24 bg-[#0B0B14] relative overflow-hidden">
        <div className="container mx-auto px-4 max-w-6xl relative z-10 space-y-14">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#FF5A5F] block mb-3">
              Experiencia de Concierto para Tu Evento
            </span>
            <h2 className="font-heading font-black text-3xl sm:text-5xl tracking-tight uppercase text-white leading-tight mb-3">
              Por Qué Eligen <span className="text-gradient-encore italic">Vendetta</span>
            </h2>
            <p className="text-[#F2F0EB]/75 text-sm sm:text-base">
              Lo que realmente define el éxito de la pista y la tranquilidad de los anfitriones.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="p-6 rounded-3xl border border-white/15 bg-black/45 backdrop-blur-md space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#6F0D2B]/40 border border-[#FF5A5F]/40 flex items-center justify-center">
                <Music2 className="w-5 h-5 text-[#FF5A5F]" />
              </div>
              <h3 className="font-bold text-white text-base uppercase tracking-tight">
                Repertorio Todas las Edades
              </h3>
              <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed">
                Himnos Pop &amp; Rock en inglés y español (80s, 90s, 2000s y Rock en tu Idioma) en bloque continuo para encender bodas y galas.
              </p>
            </div>

            <div className="p-6 rounded-3xl border border-white/15 bg-black/45 backdrop-blur-md space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#7777FF]/25 border border-[#7777FF]/40 flex items-center justify-center">
                <Volume2 className="w-5 h-5 text-[#7777FF]" />
              </div>
              <h3 className="font-bold text-white text-base uppercase tracking-tight">
                Potencia Sin Aturdir Mesas
              </h3>
              <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed">
                Audio profesional calibrado al salón o jardín con monitoreo inalámbrico interno para que la pista vibre y tus mesas puedan conversar.
              </p>
            </div>

            <div className="p-6 rounded-3xl border border-white/15 bg-black/45 backdrop-blur-md space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-400" />
              </div>
              <h3 className="font-bold text-white text-base uppercase tracking-tight">
                Coordinación Sin Estrés
              </h3>
              <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed">
                Nos coordinamos directo con tu wedding planner, hacienda u hotel para montar y calibrar antes de que lleguen tus invitados.
              </p>
            </div>

            <div className="p-6 rounded-3xl border border-white/15 bg-black/45 backdrop-blur-md space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <h3 className="font-bold text-white text-base uppercase tracking-tight">
                Contrato y Facturación CFDI
              </h3>
              <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed">
                Más de 500 eventos respaldados. Contrato digital inmediato, fecha bloqueada con 50% de anticipo y factura CFDI 4.0 empresarial.
              </p>
            </div>
          </div>

          <div id="reproductor" className="w-full scroll-mt-24">
            <VinylShowcase />
          </div>
        </div>
      </section>

      {/* 6. MÚSICOS TITULARES + GALERÍA EN VIVO + PRÓXIMAS FECHAS 2026 */}
      <MusiciansSection musicians={liveMusicians} />

      <PhotoGallery images={mediaMap.galeria} />

      <Suspense
        fallback={
          <section className="py-20 bg-[#07080D]">
            <div className="container mx-auto px-4 text-center">
              <div className="inline-flex items-center gap-2 text-[#FF5A5F]/60 text-xs font-bold uppercase tracking-widest animate-pulse">
                <Loader2 className="w-4 h-4 animate-spin" /> Cargando próximas fechas...
              </div>
            </div>
          </section>
        }
      >
        <UpcomingGigs />
      </Suspense>

      {/* 7. COBERTURA SEO LOCAL + FAQ ESTRATÉGICO ANTES DEL CIERRE */}
      <section className="py-16 md:py-20 bg-[#07080D] border-t border-white/10">
        <div className="container mx-auto px-4 max-w-5xl space-y-10">
          <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#FF5A5F]">
                <MapPin className="w-3.5 h-3.5" /> Cobertura para Bodas y Eventos Corporativos
              </div>
              <h2 className="text-2xl sm:text-3xl font-heading font-black text-white uppercase tracking-tight">
                Música Pop &amp; Rock en Vivo en tus Destinos Favoritos
              </h2>
              <p className="text-xs sm:text-sm text-[#F2F0EB]/75 leading-relaxed max-w-3xl">
                Nuestras sedes base y de mayor frecuencia son <strong>CDMX, Metepec, Toluca y Valle de Bravo</strong> (sin viáticos en zona Toluca/Metepec). También llevamos nuestra producción completa a haciendas, jardines y convenciones en todo el centro del país:
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {SEO_DESTINATIONS.map((dest) => (
                <Link
                  key={dest.href}
                  href={dest.href}
                  className={
                    dest.main
                      ? "px-3.5 py-1.5 rounded-xl bg-[#6F0D2B]/40 border border-[#FF5A5F]/40 text-xs font-bold text-white hover:bg-[#FF5A5F]/20 transition-colors"
                      : "px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-medium text-[#F2F0EB]/80 hover:border-white/30 hover:text-white transition-colors"
                  }
                >
                  {dest.label}
                </Link>
              ))}
            </div>
          </div>

          <PublicFaqSection compact />
        </div>
      </section>

      {/* 8. CTA FINAL DIRECTO A COTIZAR */}
      <section className="py-24 md:py-28 relative overflow-hidden bg-gradient-to-b from-[#07080D] via-[#42112D]/75 to-[#07080D]">
        <div className="absolute inset-0 z-0">
          <Image
            src="https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=1600&auto=format&fit=crop"
            alt="Concierto en vivo Vendetta - Bodas y eventos corporativos"
            fill
            sizes="100vw"
            className="object-cover opacity-15 mix-blend-overlay"
          />
        </div>

        <div className="container mx-auto px-4 text-center relative z-10">
          <h2 className="font-heading font-black text-3xl sm:text-5xl md:text-6xl uppercase tracking-tighter mb-6 text-white leading-tight break-words max-w-full">
            Haz que tu evento sea <span className="text-gradient-encore italic">Inolvidable</span>
          </h2>
          <p className="text-[#F2F0EB]/85 max-w-2xl mx-auto mb-10 text-base md:text-lg font-normal">
            Consulta disponibilidad para tu boda, evento corporativo o celebración en segundos y recibe tu propuesta formal por WhatsApp.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <TrackedCtaLink
              href="/cotizar"
              eventName="cta_quote_click"
              eventParams={{ location: "footer_cta" }}
            >
              <Button
                size="lg"
                className="h-14 sm:h-16 px-10 sm:px-12 rounded-2xl font-bold text-lg sm:text-xl shadow-2xl shadow-[#6F0D2B]/50 gap-3 bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] text-[#F2F0EB] hover:opacity-95 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Zap className="w-5 h-5 fill-[#F2F0EB] text-[#F2F0EB]" /> Cotizar Mi Fecha
              </Button>
            </TrackedCtaLink>
          </div>
        </div>
      </section>
    </div>
  )
}
