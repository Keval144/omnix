import { Clock, Home, Mail, ShieldOff } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/shadcn-ui/button";
import { BannedSignOutButton } from "@/features/auth/components/banned-sign-out-button";

export interface BannedViewProps {
  /** Email of the suspended account */
  email?: string | null;
  /** Suspension reason recorded by moderation */
  reason?: string | null;
  /** ISO timestamp when the suspension expires (null/omitted = indefinite) */
  expiresAt?: string | null;
  /** Optional explicit flag; otherwise derived from `expiresAt` */
  isTemporary?: boolean;
  /** Support contact address for appeals */
  supportEmail?: string;
}

function formatExpiry(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null;
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function formatRemaining(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null;
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffMs = parsed.getTime() - Date.now();
  if (diffMs <= 0) return "Any moment now";
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  return `${minutes}m remaining`;
}

export function BannedView({
  email,
  reason,
  expiresAt,
  isTemporary,
  supportEmail = "support@omnix.app",
}: BannedViewProps) {
  const formattedExpiry = formatExpiry(expiresAt);
  const remaining = formatRemaining(expiresAt);
  const temporary = isTemporary ?? Boolean(formattedExpiry);
  const appealSubject = email ? `Ban Appeal - ${email}` : "Ban Appeal";

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive">
            <ShieldOff className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-destructive">
              HTTP 403 · {temporary ? "Temporary Timeout" : "Outlier Detected"}
            </p>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              You&apos;ve been dropped from the dataframe
            </h1>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">
          Our moderation pipeline ran{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
            df.drop(user, inplace=True)
          </code>
          {email ? (
            <>
              {" "}
              on <span className="font-medium text-foreground">{email}</span>
            </>
          ) : (
            " on your account"
          )}
          . Even our best gradient booster couldn&apos;t predict you&apos;d end
          up here — yet here we are.
        </p>

        <div className="mt-5 space-y-2.5 rounded-xl border bg-muted/30 p-4 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground">Suspension type</span>
            <span className="font-mono font-medium text-foreground">
              {temporary ? "Temporary suspension" : "Permanent suspension"}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3 border-t border-border/60 pt-2.5">
            <span className="text-muted-foreground">Moderation verdict</span>
            <span className="text-right font-medium text-foreground">
              {reason?.trim() || "No reason left in the commit message."}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3 border-t border-border/60 pt-2.5">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              Expires
            </span>
            <div className="text-right">
              <div className="font-mono font-medium text-foreground">
                {formattedExpiry ?? "Indefinite (a.k.a. ∞ epochs)"}
              </div>
              {remaining && (
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {remaining}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-dashed border-border/80 bg-background/60 px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
          <span className="text-foreground">pro tip:</span> trying to overfit
          your way back in with a new account usually ends up in the same
          validation set.
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <BannedSignOutButton />
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/" />}
            className="gap-2"
          >
            <Home className="h-4 w-4" />
            Back to home
          </Button>
          <a
            href={`mailto:${supportEmail}?subject=${encodeURIComponent(
              appealSubject,
            )}`}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <Mail className="h-3.5 w-3.5" />
            Appeal decision
          </a>
        </div>
      </div>
    </main>
  );
}
