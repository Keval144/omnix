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
    <span className="pointer-events-none absolute -top-2 right-2 z-10 rounded-full border border-primary/25 bg-background px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary shadow-xs">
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
    <Card className="mx-auto w-full max-w-[420px] gap-0 overflow-hidden border-border/60 bg-card/85 py-0 shadow-2xl shadow-black/5 backdrop-blur-2xl dark:shadow-black/40">
      <CardHeader className="gap-1 px-4 pb-5 pt-6 text-center sm:px-6">
        <Link
          href="/"
          className="mx-auto mb-2 inline-flex items-center gap-2 rounded-md px-2 py-1 transition-opacity hover:opacity-80"
        >
          <Logo size={28} />
          <span className="text-2xl font-bold tracking-tight">Omnix</span>
        </Link>

        <CardTitle className="text-xl font-semibold tracking-tight">
          {isSignIn ? "Welcome back" : "Create your account"}
        </CardTitle>

        <CardDescription className="text-sm text-muted-foreground">
          {isSignIn
            ? "Sign in to continue building with Omnix"
            : "Start generating AI-powered notebooks in seconds"}
        </CardDescription>

        {/* Segmented mode toggle */}
        <nav
          aria-label="Authentication mode"
          className="mt-4 grid grid-cols-2 rounded-lg border border-border/50 bg-muted/60 p-1"
        >
          <Link
            href="/sign-in"
            aria-current={isSignIn ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-md text-xs font-medium transition-all",
              isSignIn
                ? "border border-border/60 bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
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
                ? "border border-border/60 bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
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
                  className="h-10 border-border/60 bg-background/60 pl-9.5 focus-visible:border-primary/60"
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
                className="h-10 border-border/60 bg-background/60 pl-9.5 focus-visible:border-primary/60"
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
                className="h-10 border-border/60 bg-background/60 pl-9.5 pr-10 focus-visible:border-primary/60"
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
              className="h-10 w-full font-medium shadow-md shadow-primary/20"
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {isSignIn ? "Sign In" : "Create Account"}
            </Button>
            {lastMethod === "email" && isSignIn && <LastUsedBadge />}
          </div>
        </form>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <Separator className="flex-1 bg-border/50" />
          <span className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
            Or continue with
          </span>
          <Separator className="flex-1 bg-border/50" />
        </div>

        {/* Social providers */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="relative">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              className="h-10 w-full border-border/60 bg-background/50 hover:bg-muted/60"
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
              className="h-10 w-full border-border/60 bg-background/50 hover:bg-muted/60"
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

      <CardFooter className="justify-center border-t border-border/50 bg-muted/25 px-4 py-3.5 sm:px-6">
        <p className="text-xs text-muted-foreground">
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
