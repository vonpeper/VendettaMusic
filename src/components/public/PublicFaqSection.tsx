import { HelpCircle, ShieldCheck } from "lucide-react"

const FAQ_ITEMS = [
  {
    q: "¿En qué zonas tocan con mayor frecuencia?",
    a: "Operamos sin viáticos en zona local Toluca/Metepec y viajamos continuamente a CDMX, Valle de Bravo y destinos del centro del país para bodas, eventos corporativos y fiestas privadas.",
  },
  {
    q: "¿Cómo se calculan los traslados o viáticos fuera de Toluca/Metepec?",
    a: "Los eventos en zona local Toluca/Metepec tienen $0 MXN de viáticos. Para traslados foráneos, nuestro cotizador calcula automáticamente la ruta exacta con base en tu municipio o enlace de Google Maps.",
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
  {
    q: "¿Cuentan con servicio de DJ para los intermedios del show?",
    a: "Sí, puedes incluir DJ profesional para recibir a tus invitados, cubrir los recesos de la banda y mantener la pista encendida de principio a fin sin pausas.",
  },
]

export function PublicFaqSection({ compact = false }: { compact?: boolean }) {
  return (
    <section className={compact ? "min-w-0 max-w-full" : "max-w-5xl mx-auto mt-16 min-w-0"}>
      <div className="rounded-3xl border border-white/10 bg-black/45 backdrop-blur-xl p-5 sm:p-8 shadow-2xl space-y-6 min-w-0 max-w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5 min-w-0">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#FF5A5F] mb-1">
              <HelpCircle className="w-3.5 h-3.5 shrink-0" /> Dudas Frecuentes
            </div>
            <h2 className="text-xl sm:text-2xl font-heading font-black text-white uppercase tracking-tight break-words">
              Cobertura, Logística y Contratación
            </h2>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-full max-w-full whitespace-normal">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="break-words">Contrato Digital + CFDI</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
          {FAQ_ITEMS.map((item) => (
            <div
              key={item.q}
              className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5 min-w-0 max-w-full"
            >
              <h4 className="text-sm font-bold text-white leading-snug break-words">{item.q}</h4>
              <p className="text-xs text-[#F2F0EB]/75 leading-relaxed break-words">{item.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
