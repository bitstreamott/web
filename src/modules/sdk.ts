/**
 * Bitstream module SDK (frontend). SPDX-License-Identifier: AGPL-3.0-only
 *
 * A module's frontend part is one prebuilt ES module. The panel loads it after an admin signs in, with
 * <script type="module" integrity="sha256-..."> (CSP stays script-src 'self'), and the module registers itself:
 *
 *   window.bitstream.register('hello', (sdk) => {
 *     sdk.page({ id: 'index', label: 'nav', component: HelloPage })
 *     sdk.menu({ label: 'nav', layout: 'side' })  // one item in the side menu, the pages in a menu inside the module
 *     sdk.dashboardWidget({ id: 'stats', title: 'widgetTitle', component: HelloWidget })
 *     sdk.detailSection('stream', { id: 'info', title: 'streamTitle', component: StreamInfo })  // gets prop entityId
 *     sdk.tableColumn('lines', { id: 'note', header: 'noteColumn', value: (row) => notes[row.id as number] ?? '' })
 *     sdk.rowAction('lines', { id: 'charge', label: 'charge', bulk: true, run: (ids) => sdk.api.post('charge', { ids }) })
 *     sdk.formField('line', { id: 'note', label: 'noteField', load: (id) => ..., save: (id, v) => ... })
 *     sdk.servers.call('check', { url }, { node: 3 })  // runs in the part of the module on the servers
 *     sdk.servers.onMessage((m) => ...)  // what that part sends with screen.send
 *     sdk.sourceField({ id: 'profile', label: 'profile', options: [{ value: '', label: 'none' }], load: (src) => ..., save: (src, v) => ... })
 *   })
 *
 * Rules:
 * - Do not bundle Vue. Use window.bitstream.vue (the panel's own Vue) so components render in the panel's app.
 *   Templates must be precompiled (the panel ships the runtime-only Vue build).
 * - Labels, titles and headers are keys of the module's i18n strings (mod.<id>.<key>); text that is not a key is
 *   shown as is.
 * - The code runs in the panel page with the signed-in admin's power. sdk.api limits calls to the module's own
 *   routes and to reads its permissions cover. That is a guardrail against mistakes, not a security boundary.
 * - Disabling the module removes every contribution at once, so keep state inside your components.
 */
import * as Vue from 'vue'
import { defineComponent, getCurrentScope, h, markRaw, onScopeDispose, shallowRef, type Component } from 'vue'
import type { Router } from 'vue-router'
import { toast } from 'vue-sonner'
import { api, type RequestOptions } from '@/api/client'
import { modulesApi } from '@/api/modules'
import type { ModuleUI, ProbeResult } from '@/api/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { confirm, type ConfirmOptions } from '@/composables/useConfirm'
import { useFormat } from '@/composables/useFormat'
import { i18n, LOCALES } from '@/i18n'
import ModulePage from './ModulePage.vue'

export type Query = RequestOptions['query']

const UI = {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  Input,
  PageHeader,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Switch,
}

/** A page with its own menu item. Route: /ext/<module> for id "index", else /ext/<module>-<id>. */
export interface PageDef {
  id: string
  label: string
  component: Component
  icon?: Component
}
/** Puts all pages of the module under one item of the side menu. They open with their own menu inside. */
export interface MenuDef {
  /** Name in the side menu and title above the pages. */
  label: string
  description?: string
  icon?: Component
  /** side (default): a menu on the left, like Settings. top: a row above the page. */
  layout?: 'side' | 'top'
}
/** A card on the admin dashboard. */
export interface WidgetDef {
  id: string
  title: string
  component: Component
}
/** A section on a detail page. The component gets the prop `entityId: number`. */
export interface SectionDef {
  id: string
  title: string
  component: Component
}
/** A column of a list table. `value` runs per row and may read reactive state. */
export interface ColumnDef {
  id: string
  header: string
  value: (row: Record<string, unknown>) => unknown
}
export type ActionTable = 'lines' | 'streams'
/** An item in the menu of each row of a list. With `bulk`, also a button when rows are selected. */
export interface ActionDef {
  id: string
  label: string
  icon?: Component
  /** Also offered for all selected rows at once. `when` does not run for those. */
  bulk?: boolean
  /** Shows the item only on some rows. */
  when?: (row: Record<string, unknown> & { id: number }) => boolean
  /** Runs on click. The panel shows the error when it rejects, and refreshes the page when it resolves. */
  run?: (ids: number[]) => unknown
  /** Instead of `run`: opens a dialog with your component. It gets the prop `ids: number[]` and emits `close`. */
  component?: Component
}
export interface FieldOption {
  value: string
  label: string
}
/** What a field shows: a select with `options`, your own `component`, or a text input without both. */
export interface FieldView {
  id: string
  /** Empty: no label (a component that brings its own). */
  label: string
  description?: string
  /** Choices of a select, or a function that loads them. */
  options?: FieldOption[] | (() => Promise<FieldOption[]>)
  /** Gets `modelValue` and emits `update:modelValue`. */
  component?: Component
}
/** A field on an edit form. `save` runs after the panel saved the entity. */
export interface FieldDef extends FieldView {
  load?: (entityId: number) => Promise<unknown>
  save: (entityId: number, value: unknown) => Promise<void>
}
/**
 * One source of a channel. The panel gives a source a new `sourceId` on every save, so keep your data by
 * `streamId` and `url`: the stream.source filter gets the same two.
 */
