import type { RouteRecordRaw } from 'vue-router'

/**
 * Content area (streams, radio, created channels, VOD, catalog, EPG, import).
 * `contentPages` fills menu items by nav name, `contentRoutes` adds the detail pages.
 */
const streamsList = () => import('@/pages/content/streams/StreamsListPage.vue')
const streamEditor = () => import('@/pages/content/streams/StreamEditorPage.vue')

export const contentPages: Record<string, () => Promise<unknown>> = {
  streams: streamsList,
  radio: streamsList,
  createdChannels: () => import('@/pages/content/created/CreatedChannelsPage.vue'),
  movies: () => import('@/pages/content/vod/MoviesPage.vue'),
  series: () => import('@/pages/content/vod/SeriesPage.vue'),
  categories: () => import('@/pages/content/catalog/CategoriesPage.vue'),
  bouquets: () => import('@/pages/content/catalog/BouquetsPage.vue'),
  sync: () => import('@/pages/content/sync/SyncPage.vue'),
  // EPG lives in Settings now; /epg opens that section.
  epg: () => import('@/pages/settings/SettingsPage.vue'),
}

const admin = ['admin'] as const
const detail = (path: string, parent: string, component: () => Promise<unknown>, name: string): RouteRecordRaw => ({
  path,
  name,
  component,
  meta: { parent, roles: [...admin] },
})

// Paths are relative to the app layout. ":id" is a number or "new".
export const contentRoutes: RouteRecordRaw[] = [
  detail('streams/:id(\\d+|new)', 'streams', streamEditor, 'streamEdit'),
  detail('radio/:id(\\d+|new)', 'radio', streamEditor, 'radioEdit'),
  detail('created-channels/ai', 'createdChannels', () => import('@/pages/content/created/CreatedAiPage.vue'), 'createdChannelsAi'),
  detail('created-channels/:id(\\d+|new)', 'createdChannels', streamEditor, 'createdChannelEdit'),
  detail('movies/:id(\\d+|new)', 'movies', () => import('@/pages/content/vod/MovieEditorPage.vue'), 'movieEdit'),
  detail('series/:id(\\d+|new)', 'series', () => import('@/pages/content/vod/SeriesEditorPage.vue'), 'seriesEdit'),
  detail('bouquets/:id(\\d+)', 'bouquets', () => import('@/pages/content/catalog/BouquetEditorPage.vue'), 'bouquetEdit'),
  detail('sync/:id(\\d+|new)', 'sync', () => import('@/pages/content/sync/SyncEditorPage.vue'), 'syncEdit'),
  detail('import', 'streams', () => import('@/pages/content/import/M3uImportPage.vue'), 'import'),
]
