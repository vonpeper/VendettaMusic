import Script from 'next/script'
import { db } from "@/lib/db"

export async function SchemaMarkup() {
  const [config, reviews, musicians, publicEvents] = await Promise.all([
    db.globalConfig.findUnique({
      where: { id: "vendetta_config" },
      select: { facebookUrl: true, instagramUrl: true, tiktokUrl: true }
    }).catch(() => null),
    db.review.findMany({ where: { status: "approved" } }).catch(() => []),
    db.publicBandMember.findMany({ orderBy: { order: "asc" } }).catch(() => []),
    // Obtener fechas futuras que sean públicas (solo columnas requeridas para JSON-LD)
    db.event.findMany({
      where: {
        isPublic: true,
        date: { gte: new Date() }
      },
      select: {
        id: true,
        customName: true,
        date: true,
        musicianNotes: true,
        location: {
          select: {
            name: true,
            address: true,
            city: true,
          }
        }
      },
      orderBy: { date: "asc" },
      take: 5
    }).catch(() => []),
  ])

  // 1. URLs de Redes y Configuración Base
  const logo = "https://vendetta.mx/images/logo-vendetta-2026.webp"
  const sameAs = [
    config?.facebookUrl || "https://www.facebook.com/vendettamusica",
    config?.instagramUrl || "https://www.instagram.com/vendettamusica",
    config?.tiktokUrl || "https://www.tiktok.com/@vendetta.rock",
    "https://www.youtube.com/@vendettamx"
  ]

  // 2. Esquema de Organización (Organization)
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": "https://vendetta.mx/#organization",
    "name": "Vendetta Live Music",
    "url": "https://vendetta.mx",
    "logo": logo,
    "image": "https://vendetta.mx/images/shows/arma-tu-show.jpg",
    "description": "Banda profesional de pop y rock en vivo de alto impacto para eventos corporativos, fiestas de cumpleaños, happenings, festivales y celebraciones exclusivas en México.",
    "email": "rock.vendettamx@gmail.com",
    "sameAs": sameAs,
    "areaServed": [
      { "@type": "Place", "name": "Metepec" },
      { "@type": "Place", "name": "Toluca" },
      { "@type": "Place", "name": "Valle de Bravo" },
      { "@type": "Place", "name": "Avándaro" },
      { "@type": "Place", "name": "Ciudad de México" },
      { "@type": "Place", "name": "Cuernavaca" },
      { "@type": "Place", "name": "Querétaro" },
      { "@type": "Place", "name": "Estado de México" },
      { "@type": "Place", "name": "Morelos" }
    ]
  }

  // 3. Esquema de MusicGroup / PerformingGroup
  const musicGroupSchema = {
    "@context": "https://schema.org",
    "@type": "MusicGroup",
    "@id": "https://vendetta.mx/#musicgroup",
    "name": "Vendetta Live Music",
    "url": "https://vendetta.mx",
    "logo": logo,
    "description": "Show de pop & rock en vivo con formato de concierto de gira para eventos corporativos, cumpleaños, bodas y festivales.",
    "genre": ["Pop Rock", "Rock", "Pop", "Concert Experience", "80s Pop", "90s Rock"],
    "sameAs": sameAs,
    "musicGroupMember": musicians.map(m => ({
      "@type": "OrganizationRole",
      "member": {
        "@type": "Person",
        "name": m.name,
        "jobTitle": m.role,
        "description": m.shortBio,
        "image": m.img.startsWith("http") ? m.img : `https://vendetta.mx${m.img}`
      },
      "roleName": m.role
    })),
    "hasOfferCatalog": {
      "@id": "https://vendetta.mx/#offercatalog"
    }
  }

  // 3b. Catálogo Oficial de Experiencias (OfferCatalog)
  const offerCatalogSchema = {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    "@id": "https://vendetta.mx/#offercatalog",
    "name": "Catálogo Oficial de Shows Vendetta Live Music",
    "itemListElement": [
      {
        "@type": "Offer",
        "name": "Show Vendetta Essential",
        "description": "Formato acústico y compacto para eventos íntimos y bodas boutique (hasta 100 pax).",
        "itemOffered": {
          "@type": "Service",
          "name": "Vendetta Essential Live Show",
          "serviceType": "Boutique Acoustic & Compact Live Show",
          "provider": { "@id": "https://vendetta.mx/#organization" },
          "areaServed": ["Metepec", "Toluca", "Valle de Bravo", "Ciudad de México", "Querétaro", "Cuernavaca"]
        }
      },
      {
        "@type": "Offer",
        "name": "Show Vendetta Experience",
        "description": "Show completo con refuerzo de audio y diseño de iluminación para salones (100 a 300 pax).",
        "itemOffered": {
          "@type": "Service",
          "name": "Vendetta Experience Full Band Show",
          "serviceType": "Full Band Pop & Rock Live Concert",
          "provider": { "@id": "https://vendetta.mx/#organization" },
          "areaServed": ["Metepec", "Toluca", "Valle de Bravo", "Ciudad de México", "Querétaro", "Cuernavaca"]
        }
      },
      {
        "@type": "Offer",
        "name": "Show Vendetta Festival",
        "description": "Producción de gran escala con templete, pantalla e ingeniería de audio (+300 pax).",
        "itemOffered": {
          "@type": "Service",
          "name": "Vendetta Festival Concert Grade Show",
          "serviceType": "Concert-Grade Festival Live Production",
          "provider": { "@id": "https://vendetta.mx/#organization" },
          "areaServed": ["Metepec", "Toluca", "Valle de Bravo", "Ciudad de México", "Querétaro", "Cuernavaca"]
        }
      }
    ]
  }

  // 3c. Esquema de Negocio de Entretenimiento Local (EntertainmentBusiness)
  const entertainmentBusinessSchema = {
    "@context": "https://schema.org",
    "@type": "EntertainmentBusiness",
    "@id": "https://vendetta.mx/#entertainment-business",
    "name": "Vendetta Live Music",
    "url": "https://vendetta.mx",
    "logo": logo,
    "image": "https://vendetta.mx/images/vendetta-hero-og-v2.jpg?v=3",
    "description": "Empresa y productora de espectáculos de pop & rock en vivo para eventos corporativos, bodas, aniversarios y festivales con cobertura en CDMX, Valle de Bravo, Metepec, Toluca y Querétaro.",
    "telephone": "+52-722-241-7045",
    "email": "rock.vendettamx@gmail.com",
    "priceRange": "$$$",
    "address": {
      "@type": "PostalAddress",
      "addressLocality": "Metepec",
      "addressRegion": "Estado de México",
      "addressCountry": "MX"
    },
    "geo": {
      "@type": "GeoCoordinates",
      "latitude": 19.2567,
      "longitude": -99.6048
    },
    "areaServed": [
      { "@type": "City", "name": "Ciudad de México" },
      { "@type": "City", "name": "Valle de Bravo" },
      { "@type": "City", "name": "Metepec" },
      { "@type": "City", "name": "Toluca" },
      { "@type": "City", "name": "Querétaro" },
      { "@type": "City", "name": "Cuernavaca" }
    ],
    "hasOfferCatalog": {
      "@id": "https://vendetta.mx/#offercatalog"
    }
  }

  // 4. Esquema de WebSite
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": "https://vendetta.mx/#website",
    "url": "https://vendetta.mx",
    "name": "Vendetta Live Music",
    "publisher": {
      "@id": "https://vendetta.mx/#organization"
    }
  }

  // 5. Esquemas de Servicios (Services)
  const servicesSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "itemListElement": [
      {
        "@type": "Service",
        "@id": "https://vendetta.mx/#servicio-corporativo",
        "name": "Música en Vivo para Eventos Corporativos y Cenas de Gala",
        "serviceType": "Corporate Event Entertainment",
        "provider": { "@id": "https://vendetta.mx/#organization" },
        "description": "Show musical en vivo de pop & rock para congresos, aniversarios de marcas, kick-offs y cenas de fin de año con facturación CFDI 4.0 y audio profesional.",
        "areaServed": ["Ciudad de México", "Toluca", "Metepec", "Valle de Bravo", "Cuernavaca", "Querétaro"]
      },
      {
        "@type": "Service",
        "@id": "https://vendetta.mx/#servicio-cumpleanos",
        "name": "Show de Pop & Rock para Cumpleaños y Fiestas Privadas",
        "serviceType": "Private Party & Birthday Live Band",
        "provider": { "@id": "https://vendetta.mx/#organization" },
        "description": "Concierto real en vivo para fiestas de 30, 40 y 50 años o aniversarios privados. Show de pop rock en vivo en inglés y español con sonido de festival, metales y voces.",
        "areaServed": ["CDMX", "Metepec", "Toluca", "Valle de Bravo", "Avándaro", "Cuernavaca", "Tepoztlán", "Malinalco", "Ixtapan de la Sal", "Querétaro", "San Miguel de Allende", "Puebla"]
      },
      {
        "@type": "Service",
        "@id": "https://vendetta.mx/#servicio-happening",
        "name": "Happening y Show Estelar de Concierto en Vivo",
        "serviceType": "Live Music Happening",
        "provider": { "@id": "https://vendetta.mx/#organization" },
        "description": "Intervención cumbre de 2 a 4 horas continuas de adrenalina e instrumentación 100% en vivo.",
        "areaServed": ["CDMX", "Metepec", "Toluca", "Valle de Bravo", "Avándaro", "Cuernavaca", "Tepoztlán", "Malinalco", "Ixtapan de la Sal", "Querétaro", "San Miguel de Allende", "Puebla"]
      }
    ]
  }

  // 6. Esquema de FAQPage
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
      {
        "@type": "Question",
        "name": "¿Qué distingue el show de Vendetta de otras opciones musicales?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Vendetta es una banda de concierto en vivo con un potente show de pop & rock en inglés y español, sección de metales, vocalistas estelares y producción de audio e iluminación robótica de nivel festival para bodas, eventos corporativos y fiestas privadas."
        }
      },
      {
        "@type": "Question",
        "name": "¿Emiten factura fiscal (CFDI 4.0) para eventos empresariales y corporativos?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Sí, emitimos facturación electrónica formal con CFDI 4.0 y contamos con constancia de situación fiscal al día para cumplir con los requerimientos contables y de compras de empresas y agencias de eventos."
        }
      },
      {
        "@type": "Question",
        "name": "¿Qué incluye el show en vivo de Vendetta Live Music?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Nuestros shows incluyen quinteto o septeto con metales (voz femenina, voz masculina, guitarra eléctrica, bajo, batería acústica, saxofón y trompeta), sistema de audio profesional de alta definición e ingeniero de audio en sala."
        }
      },
      {
        "@type": "Question",
        "name": "¿Cuál es su área de cobertura para eventos?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Vendetta Live Music ofrece cobertura en Metepec, Toluca, Valle de Bravo, Avándaro, Ciudad de México (CDMX), Cuernavaca (Morelos) y Querétaro."
        }
      },
      {
        "@type": "Question",
        "name": "¿Con cuánta anticipación se debe reservar la fecha del evento?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Se recomienda reservar con al menos 2 a 6 meses de anticipación, especialmente para temporadas altas de fin de año corporativo y fines de semana de eventos sociales."
        }
      },
      {
        "@type": "Question",
        "name": "¿Cuentan con servicio de DJ para los recesos de la banda?",
        "acceptedAnswer": {
          "@type": "Answer",
          "text": "Sí, en nuestros paquetes incluimos servicio de DJ profesional para mantener la pista de baile encendida durante los intermedios del show en vivo."
        }
      }
    ]
  }

  // 6. Esquema de Calificación Agregada (AggregateRating & Review)
  let ratingSchema: any = null
  if (reviews.length > 0) {
    const totalStars = reviews.reduce((sum, r) => sum + (r.stars || 5), 0)
    const averageRating = (totalStars / reviews.length).toFixed(1)
    
    ratingSchema = {
      "@context": "https://schema.org",
      "@type": "Product",
      "@id": "https://vendetta.mx/#product_rating",
      "name": "Servicio de Música en Vivo - Vendetta Live Music",
      "image": "https://vendetta.mx/images/shows/arma-tu-show.jpg",
      "description": "Show de pop & rock en vivo con atmósfera de concierto para bodas y eventos corporativos.",
      "brand": {
        "@id": "https://vendetta.mx/#organization"
      },
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": averageRating,
        "reviewCount": reviews.length,
        "bestRating": "5",
        "worstRating": "1"
      },
      "review": reviews.slice(0, 5).map(r => ({
        "@type": "Review",
        "author": {
          "@type": "Person",
          "name": r.name
        },
        "datePublished": r.createdAt.toISOString().split('T')[0],
        "reviewBody": r.text,
        "reviewRating": {
          "@type": "Rating",
          "ratingValue": r.stars || 5,
          "bestRating": "5",
          "worstRating": "1"
        }
      }))
    }
  }

  // 7. Esquema de Objeto de Video (VideoObject)
  const videoSchema = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "name": "Vendetta Live Music Show en Acción",
    "description": "Video promocional de la banda de pop & rock Vendetta Live Music en vivo para eventos sociales y corporativos.",
    "thumbnailUrl": [
      "https://img.youtube.com/vi/607_nxc0Rqc/maxresdefault.jpg"
    ],
    "uploadDate": "2026-05-01T00:00:00Z",
    "contentUrl": "https://www.youtube.com/watch?v=607_nxc0Rqc",
    "embedUrl": "https://www.youtube.com/embed/607_nxc0Rqc",
    "interactionStatistic": {
      "@type": "InteractionCounter",
      "interactionType": { "@type": "WriteAction" },
      "userInteractionCount": 1500
    }
  }

  // 8. Esquema de Próximos Eventos Públicos (MusicEvent)
  const eventSchemas = publicEvents.map(evt => ({
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    "name": evt.customName || "Presentación en Vivo - Vendetta",
    "startDate": evt.date.toISOString(),
    "location": {
      "@type": "Place",
      "name": evt.location?.name || "Por confirmar",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": evt.location?.address || "Por confirmar",
        "addressLocality": evt.location?.city || "Estado de México",
        "addressCountry": "MX"
      }
    },
    "image": "https://vendetta.mx/images/shows/arma-tu-show.jpg",
    "description": evt.musicianNotes || "Show en vivo de pop y rock para conciertos y eventos privados.",
    "performer": {
      "@id": "https://vendetta.mx/#musicgroup"
    }
  }))

  return (
    <>
      <Script
        id="organization-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      <Script
        id="musicgroup-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(musicGroupSchema) }}
      />
      <Script
        id="entertainment-business-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(entertainmentBusinessSchema) }}
      />
      <Script
        id="offercatalog-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(offerCatalogSchema) }}
      />
      <Script
        id="website-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
      />
      <Script
        id="services-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(servicesSchema) }}
      />
      <Script
        id="faq-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      {ratingSchema && (
        <Script
          id="rating-schema"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ratingSchema) }}
        />
      )}
      <Script
        id="video-schema"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(videoSchema) }}
      />
      {eventSchemas.map((schema, idx) => (
        <Script
          key={idx}
          id={`event-schema-${idx}`}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}
    </>
  )
}