export interface SourceRef {
  /** Missing until a new channel is saved. */
  streamId?: number
  /** Missing until the source is saved. */
  sourceId?: number
  /** 0 is the main source. */
  position: number
  url: string
  /** Result of the last test on this page. */
  probe?: ProbeResult
}
/** A field on each source of a channel, next to its headers. A component also gets the prop `source`. */
export interface SourceFieldDef extends FieldView {
  /** Shows the field only on some sources. */
  when?: (source: SourceRef) => boolean
  load?: (source: SourceRef) => Promise<unknown>
  save: (source: SourceRef & { streamId: number }, value: unknown) => Promise<void>
}

export interface ModuleApi {
  /** Module routes: /api/v1/modules/<id>/api/<path>. */
  get<T = unknown>(path: string, query?: Query): Promise<T>
  post<T = unknown>(path: string, body?: unknown): Promise<T>
  put<T = unknown>(path: string, body?: unknown): Promise<T>
  patch<T = unknown>(path: string, body?: unknown): Promise<T>
  delete<T = unknown>(path: string): Promise<T>
  /** Read-only admin API calls (/api/v1/<path>), only for areas the module has a lines:read style permission for. */
  admin: { get<T = unknown>(path: string, query?: Query): Promise<T> }
}

/** One server that runs the module. */
export interface ModuleServer {
  id: number
  name: string
  /** ready, installing, off, error, offline or node_too_old. */
  state: string
  error: string
}
export interface ServerResult<T = unknown> {
  node_id: number
  name: string
  ok: boolean
  data: T | null
  error: string
  ms: number
}
/** What the module sent with screen.send. `node_id` is 0 when it came from the backend. */
export interface ServerMessage<T = unknown> {
  id: string
  node_id: number
  at: string
  data: T
}
/** The part of the module that runs on servers. The panel only carries the messages: no backend is needed. */
export interface ModuleServers {
  list(): Promise<ModuleServer[]>
  /** Runs one of `servers.calls` on one server (`node`), or on all of them. The error of a server comes in its result. */
  call<T = unknown>(name: string, data?: unknown, options?: { node?: number; timeoutMs?: number }): Promise<ServerResult<T>[]>
  /** Messages from now on, within about 2 seconds. Ends with the component that asked, or with the returned function. */
  onMessage<T = unknown>(fn: (message: ServerMessage<T>) => void): () => void
}

export interface ModuleSDK {
  id: string
  sdkVersion: 1
  vue: typeof Vue
  /** Saved values of the module settings form. */
  settings: Record<string, unknown>
  /** Module string mod.<id>.<key> in the panel language. */
  t(key: string, params?: Record<string, unknown>): string
  api: ModuleApi
  servers: ModuleServers
  /** Panel components, so module screens look like the rest of the panel. */
  ui: Record<keyof typeof UI, Component>
  /** The panel's own confirm dialog. Resolves true when the admin agrees. */
  confirm(options: ConfirmOptions): Promise<boolean>
  /** A short message in the corner of the screen. */
  toast: { success(text: string): void; error(text: string): void }
  /** Numbers and dates in the panel language. Call it in setup(). */
  useFormat: typeof useFormat
  page(def: PageDef): void
  menu(def: MenuDef): void
  dashboardWidget(def: WidgetDef): void
  detailSection(entity: 'stream', def: SectionDef): void
  tableColumn(table: 'lines', def: ColumnDef): void
  rowAction(table: ActionTable, def: ActionDef): void
  formField(form: 'line' | 'stream', def: FieldDef): void
  sourceField(def: SourceFieldDef): void
}

