import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Volume2, Cpu, Music2, Star, Clock, ChevronRight, Zap, Loader2, MapPin, Activity, Flame, Radio, Disc3
} from "lucide-react"
import { UpcomingGigs } from "@/components/public/UpcomingGigs"
import { PaquetesSection } from "@/components/public/PaquetesSection"
import { NeonBorder } from "@/components/public/NeonBorder"
import { TrackedCtaLink } from "@/components/public/TrackedCtaLink"
import { ShieldCheck } from "lucide-react"
import { 
  ConcertAtmosphere, 
  VinylShowcase, 
  AutographWall, 
  InstagramReelsSection, 
  PhotoGallery, 
  VendettaExperience,
  MusiciansSection,
  TestimonialsScroll
} from "@/components/public/ClientVisuals"
import { Suspense } from "react"
import Image from "next/image"
import { db } from "@/lib/db"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Vendetta | Show de Pop & Rock en Vivo para Eventos y Corporativos",
  description: "Banda profesional de pop & rock en vivo en inglés y español para eventos corporativos, cumpleaños, festivales y fiestas privadas en Metepec, Toluca, Valle de Bravo, CDMX, Cuernavaca y Querétaro. Experiencia real de concierto.",
  keywords: [
    "show pop rock en vivo", 
    "banda para eventos corporativos", 
    "musica en vivo metepec toluca", 
    "happening musical eventos cdmx", 
    "banda de rock para fiestas de cumpleaños", 
    "musica para eventos valle de bravo avandaro",
    "banda en vivo cuernavaca queretaro"
  ],
  alternates: {
    canonical: '/',
  },
  verification: {
    google: 'xjvpyyI3SwGAqhLJVUhNf23uPakHwn4fkJ82NMkpNpY',
  },
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    other: [
      {
        rel: 'image_src',
        url: 'https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3',
      },
    ],
  },
  openGraph: {
    title: "Vendetta | Show de Pop & Rock en Vivo para Eventos y Corporativos",
    description: "Banda profesional de pop & rock en vivo para eventos corporativos, cumpleaños, festivales y celebraciones en Metepec, Toluca, CDMX, Valle de Bravo, Cuernavaca y Querétaro.",
    url: 'https://vendetta.mx',
    siteName: 'Vendetta Live Music',
    images: [
      {
        url: 'https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3',
        secureUrl: 'https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3',
        width: 1200,
        height: 630,
        alt: 'Banda de pop y rock en vivo Vendetta',
        type: 'image/jpeg',
      },
    ],
    locale: 'es_MX',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Vendetta | Show de Pop & Rock en Vivo',
    description: 'La mejor experiencia musical en vivo para eventos corporativos, cumpleaños y fiestas privadas.',
    images: ['https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3'],
  },
}

// ISR: Revalidar cada 120 segundos. El primer render se guarda en memoria y se sirve
// en <25ms a todos los visitantes subsecuentes sin golpear SQLite. Los cambios desde
// el panel admin invalidan la caché al instante mediante revalidatePath('/').
export const revalidate = 120

