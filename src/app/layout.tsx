import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { db } from "@/lib/db";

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${nohemi.variable} ${plusJakartaSans.variable} dark antialiased scroll-smooth`}
    >
      <body className="min-h-screen bg-background text-foreground flex flex-col">
        <Toaster theme="dark" position="bottom-right" richColors />
        {children}
      </body>
    </html>
  );
}
