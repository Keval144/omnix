"use client";

import {
  Check,
  Chrome,
  Eye,
  EyeOff,
  Github,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/common/logo";
import { Button } from "@/components/shadcn-ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";
import { Input } from "@/components/shadcn-ui/input";
import { Label } from "@/components/shadcn-ui/label";
import { Separator } from "@/components/shadcn-ui/separator";
import { authClient } from "@/lib/auth/client";
import { cn } from "@/lib/utils";
import { signInSchema, signUpSchema } from "@/lib/validation/auth";

export type AuthMode = "sign-in" | "sign-up";

type AuthFieldErrors = {
  name?: string;
  email?: string;
  password?: string;
};

function LastUsedBadge() {
  return (
    <span className="pointer-events-none absolute -top-2 right-2 z-10 rounded-full border border-primary/35 bg-[var(--stage-bg)] px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary">
      Last used
    </span>
  );
}

export function AuthCard({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const isSignIn = mode === "sign-in";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<AuthFieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<"google" | "github" | null>(
    null,
  );
  const [lastMethod, setLastMethod] = useState<string | null>(null);

  const isBusy = loading || oauthLoading !== null;

  useEffect(() => {
    const method =
      authClient.getLastUsedLoginMethod() ??
      document.cookie
        .split("; ")
        .find((c) => c.startsWith("better-auth.last_used_login_method="))
        ?.split("=")[1];

    setLastMethod(method ?? null);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    const result = isSignIn
      ? signInSchema.safeParse({ email, password })
      : signUpSchema.safeParse({ name, email, password });

    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors as AuthFieldErrors;
      setErrors({
        name: Array.isArray(fieldErrors.name) ? fieldErrors.name[0] : undefined,
        email: Array.isArray(fieldErrors.email)
          ? fieldErrors.email[0]
          : undefined,
        password: Array.isArray(fieldErrors.password)
          ? fieldErrors.password[0]
          : undefined,
      });
      return;
    }

    setErrors({});
    setLoading(true);

    const toastId = toast.loading(
      isSignIn ? "Signing you in..." : "Creating your account...",
    );

    const { error } = isSignIn
      ? await authClient.signIn.email({ email, password })
      : await authClient.signUp.email({ name, email, password });

    toast.dismiss(toastId);

    if (error) {
      toast.error(isSignIn ? "Sign in failed" : "Sign up failed", {
        description: error.message,
      });
      setLoading(false);
      return;
    }

    toast.success(isSignIn ? "Welcome back" : "Account created");
    router.push("/dashboard");
  };

  const handleOAuthSignIn = async (provider: "google" | "github") => {
    if (isBusy) return;
    setOauthLoading(provider);

    const { error } = await authClient.signIn.social({ provider });

    if (error) {
      toast.error("OAuth sign in failed", {
        description: error.message,
      });
      setOauthLoading(null);
    }
  };

  const passwordMeetsLength = password.length >= 8;

  return (
    <Card className="mx-auto w-full max-w-[420px] gap-0 overflow-hidden rounded-[24px] border-[var(--stage-border-strong)] bg-[var(--stage-card)]/85 py-0 shadow-[var(--stage-shadow)] backdrop-blur-2xl">
      <CardHeader className="gap-1 px-4 pb-5 pt-7 text-center sm:px-6">
        <Link
          href="/"
          className="mx-auto mb-2.5 inline-flex items-center gap-2 rounded-md px-2 py-1 text-[var(--stage-fg)] transition-opacity hover:opacity-80"
        >
          <Logo size={28} />
          <span className="text-xl font-semibold tracking-tight">Omnix</span>
        </Link>

        <CardTitle className="landing-display text-[1.8rem] font-semibold text-[var(--stage-fg)]">
          {isSignIn ? "Welcome back" : "Create your account"}
        </CardTitle>

        <CardDescription className="mt-1 text-sm text-[var(--stage-muted)]">
          {isSignIn
            ? "Sign in to continue building with Omnix"
            : "Start generating AI-powered notebooks in seconds"}
        </CardDescription>

        {/* Segmented mode toggle */}
        <nav
          aria-label="Authentication mode"
          className="mt-4 grid grid-cols-2 rounded-[10px] border border-[var(--stage-border)] bg-[var(--stage-elev)] p-1"
        >
          <Link
            href="/sign-in"
            aria-current={isSignIn ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-md text-xs font-medium transition-all",
              isSignIn
                ? "border border-[var(--stage-border-strong)] bg-[var(--stage-card-muted)] text-[var(--stage-fg)]"
                : "text-[var(--stage-dim)] hover:text-[var(--stage-fg)]",
            )}
          >
            Sign In
          </Link>
          <Link
            href="/sign-up"
            aria-current={!isSignIn ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-md text-xs font-medium transition-all",
              !isSignIn
                ? "border border-[var(--stage-border-strong)] bg-[var(--stage-card-muted)] text-[var(--stage-fg)]"
                : "text-[var(--stage-dim)] hover:text-[var(--stage-fg)]",
            )}
          >
            Sign Up
          </Link>
        </nav>
      </CardHeader>

      <CardContent className="px-4 pb-6 sm:px-6">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
          noValidate
        >
          {!isSignIn && (
            <div className="space-y-1.5">
              <Label
                htmlFor="auth-name"
                className="text-xs font-medium text-muted-foreground"
              >
                Full name
              </Label>

              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="auth-name"
                  autoComplete="name"
                  placeholder="Your name"
                  value={name}
                  disabled={isBusy}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "auth-name-error" : undefined}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  className="h-10 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-elev)] pl-9.5 text-[var(--stage-fg)] placeholder:text-[var(--stage-dim)] focus-visible:border-primary/60"
                />
              </div>

              {errors.name && (
                <p
                  id="auth-name-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {errors.name}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label
              htmlFor="auth-email"
              className="text-xs font-medium text-muted-foreground"
            >
              Email address
            </Label>

            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="hello@omnix.ai"
                value={email}
                disabled={isBusy}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "auth-email-error" : undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrors((prev) => ({ ...prev, email: undefined }));
                }}
                className="h-10 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-elev)] pl-9.5 text-[var(--stage-fg)] placeholder:text-[var(--stage-dim)] focus-visible:border-primary/60"
              />
            </div>

            {errors.email && (
              <p
                id="auth-email-error"
                role="alert"
                className="text-xs text-destructive"
              >
                {errors.email}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="auth-password"
              className="text-xs font-medium text-muted-foreground"
            >
              Password
            </Label>

            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignIn ? "current-password" : "new-password"}
                placeholder={
                  isSignIn ? "Enter your password" : "Create a password"
                }
                value={password}
                disabled={isBusy}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password
                    ? "auth-password-error"
                    : !isSignIn
                      ? "auth-password-hint"
                      : undefined
                }
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors((prev) => ({ ...prev, password: undefined }));
                }}
                className="h-10 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-elev)] pl-9.5 pr-10 text-[var(--stage-fg)] placeholder:text-[var(--stage-dim)] focus-visible:border-primary/60"
              />

              <button
                type="button"
                disabled={isBusy}
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>

            {errors.password ? (
              <p
                id="auth-password-error"
                role="alert"
                className="text-xs text-destructive"
              >
                {errors.password}
              </p>
            ) : (
              !isSignIn && (
                <p
                  id="auth-password-hint"
                  className={cn(
                    "inline-flex items-center gap-1 text-[11px] transition-colors",
                    passwordMeetsLength
                      ? "text-primary"
                      : "text-muted-foreground",
                  )}
                >
                  <Check
                    className={cn(
                      "size-3 transition-opacity",
                      passwordMeetsLength ? "opacity-100" : "opacity-40",
                    )}
                  />
                  At least 8 characters
                </p>
              )
            )}
          </div>

          <div className="relative pt-1">
            <Button
              type="submit"
              disabled={isBusy}
              className="h-11 w-full rounded-[10px] bg-primary font-semibold text-primary-foreground shadow-none hover:opacity-90"
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {isSignIn ? "Sign In" : "Create Account"}
            </Button>
            {lastMethod === "email" && isSignIn && <LastUsedBadge />}
          </div>
        </form>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <Separator className="flex-1 bg-[var(--stage-border)]" />
          <span className="text-[11px] font-medium text-[var(--stage-dim)]">
            Or continue with
          </span>
          <Separator className="flex-1 bg-[var(--stage-border)]" />
        </div>

        {/* Social providers */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="relative">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              className="h-10 w-full rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-elev)] text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)]"
              onClick={() => handleOAuthSignIn("google")}
            >
              {oauthLoading === "google" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Chrome className="size-4" />
              )}
              Google
            </Button>
            {lastMethod === "google" && <LastUsedBadge />}
          </div>

          <div className="relative">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              className="h-10 w-full rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-elev)] text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)]"
              onClick={() => handleOAuthSignIn("github")}
            >
              {oauthLoading === "github" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Github className="size-4" />
              )}
              GitHub
            </Button>
            {lastMethod === "github" && <LastUsedBadge />}
          </div>
        </div>
      </CardContent>

      <CardFooter className="justify-center border-t border-[var(--stage-border)] bg-[var(--stage-elev)] px-4 py-3.5 sm:px-6">
        <p className="text-xs text-[var(--stage-muted)]">
          {isSignIn ? "Don't have an account? " : "Already have an account? "}
          <Link
            href={isSignIn ? "/sign-up" : "/sign-in"}
            className="font-medium text-primary hover:underline"
          >
            {isSignIn ? "Sign up" : "Sign in"}
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
