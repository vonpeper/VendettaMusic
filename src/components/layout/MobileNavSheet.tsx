"use client"

import React from "react"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Menu, Calendar, Lock, Disc3 } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet"

export const NAV_LINKS = [
  { href: "/#inicio", label: "Inicio" },
  { href: "/#paquetes", label: "Paquetes" },
  { href: "/#reproductor", label: "Reproductor", isButton: true },
  { href: "/#servicios", label: "Show" },
  { href: "/#nosotros", label: "La Banda" },
  { href: "/#fechas", label: "Fechas" },
  { href: "/#galeria", label: "Galería" },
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
                        className={`flex items-center py-3.5 text-sm font-semibold uppercase tracking-[0.18em] transition-all border-b border-white/5 last:border-none ${
                          (link as any).isButton 
                            ? "text-[#20D5E5] hover:text-[#20D5E5]/80 font-bold" 
                            : "text-[#F2F0EB]/90 hover:text-[#FF5A5F]"
                        }`}
                      />
                    }
                  >
                    {(link as any).isButton ? (
                      <div className="flex items-center justify-between w-full">
                        <span className="flex items-center gap-2">
                          <Disc3 className="w-4 h-4 text-[#20D5E5] animate-spin" />
                          <span>{link.label}</span>
                        </span>
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-[#20D5E5]/20 text-[#20D5E5] font-bold border border-[#20D5E5]/30">
                          EN VIVO
                        </span>
                      </div>
                    ) : (
                      <span>{link.label}</span>
                    )}
                  </SheetClose>
                ))}
              </div>
            </div>
            
            <div className="p-6 mt-auto space-y-3">
              <SheetClose 
                render={
                  <Link 
                    href="/#reproductor" 
                    onClick={(e) => handleNavClick(e, "/#reproductor")}
                    className="block w-full" 
                  />
                }
              >
                <Button variant="outline" className="w-full py-5 border-[#20D5E5]/40 bg-[#20D5E5]/10 text-[#20D5E5] hover:bg-[#20D5E5]/20 font-semibold text-xs uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2">
                  <Disc3 className="w-4 h-4 animate-spin text-[#20D5E5]" /> Reproductor en Vivo
                </Button>
              </SheetClose>

              <SheetClose 
                render={
                  <Link href="/cotizar" className="block w-full" />
                }
              >
                <Button variant="default" className="w-full py-6 font-semibold text-xs uppercase tracking-widest rounded-2xl shadow-xl shadow-[#FF5A5F]/20 bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] text-[#F2F0EB] border border-white/20">
                  <Calendar className="w-4 h-4 mr-2" /> Cotizar mi Evento
                </Button>
              </SheetClose>
              <Link href="/auth/login" className="flex items-center justify-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-white/30 hover:text-[#FF5A5F] transition-colors pt-4">
                <Lock className="w-3 h-3" /> Login Admin
              </Link>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
