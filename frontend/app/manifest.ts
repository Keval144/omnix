import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Omnix - AI Data Science & ML Notebook Platform",
    short_name: "Omnix",
    description:
      "Upload CSV, Excel, Parquet, images, audio, video, or .zip bundles, chat with an AI assistant grounded in 22 curated ML & DL guides, and generate executable Jupyter (.ipynb) notebooks.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#10b981",
    icons: [
      {
        src: "/favicon-for-public/web-app-manifest-192x192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/favicon-for-public/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
