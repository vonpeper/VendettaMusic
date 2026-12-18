import Script from "next/script"
import { db } from "@/lib/db"
import { PublicNavbar } from "@/components/layout/PublicNavbar"
import { PublicFooter } from "@/components/layout/PublicFooter"
import { SchemaMarkup } from "@/components/public/SchemaMarkup"
import { GoogleAnalytics } from "@/components/public/GoogleAnalytics"

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const config = await db.globalConfig.findUnique({
    where: { id: "vendetta_config" },
    select: {
      googleAnalyticsMeasurementId: true,
    }
  }).catch(() => null)

  const gaId = config?.googleAnalyticsMeasurementId || "G-455QYSRC2D"

  return (
    <div className="flex flex-col min-h-screen w-full relative">
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
        strategy="lazyOnload"
      />
      <Script id="ga4-init" strategy="lazyOnload">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${gaId}');
        `}
      </Script>
      <GoogleAnalytics measurementId={config?.googleAnalyticsMeasurementId} />
      <SchemaMarkup />
      <PublicNavbar />
      <main className="flex-1 w-full relative">
        {children}
      </main>
      <PublicFooter />
    </div>
  )
}
