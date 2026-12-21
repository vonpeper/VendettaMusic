import { NotificationType } from "./types"
import { stripUrlsFromText } from "../locations-shared"

export const CEREMONY_LABELS: Record<string, string> = {
  boda: "💒 Boda", xv_anos: "👸 XV Años", cumpleanos: "🎂 Cumpleaños",
  empresarial: "🏢 Empresarial", fiesta_privada: "🎉 Fiesta Privada",
  corporativo: "🏢 Evento Corp", festival: "🎪 Festival", happening: "🎵 Happening",
  privado: "🏠 Privado", bar: "🍺 Bar / Venue", otro: "📋 Otro",
}

export const DRESS_CODE_MAP: Record<string, string> = {
  "formal_negro": "🎩 Formal Negro",
  "semi_formal": "👔 Semi-formal",
  "tematica_80s": "🕺 Temática 80s",
  "formal": "🎩 Formal",
  "formal_casual": "👔 Formal Casual",
  "rock": "🎸 Rock / Casual",
  "nocturno": "🌙 Concierto Nocturno"
}

export const TEMPLATE_INQUIRY_RECEIPT = `¡Hola {{fullName}}! 👋 Recibimos tu solicitud para tu {{motive}} el {{eventDate}} en {{location}}. Estamos validando la disponibilidad de equipo y agenda técnica para tu aforo. En breve te enviamos tu propuesta formal personalizada.
🎸 *Formato:* Show 100% Pop & Rock en vivo (Rock en tu Idioma, 80s/90s, Ska, Disco y 2000s; cero pistas y no somos grupo versátil).

— *Vendetta Live Music*
👉 https://vendetta.mx`

export const TEMPLATE_QUOTE_OFFICIAL = `🎸 *VENDETTA LIVE MUSIC* | Propuesta Oficial

Hola, *{{fullName}}*. Es un gusto saludarte.

Preparamos tu propuesta personalizada para tu evento en *{{location}}*:

📅 *Fecha:* {{eventDate}}
⏱️ *Duración:* {{durationHours}} horas de show en vivo
👥 *Aforo estimado:* {{guestCount}} personas
✨ *Formato:* 100% Pop Rock en vivo

Puedes consultar el desglose de tu show y confirmar tu fecha directamente en nuestro portal digital:
👉 {{proposalLink}}

_Nota: La fecha se cierra con el anticipo verificado y la firma de contrato para seguridad de nuestros clientes._

Cualquier duda o ajuste especial, estamos a tu disposición por este medio.
*Vendetta Management*`

export const TEMPLATE_CLIENT_QUOTE = TEMPLATE_QUOTE_OFFICIAL

/**
 * Función auxiliar para reemplazar {{variables}}
 */
export function parseTemplate(template: string, data: Record<string, any>): string {
  let result = template
  
  // Aliases y fallbacks comunes para compatibilidad entre diferentes disparadores
  const extendedData = {
    fullName:      data.fullName || data.clientName || data.eventName || "",
    clientName:    data.clientName || (data.fullName ? data.fullName.split(" ")[0] : "") || data.eventName || "",
    eventName:     data.eventName || data.fullName || data.clientName || "Evento Vendetta",
    motive:        data.motive || data.eventType || data.ceremony || "evento",
    eventDate:     data.eventDate || data.date || "",
    date:          data.date || data.eventDate || "",
    location:      data.location || data.locationName || data.city || data.municipio || "tu locación",
    durationHours: data.durationHours || data.bandHours || data.hours || "2",
    guestCount:    data.guestCount || data.aforo || "100",
    proposalLink:  data.proposalLink || data.bookingLink || data.statusLink || "",
    bookingLink:   data.bookingLink || data.proposalLink || data.statusLink || "",
    statusLink:    data.statusLink || data.proposalLink || data.bookingLink || "",
    shortId:       data.shortId || data.folio || "",
    folio:         data.folio || data.shortId || "",
    time:          data.time || data.startTime || data.setupTime || data.performanceStart || "Por confirmar",
    ceremony:      data.ceremony || data.eventType || "Por confirmar",
    address:       data.address || data.locationAddress || "Por confirmar",
    mapsLink:      data.mapsLink || "Por confirmar",
    shortMapsLink: data.shortMapsLink ?? "",
    mapsSection:   data.mapsSection ?? "",
    audioSection:  data.audioSection ?? "",
    musicPreferencesSection: data.musicPreferencesSection ?? "",
    arrivalTime:   data.arrivalTime || "Por confirmar",
    setupTime:     data.setupTime || "Por confirmar",
    performanceStart: data.performanceStart || data.startTime || "Por confirmar",
    performanceEnd:   data.performanceEnd || data.endTime || "Por confirmar",
    dressCode:     data.dressCode || "Por confirmar",
    notes:         data.notes || data.musicianNotes || "Ninguna",
    ...data
  }

  const operationalFallbackKeys = new Set([
    "arrivalTime",
    "setupTime",
    "performanceStart",
    "performanceEnd",
    "dressCode",
    "address",
    "ceremony",
    "mapsLink",
    "location",
    "date",
    "eventDate",
    "time",
  ])

  const urlSanitizedDisplayKeys = new Set([
    "fullName",
    "clientName",
    "eventName",
    "motive",
    "location",
    "address",
    "ceremony",
    "notes",
  ])

  // Reemplazar cada {{key}} por su valor, soportando espacios opcionales {{ key }}
  for (const [key, value] of Object.entries(extendedData)) {
    let rawStr = value === null || value === undefined ? "" : String(value)
    if (urlSanitizedDisplayKeys.has(key) && rawStr) {
      const cleaned = stripUrlsFromText(rawStr)
      rawStr = cleaned || (key === "location" ? "tu locación" : key === "notes" ? "Ninguna" : "")
    }
    const val = rawStr === "" && operationalFallbackKeys.has(key) ? "Por confirmar" : rawStr
    const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'g')
    result = result.replace(regex, val)
  }

  // Limpiar cualquier placeholder {{...}} no resuelto para no exponer llaves rotas
  result = result.replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, "Por confirmar")

  // Convertir \n literales en saltos de línea reales
  return result.replace(/\\n/g, "\n")
}

