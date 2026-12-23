export type PublicBandMemberItem = {
  id: string
  name: string
  role: string
  emoji: string
  img: string
  shortBio: string
  fullBio: string
  ig: string | null
  order: number
}

export type BandMemberFormState = {
  mode: "create" | "edit"
  targetId: string | null
  name: string
  role: string
  emoji: string
  img: string
  ig: string
  order: number
  shortBio: string
  fullBio: string
}

export const BAND_MEMBER_EMOJIS = [
  "🎸",
  "🎤",
  "🥁",
  "🎹",
  "🎻",
  "🎷",
  "🎺",
  "🎧",
  "🎼",
  "📻",
  "🎶",
  "✨",
  "🔥",
  "⚡",
] as const

export const DEFAULT_BAND_MEMBER_IMAGE = "/images/branding/logo-vendetta.png"

export function createEmptyBandMemberForm(nextOrder = 0): BandMemberFormState {
  return {
    mode: "create",
    targetId: null,
    name: "",
    role: "",
    emoji: "🎸",
    img: DEFAULT_BAND_MEMBER_IMAGE,
    ig: "",
    order: nextOrder,
    shortBio: "",
    fullBio: "",
  }
}

export function bandMemberToFormState(member: PublicBandMemberItem): BandMemberFormState {
  return {
    mode: "edit",
    targetId: member.id,
    name: member.name,
    role: member.role,
    emoji: member.emoji || "🎸",
    img: member.img || DEFAULT_BAND_MEMBER_IMAGE,
    ig: member.ig || "",
    order: Number.isFinite(member.order) ? member.order : 0,
    shortBio: member.shortBio,
    fullBio: member.fullBio,
  }
}

export function buildBandMemberFormData(state: BandMemberFormState): FormData {
  const formData = new FormData()
  if (state.targetId) {
    formData.set("targetId", state.targetId)
  }
  formData.set("name", state.name.trim())
  formData.set("role", state.role.trim())
  formData.set("emoji", state.emoji.trim() || "🎸")
  formData.set("img", state.img.trim() || DEFAULT_BAND_MEMBER_IMAGE)
  formData.set("ig", state.ig.trim())
  formData.set("order", String(Number.isFinite(state.order) ? state.order : 0))
  formData.set("shortBio", state.shortBio.trim())
  formData.set("fullBio", state.fullBio.trim())
  return formData
}
