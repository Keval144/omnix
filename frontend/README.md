# Omnix Frontend

Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, Biome, and `@base-ui/react` + shadcn v4.

> See [AGENTS.md](AGENTS.md) for the auto-managed Next.js 16 notice. Do not delete `frontend/AGENTS.md`.

## Setup

```bash
cp .env.example .env
pnpm install
pnpm db:push   # pushes Better-auth tables only (see ../docs/db-schema-ownership.md)
pnpm dev       # http://localhost:3000
```

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start development server (`http://localhost:3000`) |
| `pnpm build` | Build for production (checks TypeScript + Next.js) |
| `pnpm start` | Run production server |
| `pnpm lint` | Run Biome check (lint + formatting) |
| `pnpm format` | Auto-format with Biome |
| `pnpm auth:generate` | Regenerate Better-auth artifacts |
| `pnpm db:generate` | Generate Drizzle migrations (auth tables only) |
| `pnpm db:push` | Push Drizzle schema to PostgreSQL (auth tables only) |
| `pnpm db:pull` | Pull schema via Drizzle Kit |

## Key Directories

- `app/` — Routes: `/`, `/sign-in`, `/sign-up`, `/dashboard`, `/dashboard/chat/[id]`, `/gallery`, `/how-it-works`, `/share/[token]`, `/api/auth/[...all]`
- `features/` — Domain modules (`auth`, `chat`, `dashboard`, `gallery`, `how-it-works`, `landing`)
- `components/` — Shared layout, common components, providers, and `shadcn-ui/` primitives
- `lib/` — API client & types, Better-auth config, Drizzle DB client, hooks, Pyodide WASM runner (`lib/pyodide/runner.ts`), and EDA report helpers
- `drizzle/` — Drizzle schema & migrations for Better-auth tables only
