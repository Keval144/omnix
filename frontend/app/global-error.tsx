"use client";

import { ErrorState } from "@/components/common/error-state";
import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <ErrorState error={error} reset={reset} />
      </body>
    </html>
  );
}
