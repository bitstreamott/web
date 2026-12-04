<p align="center"><img src=".github/assets/banner.png" alt="Bitstream: IPTV and streaming panel" width="100%"></p>

# Bitstream web panel

**English** | [Português](README.pt-BR.md) | [Español](README.es.md)

The web panel for Bitstream, an IPTV management panel. Admins run channels, VOD, servers and resellers from it. Resellers sell and renew client lines.

It is a single page app. It talks to the Bitstream control server only through the HTTP API under `/api/v1`, so anything the panel does can also be scripted.

## Stack

Vue 3, TypeScript (strict), Vite, Tailwind CSS v4, shadcn-vue (reka-ui), vue-router, Pinia, TanStack Query, vue-i18n, vee-validate with zod, ECharts (vue-echarts) and Lucide icons.

## Requirements

- Node.js 20.19 or newer
- pnpm 12 (see `packageManager` in package.json; `corepack enable` picks it up)

## Getting started

```sh
pnpm install
pnpm dev          # needs the API on http://localhost:2082
pnpm dev:demo     # no backend needed, uses fake data
```

Demo mode accepts any username and password. A username that starts with `reseller` signs in as a reseller. The password `000000` shows the two-factor code step.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | Dev server. `/api` is proxied to `http://localhost:2082` (change with `VITE_DEV_PROXY_TARGET`). |
| `pnpm dev:demo` | Dev server with fake data and a fake session. |
| `pnpm build` | Type check, then production build into `dist/`. |
| `pnpm build:demo` | Production build in demo mode, for a static preview. |
| `pnpm preview` | Serve the built `dist/`. |
| `pnpm typecheck` | `vue-tsc` only. |
| `pnpm lint` | ESLint, plus a check that all three locales have the same keys and no em dashes. |
| `pnpm format` | Prettier. |
| `pnpm sync:spec` | Update `spec/admin.yaml` from `../spec` (or with `--remote`, from bitstreamott/spec at the pinned tag). |
| `pnpm gen:api` | Regenerate `src/api/schema.d.ts` from `spec/admin.yaml`. |

## Configuration

Copy `.env.example` to `.env.local` and change what you need.

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_BASE` | `/api/v1` | Base URL of the API. Use a full URL when the panel is served from another origin. |
| `VITE_DEV_PROXY_TARGET` | `http://localhost:2082` | Where `pnpm dev` sends `/api` requests. |
| `VITE_DEMO` | `false` | `true` turns on demo mode. |

## Deploying

`pnpm build` writes static files to `dist/`. Serve them from any web server, with every unknown path falling back to `index.html`. Serve the API from the same origin under `/api/v1` so the refresh cookie works.

## Languages

English, Portuguese (Brazil) and Spanish. Strings live in `src/locales/*.json`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how to add one.

## Contributing

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. Before you open a pull request, run:

```sh
pnpm typecheck && pnpm lint && pnpm build
```

## License

GNU Affero General Public License v3.0 only. See [LICENSE](LICENSE).
