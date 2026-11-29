# Painel web do Bitstream

[English](README.md) | **Português** | [Español](README.es.md)

O painel web do Bitstream, um painel de gestão de IPTV. Os admins gerenciam canais, VOD, servidores e revendedores por ele. Os revendedores vendem e renovam linhas de clientes.

É um app de página única. Ele fala com o servidor control do Bitstream só pela API HTTP em `/api/v1`, então tudo o que o painel faz também pode ser automatizado.

## Tecnologias

Vue 3, TypeScript (strict), Vite, Tailwind CSS v4, shadcn-vue (reka-ui), vue-router, Pinia, TanStack Query, vue-i18n, vee-validate com zod, ECharts (vue-echarts) e ícones Lucide.

## Requisitos

- Node.js 20.19 ou mais novo
- pnpm 12 (veja `packageManager` no package.json; `corepack enable` pega a versão certa)

## Começar

```sh
pnpm install
pnpm dev          # precisa da API em http://localhost:8080
pnpm dev:demo     # sem backend, usa dados de exemplo
```

O modo demo aceita qualquer usuário e senha. Um usuário que começa com `reseller` entra como revendedor. A senha `000000` mostra o passo do código de dois fatores.

## Scripts

| Script | O que faz |
|---|---|
| `pnpm dev` | Servidor de desenvolvimento. `/api` vai para `http://localhost:8080` (mude com `VITE_DEV_PROXY_TARGET`). |
| `pnpm dev:demo` | Servidor de desenvolvimento com dados e sessão de exemplo. |
| `pnpm build` | Checa os tipos e gera o build de produção em `dist/`. |
| `pnpm build:demo` | Build de produção em modo demo, para uma prévia estática. |
| `pnpm preview` | Serve o `dist/` gerado. |
| `pnpm typecheck` | Só o `vue-tsc`. |
| `pnpm lint` | ESLint, mais uma checagem de que os três idiomas têm as mesmas chaves e nenhum travessão. |
| `pnpm format` | Prettier. |
| `pnpm sync:spec` | Atualiza `spec/admin.yaml` a partir de `../spec` (ou, com `--remote`, do bitstreamott/spec na tag fixada). |
| `pnpm gen:api` | Gera de novo `src/api/schema.d.ts` a partir de `spec/admin.yaml`. |

## Configuração

Copie `.env.example` para `.env.local` e mude o que precisar.

| Variável | Padrão | Significado |
|---|---|---|
| `VITE_API_BASE` | `/api/v1` | Endereço base da API. Use um endereço completo quando o painel é servido de outra origem. |
| `VITE_DEV_PROXY_TARGET` | `http://localhost:8080` | Para onde o `pnpm dev` manda os pedidos de `/api`. |
| `VITE_DEMO` | `false` | `true` liga o modo demo. |

## Publicar

`pnpm build` grava arquivos estáticos em `dist/`. Sirva-os de qualquer servidor web, com todo caminho desconhecido caindo no `index.html`. Sirva a API na mesma origem, em `/api/v1`, para o cookie de renovação da sessão funcionar.

## Idiomas

Inglês, português (Brasil) e espanhol. Os textos ficam em `src/locales/*.json`. Veja [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para adicionar um idioma.

## Contribuir

Leia [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) primeiro. Antes de abrir um pull request, rode:

```sh
pnpm typecheck && pnpm lint && pnpm build
```

## Licença

GNU Affero General Public License v3.0 only. Veja [LICENSE](LICENSE).
