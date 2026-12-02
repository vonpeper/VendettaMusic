import React from "react"
import Link from "next/link"
import Image from "next/image"
import { DesktopNavLinks } from "./DesktopNavLinks"
import { MobileNavSheet } from "./MobileNavSheet"

export function PublicNavbar() {
  return (
    <header className="fixed top-0 w-full z-50 border-b border-white/10 bg-[#07080D]/90 md:bg-[#07080D]/75 backdrop-blur-md shadow-[0_8px_32px_rgba(7,8,13,0.6)] transform-gpu">
      {/* Subtle glowing accent line at the top border */}
      <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-[#FF5A5F]/40 to-transparent" />

      <div className="container mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 group transition-transform duration-300 hover:scale-[1.02]">
          <div className="h-13 md:h-14 flex items-center relative">
            <Image 
              src="/images/logo-vendetta-2026.webp" 
              alt="Vendetta Live Music" 
              width={190}
              height={58}
              priority
              unoptimized
              className="h-full w-auto object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]"
            />
          </div>
        </Link>
        
        {/* Desktop Nav */}
        <DesktopNavLinks />
 
        {/* Mobile Nav Button */}
        <MobileNavSheet />
      </div>
    </header>
  )
}
