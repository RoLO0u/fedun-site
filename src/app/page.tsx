import type { Metadata } from "next";
import { lastUpdatedType } from "@/lib/db/lastUpdatedTypes";
import { getAllLastUpdated } from "@/lib/db/lastUpdatedActions";
import HomePage from "@/components/homePage";
import { getSiteUrl, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    absolute: `${SITE_NAME} — Telegram Chat Analyzer, Sticker Packs & Tools`,
  },
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: `${SITE_NAME} — Telegram Chat Analyzer, Sticker Packs & Tools`,
    description: SITE_DESCRIPTION,
    url: "/",
  },
};

export default async function Home() {
  const lastUpdated = (await getAllLastUpdated()) as lastUpdatedType[];
  const siteUrl = getSiteUrl();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: siteUrl,
    description: SITE_DESCRIPTION,
    author: {
      "@type": "Person",
      name: "Roman Fedun",
      url: `${siteUrl}/contact`,
      sameAs: [
        "https://github.com/RoLO0u",
        "https://t.me/feddunn",
        "https://x.com/FedunnRoman",
        "https://bsky.app/profile/feddunn.bsky.social",
      ],
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HomePage lastUpdatedData={lastUpdated} />
    </>
  );
}
