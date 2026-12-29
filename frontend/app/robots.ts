import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/how-it-works"],
        disallow: ["/share/", "/dashboard/", "/api/"],
      },
    ],
    sitemap: "https://omnix.easelabs.in/sitemap.xml",
  };
}
