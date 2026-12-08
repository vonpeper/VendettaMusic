"use client"

import { cn } from "@/lib/utils"
import { getMapsStatus, type MapsStatusResult } from "@/lib/viaticos/maps-status"

interface MapsStatusBadgeProps {
  mapsLink?: string | null
  lat?: number | null
  lng?: number | null
  compact?: boolean
  className?: string
}

export function MapsStatusBadge({
  mapsLink,
  lat,
  lng,
  compact = false,
  className,
}: MapsStatusBadgeProps) {
  const info: MapsStatusResult = getMapsStatus(mapsLink, lat, lng)

  const styleClass =
    info.status === "verified"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
      : info.status === "unverified"
        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
        : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30"

  const dotClass =
    info.status === "verified"
      ? "bg-emerald-500"
      : info.status === "unverified"
        ? "bg-amber-500"
        : "bg-red-500"

  return (
    <span
      title={info.badgeText}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-bold whitespace-nowrap max-w-full shrink-0",
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]",
        styleClass,
        className
      )}
    >
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotClass)} />
      <span className="truncate">
        {compact ? (info.status === "verified" && info.zone ? `Maps OK · ${info.zone === "local" ? "Local" : "Foráneo"}` : info.label) : info.badgeText}
      </span>
    </span>
  )
}
