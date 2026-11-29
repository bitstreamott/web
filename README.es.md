# Panel web de Bitstream

[English](README.md) | [Português](README.pt-BR.md) | **Español**

El panel web de Bitstream, un panel de gestión de IPTV. Los admins gestionan canales, VOD, servidores y revendedores desde él. Los revendedores venden y renuevan líneas de clientes.

Es una app de una sola página. Habla con el servidor control de Bitstream solo por la API HTTP en `/api/v1`, así que todo lo que hace el panel también se puede automatizar.

## Tecnologías

Vue 3, TypeScript (strict), Vite, Tailwind CSS v4, shadcn-vue (reka-ui), vue-router, Pinia, TanStack Query, vue-i18n, vee-validate con zod, ECharts (vue-echarts) e iconos Lucide.

## Requisitos

- Node.js 20.19 o más nuevo
- pnpm 12 (ver `packageManager` en package.json; `corepack enable` toma la versión correcta)

## Empezar

```sh
pnpm install
pnpm dev          # necesita la API en http://localhost:8080
pnpm dev:demo     # sin backend, usa datos de ejemplo
```

El modo demo acepta cualquier usuario y contraseña. Un usuario que empieza con `reseller` entra como revendedor. La contraseña `000000` muestra el paso del código de dos factores.

## Scripts

| Script | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo. `/api` va a `http://localhost:8080` (cámbialo con `VITE_DEV_PROXY_TARGET`). |
| `pnpm dev:demo` | Servidor de desarrollo con datos y sesión de ejemplo. |
| `pnpm build` | Revisa los tipos y genera el build de producción en `dist/`. |
| `pnpm build:demo` | Build de producción en modo demo, para una vista previa estática. |
| `pnpm preview` | Sirve el `dist/` generado. |
| `pnpm typecheck` | Solo `vue-tsc`. |
| `pnpm lint` | ESLint, más una revisión de que los tres idiomas tienen las mismas claves y ninguna raya. |
| `pnpm format` | Prettier. |
| `pnpm sync:spec` | Actualiza `spec/admin.yaml` desde `../spec` (o, con `--remote`, desde bitstreamott/spec en el tag fijado). |
| `pnpm gen:api` | Vuelve a generar `src/api/schema.d.ts` desde `spec/admin.yaml`. |

## Configuración

Copia `.env.example` a `.env.local` y cambia lo que necesites.

| Variable | Por defecto | Significado |
|---|---|---|
| `VITE_API_BASE` | `/api/v1` | Dirección base de la API. Usa una dirección completa cuando el panel se sirve desde otro origen. |
| `VITE_DEV_PROXY_TARGET` | `http://localhost:8080` | A dónde envía `pnpm dev` las peticiones de `/api`. |
| `VITE_DEMO` | `false` | `true` activa el modo demo. |

## Publicar

`pnpm build` escribe archivos estáticos en `dist/`. Sírvelos desde cualquier servidor web, con toda ruta desconocida cayendo en `index.html`. Sirve la API en el mismo origen, en `/api/v1`, para que funcione la cookie de renovación de la sesión.

## Idiomas

Inglés, portugués (Brasil) y español. Los textos están en `src/locales/*.json`. Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para agregar un idioma.

## Contribuir

Lee primero [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Antes de abrir un pull request, ejecuta:

```sh
pnpm typecheck && pnpm lint && pnpm build
```

## Licencia

GNU Affero General Public License v3.0 only. Ver [LICENSE](LICENSE).
