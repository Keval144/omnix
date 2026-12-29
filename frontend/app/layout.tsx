import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Manrope, Syne } from "next/font/google";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://omnix.easelabs.in"),
  title: {
    default: "Omnix - AI Data Science & ML Notebook Platform",
    template: "%s | Omnix",
  },
  description:
    "Upload CSV, Excel, Parquet, images, audio, video, or .zip bundles, chat with an AI assistant grounded in 22 curated ML & DL guides, and generate executable Jupyter (.ipynb) notebooks with Omnix.",
  keywords: [
    "AI",
    "machine learning",
    "notebooks",
    "data science",
    "Python",
    "Jupyter",
    "CSV analysis",
  ],
  authors: [{ name: "Omnix" }],
  openGraph: {
    title: "Omnix - AI Data Science & ML Notebook Platform",
    description:
      "Upload datasets, chat with an AI data science assistant, and export structured Jupyter (.ipynb) notebooks.",
    url: "https://omnix.easelabs.in/",
    siteName: "Omnix",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/twiitercard.jpg",
        width: 1200,
        height: 630,
        alt: "Omnix - AI Data Science & ML Notebook Platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@kansagra_keval",
    creator: "@kansagra_keval",
    title: "Omnix - AI Data Science & ML Notebook Platform",
    description:
      "Upload datasets, chat with an AI data science assistant, and export structured Jupyter (.ipynb) notebooks.",
    images: ["/twiitercard.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const apiOrigin = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

  return (
    <html
      lang="en"
      className={`${manrope.variable} ${syne.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {apiOrigin && (
          <link
            rel="preconnect"
            href={apiOrigin}
            crossOrigin="use-credentials"
          />
        )}
      </head>
      <body className="font-sans antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
