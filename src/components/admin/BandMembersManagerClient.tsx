"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { createBandMemberAction, updateBandMemberAction, deleteBandMemberAction } from "@/actions/band-members"
import { uploadMusicianPhoto } from "@/actions/media"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { UserPlus, Pencil, Trash2, X, Loader2, Save, UploadCloud } from "lucide-react"
import { toast } from "sonner"
import {
  BAND_MEMBER_EMOJIS,
  bandMemberToFormState,
  buildBandMemberFormData,
  createEmptyBandMemberForm,
  type BandMemberFormState,
  type PublicBandMemberItem,
} from "@/lib/band-members-form"

export function BandMembersManagerClient({ members }: { members: PublicBandMemberItem[] }) {
  const router = useRouter()
  const formCardRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [memberList, setMemberList] = useState<PublicBandMemberItem[]>(members)
  const [formState, setFormState] = useState<BandMemberFormState | null>(null)
  const [loading, setLoading] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  useEffect(() => {
    setMemberList(members)
  }, [members])

  function handleStartCreate() {
    const maxOrder = memberList.reduce((acc, m) => Math.max(acc, m.order || 0), 0)
    setFormState(createEmptyBandMemberForm(maxOrder + 1))
    requestAnimationFrame(() => {
      formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    })
  }

  function handleStartEdit(member: PublicBandMemberItem) {
    setFormState(bandMemberToFormState(member))
    requestAnimationFrame(() => {
      formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    })
  }

  async function handleDelete(member: PublicBandMemberItem) {
    if (!confirm(`¿Deseas dar de baja públicamente a ${member.name}?`)) return
    setLoading(true)
    const res = await deleteBandMemberAction(member.id)
    if (res.success) {
      toast.success("Músico retirado")
      setMemberList((prev) => prev.filter((item) => item.id !== member.id))
      if (formState?.targetId === member.id) {
        setFormState(null)
      }
      router.refresh()
    } else {
      toast.error(res.error || "No se pudo retirar al músico")
    }
    setLoading(false)
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!formState || loading) return

    setLoading(true)
    const payload = buildBandMemberFormData(formState)

    if (formState.mode === "edit" && formState.targetId) {
      const targetId = formState.targetId
      const res = await updateBandMemberAction(targetId, payload)
      if (res.success) {
        toast.success(`Perfil de ${formState.name.trim()} actualizado`)
        if (res.member) {
          setMemberList((prev) =>
            prev
              .map((item) => (item.id === targetId ? res.member! : item))
              .sort((a, b) => a.order - b.order)
          )
        }
        setFormState(null)
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo actualizar el perfil")
      }
    } else {
      const res = await createBandMemberAction(payload)
      if (res.success) {
        toast.success("Nuevo músico agregado")
        if (res.member) {
          setMemberList((prev) => [...prev, res.member!].sort((a, b) => a.order - b.order))
        }
        setFormState(null)
        router.refresh()
      } else {
        toast.error(res.error || "No se pudo crear el músico")
      }
    }

    setLoading(false)
  }

  return (
    <div className="space-y-6">
      {!formState && (
        <Button
          type="button"
          onClick={handleStartCreate}
          className="bg-primary text-foreground hover:bg-red-700 font-bold uppercase text-xs tracking-widest gap-2"
        >
          <UserPlus className="w-4 h-4" /> Agregar Nuevo Integrante
        </Button>
      )}

      {formState && (
        <div ref={formCardRef}>
          <Card
            key={formState.targetId ?? "create-band-member"}
            className="bg-card border border-primary/40 shadow-2xl shadow-primary/10 relative overflow-hidden"
          >
            <div className="absolute top-4 right-4">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setFormState(null)}
                aria-label="Cerrar formulario"
              >
                <X className="w-5 h-5 text-muted-foreground hover:text-foreground" />
              </Button>
            </div>
            <CardHeader>
              <CardTitle className="text-xl font-black text-foreground uppercase tracking-tight">
                {formState.mode === "edit"
                  ? `Editando Perfil Público: ${formState.name || "Integrante"}`
                  : "Nuevo Fichaje de la Banda"}
              </CardTitle>
              <CardDescription>
                Esta información será visible directamente en el Home.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                key={formState.targetId ?? "create-band-member-form"}
                onSubmit={handleSubmit}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest font-bold text-primary">
                      Nombre
                    </label>
                    <Input
                      name="name"
                      value={formState.name}
                      onChange={(e) =>
                        setFormState((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                      }
                      placeholder="Ej. Mauricio"
                      required
                      className="bg-primary/10 border-border/40"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest font-bold text-primary">
                      Rol / Puesto
                    </label>
                    <Input
                      name="role"
                      value={formState.role}
                      onChange={(e) =>
                        setFormState((prev) => (prev ? { ...prev, role: e.target.value } : prev))
                      }
                      placeholder="Ej. Guitarra Líder"
                      required
                      className="bg-primary/10 border-border/40"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest font-bold text-primary">
                      Emoji Representativo
                    </label>
                    <div className="flex gap-2">
                      <Input
                        name="emoji"
                        value={formState.emoji}
                        onChange={(e) =>
                          setFormState((prev) => (prev ? { ...prev, emoji: e.target.value } : prev))
                        }
                        required
                        className="bg-primary/10 border-border/40 w-20 text-center text-xl"
                      />
                      <div className="flex flex-wrap gap-1 items-center bg-card/40 p-1 rounded-lg border border-border/20">
                        {BAND_MEMBER_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() =>
                              setFormState((prev) => (prev ? { ...prev, emoji } : prev))
                            }
                            className={`w-8 h-8 flex items-center justify-center rounded transition-colors text-lg ${
                              formState.emoji === emoji
                                ? "bg-primary/30 ring-1 ring-primary"
                                : "hover:bg-primary/20"
                            }`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest font-bold text-primary">
                      Foto Oficial
                    </label>
                    <div className="flex gap-2">
                      <Input
                        name="img"
                        value={formState.img}
                        onChange={(e) =>
                          setFormState((prev) => (prev ? { ...prev, img: e.target.value } : prev))
                        }
                        required
                        className="bg-primary/10 border-border/40"
                      />
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ""
                          if (!file) return
                          setUploadingPhoto(true)
                          const uploadData = new FormData()
                          uploadData.append("file", file)
                          const res = await uploadMusicianPhoto(uploadData)
                          setUploadingPhoto(false)
                          if (res.success && res.url) {
                            setFormState((prev) => (prev ? { ...prev, img: res.url! } : prev))
                            toast.success("Foto subida")
                          } else {
                            toast.error(res.error || "Error al subir")
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={uploadingPhoto}
                        className="bg-primary/20 hover:bg-primary/30 border-primary/40 shrink-0"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {uploadingPhoto ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <UploadCloud className="w-4 h-4 mr-2" />
                        )}
                        Subir
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest font-bold text-primary">
                      Link Instagram (Opcional)
                    </label>
                    <Input
                      name="ig"
                      value={formState.ig}
                      onChange={(e) =>
                        setFormState((prev) => (prev ? { ...prev, ig: e.target.value } : prev))
                      }
                      placeholder="https://instagram.com/..."
                      className="bg-primary/10 border-border/40"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs uppercase tracking-widest font-bold text-primary">
                      Orden de Aparición
                    </label>
                    <Input
                      name="order"
                      type="number"
                      value={formState.order}
                      onChange={(e) =>
                        setFormState((prev) =>
                          prev ? { ...prev, order: Number(e.target.value) || 0 } : prev
                        )
                      }
                      required
                      className="bg-primary/10 border-border/40"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs uppercase tracking-widest font-bold text-primary">
                    Mini-Biografía (Tarjeta)
                  </label>
                  <Textarea
                    name="shortBio"
                    value={formState.shortBio}
                    onChange={(e) =>
                      setFormState((prev) => (prev ? { ...prev, shortBio: e.target.value } : prev))
                    }
                    required
                    rows={2}
                    className="bg-primary/10 border-border/40 resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs uppercase tracking-widest font-bold text-primary">
                    Biografía Extendida (Modal)
                  </label>
                  <Textarea
                    name="fullBio"
                    value={formState.fullBio}
                    onChange={(e) =>
                      setFormState((prev) => (prev ? { ...prev, fullBio: e.target.value } : prev))
                    }
                    required
                    rows={3}
                    className="bg-primary/10 border-border/40 resize-none"
                  />
                </div>

                <div className="pt-4 flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setFormState(null)}
                    disabled={loading}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={loading || uploadingPhoto}
                    className="gap-2 bg-primary text-white hover:bg-primary/90 font-bold uppercase tracking-widest px-8"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Guardar Perfil Público
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {memberList.map((m) => {
          const isSelected = formState?.mode === "edit" && formState.targetId === m.id
          return (
            <div
              key={m.id}
              className={`relative rounded-2xl border overflow-hidden group transition-colors ${
                isSelected
                  ? "border-primary bg-primary/15 ring-2 ring-primary/40"
                  : "border-border/40 bg-primary/10"
              }`}
            >
              <div className="absolute top-3 right-3 flex gap-2 z-10 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label={`Editar a ${m.name}`}
                  className="w-8 h-8 bg-card hover:bg-primary/80 backdrop-blur-md"
                  onClick={() => handleStartEdit(m)}
                >
                  <Pencil className="w-3 h-3" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="destructive"
                  aria-label={`Eliminar a ${m.name}`}
                  className="w-8 h-8 text-white"
                  onClick={() => handleDelete(m)}
                  disabled={loading}
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>

              <div className="h-40 relative">
                <img src={m.img} alt={m.name} className="w-full h-full object-cover object-top" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/40 to-transparent" />
                <div className="absolute bottom-3 left-4">
                  <h3 className="font-black text-xl text-white flex items-center gap-2">
                    {m.name} <span className="text-xl">{m.emoji}</span>
                  </h3>
                  <p className="text-xs uppercase tracking-widest text-primary font-bold">{m.role}</p>
                </div>
              </div>

              <div className="p-4">
                <p className="text-xs text-muted-foreground italic line-clamp-3">{m.shortBio}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