export type ModuleSetup = (sdk: ModuleSDK) => void | Promise<void>

export interface BitstreamGlobal {
  sdkVersion: 1
  vue: typeof Vue
  register(id: string, setup: ModuleSetup): void
}

declare global {
  interface Window {
    bitstream?: BitstreamGlobal
  }
}

// ---- registry ----

export interface Entry<T> {
  module: string
  /** mod_<module>_<id>: unique, also the route name and nav i18n key of pages. */
  key: string
  def: T
  path?: string
}

interface Slots {
  page: Entry<PageDef>[]
  menu: Entry<MenuDef & { id: string }>[]
  dashboard: Entry<WidgetDef>[]
  'detail:stream': Entry<SectionDef>[]
  'table:lines': Entry<ColumnDef>[]
  'action:lines': Entry<ActionDef>[]
  'action:streams': Entry<ActionDef>[]
  'form:line': Entry<FieldDef>[]
  'form:stream': Entry<FieldDef>[]
  'form:source': Entry<SourceFieldDef>[]
}
export type SlotName = keyof Slots

const empty = (): Slots => ({ page: [], menu: [], dashboard: [], 'detail:stream': [], 'table:lines': [], 'action:lines': [], 'action:streams': [], 'form:line': [], 'form:stream': [], 'form:source': [] })
const slots = shallowRef<Slots>(empty())

/** Contributions to one slot, reactive (read it inside a computed or a template). */
export function moduleSlot<K extends SlotName>(name: K): Slots[K] {
  return slots.value[name]
}

/** A module label: its translation when it is a key of the module strings, else the text itself. */
export function modText(module: string, text: string): string {
  const k = `mod.${module}.${text}`
  return i18n.global.te(k) || i18n.global.te(k, 'en') ? i18n.global.t(k) : text
}

// Nav labels go through nav.<name> everywhere (sidebar, palette, breadcrumbs, title): give a module item one.
function navLabel(module: string, name: string, label: string) {
  const k = `mod.${module}.${label}`
  for (const { code } of LOCALES) {
    const text = i18n.global.te(k, code) || i18n.global.te(k, 'en') ? i18n.global.t(k, {}, { locale: code }) : label
    i18n.global.mergeLocaleMessage(code, { nav: { [name]: escapeMessage(text) } } as never)
  }
}

const ID = /^[a-z0-9_]{1,32}$/
const routeRemovers = new Map<string, (() => void)[]>()

function add<K extends SlotName>(name: K, module: string, def: Slots[K][number]['def'], path?: string) {
  if (!def || !ID.test(def.id)) throw new Error(`Bitstream module ${module}: ${name} needs an id of a-z, 0-9 and _ (got "${def?.id}")`)
  const key = `mod_${module}_${def.id}`
  const cur = slots.value[name] as Entry<typeof def>[]
  if (cur.some((e) => e.key === key)) throw new Error(`Bitstream module ${module}: ${name} "${def.id}" is already registered`)
  const d = 'component' in def && def.component ? { ...def, component: markRaw(def.component) } : def
  slots.value = { ...slots.value, [name]: [...cur, { module, key, def: d, path }] }
}

const POLL_MS = 2000
const listeners = new Map<string, Set<(m: ServerMessage) => void>>()

// One loop for each module, only while something listens.
async function pollMessages(module: string, fns: Set<(m: ServerMessage) => void>) {
  let after: string | undefined
  while (fns.size) {
    let wait = POLL_MS
    if (!document.hidden || after === undefined) {
      try {
        const r = await api<{ data: ServerMessage[]; last: string }>(`/modules/${module}/messages`, { query: { after } })
        after = r.last
        if (r.data.length >= 100) wait = 0
        for (const m of r.data)
          for (const fn of [...fns]) {
            try {
              fn(m)
            } catch (e) {
              console.warn(`Bitstream module ${module}: onMessage failed:`, e)
            }
          }
      } catch {
        wait = 5 * POLL_MS
      }
    }
    await new Promise((done) => setTimeout(done, wait))
  }
}

function onMessage(module: string, fn: (m: ServerMessage) => void): () => void {
  let fns = listeners.get(module)
  if (!fns?.size) {
    // A new set: the loop of the old one ends by itself.
    listeners.set(module, (fns = new Set()))
    fns.add(fn)
    void pollMessages(module, fns)
  } else fns.add(fn)
  const own = fns
  const stop = () => void own.delete(fn)
  if (getCurrentScope()) onScopeDispose(stop)
  return stop
}

