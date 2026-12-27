import { Home } from "lucide-react";
import Link from "next/link";
import { BackButton } from "@/components/common/back-button";
import { Button } from "@/components/shadcn-ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4 text-center sm:p-8">
      <div className="relative">
        <h1 className="text-8xl font-bold leading-none tracking-tight text-primary/40 select-none sm:text-[10rem] md:text-[12rem]">
          404
        </h1>
      </div>

      <div className="space-y-2">
        <h2 className="text-2xl font-semibold tracking-tight">
          Page Not Found
        </h2>
        <p className="text-muted-foreground max-w-md">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <BackButton />
        <Button nativeButton={false} render={<Link href="/" />}>
          <Home className="mr-2 h-4 w-4" />
          Go to Home
        </Button>
      </div>
    </div>
  );
}
