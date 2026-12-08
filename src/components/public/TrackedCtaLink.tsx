"use client"

import Link from "next/link"
import React from "react"
import { trackGoogleEvent } from "@/components/public/GoogleAnalytics"

interface TrackedCtaLinkProps {
  href: string
  eventName?: string
  eventParams?: Record<string, any>
  className?: string
  children: React.ReactNode
}

export function TrackedCtaLink({
  href,
  eventName = "cta_quote_click",
  eventParams,
  className,
  children,
}: TrackedCtaLinkProps) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => {
        trackGoogleEvent(eventName, eventParams)
      }}
    >
      {children}
    </Link>
  )
}
