import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { SchemaMarkup } from "@/components/public/SchemaMarkup"
import { Toaster } from "sonner"

import { db } from "@/lib/db";
import { PwaStandaloneRedirect } from "@/components/pwa/PwaStandaloneRedirect";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#07080D",
};

const nohemi = localFont({
  src: [
    { path: "../../public/fonts/nohemi/Nohemi-Bold.woff2", weight: "700", style: "normal" },
    { path: "../../public/fonts/nohemi/Nohemi-Black.woff2", weight: "900", style: "normal" },
  ],
  variable: "--font-nohemi",
  display: "swap",
  preload: false,
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  display: "swap",
});

import { GoogleAnalytics } from "@/components/public/GoogleAnalytics"

export async function generateMetadata(): Promise<Metadata> {
  const config = await db.globalConfig.findUnique({
    where: { id: "vendetta_config" },
    select: {
      ogTitle: true,
      ogDescription: true,
      ogImage: true,
      googleSiteVerification: true,
    }
  }).catch(() => null);

  const title = config?.ogTitle || "Vendetta | Pop & Rock en Vivo para Eventos";
  const description = config?.ogDescription || "Banda profesional de pop y rock en vivo para bodas, eventos corporativos y celebraciones en México. Experiencia real de concierto con producción premium.";
  const image = config?.ogImage || 'https://vendetta.mx/images/og/vendetta-brand-card.jpg?v=20261110v5';
  const siteVerification = config?.googleSiteVerification || 'xjvpyyI3SwGAqhLJVUhNf23uPakHwn4fkJ82NMkpNpY';

  return {
    title,
    description,
    metadataBase: new URL('https://vendetta.mx'),
    verification: {
      google: siteVerification,
    },
    icons: {
      icon: '/favicon.ico',
      shortcut: '/favicon.ico',
      apple: '/icon.png',
      other: [
        {
          rel: 'image_src',
          url: image,
        },
      ],
    },
    openGraph: {
      title,
      description,
      url: 'https://vendetta.mx',
      siteName: 'Vendetta Live Music',
      images: [
        {
          url: image,
          secureUrl: image,
          width: 1200,
          height: 630,
          alt: 'Vendetta Live Music Show',
          type: 'image/jpeg',
        },
      ],
      locale: 'es_MX',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const config = await db.globalConfig.findUnique({
    where: { id: "vendetta_config" },
    select: {
      googleAnalyticsMeasurementId: true,
      googleSiteVerification: true,
    }
  }).catch(() => null);

  const siteVerification = config?.googleSiteVerification || 'xjvpyyI3SwGAqhLJVUhNf23uPakHwn4fkJ82NMkpNpY';
  const gaId = config?.googleAnalyticsMeasurementId || 'G-455QYSRC2D';

  return (
    <html
      lang="es"
      className={`${nohemi.variable} ${plusJakartaSans.variable} dark antialiased scroll-smooth`}
    >
      <head>
        {/* Google Tag & Analytics (GA4) diferido para no competir con el LCP */}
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
        <meta name="google-site-verification" content={siteVerification} />
        {/* Redirección instantánea a la agenda si la app se abre en modo standalone (PWA en Android / iOS) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var isStandalone = window.matchMedia('(display-mode: standalone)').matches || 
                                     window.navigator.standalone === true || 
                                     (document.referrer && document.referrer.indexOf('android-app://') !== -1);
                  var isExplicitWeb = window.location.search.indexOf('view=web') !== -1 || window.sessionStorage.getItem('pwa_view_web') === '1';
                  if (isStandalone && window.location.pathname === '/' && !isExplicitWeb) {
                    window.location.replace('/agenda');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-screen bg-background text-foreground flex flex-col">
        <GoogleAnalytics measurementId={config?.googleAnalyticsMeasurementId} />
        <PwaStandaloneRedirect />
        <Toaster theme="dark" position="bottom-right" richColors />
        <SchemaMarkup />
        {children}
      </body>
    </html>
  );
}