/** Removes every contribution and route of a module. */
export function unloadModule(module: string) {
  listeners.get(module)?.clear()
  const next = empty()
  for (const k of Object.keys(next) as SlotName[]) (next[k] as Entry<unknown>[]) = (slots.value[k] as Entry<unknown>[]).filter((e) => e.module !== module)
  slots.value = next
  for (const remove of routeRemovers.get(module) ?? []) remove()
  routeRemovers.delete(module)
}

function unloadAll() {
  for (const m of new Set([...Object.values(slots.value).flat().map((e) => (e as Entry<unknown>).module), ...routeRemovers.keys()])) unloadModule(m)
}

// ---- sdk ----

// First path segment of the admin API -> permission area.
const AREAS: Record<string, string> = {
  radios: 'streams',
  'created-channels': 'streams',
  'source-accounts': 'streams',
  movies: 'vod',
  series: 'vod',
  seasons: 'vod',
  episodes: 'vod',
  groups: 'users',
  categories: 'catalog',
  bouquets: 'catalog',
}

let router: Router | null = null

function escapeMessage(s: string) {
  return s.replace(/[{}@$|]/g, (c) => `{'${c}'}`)
}

function makeSdk(m: ModuleUI): ModuleSDK {
  const id = m.id
  const rel = (p: string) => `/modules/${id}/api/${p.replace(/^\/+/, '')}`
  const unknown = (what: string, got: string, ok: string) => new Error(`Bitstream module ${id}: ${what} "${got}" is not supported. Use ${ok}.`)
  return {
    id,
    sdkVersion: 1,
    vue: Vue,
    settings: { ...m.settings },
    t: (key, params) => i18n.global.t(`mod.${id}.${key}`, params ?? {}),
    api: {
      get: (p, query) => api(rel(p), { query }),
      post: (p, body) => api(rel(p), { method: 'POST', body: body ?? {} }),
      put: (p, body) => api(rel(p), { method: 'PUT', body: body ?? {} }),
      patch: (p, body) => api(rel(p), { method: 'PATCH', body: body ?? {} }),
      delete: (p) => api(rel(p), { method: 'DELETE' }),
      admin: {
        get(p, query) {
          const seg = p.replace(/^\/+/, '').split(/[/?]/)[0] ?? ''
          const area = AREAS[seg] ?? seg
          if (!m.permissions.includes(`${area}:read`) && !m.permissions.includes(`${area}:write`))
            return Promise.reject(new Error(`Bitstream module ${id}: no ${area}:read permission for GET /${p.replace(/^\/+/, '')}`))
          return api(`/${p.replace(/^\/+/, '')}`, { query })
        },
      },
    },
    servers: {
      list: async () => (await modulesApi.get(id)).nodes,
      call: async <T>(name: string, data?: unknown, o?: { node?: number; timeoutMs?: number }) =>
        (await api<{ results: ServerResult<T>[] }>(`/modules/${id}/call`, { method: 'POST', body: { call: name, data: data ?? {}, node_id: o?.node, timeout_ms: o?.timeoutMs } })).results,
      onMessage: (fn) => onMessage(id, fn as (m: ServerMessage) => void),
    },
    ui: UI,
    confirm,
    toast: { success: (text) => void toast.success(text), error: (text) => void toast.error(text) },
    useFormat,
    page(def) {
      if (!router) throw new Error('Bitstream modules: router not ready')
      const path = def.id === 'index' ? `/ext/${id}` : `/ext/${id}-${def.id}`
      add('page', id, def, path)
      const key = `mod_${id}_${def.id}`
      navLabel(id, key, def.label)
      const comp = markRaw(def.component)
      const remove = router.addRoute('app', {
        path: path.slice(1),
        name: key,
        component: defineComponent({ name: key, setup: () => () => h(ModulePage, { module: id, pageKey: key, component: comp }) }),
        meta: { nav: key, roles: ['admin'] },
      })
      routeRemovers.set(id, [...(routeRemovers.get(id) ?? []), remove])
    },
    menu(def) {
      if (def.layout && def.layout !== 'side' && def.layout !== 'top') throw unknown('menu layout', def.layout, "'side' or 'top'")
      add('menu', id, { ...def, id: 'menu' })
      navLabel(id, `mod_${id}`, def.label)
    },
    dashboardWidget: (def) => add('dashboard', id, def),
    detailSection(entity, def) {
      if (entity !== 'stream') throw unknown('detailSection entity', entity, "'stream'")
      add('detail:stream', id, def)
    },
    tableColumn(table, def) {
      if (table !== 'lines') throw unknown('tableColumn table', table, "'lines'")
      if (typeof def.value !== 'function') throw new Error(`Bitstream module ${id}: tableColumn needs value(row)`)
      add('table:lines', id, def)
    },
    rowAction(table, def) {
      if (table !== 'lines' && table !== 'streams') throw unknown('rowAction table', table, "'lines' or 'streams'")
      if (typeof def.run !== 'function' && !def.component) throw new Error(`Bitstream module ${id}: rowAction needs run(ids) or a component`)
      add(`action:${table}` as 'action:lines', id, def)
    },
    formField(form, def) {
      if (form !== 'line' && form !== 'stream') throw unknown('formField form', form, "'line' or 'stream'")
      if (typeof def.save !== 'function') throw new Error(`Bitstream module ${id}: formField needs save(id, value)`)
      add(`form:${form}` as 'form:line', id, def)
    },
    sourceField(def) {
      if (typeof def.save !== 'function') throw new Error(`Bitstream module ${id}: sourceField needs save(source, value)`)
      add('form:source', id, def)
    },
  }
}

