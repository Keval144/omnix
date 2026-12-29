import { GithubIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Logo } from "@/components/common/logo";
import { CopyrightYear } from "@/components/layout/copyright-year";

const footerLinks = [
  { label: "Guides", href: "/#guides" },
  { label: "Features", href: "/#features" },
  { label: "Pricing", href: "/#pricing" },
  { label: "How it works", href: "/how-it-works" },
  { label: "Sign In", href: "/sign-in" },
  { label: "Get Started", href: "/sign-up" },
];

const socialLinks = [
  {
    href: "https://x.com/kansagra_keval",
    label: "X",
    icon: <XIcon className="size-3.5" />,
  },
  {
    href: "https://github.com/AtmikDudhagara",
    label: "Github",
    icon: <GithubIcon className="size-3.5" />,
  },
];

export function Footer() {
  return (
    <footer className="border-t border-border/70">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-10">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-medium text-foreground"
          >
            <Logo size={22} />
            <span>Omnix</span>
          </Link>
          <span className="text-border">·</span>
          <span>
            &copy; <CopyrightYear /> Omnix
          </span>
          <span className="text-border">·</span>
          <span className="inline-flex flex-wrap items-center gap-1">
            <span>Built by</span>
            <a
              aria-label="x/twitter"
              className="inline-flex items-center gap-1 text-foreground/85 hover:text-foreground hover:underline"
              href="https://x.com/kansagra_keval"
              rel="noreferrer"
              target="_blank"
            >
              <Image
                alt="Keval"
                className="size-4 rounded-full"
                height={16}
                src="https://github.com/keval144.png"
                width={16}
              />
              Keval
            </a>
            <span>&amp;</span>
            <a
              aria-label="github"
              className="inline-flex items-center gap-1 text-foreground/85 hover:text-foreground hover:underline"
              href="https://github.com/AtmikDudhagara"
              rel="noreferrer"
              target="_blank"
            >
              <Image
                alt="Atmik"
                className="size-4 rounded-full"
                height={16}
                src="https://github.com/AtmikDudhagara.png"
                width={16}
              />
              Atmik
            </a>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <nav aria-label="Footer navigation">
            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {footerLinks.map((link) => (
                <li key={link.label}>
                  <Link
                    className="transition-colors hover:text-foreground"
                    href={link.href}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-1">
            {socialLinks.map(({ href, label, icon }) => (
              <a
                key={label}
                aria-label={label}
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                href={href}
                rel="noreferrer"
                target="_blank"
              >
                {icon}
                <span className="sr-only">{label}</span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

function XIcon(props: React.ComponentProps<"svg">) {
  return (
    <svg
      aria-label="X"
      fill="currentColor"
      role="img"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <title>X</title>
      <path d="m18.9,1.153h3.682l-8.042,9.189,9.46,12.506h-7.405l-5.804-7.583-6.634,7.583H.469l8.6-9.831L0,1.153h7.593l5.241,6.931,6.065-6.931Zm-1.293,19.494h2.039L6.482,3.239h-2.19l13.314,17.408Z" />
    </svg>
  );
}
