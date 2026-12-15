import type { Metadata } from "next";

const defaultSiteUrl = "https://www.pickyalo.com";

export function getSiteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? defaultSiteUrl;
}

export function getBaseMetadata({
  title,
  description,
  path = "/",
  image = "/opengraph-image",
}: {
  title: string;
  description: string;
  path?: string;
  image?: string;
}): Metadata {
  const siteUrl = getSiteUrl();
  const canonicalUrl = new URL(path, siteUrl).toString();
  const imageUrl = new URL(image, siteUrl).toString();

  return {
    title,
    description,
    keywords: ["Pickyalo", "Talavera de la Reina", "comercio local", "productos locales", "qué hacer en Talavera de la Reina", "eventos en Talavera de la Reina"],
    alternates: {
      canonical: canonicalUrl,
      languages: { "es-ES": canonicalUrl },
    },
    category: "descubrimiento local",
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: "Pickyalo",
      locale: "es_ES",
      type: "website",
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
  };
}

export function getNoIndexMetadata({
  title,
  description,
}: {
  title: string;
  description: string;
}): Metadata {
  return {
    title,
    description,
    robots: {
      index: false,
      follow: false,
      googleBot: {
        index: false,
        follow: false,
        noimageindex: true,
      },
    },
  };
}
