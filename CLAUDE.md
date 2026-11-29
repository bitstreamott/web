# CLAUDE.md (bitstreamott/web, public)

Vue 3 + TypeScript SPA: the admin and reseller panel. Workspace layout: see `../CLAUDE.md`.

```bash
pnpm install && pnpm dev                  # proxies /api to :8080 (bs-control from ../core)
pnpm typecheck && pnpm lint && pnpm build
pnpm sync:spec && pnpm gen:api            # copy ../spec/openapi/admin.yaml, regenerate src/api/schema.d.ts
```

- Talks to the backend only through the admin API contract `spec/admin.yaml`. Never import or reference files outside this repo at build time.
- `pnpm sync:spec` copies from `../spec` in dev; CI runs `pnpm sync:spec --remote` (bitstreamott/spec at the tag pinned in `scripts/sync-spec.mjs`) and fails if `spec/admin.yaml` differs.
- User-facing text: i18n keys in en, pt-BR, es. Plain human language, short sentences, no em dashes.
- Docs links come from `VITE_DOCS_URL` (official builds: https://bitstreamott.github.io/docs) or `config.json` `docsUrl`.
- License: AGPL v3 only.
