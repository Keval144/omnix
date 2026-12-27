import type { Metadata } from "next";
import { JetBrains_Mono, Manrope, Syne } from "next/font/google";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-sans",
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://omnix.easelabs.in"),
  title: {
    default: "Omnix - AI Data Science & ML Notebook Platform",
    template: "%s | Omnix",
  },
  description:
    "Upload CSV or Excel datasets, chat with an AI assistant grounded in curated ML guides, and generate structured Jupyter (.ipynb) notebooks with Omnix.",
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
        url: "/twiitercard.png",
        width: 1200,
        height: 630,
        alt: "Omnix - AI Data Science & ML Notebook Platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "https://omnix.easelabs.in/",
    creator: "@kansagra_keval",
    title: "Omnix - AI Data Science & ML Notebook Platform",
    description:
      "Upload datasets, chat with an AI data science assistant, and export structured Jupyter (.ipynb) notebooks.",
    images: ["/twiitercard.png"],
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
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${manrope.variable} ${syne.variable} ${jetbrainsMono.variable} antialiased`}
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
