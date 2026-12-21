"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, MessageSquareQuote, Star, X } from "lucide-react"
import { ReviewModal } from "@/components/public/ReviewModal"

export interface PublicTestimonial {
  id: string
  name: string
  event: string
  text: string
  stars?: number
}

interface AuthorityTestimonialsSectionProps {
  reviews: PublicTestimonial[]
}

export function AuthorityTestimonialsSection({
  reviews,
}: AuthorityTestimonialsSectionProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<Array<HTMLElement | null>>([])
  const prevBtnRef = useRef<HTMLButtonElement>(null)
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const rafRef = useRef<number | null>(null)
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingIndexRef = useRef<number | null>(null)
  const userNavigatedRef = useRef(false)
  const lastSettledIndexRef = useRef(0)

  const [activeIndex, setActiveIndex] = useState(0)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(reviews.length > 1)
  const [announcement, setAnnouncement] = useState("")

  const getNearestIndex = useCallback((track: HTMLDivElement): number => {
    const slides = slideRefs.current
    if (!slides.length) return 0
    const currentLeft = track.scrollLeft
    let bestIdx = 0
    let bestDist = Number.POSITIVE_INFINITY
    for (let i = 0; i < reviews.length; i++) {
      const el = slides[i]
      if (!el) continue
      const dist = Math.abs(el.offsetLeft - currentLeft)
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }
    return bestIdx
  }, [reviews.length])

  const syncEdgeStates = useCallback((track: HTMLDivElement) => {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth)
    const nextLeft = track.scrollLeft > 8
    const nextRight = track.scrollLeft < maxScroll - 8

    setCanScrollLeft((prev) => {
      if (prev && !nextLeft && document.activeElement === prevBtnRef.current) {
        nextBtnRef.current?.focus()
      }
      return nextLeft
    })

    setCanScrollRight((prev) => {
      if (prev && !nextRight && document.activeElement === nextBtnRef.current) {
        prevBtnRef.current?.focus()
      }
      return nextRight
    })
  }, [])

  const handleSettle = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    pendingIndexRef.current = null
    const settled = getNearestIndex(track)
    setActiveIndex(settled)
    syncEdgeStates(track)

    if (userNavigatedRef.current && settled !== lastSettledIndexRef.current) {
      lastSettledIndexRef.current = settled
      setAnnouncement(`Opinión ${settled + 1} de ${reviews.length}`)
    }
  }, [getNearestIndex, reviews.length, syncEdgeStates])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return

    syncEdgeStates(track)

    const onScroll = () => {
      userNavigatedRef.current = true
      if (pendingIndexRef.current === null) {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
        rafRef.current = requestAnimationFrame(() => {
          const nearest = getNearestIndex(track)
          setActiveIndex((prev) => (prev === nearest ? prev : nearest))
          syncEdgeStates(track)
        })
      }
      if (!("onscrollend" in track)) {
        if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
        settleTimerRef.current = setTimeout(handleSettle, 140)
      }
    }

    const onResize = () => {
      syncEdgeStates(track)
    }

    track.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onResize, { passive: true })
    if ("onscrollend" in track) {
      track.addEventListener("scrollend", handleSettle)
    }

    return () => {
      track.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onResize)
      if ("onscrollend" in track) {
        track.removeEventListener("scrollend", handleSettle)
      }
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    }
  }, [getNearestIndex, handleSettle, syncEdgeStates])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if ("closedBy" in HTMLDialogElement.prototype) return

    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close()
      }
    }

    dialog.addEventListener("pointerdown", onPointerDown)
    dialog.addEventListener("pointerup", onPointerUp)
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown)
      dialog.removeEventListener("pointerup", onPointerUp)
    }
  }, [])

  const scrollToSlide = (targetIdx: number) => {
    const track = trackRef.current
    const slide = slideRefs.current[targetIdx]
    if (!track || !slide) return

    const clamped = Math.max(0, Math.min(reviews.length - 1, targetIdx))
    userNavigatedRef.current = true
    pendingIndexRef.current = clamped
    setActiveIndex(clamped)

    const delta = slide.offsetLeft - track.scrollLeft
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches

    track.scrollBy({
      left: delta,
      behavior: reducedMotion ? "auto" : "smooth",
    })
  }

  const handleStep = (direction: "previous" | "next") => {
    const track = trackRef.current
    if (!track) return
    const baseIdx = pendingIndexRef.current ?? getNearestIndex(track)
    const nextIdx = direction === "next" ? baseIdx + 1 : baseIdx - 1
    if (nextIdx < 0 || nextIdx >= reviews.length) return
    scrollToSlide(nextIdx)
  }

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Testimoniales de clientes"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#F2F0EB]/75">
          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
          <span>Opiniones reales ({reviews.length})</span>
          {reviews.length > 3 && (
            <span className="hidden sm:inline text-[11px] font-normal normal-case tracking-normal text-white/50">
              • Desliza a la derecha para ver más
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            ref={prevBtnRef}
            type="button"
            onClick={() => handleStep("previous")}
            disabled={!canScrollLeft}
            aria-label="Opinión anterior"
            style={{ touchAction: "manipulation" }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:border-[#FF5A5F]/60 hover:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            ref={nextBtnRef}
            type="button"
            onClick={() => handleStep("next")}
            disabled={!canScrollRight}
            aria-label="Siguiente opinión"
            style={{ touchAction: "manipulation" }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:border-[#FF5A5F]/60 hover:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            style={{ touchAction: "manipulation" }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#FF5A5F]/40 bg-[#FF5A5F]/15 px-3.5 text-xs font-bold text-white transition hover:border-[#FF5A5F] hover:bg-[#FF5A5F]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F]"
          >
            <MessageSquareQuote className="h-3.5 w-3.5 text-[#FF5A5F]" />
            <span>Ver todas ({reviews.length})</span>
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label="Lista de opiniones de clientes"
        style={{ overscrollBehaviorX: "contain", touchAction: "pan-x pan-y" }}
        className="flex gap-4 overflow-x-auto no-scrollbar pb-1 snap-x snap-mandatory scroll-smooth motion-reduce:scroll-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F]/70 rounded-2xl"
      >
        {reviews.map((rev, idx) => (
          <article
            key={rev.id}
            ref={(el) => {
              slideRefs.current[idx] = el
            }}
            role="group"
            aria-roledescription="slide"
            aria-label={`${idx + 1} de ${reviews.length}`}
            data-marker-name={`Ir a opinión ${idx + 1} de ${rev.name}`}
            className="basis-[84%] sm:basis-[47%] lg:basis-[31.5%] shrink-0 snap-start p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
              {"★".repeat(Math.max(1, Math.min(5, rev.stars || 5)))}{" "}
              <span className="text-white/55 font-normal ml-1 truncate">{rev.event}</span>
            </div>
            <p className="text-xs text-[#F2F0EB]/85 leading-relaxed">
              &ldquo;{rev.text}&rdquo;
            </p>
            <span className="text-[11px] font-bold text-[#FF5A5F]">{rev.name}</span>
          </article>
        ))}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      {reviews.length > 1 && (
        <nav
          aria-label="Elegir opinión"
          className="flex items-center justify-center gap-1"
        >
          {reviews.map((rev, idx) => {
            const isActive = idx === activeIndex
            return (
              <button
                key={`dot-${rev.id}`}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={`Ir a opinión ${idx + 1} de ${rev.name}`}
                aria-current={isActive ? "true" : undefined}
                style={{ touchAction: "manipulation" }}
                className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F]"
              >
                <span
                  aria-hidden="true"
                  className={`block h-1.5 rounded-full transition-all ${
                    isActive ? "w-5 bg-[#FF5A5F]" : "w-1.5 bg-white/30"
                  }`}
                />
              </button>
            )
          })}
        </nav>
      )}

      <dialog
        ref={dialogRef}
        {...({ closedby: "any" } as Record<string, string>)}
        aria-labelledby="all-testimonials-title"
        className="m-auto w-[calc(100%-1.5rem)] max-w-4xl max-h-[85dvh] rounded-2xl border border-white/15 bg-[#0B0B14] p-0 text-[#F2F0EB] shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4 sm:px-6">
            <div>
              <h1
                id="all-testimonials-title"
                className="text-lg sm:text-xl font-black uppercase tracking-tight text-white"
              >
                Todas las opiniones ({reviews.length})
              </h1>
              <p className="text-xs text-white/60">
                Reseñas verificadas de bodas, eventos corporativos y fiestas privadas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Cerrar todas las opiniones"
              style={{ touchAction: "manipulation" }}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 overflow-y-auto p-5 sm:grid-cols-2 sm:p-6 custom-scrollbar">
            {reviews.map((rev) => (
              <article
                key={`modal-${rev.id}`}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <span>{"★".repeat(Math.max(1, Math.min(5, rev.stars || 5)))}</span>
                  <span className="truncate font-normal text-white/60">{rev.event}</span>
                </div>
                <p className="text-sm leading-relaxed text-[#F2F0EB]/90">
                  &ldquo;{rev.text}&rdquo;
                </p>
                <span className="text-xs font-bold text-[#FF5A5F]">{rev.name}</span>
              </article>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3.5 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-white/65">¿Viviste un evento con Vendetta?</span>
              <ReviewModal compact />
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              style={{ touchAction: "manipulation" }}
              className="rounded-lg border border-white/15 bg-white/[0.05] px-4 py-1.5 text-xs font-bold text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F]"
            >
              Cerrar
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}
