import { HelpCircle, MapPin, ShieldCheck } from "lucide-react"

const FAQ_ITEMS = [
  {
    q: "¿En qué zonas tocan con mayor frecuencia?",
    a: "Nuestras sedes principales son CDMX (Polanco, Santa Fe, Lomas, Pedregal, Coyoacán), Metepec, Toluca y Valle de Bravo / Avándaro. Además viajamos continuamente a bodas y eventos corporativos en Cuernavaca, Tepoztlán, Malinalco, Ixtapan de la Sal, Querétaro, San Miguel de Allende y Puebla.",
  },
  {
    q: "¿Cómo se calculan los traslados o viáticos fuera de Toluca/Metepec?",
    a: "Los eventos en zona local Toluca/Metepec tienen $0 MXN de viáticos. Para CDMX, Valle de Bravo y destinos como Cuernavaca, Querétaro o San Miguel de Allende, nuestro cotizador calcula automáticamente la ruta exacta en base a tu municipio o enlace de Google Maps.",
  },
  {
    q: "¿Qué incluye cualquier propuesta de Vendetta?",
    a: "Banda completa de Pop & Rock 100% en vivo (2 a 4 horas de show), equipo de audio profesional, backline, microfonía inalámbrica, ingeniero en audio y staff de montaje. También podemos integrar pantalla LED, pista iluminada o templete.",
  },
  {
    q: "¿Cómo aparto fecha y emiten factura (CFDI)?",
    a: "Tu fecha queda bloqueada de inmediato con el 50% de anticipo y firma digital de contrato en línea. Sí facturamos (+IVA) para empresas, agencias y corporativos, entregando constancia de situación fiscal y factura CFDI 4.0.",
  },
  {
    q: "¿Tocan bodas y eventos corporativos además de fiestas privadas?",
    a: "Sí. Adaptamos el repertorio y el nivel de producción técnica para bodas en haciendas o jardines, convenciones corporativas, fiestas de fin de año empresariales, cumpleaños VIP (30, 40, 50 años) y festivales.",
  },
]

export function PublicFaqSection({ compact = false }: { compact?: boolean }) {
  return (
    <section className={compact ? "mt-12" : "max-w-5xl mx-auto mt-16"}>
      <div className="rounded-3xl border border-white/10 bg-black/45 backdrop-blur-xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#FF5A5F] mb-1">
              <HelpCircle className="w-3.5 h-3.5" /> Dudas Frecuentes
            </div>
            <h3 className="text-xl sm:text-2xl font-heading font-black text-white uppercase tracking-tight">
              Cobertura, Logística y Contratación
            </h3>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-full shrink-0">
            <ShieldCheck className="w-4 h-4" /> Contrato Digital + CFDI
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {FAQ_ITEMS.map((item) => (
            <div
              key={item.q}
              className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5"
            >
              <h4 className="text-sm font-bold text-white leading-snug">{item.q}</h4>
              <p className="text-xs text-[#F2F0EB]/75 leading-relaxed">{item.a}</p>
            </div>
          ))}

          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#6F0D2B]/30 to-black/60 border border-[#FF5A5F]/30 space-y-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#FF5A5F]">
              <MapPin className="w-4 h-4" /> Zonas Principales y Destinos
            </div>
            <p className="text-xs text-[#F2F0EB]/85 leading-relaxed">
              <strong className="text-white">Principales:</strong> CDMX, Toluca, Metepec y Valle de Bravo / Avándaro.
            </p>
            <p className="text-xs text-[#F2F0EB]/75 leading-relaxed">
              <strong className="text-white">Bodas &amp; Corporativos:</strong> Cuernavaca, Tepoztlán, Malinalco, Ixtapan de la Sal, Querétaro, San Miguel de Allende y Puebla.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
