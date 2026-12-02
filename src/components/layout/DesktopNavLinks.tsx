"use client"

import React, { useEffect } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Lock, Disc3 } from "lucide-react"
import { NAV_LINKS, handleNavClick } from "./MobileNavSheet"

export function DesktopNavLinks() {
  useEffect(() => {
    if (typeof window === "undefined") return
    const hash = window.location.hash
    if (hash) {
      const id = hash.replace("#", "")
      const scroll = () => {
        const el = document.getElementById(id)
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      }
      setTimeout(scroll, 250)
      setTimeout(scroll, 600)
    }
  }, [])

  return (
    <nav className="hidden lg:flex gap-4 xl:gap-6 items-center">
      {NAV_LINKS.map((link) => {
        if ((link as any).isButton) {
          return (
            <Link 
              key={link.label} 
              href={link.href} 
              onClick={(e) => handleNavClick(e, link.href)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#20D5E5]/40 bg-[#20D5E5]/10 text-[#20D5E5] hover:bg-[#20D5E5]/20 hover:border-[#20D5E5]/70 hover:shadow-[0_0_14px_rgba(32,213,229,0.35)] text-xs font-semibold uppercase tracking-wider transition-all duration-300 whitespace-nowrap cursor-pointer"
            >
              <Disc3 className="w-3.5 h-3.5 animate-spin" />
              <span>{link.label}</span>
            </Link>
          )
        }
        return (
          <Link 
            key={link.label} 
            href={link.href} 
            onClick={(e) => handleNavClick(e, link.href)}
            className="font-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#F2F0EB]/80 hover:text-[#FF5A5F] hover:drop-shadow-[0_0_8px_rgba(255,90,95,0.6)] transition-all whitespace-nowrap"
          >
            {link.label}
          </Link>
        )
      })}
      <div className="w-px h-4 bg-white/15 mx-1" />
      <Link href="/cotizar">
        <Button className="bg-gradient-to-r from-[#6F0D2B] via-[#A91D4D] to-[#FF5A5F] hover:from-[#7e1032] hover:to-[#ff6d72] text-[#F2F0EB] font-sans font-semibold text-xs uppercase tracking-wider px-6 h-10 rounded-xl shadow-lg shadow-[#FF5A5F]/25 hover:shadow-[#FF5A5F]/40 hover:scale-[1.03] transition-all duration-300 border border-white/20 cursor-pointer">
          Cotizar
        </Button>
      </Link>
      <Link href="/auth/login" className="text-white/40 hover:text-[#FF5A5F] transition-colors p-2" title="Admin Login">
        <Lock className="w-4 h-4" />
      </Link>
    </nav>
  )
}
