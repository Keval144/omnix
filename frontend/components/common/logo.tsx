import Image from "next/image";
import { cn } from "@/lib/utils";

type LogoProps = {
  className?: string;
  size?: number;
  preload?: boolean;
};

/* ---------------- Static Logo ---------------- */

export function Logo({ className, size = 44, preload = false }: LogoProps) {
  const src = "/logo.png";

  return (
    <Image
      src={src}
      alt="Omnix logo"
      width={size}
      height={size}
      sizes={`${size}px`}
      quality={75}
      preload={preload}
      className={cn(
        "rounded-full [&>img]:pointer-events-none select-none border-green-400 border-2",
        className,
      )}
    />
  );
}
