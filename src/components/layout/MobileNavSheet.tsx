"use client"

import React from "react"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Menu, Calendar } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet"
import { trackGoogleEvent } from "@/components/public/GoogleAnalytics"

export const NAV_LINKS = [
  { href: "/#inicio", label: "Inicio" },
  { href: "/#paquetes", label: "Paquetes" },
  { href: "/#servicios", label: "El Show" },
  { href: "/#fechas", label: "Fechas" },
  { href: "/#testimonios", label: "Opiniones" },
]

export function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, href: string) {
  if (href.startsWith("/#")) {
    const targetId = href.replace("/#", "")
    if (typeof window !== "undefined" && window.location.pathname === "/") {
      e.preventDefault()
      const scroll = () => {
        const el = document.getElementById(targetId)
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      }
      scroll()
      setTimeout(scroll, 120)
      setTimeout(scroll, 350)
      window.history.pushState(null, "", href)
    }
  }
}

export function MobileNavSheet() {
  return (
    <div className="lg:hidden">
      <Sheet>
        <SheetTrigger 
          aria-label="Abrir menú de navegación"
          render={
            <Button variant="ghost" size="icon" className="text-[#F2F0EB] hover:bg-white/10 rounded-xl" aria-label="Abrir menú de navegación" />
          }
        >
          <Menu className="h-6 w-6" />
        </SheetTrigger>
        <SheetContent side="right" className="bg-gradient-to-b from-[#07080D] via-[#15152B] to-[#42112D] border-l border-white/10 w-80 text-white p-0 overflow-hidden backdrop-blur-2xl">
          <div className="flex flex-col h-full overflow-y-auto custom-scrollbar">
            <div className="p-6 border-b border-white/10">
              <SheetHeader className="text-left mb-6">
                <div className="h-14 flex items-center self-start">
                  <Image 
                    src="/images/logo-vendetta-2026.webp" 
                    alt="Vendetta Live Music" 
                    width={190}
                    height={58}
                    unoptimized
                    className="h-full w-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]"
                  />
                </div>
                <SheetTitle className="sr-only">Menú de Navegación</SheetTitle>
              </SheetHeader>
              <div className="space-y-1">
                {NAV_LINKS.map((link) => (
                  <SheetClose
                    key={link.label}
                    render={
                      <Link
                        href={link.href}
                        onClick={(e) => handleNavClick(e, link.href)}
                        className="flex items-center py-3.5 text-sm font-semibold uppercase tracking-[0.18em] transition-all border-b border-white/5 last:border-none text-[#F2F0EB]/90 hover:text-[#FF5A5F]"
                      />
                    }
                  >
                    <span>{link.label}</span>
                  </SheetClose>
                ))}
              </div>
            </div>

            <div className="p-6 mt-auto space-y-3">
              <SheetClose
                render={
                  <Link
                    href="/cotizar"
                    className="block w-full"
                    onClick={() => trackGoogleEvent("cta_quote_click", { location: "mobile_nav" })}
                  />
                }
              >
                <Button variant="default" className="w-full py-6 font-semibold text-xs uppercase tracking-widest rounded-2xl shadow-xl shadow-[#FF5A5F]/20 bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] text-[#F2F0EB] border border-white/20">
                  <Calendar className="w-4 h-4 mr-2" /> Cotizar Fecha
                </Button>
              </SheetClose>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
