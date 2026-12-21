/**
 * Cláusulas legales canónicas (Single Source of Truth) compartidas entre
 * ContractSigner (firma web) y contract-generator (PDF oficial).
 */

export const CLIENT_AUDIO_CLAUSE_TITLE =
  "EXCLUSIÓN DE AUDIO PA Y RESPONSABILIDAD TÉCNICA DEL CLIENTE"

export const CLIENT_AUDIO_EXCLUSION_CLAUSE =
  "EXCLUSIÓN DE AUDIO PA Y RESPONSABILIDAD TÉCNICA DEL CLIENTE: Las partes convienen expresamente que “VENDETTA” NO suministra, incluye ni está obligada a proporcionar sistema de audio PA (bocinas principales, subwoofers, consolas, microfonía de refuerzo, monitoreo ni ingeniero de sala externo), limitándose exclusivamente a llevar su backline e instrumentos propios. “EL CLIENTE” asume la responsabilidad total sobre la calidad sonora, potencia, instalación, cableado, microfonía, monitoreo, suministro eléctrico estable y operación técnica del equipo de audio e ingeniero externo. “VENDETTA” queda deslindado de cualquier deficiencia en la calidad de audio, fallas técnicas, retrasos de montaje o prueba de sonido, o imposibilidad parcial o total de ejecución derivada del equipo provisto por “EL CLIENTE”, sin responsabilidad de reembolso, descuento ni penalización. El horario de presentación pactado correrá de manera normal ante cualquier retraso atribuible al audio externo."

export const REPERTOIRE_CLAUSE_TITLE = "IDENTIDAD MUSICAL, GÉNEROS Y REPERTORIO"

export const REPERTOIRE_IDENTITY_CLAUSE =
  "IDENTIDAD MUSICAL, GÉNEROS Y REPERTORIO: Las partes reconocen y aceptan expresamente que “VENDETTA” es una banda profesional 100% Pop & Rock en vivo (no grupo versátil) que ejecuta exclusivamente sin pistas pregrabadas dentro de sus cinco (5) géneros oficiales: Rock en tu Idioma, 80s/90s, Ska, Disco y 2000s. “EL CLIENTE” comprende y acepta que el servicio excluye expresamente cumbia, banda, norteño, reguetón, salsa, merengue o repertorio versátil; que el repertorio en escena es dinámico y sujeto al criterio artístico de la agrupación (sin obligación de setlist fijo), y que cualquier tema fuera del catálogo oficial deberá solicitarse y aprobarse por escrito con anticipación."

export const REPERTOIRE_CLIENT_ACCEPTANCE_LABEL =
  "Acepto la cláusula de Identidad Musical, Géneros y Repertorio (100% Pop & Rock en vivo: Rock en tu Idioma, 80s/90s, Ska, Disco y 2000s; sin géneros versátiles ni pistas)."

export const CLIENT_AUDIO_ACCEPTANCE_LABEL =
  "Acepto que el audio PA, microfonía, monitoreo, ingeniero y suministro eléctrico corren bajo mi total responsabilidad, deslindando a Vendetta y manteniendo el horario pactado."

export interface LegalClauseEntry {
  n: string
  t: string
}

/**
 * Asegura la inclusión al FINAL (sin recorrer las primeras cinco cláusulas)
 * de la cláusula de Identidad Musical Pop & Rock y, si aplica, la de deslinde total
 * cuando el cliente provee el sistema de audio PA.
 */
export function appendMandatoryLegalClauses(
  clauses: LegalClauseEntry[],
  options: {
    clientProvidesAudio: boolean
    isCustomLegalText?: boolean
    isHappening?: boolean
  }
): LegalClauseEntry[] {
  const result = [...clauses]

  if (options.isCustomLegalText) {
    const joined = result.map((c) => c.t).join("\n")
    if (
      options.clientProvidesAudio &&
      !joined.includes(CLIENT_AUDIO_CLAUSE_TITLE)
    ) {
      result.push({
        n: "CLÁUSULA ADICIONAL DE AUDIO",
        t: CLIENT_AUDIO_EXCLUSION_CLAUSE,
      })
    }
    if (!joined.includes(REPERTOIRE_CLAUSE_TITLE)) {
      result.push({
        n: "CLÁUSULA ADICIONAL DE REPERTORIO",
        t: REPERTOIRE_IDENTITY_CLAUSE,
      })
    }
    return result
  }

  if (!options.isHappening && !options.clientProvidesAudio) {
    result.push({
      n: "DÉCIMA NOVENA",
      t: "GARANTÍA DE AUDIO Y STAFF: Vendetta cuenta con el equipamiento técnico de audio, microfonía e ingeniería que la agrupación requiere para garantizar la máxima fidelidad acústica y calidad de ejecución en cada show. En festivales masivos se opera con el rider técnico homologado por la producción.",
    })
  }

  const alreadyHasRepertoire = result.some((c) => c.t.includes(REPERTOIRE_CLAUSE_TITLE))
  if (!alreadyHasRepertoire) {
    result.push({
      n: options.isHappening
        ? "VIGÉSIMA PRIMERA"
        : options.clientProvidesAudio
          ? "DÉCIMA NOVENA"
          : "VIGÉSIMA",
      t: REPERTOIRE_IDENTITY_CLAUSE,
    })
  }

  return result
}

