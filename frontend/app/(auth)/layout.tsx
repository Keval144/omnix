export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-x-hidden bg-background px-4 py-10 sm:px-6 sm:py-12">
      <div
        aria-hidden
        className="auth-dot-grid pointer-events-none absolute inset-0 z-0"
      />

      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/15 blur-[110px] dark:bg-primary/18"
      />

      <div
        aria-hidden
        className="pointer-events-none absolute left-[58%] top-[42%] z-0 h-[18rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-chart-2/10 blur-[80px] dark:bg-chart-2/12"
      />

      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-44 left-1/2 z-0 h-[18rem] w-[44rem] max-w-[150vw] -translate-x-1/2 rounded-full bg-primary/20 blur-[90px] dark:bg-primary/24"
      />

      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 z-0 h-[16rem] w-[36rem] max-w-[130vw] -translate-x-1/2 rounded-full bg-primary/10 blur-[90px] dark:bg-primary/12"
      />

      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 bg-radial-[at_50%_45%] from-transparent from-45% to-background"
      />

      <div className="relative z-20 flex w-full max-w-md items-center justify-center">
        {children}
      </div>
    </div>
  );
}