export default async function HomePage() {
  // Carga concurrente paralela (Zero Waterfall) de toda la información requerida
  const [config, allMedia, liveDbReviews, liveMusicians, dbPackages] = await Promise.all([
    db.globalConfig.findUnique({ where: { id: "vendetta_config" } }),
    db.siteMedia.findMany(),
    db.review.findMany({ 
      where: { status: "approved" }, 
      orderBy: { createdAt: "desc" } 
    }),
    db.publicBandMember.findMany({
      orderBy: { order: "asc" }
    }),
    db.package.findMany({
      where: { NOT: { isCustom: true } },
      include: { serviceItems: { orderBy: { order: "asc" } } },
      orderBy: { baseCostPerHour: "asc" }
    })
  ])

  const mediaMap = {
    hero: allMedia.find((m: any) => m.section === "hero")?.url || "https://images.unsplash.com/photo-1468359601543-843bfaef291a?q=80&w=2074&auto=format&fit=crop",
    mentiras: allMedia.find((m: any) => m.section === "mentiras")?.url || "/images/shows/mentiras.jpg",
    arma_tu_show: allMedia.find((m: any) => m.section === "arma_tu_show")?.url || "/images/shows/arma-tu-show.jpg",
    video_home: allMedia.find((m: any) => m.section === "video_home")?.url || "",
    reels: allMedia.filter((m: any) => (m.section === "reels" || m.section === "instagram") && m.url),
    galeria: allMedia
      .filter((m: any) => m.section === "galeria" && m.url && !m.url.includes("_n.jpg"))
      .map((m: any) => m.url as string),
  }

  return (
    <div className="flex flex-col min-h-screen w-full relative">
      <NeonBorder />
      <ConcertAtmosphere />

      {/* -- HERO ---------------------------------------------------------- */}
      <section id="inicio" className="relative min-h-screen lg:min-h-screen flex items-center justify-start overflow-hidden bg-gradient-to-br from-[#07080D] via-[#15152B] to-[#42112D] pt-24 pb-12 lg:py-0">
        {/* Dynamic Aurora lighting beams in background */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="aurora-layer-1 -top-20 left-10 animate-aurora-drift opacity-70" />
          <div className="aurora-layer-2 bottom-10 right-20 animate-aurora-reverse opacity-60" />
          <div className="aurora-layer-3 top-1/2 left-1/3 opacity-40" />
          <div className="absolute inset-0 stage-grid-overlay opacity-30" />
        </div>

        {/* Unsplash Background Atmosphere (Desktop only via CSS background - completely excluded from mobile payload) */}
        {mediaMap.hero && (
          <div 
            className="absolute inset-0 z-0 pointer-events-none opacity-20 mix-blend-overlay hidden lg:block bg-cover bg-center"
            style={{ backgroundImage: `url(${mediaMap.hero})` }}
          />
        )}

        {/* Background Image Container - Desktop (>=lg) */}
        <div className="absolute right-0 top-0 bottom-0 w-full lg:w-[62%] xl:w-[66%] 2xl:w-[70%] z-0 select-none pointer-events-none hidden lg:block">
          <Image
            src="/images/vendetta-web-assets/vendetta-hero-ultra-4k.webp"
            alt="Banda de pop y rock en vivo Vendetta para eventos sociales y bodas"
            fill
            quality={75}
            sizes="(min-width: 1024px) 66vw, 1200px"
            className="opacity-95 object-contain object-right"
          />
          {/* Smooth gradient blend into Midnight Stage background */}
          <div className="absolute inset-y-0 left-0 w-44 bg-gradient-to-r from-[#07080D] via-[#07080D]/85 to-transparent z-10" />
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#07080D]/90 via-[#07080D]/50 to-transparent z-10" />
          <div className="absolute inset-x-0 bottom-0 h-20 sm:h-24 bg-gradient-to-t from-[#07080D] to-transparent z-10" />
        </div>

        <div className="container relative z-20 px-4 md:px-8 lg:px-16 mx-auto flex items-center w-full">
          <div className="w-full lg:max-w-[480px] xl:max-w-[540px] 2xl:max-w-[600px] text-left flex flex-col items-start pt-6 lg:pt-0">
            {/* Amplifier Pilot Light & Season Pill */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/15 bg-white/5 backdrop-blur-md text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[#F2F0EB] mb-4 animate-hero-line-1 max-w-full flex-wrap">
              <span className="w-2.5 h-2.5 rounded-full amp-jewel-ruby shrink-0" />
              <span>POP &amp; ROCK 100% EN VIVO • BODAS &amp; CORPORATIVOS</span>
            </div>
            
            <h1 className="font-sans font-black uppercase text-left tracking-tight leading-[0.95] text-[clamp(1.75rem,7vw,4.2rem)] mb-6 select-none drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] max-w-full break-words">
              {/* Texto semántico accesible para motores de búsqueda */}
              <span className="sr-only">
                Vendetta Live Music | Show de Pop & Rock en Vivo y Happenings para Eventos Corporativos, Cumpleaños, Festivales y Fiestas Privadas en Metepec, Toluca, Valle de Bravo, CDMX, Cuernavaca y Querétaro
              </span>
              <span className="block animate-hero-line-1 sm:whitespace-nowrap">
                <span className="text-[#F2F0EB]">EL </span>
                <span className="text-gradient-encore">SOUNDTRACK</span>
              </span>
              <span className="block text-[#F2F0EB] mt-1.5 sm:mt-2 animate-hero-line-2 lg:whitespace-nowrap">
                <span className="block lg:inline">DE TU MEJOR </span>
                <span className="block lg:inline">NOCHE</span>
              </span>
            </h1>

            {/* Dedicated mobile photo: HD framing with ALL 5 band members completely visible - LCP ELEMENT */}
            <div className="w-full relative my-5 rounded-3xl overflow-hidden aspect-[16/9] border border-white/20 shadow-2xl lg:hidden backdrop-blur-xl">
              <Image
                src="/images/vendetta-web-assets/vendetta-hero-mobile-384.webp"
                alt="Show de pop y rock en vivo Vendetta para eventos corporativos, cumpleaños y fiestas privadas"
                fill
                priority={true}
                fetchPriority="high"
                unoptimized
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07080D]/70 via-transparent to-transparent pointer-events-none" />
            </div>

            <div className="animate-hero-cta flex flex-col items-start w-full">
              <p className="text-sm md:text-base text-[#F2F0EB]/85 max-w-lg mb-7 md:mb-8 font-sans font-normal leading-relaxed text-left">
                Banda de pop &amp; rock 100% en vivo en inglés y español con sonido de festival y metales para <strong>bodas, eventos corporativos, cumpleaños y fiestas privadas</strong>.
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
                <a href="#paquetes" className="w-full sm:w-auto">
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full sm:w-auto font-sans font-semibold text-xs md:text-sm px-7 h-12 md:h-14 rounded-xl uppercase tracking-wider glass-card hover:bg-white/10 text-[#F2F0EB] flex items-center justify-center gap-2 border border-white/20 hover:border-[#FF5A5F]/50 transition-all duration-300 cursor-pointer"
                  >
                    VER FORMATOS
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
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Propuesta formal por WhatsApp · Sin compromiso
                </span>
              </div>

              <div className="mt-7 md:mt-9 space-y-1.5">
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
                  Cobertura extendida para bodas en haciendas y eventos corporativos: Avándaro, Cuernavaca, Tepoztlán, Malinalco, Ixtapan de la Sal, Querétaro, San Miguel de Allende y Puebla.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* -- BANDA DE CONFIANZA INMEDIATA (PRUEBA SOCIAL ABOVE-THE-SCROLL) -- */}
      <section className="relative z-20 bg-[#07080D] border-y border-white/10 py-6">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-6xl mx-auto">
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2">
              <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
                ★★★★★ <span className="text-white/50 font-normal ml-1">Boda en Avándaro</span>
              </div>
              <p className="text-xs text-[#F2F0EB]/85 leading-relaxed">
                &ldquo;Todos nuestros invitados terminaron en la pista cantando a todo pulmón con energía de concierto real.&rdquo;
              </p>
              <span className="text-[11px] font-bold text-[#FF5A5F]">Sofía &amp; Alejandro</span>
            </div>
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2">
              <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
                ★★★★★ <span className="text-white/50 font-normal ml-1">Gala Empresarial CDMX</span>
              </div>
              <p className="text-xs text-[#F2F0EB]/85 leading-relaxed">
                &ldquo;Nivel técnico altísimo, facturación impecable y conexión inmediata con toda la audiencia corporativa.&rdquo;
              </p>
              <span className="text-[11px] font-bold text-[#FF5A5F]">Lic. Roberto Galindo · WTC</span>
            </div>
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2">
              <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
                ★★★★★ <span className="text-white/50 font-normal ml-1">Fiesta Privada Metepec</span>
              </div>
              <p className="text-xs text-[#F2F0EB]/85 leading-relaxed">
                &ldquo;Sonido brutal, puntualidad y un repertorio 80s–2000s que no dejó sentarse a nadie.&rdquo;
              </p>
              <span className="text-[11px] font-bold text-[#FF5A5F]">Mariana Treviño</span>
            </div>
          </div>
        </div>
      </section>

      {/* -- PAQUETES ------------------------------------------------------- */}
      <PaquetesSection 
        dbPackages={dbPackages as any} 
        adminWhatsapp={config?.adminWhatsapp || process.env.ADMIN_WHATSAPP_NUMBER || process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || process.env.NEXT_PUBLIC_ADMIN_WA || null}
      />

      {/* -- VENDETTA EXPERIENCE ------------------------------------------- */}
      <VendettaExperience />

      {/* -- VIDEO DEMO REEL (OCULTO TEMPORALMENTE) ------------------------ */}
      {/* {mediaMap.video_home && <VideoSection videoUrl={mediaMap.video_home} />} */}
      {/* {!mediaMap.video_home && <VideoSection />} */}

      {/* -- INSTAGRAM LIVE REELS ------------------------------------------ */}
      <InstagramReelsSection reels={mediaMap.reels} />

      {/* -- TRIBUTO MENTIRAS HERO ------------------------------------------ */}
      <section 
        className="relative py-32 overflow-hidden bg-gradient-to-b from-[#0E0E1A] via-[#2D0F22]/90 to-[#0B0B14]"
      >
        {/* Máscara de mezcla de gradiente para transición suave */}
        <div className="section-blend-top bg-gradient-to-b from-[#0E0E1A] to-transparent" />

        {/* Glow de concierto detrás del contenido */}
        <div className="absolute top-1/2 left-1/4 -translate-y-1/2 w-[500px] h-[500px] bg-[#6F0D2B]/25 rounded-full blur-[140px] pointer-events-none" />
        <div className="absolute bottom-10 right-1/4 w-[400px] h-[400px] bg-[#FF5A5F]/15 rounded-full blur-[120px] pointer-events-none" />

        <div className="container mx-auto px-4 flex flex-col lg:flex-row items-center gap-16 relative z-10">
          <div className="lg:w-1/2 relative">
            <div className="absolute -inset-4 bg-gradient-to-r from-[#6F0D2B]/30 to-[#FF5A5F]/20 blur-3xl animate-pulse" />
            <div className="relative aspect-video rounded-3xl overflow-hidden glass-card border border-white/15 shadow-2xl shadow-black/80">
              <Image 
                src={mediaMap.mentiras}
                alt="Show Tributo Mentiras por Vendetta - Pop & Rock en vivo"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07080D]/90 via-transparent to-transparent" />
              <div className="absolute bottom-6 left-6 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-[#6F0D2B] to-[#FF5A5F] text-[#F2F0EB] text-[11px] font-bold uppercase tracking-widest shadow-lg">
                🔥 Estreno Exclusivo
              </div>
            </div>
          </div>
          <div className="lg:w-1/2 text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#FF5A5F]/30 bg-[#6F0D2B]/20 text-[#FF5A5F] font-bold uppercase tracking-wider text-xs mb-4 max-w-full flex-wrap">
              <span className="w-2.5 h-2.5 rounded-full amp-jewel-amber shrink-0" />
              <span>HOMENAJE OFICIAL • 80s POP</span>
            </div>
            <h2 className="text-3xl sm:text-5xl md:text-6xl font-heading font-black text-white uppercase tracking-tight leading-tight md:leading-none mb-6 break-words max-w-full">
              Tributo <br />
              <span className="text-gradient-encore italic pr-4">Mentiras</span>
            </h2>
            <p className="text-[#F2F0EB]/80 text-lg mb-8 leading-relaxed max-w-xl font-normal">
              Revive la época dorada del pop en español con nuestro show homenaje a &quot;Mentiras&quot;. Un concierto electrizante en vivo que pondrá a todos a cantar de principio a fin.
            </p>
            <TrackedCtaLink
              href="/cotizar?motivo=Tributo+Mentiras"
              eventName="cta_quote_click"
              eventParams={{ location: "tributo_mentiras" }}
            >
              <Button size="lg" className="h-14 px-8 font-bold gap-2 text-base cursor-pointer bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] text-[#F2F0EB] hover:opacity-95 shadow-xl shadow-[#6F0D2B]/30 rounded-2xl">
                Cotizar Tributo Mentiras <ChevronRight className="w-5 h-5" />
              </Button>
            </TrackedCtaLink>
          </div>
        </div>

        {/* Máscara de mezcla de gradiente para transición suave hacia servicios */}
        <div className="section-blend-bottom bg-gradient-to-t from-[#0B0B14] to-transparent" />
      </section>

      {/* -- CERTIFICADOS DE CALIDAD (SERVICIOS - BENTO CARDS) ------------- */}
      <section 
        id="servicios" 
        className="py-28 bg-[#0B0B14] relative overflow-hidden"
      >
        {/* Aurora stage effects */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="aurora-layer-1 -top-32 left-1/4 animate-aurora-drift opacity-45" />
          <div className="aurora-layer-2 bottom-10 right-1/4 animate-aurora-reverse opacity-40" />
          <div className="absolute inset-0 stage-grid-overlay opacity-30" />
        </div>

        {/* Máscara de mezcla de gradiente para transición suave */}
        <div className="section-blend-top bg-gradient-to-b from-[#0B0B14] to-transparent" />

        <div className="container mx-auto px-4 relative z-10">
          <div className="text-center mb-16">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#FF5A5F]/30 bg-[#6F0D2B]/20 text-[#FF5A5F] font-bold text-xs uppercase tracking-wider mb-6 shadow-lg shadow-[#6F0D2B]/20 max-w-full flex-wrap justify-center">
              <span className="w-2.5 h-2.5 rounded-full amp-jewel-ruby shrink-0" />
              <span>ESTÁNDAR VENDETTA • BENTO SHOWCASE</span>
            </div>
            <h2 className="font-heading font-black text-3xl sm:text-5xl md:text-7xl tracking-tighter mb-4 leading-tight md:leading-none uppercase text-white break-words max-w-full">
              Show de Épocas <br /> <span className="text-gradient-encore italic">Pop & Rock</span>
            </h2>
            <p className="text-[#F2F0EB]/70 max-w-lg mx-auto font-normal text-base">
              No somos un grupo convencional. Somos una experiencia de concierto en vivo diseñada para romper esquemas.
            </p>
          </div>

          {/* -- BENTO GRID CON FOTOS DE CONCIERTO -- */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto mb-16">
            
            {/* Bento Card 1: HERO BENTO (Spans 2 cols, 2 rows on lg) */}
            <div className="lg:col-span-2 lg:row-span-2 rounded-3xl p-8 sm:p-10 border-2 border-white/20 bg-black/60 relative overflow-hidden flex flex-col justify-between group shadow-2xl glass-card-hover neon-live-coral">
              {/* Real Concert Photo Background */}
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-cantante-escenario.jpg"
                  alt="Voz en Escenario Vendetta"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover opacity-25 group-hover:opacity-45 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              {/* Glow ambiental */}
              <div className="absolute -top-12 -right-12 w-64 h-64 bg-[#FF5A5F]/20 rounded-full blur-3xl group-hover:bg-[#FF5A5F]/35 transition-colors pointer-events-none" />
              <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-[#6F0D2B]/30 rounded-full blur-2xl pointer-events-none" />

              <div className="relative z-10">
                <div className="flex flex-wrap items-center gap-2 mb-6">
                  <span className="px-3 py-1 rounded-full bg-[#6F0D2B]/70 border border-[#FF5A5F]/40 text-[#F2F0EB] text-[10px] font-bold uppercase tracking-widest shadow backdrop-blur-md">
                    🔥 Experiencia Insignia
                  </span>
                  <span className="px-3 py-1 rounded-full bg-black/50 border border-white/15 text-[#F2F0EB]/80 text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md">
                    80s · 90s · 2000s
                  </span>
                </div>

                <h3 className="font-heading font-black text-2xl sm:text-3xl lg:text-4xl text-white uppercase tracking-tight leading-tight mb-4 drop-shadow-md">
                  Concierto Real en Vivo <br />
                  <span className="text-gradient-encore italic">Sonido de Festival</span>
                </h3>

                <p className="text-[#F2F0EB]/90 text-sm sm:text-base leading-relaxed mb-6 font-normal">
                  Erradicamos el cliché del show de eventos tradicional: cero sombreros de foami ni dinámicas aburridas. Tocamos los mejores himnos de pop y rock en inglés y español con el pulso, las guitarras, las armonías vocales y el clímax de una banda en gira para bodas, eventos corporativos, cumpleaños VIP y fiestas privadas.
                </p>

                {/* Visualizador de Ecualizador / Soundwave Animado */}
                <div className="p-4 rounded-2xl bg-black/70 border border-white/15 backdrop-blur-md mb-6">
                  <div className="flex items-center justify-between text-[10px] uppercase font-bold text-[#FF5A5F] tracking-widest mb-3">
                    <span className="flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 animate-pulse" /> Live Sound Spectrum
                    </span>
                    <span className="font-mono text-white/60">48kHz · 24-bit Hi-Fi</span>
                  </div>
                  <div className="flex items-end gap-1.5 h-12 w-full pt-2">
                    {[
                      "animate-vu-1", "animate-vu-2", "animate-vu-3", "animate-vu-1", 
                      "animate-vu-2", "animate-vu-1", "animate-vu-3", "animate-vu-2",
                      "animate-vu-1", "animate-vu-3", "animate-vu-2", "animate-vu-1",
                      "animate-vu-3", "animate-vu-2", "animate-vu-1", "animate-vu-2"
                    ].map((anim, idx) => (
                      <div 
                        key={idx} 
                        className={`flex-1 rounded-t-sm bg-gradient-to-t from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] ${anim}`}
                        style={{ minHeight: "15%" }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative z-10 pt-6 border-t border-white/15 flex items-center justify-between text-xs text-[#F2F0EB]/80 font-medium">
                <span>Garantía de Pista Encendida</span>
                <span className="text-[#FF5A5F] font-bold uppercase tracking-wider flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 fill-[#FF5A5F]" /> 100% Directo
                </span>
              </div>
            </div>

            {/* Bento Card 2: Audio Pro Line Array con Foto */}
            <div className="rounded-3xl p-6 border border-white/15 bg-black/50 backdrop-blur-md relative overflow-hidden flex flex-col justify-between group glass-card-hover">
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-musica-corporativo.jpg"
                  alt="Evento Corporativo Vendetta"
                  fill
                  sizes="(max-width: 768px) 100vw, 25vw"
                  className="object-cover opacity-20 group-hover:opacity-35 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              <div className="relative z-10">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#6F0D2B]/60 to-[#FF5A5F]/30 border border-white/20 flex items-center justify-center mb-6 group-hover:scale-105 transition-transform shadow-lg backdrop-blur-md">
                  <Volume2 className="w-6 h-6 text-[#FF5A5F]" />
                </div>
                <h4 className="font-bold text-white text-lg mb-2 uppercase tracking-tight group-hover:text-[#FF5A5F] transition-colors">
                  Audio Pro Line Array
                </h4>
                <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed font-normal">
                  Sistemas Electro-Voice de tiro largo y consolas digitales para un impacto sonoro claro y sin saturación.
                </p>
              </div>
              <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-white/60">
                <span>SPL: 128 dB MAX</span>
                <span className="text-emerald-400 font-bold">CRYSTAL CLEAR</span>
              </div>
            </div>

            {/* Bento Card 3: Monitoreo In-Ear con Foto */}
            <div className="rounded-3xl p-6 border border-white/15 bg-black/50 backdrop-blur-md relative overflow-hidden flex flex-col justify-between group glass-card-hover">
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-vocalista-grupo.jpg"
                  alt="Vocalistas Vendetta"
                  fill
                  sizes="(max-width: 768px) 100vw, 25vw"
                  className="object-cover opacity-20 group-hover:opacity-35 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              <div className="relative z-10">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7777FF]/40 to-[#20D5E5]/30 border border-white/20 flex items-center justify-center mb-6 group-hover:scale-105 transition-transform shadow-lg backdrop-blur-md">
                  <Cpu className="w-6 h-6 text-[#20D5E5]" />
                </div>
                <h4 className="font-bold text-white text-lg mb-2 uppercase tracking-tight group-hover:text-[#20D5E5] transition-colors">
                  In-Ear & Cero Ruido
                </h4>
                <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed font-normal">
                  Monitoreo inalámbrico profesional. Eliminamos monitores ruidosos en el piso: el salón suena impecable.
                </p>
              </div>
              <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-white/60">
                <span>STAGE NOISE: 0 dB</span>
                <span className="text-[#20D5E5] font-bold">WIRELESS</span>
              </div>
            </div>

            {/* Bento Card 4: Iluminación Robótica con Foto */}
            <div className="rounded-3xl p-6 border border-white/15 bg-black/50 backdrop-blur-md relative overflow-hidden flex flex-col justify-between group glass-card-hover">
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-trompetista-show.jpg"
                  alt="Trompeta e Iluminación Vendetta"
                  fill
                  sizes="(max-width: 768px) 100vw, 25vw"
                  className="object-cover opacity-20 group-hover:opacity-35 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              <div className="relative z-10">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/40 to-[#FF5A5F]/30 border border-white/20 flex items-center justify-center mb-6 group-hover:scale-105 transition-transform shadow-lg backdrop-blur-md">
                  <Zap className="w-6 h-6 text-amber-400" />
                </div>
                <h4 className="font-bold text-white text-lg mb-2 uppercase tracking-tight group-hover:text-amber-400 transition-colors">
                  Robótica & Atmósfera
                </h4>
                <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed font-normal">
                  Cabezas móviles beam, wash y barras perimetrales coreografiadas en vivo con cada cambio de tema.
                </p>
              </div>
              <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-white/60">
                <span>DMX SYNC 512</span>
                <span className="text-amber-400 font-bold">CONCERT LEVEL</span>
              </div>
            </div>

            {/* Bento Card 5: Backline Boutique con Foto */}
            <div className="rounded-3xl p-6 border border-white/15 bg-black/50 backdrop-blur-md relative overflow-hidden flex flex-col justify-between group glass-card-hover">
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-saxofonista-metales.jpg"
                  alt="Saxofón y Metales Vendetta"
                  fill
                  sizes="(max-width: 768px) 100vw, 25vw"
                  className="object-cover opacity-20 group-hover:opacity-35 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              <div className="relative z-10">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#6F0D2B]/50 to-[#A91D4D]/30 border border-white/20 flex items-center justify-center mb-6 group-hover:scale-105 transition-transform shadow-lg backdrop-blur-md">
                  <Music2 className="w-6 h-6 text-[#FF5A5F]" />
                </div>
                <h4 className="font-bold text-white text-lg mb-2 uppercase tracking-tight group-hover:text-[#FF5A5F] transition-colors">
                  Backline de Gira
                </h4>
                <p className="text-xs sm:text-sm text-[#F2F0EB]/80 leading-relaxed font-normal">
                  Batería acústica microfoneada, sintetizadores analógicos, guitarras Fender / Gibson y bajos de precisión.
                </p>
              </div>
              <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-white/60">
                <span>BOUTIQUE GEAR</span>
                <span className="text-[#FF5A5F] font-bold">100% PRO</span>
              </div>
            </div>

            {/* Bento Card 6: Logística & Timeline Cronometrado (lg:col-span-2) */}
            <div className="lg:col-span-2 rounded-3xl p-8 border border-white/15 bg-black/50 backdrop-blur-md relative overflow-hidden flex flex-col justify-between group glass-card-hover">
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-grupo-musical-animacion.jpg"
                  alt="Animación y Logística Vendetta"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover opacity-20 group-hover:opacity-35 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              <div className="relative z-10">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#6F0D2B]/40 border border-[#FF5A5F]/40 flex items-center justify-center backdrop-blur-md">
                      <Clock className="w-5 h-5 text-[#FF5A5F]" />
                    </div>
                    <h4 className="font-bold text-white text-lg uppercase tracking-tight">
                      Logística Impecable & Cero Estrés
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#FF5A5F] px-2.5 py-1 rounded bg-[#6F0D2B]/30 border border-[#FF5A5F]/40 backdrop-blur-md">
                    COORDINACIÓN LOGÍSTICA
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#F2F0EB]/80 mb-6 font-normal">
                  Nos adaptamos al itinerario de tu evento. Coordinamos directamente con tu wedding planner, el recinto o contigo para un montaje profesional y prueba de sonido en el horario acordado.
                </p>

                {/* Timeline Visual en Línea */}
                <div className="grid grid-cols-4 gap-2 pt-2">
                  <div className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-center backdrop-blur-md">
                    <div className="text-[10px] font-mono text-[#FF5A5F] font-bold">COORDINACIÓN</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">Horario Previo</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-center backdrop-blur-md">
                    <div className="text-[10px] font-mono text-amber-400 font-bold">SOUNDCHECK</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">Calibración</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/60 border border-white/10 text-center backdrop-blur-md">
                    <div className="text-[10px] font-mono text-emerald-400 font-bold">SHOWTIME</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">Concierto</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-gradient-to-r from-[#6F0D2B]/50 to-[#FF5A5F]/30 border border-[#FF5A5F]/40 text-center backdrop-blur-md">
                    <div className="text-[10px] font-mono text-[#FF5A5F] font-bold">ENCORE</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">Fiesta Total</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bento Card 7: Métrica y Prestigio (lg:col-span-2) */}
            <div className="lg:col-span-2 rounded-3xl p-8 border border-white/15 bg-black/50 backdrop-blur-md relative overflow-hidden flex flex-col sm:flex-row items-center justify-between gap-6 group glass-card-hover neon-live-cyan">
              <div className="absolute inset-0 z-0">
                <Image
                  src="/images/galeria/vendetta-concierto-pop-rock.jpg"
                  alt="Prestigio y Reputación Vendetta"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover opacity-20 group-hover:opacity-35 group-hover:scale-105 transition-all duration-700"
                  unoptimized
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/85 to-transparent" />
              </div>

              <div className="flex-1 relative z-10">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 text-[10px] font-bold uppercase tracking-wider mb-3 backdrop-blur-md">
                  <Star className="w-3 h-3 fill-amber-400" /> Reputación 5.0 Estrellas
                </div>
                <h4 className="font-bold text-white text-xl sm:text-2xl uppercase tracking-tight mb-2 drop-shadow-md">
                  +500 Eventos que Fueron Leyenda
                </h4>
                <p className="text-xs sm:text-sm text-[#F2F0EB]/80 font-normal">
                  Empresas multinacionales, bodas de ensueño y recintos icónicos respaldan nuestra trayectoria en todo México.
                </p>
              </div>
              <div className="shrink-0 flex sm:flex-col items-center justify-center p-5 rounded-2xl bg-black/70 border border-white/15 text-center w-full sm:w-auto relative z-10 backdrop-blur-md">
                <div className="text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-[#FF5A5F] to-amber-300">
                  100%
                </div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#F2F0EB]/70 mt-1">
                  Recomendados
                </div>
              </div>
            </div>

          </div>

          {/* -- VINYL SHOWCASE TOCADISCOS INTERACTIVO -- */}
          <div id="reproductor" className="w-full scroll-mt-24 md:scroll-mt-28">
            <VinylShowcase />
          </div>

        </div>

        {/* Máscara de mezcla de gradiente para transición suave */}
        <div className="section-blend-bottom bg-gradient-to-t from-[#15152B] to-transparent" />
      </section>



      {/* -- MÚSICOS (NOSOTROS) ------------------------------------------- */}
      <MusiciansSection musicians={liveMusicians} />

      {/* -- PRÓXIMAS FECHAS ------------------------------------------------ */}
      <Suspense fallback={
        <section className="py-24 bg-gradient-to-b from-[#0E0E1A] to-[#120F24]">
          <div className="container mx-auto px-4 text-center">
            <div className="inline-flex items-center gap-2 text-[#FF5A5F]/60 text-xs font-bold uppercase tracking-widest animate-pulse">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando próximas fechas...
            </div>
          </div>
        </section>
      }>
        <UpcomingGigs />
      </Suspense>

      {/* -- SALÓN DE LA FAMA • PARED DE AUTÓGRAFOS ------------------------ */}
      <AutographWall />

      {/* -- GALERÍA DE FOTOS ----------------------------------------------- */}
      <PhotoGallery images={mediaMap.galeria} />

      {/* -- TESTIMONIOS EN SCROLL HORIZONTAL ------------------------------- */}
      <TestimonialsScroll reviews={liveDbReviews} />

      {/* -- CTA FINAL ------------------------------------------------------ */}
      <section 
        className="py-36 relative overflow-hidden bg-gradient-to-b from-[#0B0B14] via-[#42112D]/80 to-[#07080D]"
      >
        {/* Máscara de mezcla de gradiente para transición suave */}
        <div className="section-blend-top bg-gradient-to-b from-[#0B0B14] to-transparent" />

        {/* Glow y ambiente de concierto */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[500px] bg-[#6F0D2B]/30 rounded-full blur-[150px]" />
          <div className="absolute top-0 right-1/4 w-[400px] h-[400px] bg-[#FF5A5F]/20 rounded-full blur-[120px]" />
        </div>

        <div className="absolute inset-0 z-0">
          <Image
            src="https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=1600&auto=format&fit=crop"
            alt="Concierto en vivo Vendetta - La mejor energía para tu fiesta"
            fill
            sizes="100vw"
            className="object-cover opacity-15 mix-blend-overlay"
          />
        </div>

        <div className="container mx-auto px-4 text-center relative z-10">
          <h2 className="font-heading font-black text-3xl sm:text-5xl md:text-7xl uppercase tracking-tighter mb-8 text-white leading-tight md:leading-none break-words max-w-full">
            Haz que tu evento <br />
            sea <span className="text-gradient-encore italic">Leyenda</span>
          </h2>
          <p className="text-[#F2F0EB]/85 max-w-2xl mx-auto mb-12 text-lg md:text-xl font-normal">
            Estamos listos para transformar tu celebración en un concierto inolvidable. <br />
            <span className="text-[#FF5A5F] font-bold">Agenda abierta 2026:</span> Asegura tu fecha antes de que se agote.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
             <TrackedCtaLink
                href="/cotizar"
                eventName="cta_quote_click"
                eventParams={{ location: "footer_cta" }}
              >
                <Button size="lg" className="h-16 px-12 rounded-2xl font-bold text-xl shadow-2xl shadow-[#6F0D2B]/50 gap-3 bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] text-[#F2F0EB] hover:opacity-95 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer">
                  <Zap className="w-6 h-6 fill-[#F2F0EB] text-[#F2F0EB]" /> Cotizar Mi Fecha
                </Button>
              </TrackedCtaLink>
          </div>
        </div>

        {/* Máscara de mezcla de gradiente para transición suave hacia el footer */}
        <div className="section-blend-bottom bg-gradient-to-t from-[#07080D] to-transparent" />
      </section>
    </div>
  )
}
