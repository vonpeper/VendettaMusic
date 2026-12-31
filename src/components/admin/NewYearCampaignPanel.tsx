"use client"

import { useMemo, useState, useTransition } from "react"
import {
  Sparkles,
  Users,
  Music,
  Send,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Smartphone,
  ExternalLink,
  Search,
  ShieldAlert,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  DEFAULT_NEW_YEAR_CLIENT_TEMPLATE,
  DEFAULT_NEW_YEAR_MUSICIAN_TEMPLATE,
  buildGreetingName,
  renderNewYearMessage,
  type CampaignRecipient,
  type CampaignSegment,
  type NewYearAudienceSnapshot,
} from "@/lib/campaigns/new-year-recipients"
import { toWhatsAppNumber } from "@/lib/phone"
import {
  sendNewYearCampaignBatchAction,
  sendNewYearCampaignTestAction,
  type CampaignBatchResultItem,
} from "@/actions/campaigns"

interface NewYearCampaignPanelProps {
  initialSnapshot: NewYearAudienceSnapshot
  isSandbox: boolean
  adminWhatsapp: string | null
}

export function NewYearCampaignPanel({
  initialSnapshot,
  isSandbox,
  adminWhatsapp,
}: NewYearCampaignPanelProps) {
  const [recipients, setRecipients] = useState<CampaignRecipient[]>(initialSnapshot.recipients)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSnapshot.recipients.filter((r) => r.defaultSelected).map((r) => r.id))
  )
  const [segmentFilter, setSegmentFilter] = useState<"all" | CampaignSegment>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [previewSegment, setPreviewSegment] = useState<CampaignSegment>("client")
  const [clientTemplate, setClientTemplate] = useState(DEFAULT_NEW_YEAR_CLIENT_TEMPLATE)
  const [musicianTemplate, setMusicianTemplate] = useState(DEFAULT_NEW_YEAR_MUSICIAN_TEMPLATE)

  // Inline manual add (helpful for contacts added outside DB or Maryx if missing phone)
  const [manualName, setManualName] = useState("")
  const [manualPhone, setManualPhone] = useState("")
  const [manualSegment, setManualSegment] = useState<CampaignSegment>("musician")

  const [confirmArm, setConfirmArm] = useState(false)
  const [batchResults, setBatchResults] = useState<CampaignBatchResultItem[] | null>(null)
  const [isSendingTest, startTestTransition] = useTransition()
  const [isSendingBatch, startBatchTransition] = useTransition()

  const filteredRecipients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return recipients.filter((r) => {
      if (segmentFilter !== "all" && r.segment !== segmentFilter) return false
      if (!q) return true
      return (
        r.name.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.roleLabel.toLowerCase().includes(q)
      )
    })
  }, [recipients, segmentFilter, searchQuery])

  const selectedList = useMemo(
    () => recipients.filter((r) => selectedIds.has(r.id)),
    [recipients, selectedIds]
  )

  const selectedMusicians = selectedList.filter((r) => r.segment === "musician").length
  const selectedClients = selectedList.filter((r) => r.segment === "client").length

  const previewSampleName = useMemo(() => {
    const firstMatch = selectedList.find((r) => r.segment === previewSegment)
    if (firstMatch) return firstMatch.greetingName
    return previewSegment === "musician" ? "Kevin" : "Gerardo"
  }, [selectedList, previewSegment])

  const renderedPreview = useMemo(() => {
    const tpl = previewSegment === "musician" ? musicianTemplate : clientTemplate
    return renderNewYearMessage(tpl, previewSampleName)
  }, [previewSegment, clientTemplate, musicianTemplate, previewSampleName])

  const hasKevin = useMemo(
    () => recipients.some((r) => /\bkevin\b/i.test(r.name)),
    [recipients]
  )
  const hasMaryx = useMemo(
    () => recipients.some((r) => /maryx/i.test(r.name)),
    [recipients]
  )

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setConfirmArm(false)
  }

  const selectAllFiltered = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const r of filteredRecipients) {
        if (checked) next.add(r.id)
        else next.delete(r.id)
      }
      return next
    })
    setConfirmArm(false)
  }

  const handleAddManual = () => {
    const name = manualName.trim()
    const normalized = toWhatsAppNumber(manualPhone)
    if (!name) {
      toast.error("Escribe el nombre del destinatario.")
      return
    }
    if (!normalized) {
      toast.error("Ingresa un WhatsApp mexicano válido de 10 dígitos.")
      return
    }
    const duplicate = recipients.find((r) => r.phone === normalized)
    if (duplicate) {
      setSelectedIds((prev) => new Set(prev).add(duplicate.id))
      toast.info(`${duplicate.name} ya estaba en la lista y quedó seleccionado.`)
      return
    }

    const newItem: CampaignRecipient = {
      id: `manual:${normalized}`,
      name,
      greetingName: buildGreetingName(name),
      phone: normalized,
      rawPhone: manualPhone.trim(),
      segment: manualSegment,
      roleLabel: manualSegment === "musician" ? "Músico / Staff (Manual)" : "Cliente (Manual)",
      sourceTable: "Manual",
      defaultSelected: true,
    }
    setRecipients((prev) => [newItem, ...prev])
    setSelectedIds((prev) => new Set(prev).add(newItem.id))
    setManualName("")
    setManualPhone("")
    toast.success(`${name} agregado y seleccionado (${normalized}).`)
  }

  const handleSendTest = () => {
    const template = previewSegment === "musician" ? musicianTemplate : clientTemplate
    startTestTransition(async () => {
      const res = await sendNewYearCampaignTestAction({
        segment: previewSegment,
        template,
        sampleName: previewSampleName,
      })
      if (!res.success) {
        toast.error(res.error || "No se pudo enviar la muestra.")
        return
      }
      toast.success(res.message)
    })
  }

  const handleSendBatch = () => {
    if (selectedList.length === 0) {
      toast.error("Selecciona al menos un destinatario.")
      return
    }
    if (!confirmArm) {
      setConfirmArm(true)
      return
    }

    startBatchTransition(async () => {
      const res = await sendNewYearCampaignBatchAction({
        recipients: selectedList.map((r) => ({
          id: r.id,
          name: r.name,
          greetingName: r.greetingName,
          phone: r.phone,
          segment: r.segment,
        })),
        clientTemplate,
        musicianTemplate,
      })

      setConfirmArm(false)

      if (!res.success) {
        toast.error(res.error || "Error al enviar la campaña.")
        return
      }

      setBatchResults(res.results)
      toast.success(
        `Campaña completada: ${res.sentCount} enviados, ${res.failedCount} fallidos, ${res.skippedCount} omitidos.`
      )
    })
  }

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Sandbox Banner */}
      {isSandbox && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold">Modo Sandbox Activo</p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              Los envíos se redirigirán al WhatsApp administrador ({adminWhatsapp || "no configurado"}). Desactiva Sandbox en Control cuando quieras hacer el envío real.
            </p>
          </div>
        </div>
      )}

      {/* Top Row: OpenGraph Visual + Message Editor & WhatsApp Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-w-0">
        {/* Left: OpenGraph Card & WhatsApp Link Preview */}
        <Card className="bg-card/80 border-border/50 min-w-0">
          <CardHeader>
            <CardTitle className="text-lg font-black flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400 shrink-0" />
              Vista Previa OpenGraph (WhatsApp)
            </CardTitle>
            <CardDescription>
              Al incluir{" "}
              <a
                href="/feliz-ano-nuevo"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-amber-400 inline-flex items-center gap-1"
              >
                vendetta.mx/feliz-ano-nuevo <ExternalLink className="h-3 w-3" />
              </a>{" "}
              WhatsApp muestra esta tarjeta con el logo oficial.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Simulated WhatsApp bubble with OG card */}
            <div className="rounded-2xl border border-emerald-500/20 bg-[#0b141a] p-4 text-white space-y-3 shadow-inner">
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#182229]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/og/vendetta-feliz-ano-nuevo-2027.jpg?v=20270101"
                  alt="OpenGraph Feliz Año Nuevo Vendetta"
                  className="w-full h-auto object-cover"
                />
                <div className="p-3 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400">vendetta.mx</p>
                  <p className="text-sm font-bold text-white leading-snug">
                    ¡Feliz Año Nuevo 2027! — Vendetta Live Music
                  </p>
                  <p className="text-xs text-zinc-300 line-clamp-2">
                    Gracias por tu preferencia y por vivir la música Pop &amp; Rock 100% en vivo con nosotros.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#005c4b] p-3.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-zinc-100">
                {renderedPreview}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={previewSegment === "client" ? "default" : "outline"}
                  onClick={() => setPreviewSegment("client")}
                  className="h-auto px-3 py-2 text-xs font-bold whitespace-normal"
                >
                  <Users className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                  Vista Cliente
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={previewSegment === "musician" ? "default" : "outline"}
                  onClick={() => setPreviewSegment("musician")}
                  className="h-auto px-3 py-2 text-xs font-bold whitespace-normal"
                >
                  <Music className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                  Vista Músico
                </Button>
              </div>

              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isSendingTest}
                onClick={handleSendTest}
                className="h-auto w-full sm:w-auto px-3 py-2 text-xs font-bold whitespace-normal text-center"
              >
                <Smartphone className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                {isSendingTest ? "Enviando..." : "Enviar Prueba"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Right: Templates & Manual Add */}
        <div className="space-y-6 min-w-0">
          <Card className="bg-card/80 border-border/50 min-w-0">
            <CardHeader>
              <CardTitle className="text-lg font-black flex items-center gap-2">
                <Eye className="h-5 w-5 text-blue-500 shrink-0" />
                Mensajes Personalizados
              </CardTitle>
              <CardDescription>
                Usa <code className="text-xs font-mono text-foreground">{"{nombre}"}</code> para personalizar cada saludo.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="client-tpl" className="text-xs font-bold uppercase tracking-wider">
                  Mensaje Clientes (Agradecimiento)
                </Label>
                <Textarea
                  id="client-tpl"
                  rows={5}
                  value={clientTemplate}
                  onChange={(e) => setClientTemplate(e.target.value)}
                  className="text-xs font-mono leading-relaxed"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="musician-tpl" className="text-xs font-bold uppercase tracking-wider">
                  Mensaje Músicos &amp; Staff (Incluye Maryx y Kevin)
                </Label>
                <Textarea
                  id="musician-tpl"
                  rows={5}
                  value={musicianTemplate}
                  onChange={(e) => setMusicianTemplate(e.target.value)}
                  className="text-xs font-mono leading-relaxed"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/80 border-border/50 min-w-0">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-black flex items-center gap-2">
                <Plus className="h-4 w-4 text-emerald-500 shrink-0" />
                Agregar Destinatario Manual
              </CardTitle>
              <CardDescription className="text-xs">
                Útil si algún contacto (ej. Maryx o cliente reciente) no tiene WhatsApp guardado en ficha.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  placeholder="Nombre (ej. Maryx)"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                />
                <Input
                  placeholder="WhatsApp 10 dígitos"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                />
                <select
                  aria-label="Segmento manual"
                  value={manualSegment}
                  onChange={(e) => setManualSegment(e.target.value as CampaignSegment)}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="musician">Músico / Staff</option>
                  <option value="client">Cliente</option>
                </select>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleAddManual}
                className="h-auto w-full sm:w-auto px-4 py-2 text-xs font-bold whitespace-normal"
              >
                <Plus className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                Agregar Lista
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Special Verification Bar: Kevin & Maryx + Batch Summary */}
      <Card className="bg-card/80 border-border/50 min-w-0">
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0">
              <CardTitle className="text-lg font-black">
                Lista Depurada ({selectedList.length} seleccionados de {recipients.length})
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Deduplicada por número · {selectedMusicians} músicos/staff · {selectedClients} clientes
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border ${
                  hasKevin
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                }`}
              >
                {hasKevin ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                Kevin: {hasKevin ? "Incluido" : "Pendiente"}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border ${
                  hasMaryx
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                }`}
              >
                {hasMaryx ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                Maryx: {hasMaryx ? "Incluida" : "Agregar si falta"}
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={segmentFilter === "all" ? "default" : "outline"}
                onClick={() => setSegmentFilter("all")}
                className="h-auto px-3 py-1.5 text-xs whitespace-normal"
              >
                Todos ({recipients.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={segmentFilter === "musician" ? "default" : "outline"}
                onClick={() => setSegmentFilter("musician")}
                className="h-auto px-3 py-1.5 text-xs whitespace-normal"
              >
                Músicos ({recipients.filter((r) => r.segment === "musician").length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={segmentFilter === "client" ? "default" : "outline"}
                onClick={() => setSegmentFilter("client")}
                className="h-auto px-3 py-1.5 text-xs whitespace-normal"
              >
                Clientes ({recipients.filter((r) => r.segment === "client").length})
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-3" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar nombre o número..."
                  className="pl-8 h-9 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => selectAllFiltered(true)}
                className="h-auto px-3 py-2 text-xs whitespace-normal"
              >
                Marcar visibles
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => selectAllFiltered(false)}
                className="h-auto px-3 py-2 text-xs whitespace-normal"
              >
                Desmarcar
              </Button>
            </div>
          </div>

          {/* Recipient List */}
          <div className="max-h-96 overflow-y-auto rounded-xl border border-border/40 divide-y divide-border/30">
            {filteredRecipients.length === 0 ? (
              <p className="p-6 text-center text-xs text-muted-foreground">
                No hay destinatarios que coincidan con el filtro.
              </p>
            ) : (
              filteredRecipients.map((r) => {
                const checked = selectedIds.has(r.id)
                return (
                  <label
                    key={r.id}
                    className="flex items-center justify-between gap-3 p-3 hover:bg-muted/30 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRecipient(r.id)}
                        className="h-4 w-4 accent-[#6F0D2B] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{r.name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {r.roleLabel} · Saludo: &ldquo;{r.greetingName}&rdquo;
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border ${
                          r.segment === "musician"
                            ? "bg-purple-500/10 text-purple-400 border-purple-500/20"
                            : "bg-blue-500/10 text-blue-400 border-blue-500/20"
                        }`}
                      >
                        {r.segment === "musician" ? "Músico" : "Cliente"}
                      </span>
                      <span className="text-xs font-mono text-muted-foreground">{r.phone}</span>
                    </div>
                  </label>
                )
              })
            )}
          </div>

          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border/30">
            <p className="text-xs text-muted-foreground">
              {confirmArm
                ? `¿Confirmas enviar ${selectedList.length} mensajes ahora${isSandbox ? " (en Sandbox)" : ""}? Pulsa otra vez para iniciar.`
                : "Se envía con pausa de 0.9s entre cada mensaje para cuidar la línea."}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              {confirmArm && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isSendingBatch}
                  onClick={() => setConfirmArm(false)}
                  className="h-auto px-3 py-2 text-xs whitespace-normal"
                >
                  Cancelar
                </Button>
              )}
              <Button
                type="button"
                disabled={isSendingBatch || selectedList.length === 0}
                onClick={handleSendBatch}
                className={`h-auto w-full sm:w-auto px-4 py-2.5 text-xs font-bold whitespace-normal text-center ${
                  confirmArm
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-[#6F0D2B] hover:bg-[#891337] text-white"
                }`}
              >
                <Send className="h-4 w-4 mr-2 shrink-0" />
                {isSendingBatch
                  ? "Enviando lote..."
                  : confirmArm
                    ? `Confirmar (${selectedList.length})`
                    : `Enviar Campaña (${selectedList.length})`}
              </Button>
            </div>
          </div>

          {batchResults && batchResults.length > 0 && (
            <div className="rounded-xl border border-border/40 bg-muted/20 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-foreground">
                Resultado del Último Lote ({batchResults.length})
              </p>
              <div className="max-h-48 overflow-y-auto space-y-1 text-xs">
                {batchResults.map((item) => (
                  <div key={`${item.id}-${item.phone}`} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{item.name} ({item.phone})</span>
                    <span
                      className={
                        item.status === "sent"
                          ? "text-emerald-400 font-bold"
                          : item.status === "failed"
                            ? "text-red-400 font-bold"
                            : "text-amber-400"
                      }
                    >
                      {item.status.toUpperCase()} · {item.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
