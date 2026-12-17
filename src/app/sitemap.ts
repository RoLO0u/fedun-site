import type { MetadataRoute } from "next";
import { getAllLastUpdated } from "@/lib/db/lastUpdatedActions";
import { getAllPosts } from "@/lib/db/postActions";
import { getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

function toValidDate(value: Date | string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();

  let posts: Awaited<ReturnType<typeof getAllPosts>> = [];
  const lastUpdatedMap = new Map<number, Date>();

  try {
    const [fetchedPosts, fetchedLastUpdated] = await Promise.all([
      getAllPosts(),
      getAllLastUpdated(),
    ]);
    posts = fetchedPosts;
    for (const item of fetchedLastUpdated) {
      const date = toValidDate(item.date);
      if (date) {
        lastUpdatedMap.set(item.id, date);
      }
    }
  } catch {
    // Fall back to static routes if the database is unavailable
  }

  const latestPostDate = posts.reduce<Date | undefined>((latest, post) => {
    const postDate = toValidDate(post.updatedAt);
    if (!postDate) return latest;
    return !latest || postDate > latest ? postDate : latest;
  }, undefined);

  const latestSiteDate = [
    ...lastUpdatedMap.values(),
    ...(latestPostDate ? [latestPostDate] : []),
  ].reduce<Date | undefined>(
    (latest, date) => (!latest || date > latest ? date : latest),
    undefined
  );

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: siteUrl,
      lastModified: latestSiteDate,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${siteUrl}/analyze`,
      lastModified: lastUpdatedMap.get(0),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${siteUrl}/l`,
      lastModified: lastUpdatedMap.get(2),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${siteUrl}/sticker-sets`,
      lastModified: lastUpdatedMap.get(3),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${siteUrl}/post`,
      lastModified: latestPostDate ?? lastUpdatedMap.get(4),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${siteUrl}/contact`,
      changeFrequency: "yearly",
      priority: 0.5,
    },
    {
      url: `${siteUrl}/privacy`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  const postRoutes: MetadataRoute.Sitemap = posts.map((post) => ({
    url: `${siteUrl}/post/${encodeURIComponent(post.id)}`,
    lastModified: toValidDate(post.updatedAt),
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  return [...staticRoutes, ...postRoutes];
}
