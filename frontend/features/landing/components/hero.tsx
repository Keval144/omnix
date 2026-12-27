import { Sparkles } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/shadcn-ui/button";
import { ProductPreview } from "./product-preview";

export function Hero() {
  return (
    <section className="relative flex flex-col items-center justify-center overflow-hidden bg-background px-4 py-16 text-center sm:px-6 sm:py-24">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          Dataset Inspector · In-Browser Notebook Viewer · 1-Click Samples
        </div>

        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl md:text-6xl lg:text-7xl">
          <span className="text-primary">A Better Way</span>
          <br />
          to Build with Data
        </h1>

        <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:mt-6 sm:text-lg">
          Upload a CSV or Excel dataset, inspect its schema, chat with an AI
          assistant, and generate structured Jupyter (.ipynb) notebooks you can
          preview and export in minutes.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
          <Button
            className="h-11 w-full rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground hover:opacity-90 sm:w-auto"
            nativeButton={false}
            render={<Link href="/sign-up" />}
          >
            Get Started Free
          </Button>
          <Button
            variant="outline"
            className="h-11 w-full rounded-lg px-6 text-sm font-medium sm:w-auto"
            nativeButton={false}
            render={<Link href="/how-it-works" />}
          >
            See How It Works
          </Button>
        </div>

        <p className="mt-6 text-xs leading-6 text-muted-foreground sm:text-sm">
          15 curated ML guides | Target column picker | Version history (up to
          10)
        </p>
      </div>

      <ProductPreview />
    </section>
  );
}