// ---- loader ----

/** Setup functions by module. A module script runs once per page, so a re-enable reuses it when the hash is the same. */
const setups = new Map<string, { integrity: string; setup: ModuleSetup }>()
let loadingId: string | null = null
let registered: ModuleSetup | null = null

window.bitstream = {
  sdkVersion: 1,
  vue: Vue,
  register(id, setup) {
    if (id !== loadingId || typeof setup !== 'function') {
      console.warn(`Bitstream: ignored register("${id}"): not the module being loaded`)
      return
    }
    registered = setup
  },
}

function inject(m: ModuleUI): Promise<ModuleSetup> {
  return new Promise((resolve, reject) => {
    loadingId = m.id
    registered = null
    const el = document.createElement('script')
    el.type = 'module'
    el.src = m.url
    el.integrity = m.integrity
    el.crossOrigin = 'anonymous'
    // The load event of a module script fires after it ran, so register() has been called by then.
    const done = (err?: Error) => {
      clearTimeout(timer)
      const got = registered
      loadingId = null
      registered = null
      if (got) resolve(got)
      else reject(err ?? new Error('it did not call window.bitstream.register'))
    }
    const timer = setTimeout(() => done(new Error('timed out')), 15_000)
    el.onload = () => done()
    el.onerror = () => done(new Error('the script did not load (network or integrity check)'))
    document.head.appendChild(el)
  })
}

async function loadOne(m: ModuleUI) {
  try {
    for (const [loc, msgs] of Object.entries(m.i18n ?? {})) i18n.global.mergeLocaleMessage(loc, { mod: { [m.id]: msgs } } as never)
    let s = setups.get(m.id)
    if (!s || s.integrity !== m.integrity) {
      s = { integrity: m.integrity, setup: await inject(m) }
      setups.set(m.id, s)
    }
    await s.setup(makeSdk(m))
  } catch (e) {
    // A broken module must never break the panel: drop what it added and say so once.
    console.warn(`Bitstream module ${m.id} failed to load:`, e)
    unloadModule(m.id)
    toast.error(i18n.global.t('modules.loadFailed', { id: m.id }))
  }
}

let loaded = false

async function loadAll(): Promise<boolean> {
  let list: ModuleUI[]
  try {
    list = (await modulesApi.ui()).data
  } catch (e) {
    console.warn('Bitstream: could not list modules', e)
    return false
  }
  for (const m of list) await loadOne(m)
  return list.length > 0
}

/**
 * Called by the router guard after sign in. Admins get their modules once; anyone else gets none.
 * Resolves true when modules were just loaded (the guard then re-resolves a "not found" target).
 */
export async function syncModules(r: Router, isAdmin: boolean): Promise<boolean> {
  router = r
  if (!isAdmin) {
    if (loaded) unloadAll()
    loaded = false
    return false
  }
  if (loaded) return false
  loaded = true
  return loadAll()
}

/** Drops every module contribution and loads the enabled ones again (after enable, disable, settings, uninstall). */
export async function reloadModules() {
  unloadAll()
  if (router && loaded) await loadAll()
}
