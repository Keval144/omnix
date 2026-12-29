import type { MetadataRoute } from "next";

const SITE_URL = "https://omnix.easelabs.in";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${SITE_URL}/`,
      lastModified: new Date("2026-12-29"),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/how-it-works`,
      lastModified: new Date("2026-12-29"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];
}
