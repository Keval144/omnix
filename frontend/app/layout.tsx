import type { Metadata } from "next";
import { Manrope, Syne } from "next/font/google";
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

export const metadata: Metadata = {
  metadataBase: new URL("https://omnix.easelabs.in"),
  title: {
    default: "Omnix - AI-Powered Notebooks",
    template: "%s | Omnix",
  },
  description:
    "Omnix turns scattered ideas, class notes, meetings, and research into clean AI-generated notebooks that are easy to review, share, and act on.",
  keywords: [
    "AI",
    "machine learning",
    "notebooks",
    "data science",
    "Python",
    "Jupyter",
  ],
  authors: [{ name: "Omnix" }],
  openGraph: {
    title: "Omnix - AI-Powered Notebooks",
    description: "Transform your ideas into clean AI-generated notebooks",
    url: "https://omnix.easelabs.in/",
    siteName: "Omnix",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/twiitercard.png",
        width: 1200,
        height: 630,
        alt: "Omnix - AI-Powered Data Analysis Platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "https://omnix.easelabs.in/",
    creator: "@kansagra_keval",
    title: "Omnix - AI-Powered Notebooks",
    description: "Transform your ideas into clean AI-generated notebooks",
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
      <body className={`${manrope.variable} ${syne.variable} antialiased`}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