/**
 * Obtiene la plantilla predeterminada o configurada por tipo
 */
export function getTemplateForType(type: NotificationType, config: any, payload: Record<string, any>): string {
  switch (type) {
    case "ADMIN_NEW_BOOKING":
      return `🎸 *NUEVO PEDIDO — VENDETTA* 🎸\nID: {{folio}}\n\n👤 *Cliente:* {{fullName}}\n📅 *Fecha:* {{date}}\n⏰ *Horario:* {{time}}\n📦 *Paquete:* {{package}}\n\n✅ Verifica en: {{adminLink}}`
    
    case "CLIENT_QUOTE":
      return config?.msgTemplateQuote || TEMPLATE_CLIENT_QUOTE

    case "CLIENT_FOLLOWUP":
      return config?.msgTemplateFollowUp || `Hola {{clientName}}, te escribo de *Vendetta Music* 🎸 para dar seguimiento a tu cotización. ¿Pudiste revisarla?

👉 Consulta tu propuesta formal y confirma tu fecha aquí:
https://vendetta.mx/propuesta/{{shortId}}

Seguimos a tus órdenes.`

    case "CLIENT_REMINDER": {
      const dbReminder = config?.msgTemplateReminder
      const isLegacyClientReminder = !dbReminder || dbReminder.includes("{{mapsLink}}")
      return !isLegacyClientReminder ? dbReminder : `¡Hola {{clientName}}! 🎸 Estamos a 7 días de tu fecha.

Te compartimos el resumen de tu evento para verificar que todo esté en orden:

🎉 *Evento:* {{ceremony}}
📅 *Fecha:* {{date}}
⏰ *Horario Show:* {{time}}
📍 *Lugar:* {{location}}

¿Tienes alguna actualización de logística, cambio de horario o detalle para la banda? 
Puedes responder directamente a este mensaje o consultar el estatus de tu evento con tu folio *{{shortId}}* en:
👉 https://vendetta.mx/status/{{shortId}}

¡Todo listo para que sea una noche inolvidable! 🤘✨
—
*Vendetta Live Music* | _vendetta.mx_`
    }

    case "CLIENT_CONFIRMED":
      const isBar = payload.isBarEvent === "true" || payload.ceremony?.toLowerCase().includes("bar") || payload.package?.toLowerCase().includes("bar");
      if (isBar) {
        return config?.msgTemplateBarClose || `¡Hola {{clientName}}! 🎉

Tu fecha para el *{{date}}* ha quedado oficialmente bloqueada en nuestra agenda.

*Folio:* {{shortId}}

✍️ Entra y firma tu contrato en el siguiente enlace:
https://vendetta.mx/status/{{shortId}}

¡Gracias por confiar en *Vendetta*! 🎸

—
Visita *vendetta.mx* y consulta nuestro aviso de privacidad en: _vendetta.mx/privacidad_`
      } else {
        return config?.msgTemplateEventClose || `¡Felicidades {{clientName}}! 🎉

Hemos recibido tu anticipo y tu fecha para el *{{date}}* ha quedado oficialmente bloqueada en nuestra agenda.

*Folio:* {{shortId}}

✍️ Entra y firma tu contrato en el siguiente enlace:
https://vendetta.mx/status/{{shortId}}

¡Gracias por confiar en *Vendetta* para este día tan especial! 🎸

—
Visita *vendetta.mx* y consulta nuestro aviso de privacidad en: _vendetta.mx/privacidad_`
      }

    case "MUSICIAN_REMINDER_3DAYS": {
      const dbReminder3 = config?.msgTemplateReminder3Days
      const isLegacyReminder3 =
        !dbReminder3 ||
        dbReminder3.includes("{{mapsLink}}") ||
        !dbReminder3.includes("{{mapsSection}}")
      return !isLegacyReminder3 ? dbReminder3 : `¡Hola {{musicianName}}! ⚠️ Recordatorio de *Vendetta Live Music*:

Tienes una fecha programada en *3 días* y aún no has confirmado tu asistencia:

📅 *Fecha:* {{date}}
🎉 *Evento:* {{ceremony}} — {{clientName}}
📍 *Lugar:* {{location}}
⏰ *Cita y Montaje:* {{arrivalTime}} hrs
🎛️ *Soundcheck:* {{setupTime}} hrs
🎤 *Show en Vivo:* {{performanceStart}} - {{performanceEnd}} hrs
👔 *Vestimenta:* {{dressCode}}{{audioSection}}{{musicPreferencesSection}}

📝 *Notas:* {{notes}}

👉 *Confirma tu asistencia aquí:*
{{confirmLink}}{{mapsSection}}

_(Es indispensable confirmar hoy para coordinar un suplente a tiempo si no puedes asistir)._`
    }

    case "CLIENT_THANKS":
      return config?.msgTemplateThanks || `¡Hola {{clientName}}! 🎉 Todavía seguimos emocionados por lo de ayer.
      
Fue un honor ser parte de tu evento. Nos encantaría que nos regales una reseña aquí para que más personas conozcan la experiencia Vendetta:
👉 https://vendetta.mx/#testimoniales

¡Gracias totales por confiar en Vendetta! 🤘🎸`

    case "MUSICIAN_GIG":
      // Forzamos la nueva plantilla limpia si la de la DB es heredada o incluye mapsLink/Dirección duplicada
      const dbTemplate = config?.msgTemplateGig
      const isLegacyMusicianTemplate =
        !dbTemplate ||
        dbTemplate.includes("NUEVO GIG") ||
        !dbTemplate.includes("Hola") ||
        dbTemplate.includes("{{mapsLink}}") ||
        dbTemplate.includes("Dirección:") ||
        dbTemplate.includes("Hora de Montaje:") ||
        dbTemplate.includes("🔗 *Por favor confirma") ||
        !dbTemplate.includes("{{mapsSection}}")

      return isLegacyMusicianTemplate ? `¡Hola {{musicianName}}! 🎸 Te convocamos al próximo show de Vendetta Live Music:

📅 *Fecha:* {{date}}
🎉 *Evento:* {{ceremony}} — {{clientName}}
📍 *Lugar:* {{location}}
⏰ *Cita y Montaje:* {{arrivalTime}} hrs
🎛️ *Soundcheck:* {{setupTime}} hrs
🎤 *Show en Vivo:* {{performanceStart}} - {{performanceEnd}} hrs
👔 *Vestimenta:* {{dressCode}}{{audioSection}}{{musicPreferencesSection}}

📝 *Notas:* {{notes}}

👉 *Confirma tu asistencia aquí:*
{{confirmLink}}{{mapsSection}}` : dbTemplate

    case "MUSICIAN_REHEARSAL":
      return `🥁 *NUEVO ENSAYO — VENDETTA* 🥁
 
📅 *Fecha y Hora:* {{date}}
📍 *Lugar:* {{location}}
 
📝 *Tarea / Notas:* 
{{notes}}
 
🎶 *Repertorio a ensayar:*
{{songsList}}
 
⚠️ Confirma de recibido respondiendo este mensaje.
—
*Vendetta Live Music*
👉 https://vendetta.mx`

    case "EVENT_CANCELLED":
      return `⚠️ *AVISO: EVENTO CANCELADO* ⚠️

Lamentamos informarte que el evento del próximo *{{date}}* ha sido cancelado por el cliente o administración.

👤 *Evento:* {{eventName}}
📅 *Fecha:* {{date}}

Por favor, toma tus precauciones y libera la fecha en tu agenda. 

—
*Vendetta Live Music*
👉 https://vendetta.mx`

    case "MUSICIAN_TODAY_REMINDER": {
      const dbToday = config?.msgTemplateTodayReminder
      const isLegacyToday =
        !dbToday ||
        dbToday.includes("{{mapsLink}}") ||
        !dbToday.includes("{{confirmLink}}") ||
        !dbToday.includes("{{mapsSection}}")
      return !isLegacyToday ? dbToday : `🎸 *RECORDATORIO DE SHOW HOY — VENDETTA* 🎸
¡Hola {{musicianName}}! Hoy tenemos show. Aquí tienes la información y horarios de la convocatoria:

📅 *Fecha:* {{date}}
🎉 *Evento:* {{ceremony}} — {{clientName}}
📍 *Lugar:* {{location}}
⏰ *Cita y Montaje:* {{arrivalTime}} hrs
🎛️ *Soundcheck:* {{setupTime}} hrs
🎤 *Show en Vivo:* {{performanceStart}} - {{performanceEnd}} hrs
👔 *Vestimenta:* {{dressCode}}{{audioSection}}{{musicPreferencesSection}}

📝 *Notas:* {{notes}}

👉 *Confirma tu asistencia aquí:*
{{confirmLink}}{{mapsSection}}`
    }

    default:
      return ""
  }
}
