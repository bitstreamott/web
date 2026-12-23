import { api, type ListParams } from './client'
import type {
  AiChannelPlan,
  AiChannelRevision,
  AiExplainRequest,
  AiExplanation,
  Bouquet,
  BouquetItems,
  BouquetItemsPatch,
  BulkResult,
  Category,
  CategoryCreate,
  CategoryKind,
  CreatedChannel,
  CreatedChannelCheck,
  CreatedChannelCreate,
  CreatedChannelItem,
  CreatedChannelPrecheckItem,
  DuplicateRequest,
  EpgChannel,
  EpgMapping,
  EpgMappingRow,
  EpgProgramme,
  EpgSource,
  EpgSourceCreate,
  Episode,
  EpisodeCreate,
  FfmpegInfo,
  Job,
  SyncSource,
  SyncSourceInput,
  SyncAddedItem,
  SyncCategory,
  LogEntry,
  M3uImportRequest,
  PanelImportRequest,
  Movie,
  MovieBulkAction,
  MovieCreate,
  Node,
  PageMeta,
  ProbeResult,
  Season,
  SeasonCreate,
  Series,
  SeriesCreate,
  SourceAccount,
  SourceAccountCreate,
  Stream,
  StreamArchive,
  StreamBulkAction,
  StreamCreate,
  StreamHealth,
  StreamNodeStats,
  StreamSource,
  StreamTree,
  StreamUpdate,
  MembershipKind,
  TmdbDetails,
  TmdbAiReviewJob,
  TmdbKind,
  TmdbReviewItem,
  TmdbSearchResult,
  TmdbSettings,
  TmdbSettingsUpdate,
  VodJob,
  VodJobsResult,
} from './types'

/** List envelope from the spec: {"data": [...], "meta": {...}}. */
export interface Paged<T> {
  data: T[]
  meta: PageMeta
}

type NodeResults = { nodes?: { node_id?: number; accepted?: boolean; error?: string; code?: 'not_assigned' | 'node_offline' | 'node_error' }[] }
export type NodeStream = { stream_id?: number; name?: string; parent_node_id?: number | null; stats?: StreamNodeStats }

const list = <T>(path: string) => (query: ListParams = {}) => api<Paged<T>>(path, { query })
const crud = <T, C, U = Partial<C>>(path: string) => ({
  list: list<T>(path),
  get: (id: number) => api<T>(`${path}/${id}`),
  create: (body: C) => api<T>(path, { body }),
  update: (id: number, body: U) => api<T>(`${path}/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => api<void>(`${path}/${id}`, { method: 'DELETE' }),
})

export const categoriesApi = {
  ...crud<Category, CategoryCreate>('/categories'),
  /** Every category of one kind, in order. ponytail: one page of 500, paginate if someone has more. */
  all: (kind?: CategoryKind) =>
    api<Paged<Category>>('/categories', { query: { kind, per_page: 500, sort: 'position' } }).then((r) => r.data),
  reorder: (kind: CategoryKind, ids: number[]) => api<void>('/categories/reorder', { body: { kind, ids } }),
}

export const bouquetsApi = {
  ...crud<Bouquet, { name: string; position?: number }>('/bouquets'),
  all: () => api<Paged<Bouquet>>('/bouquets', { query: { per_page: 500, sort: 'position' } }).then((r) => r.data),
  reorder: (ids: number[]) => api<void>('/bouquets/reorder', { body: { ids } }),
  items: (id: number) => api<BouquetItems>(`/bouquets/${id}/items`),
  replaceItems: (id: number, body: BouquetItems) => api<BouquetItems>(`/bouquets/${id}/items`, { method: 'PUT', body }),
  patchItems: (id: number, body: BouquetItemsPatch) => api<BouquetItems>(`/bouquets/${id}/items`, { method: 'PATCH', body }),
}

export const streamsApi = {
  ...crud<Stream, StreamCreate, StreamUpdate>('/streams'),
  radios: list<Stream>('/radios'),
  /** Lets this user play the channel in the panel player; ends the one opened before. */
  watch: (id: number) => api<void>(`/streams/${id}/watch`, { method: 'POST' }),
  createRadio: (body: StreamCreate) => api<Stream>('/radios', { body }),
  bulk: (ids: number[], action: StreamBulkAction, params?: Record<string, unknown>) =>
    api<BulkResult>('/streams/bulk', { body: { ids, action, params } }),
  setSources: (id: number, body: StreamSource[]) => api<StreamSource[]>(`/streams/${id}/sources`, { method: 'PUT', body }),
  tree: (id: number) => api<StreamTree>(`/streams/${id}/tree`),
  setTree: (id: number, body: StreamTree) => api<StreamTree>(`/streams/${id}/tree`, { method: 'PUT', body }),
  start: (id: number, node_ids?: number[]) => api<NodeResults>(`/streams/${id}/start`, { body: { node_ids } }),
  stop: (id: number, node_ids?: number[]) => api<NodeResults>(`/streams/${id}/stop`, { body: { node_ids } }),
  restart: (id: number, node_ids?: number[]) => api<NodeResults>(`/streams/${id}/restart`, { body: { node_ids } }),
  switchStandby: (id: number, node_ids?: number[]) => api<NodeResults>(`/streams/${id}/switch-standby`, { body: { node_ids } }),
  probe: (id: number, source_id?: number) => api<ProbeResult>(`/streams/${id}/probe`, { body: { source_id } }),
  /** Same as probe, for a source that is not saved yet. */
  probeUrl: (body: { url: string; user_agent?: string; headers?: Record<string, string>; network?: StreamSource['network'] }) => api<ProbeResult>('/sources/probe', { body }),
  logs: (id: number, limit = 200) => api<{ data: LogEntry[] }>(`/streams/${id}/logs`, { query: { limit } }),
  stats: (id: number) => api<{ health: StreamHealth; nodes: StreamNodeStats[] }>(`/streams/${id}/stats`),
  /** One channel per DASH quality, linked to this one (parent_id). */
  /** Copy with new ids. Starts disabled unless enabled is true. */
  duplicate: (id: number, body: Partial<DuplicateRequest>) => api<Stream>(`/streams/${id}/duplicate`, { body }),
  subChannels: (id: number, items: { name: string; variant: string }[], adaptive = false) =>
    api<Stream[]>(`/streams/${id}/sub-channels`, { body: { items, adaptive } }),
  /** TV archive (catch-up): settings plus the window the archive node holds. */
  archive: (id: number) => api<StreamArchive>(`/streams/${id}/archive`),
  archivePreview: (id: number, body: { start: string; minutes: number; format: 'hls' | 'ts' }) =>
    api<{ url: string; format: string; start: string; minutes: number }>(`/streams/${id}/archive/preview`, { body }),
}

export const sourceAccountsApi = {
  all: () => api<Paged<SourceAccount>>('/source-accounts', { query: { per_page: 500 } }).then((r) => r.data),
  create: (body: SourceAccountCreate) => api<SourceAccount>('/source-accounts', { body }),
}

export const createdChannelsApi = {
  ...crud<CreatedChannel, CreatedChannelCreate>('/created-channels'),
  precheck: (items: Pick<CreatedChannelItem, 'movie_id' | 'episode_id'>[], refresh = false) =>
    api<{ items: CreatedChannelPrecheckItem[]; total_duration_ms: number }>('/created-channels/precheck', { body: { items, refresh } }),
  /** AI proposals: nothing is saved until create or update is called with them. */
  aiPlan: (requests: string[]) => api<AiChannelPlan>('/created-channels/ai/plan', { body: { requests } }),
  aiRevise: (id: number, goal: 'fix' | 'new_items' | 'refresh', bad: string[] = []) =>
    api<AiChannelRevision>('/created-channels/ai/revise', { body: { id, goal, bad } }),
  verify: (id: number) => api<CreatedChannelCheck>(`/created-channels/${id}/verify`, { method: 'POST' }),
}

export const moviesApi = {
  ...crud<Movie, MovieCreate>('/movies'),
  bulk: (ids: number[], action: MovieBulkAction, params?: Record<string, unknown>) =>
    api<BulkResult>('/movies/bulk', { body: { ids, action, params } }),
  probe: (id: number) => api<ProbeResult>(`/movies/${id}/probe`, { method: 'POST' }),
  duplicate: (id: number, body: Partial<DuplicateRequest>) => api<Movie>(`/movies/${id}/duplicate`, { body }),
}

export const tmdbApi = {
  settings: () => api<TmdbSettings>('/tmdb/settings'),
  updateSettings: (body: TmdbSettingsUpdate) => api<TmdbSettings>('/tmdb/settings', { method: 'PATCH', body }),
  search: (kind: TmdbKind, q: string, year?: number) => api<{ results: TmdbSearchResult[] }>('/tmdb/search', { query: { kind, q, year } }).then((r) => r.results),
  details: (kind: TmdbKind, tmdb_id: number) => api<TmdbDetails>('/tmdb/details', { query: { kind, tmdb_id } }),
  refreshMovie: (id: number, tmdb_id?: number) => api<Movie>(`/movies/${id}/tmdb-refresh`, { body: tmdb_id ? { tmdb_id } : {} }),
  refreshSeries: (id: number, tmdb_id?: number) => api<Series>(`/series/${id}/tmdb-refresh`, { body: tmdb_id ? { tmdb_id } : {} }),
  refreshMany: (kind: TmdbKind, ids: number[]) => api<{ queued: number }>('/tmdb/refresh', { body: { kind, ids } }),
  review: (kind?: TmdbKind) => api<{ data: TmdbReviewItem[]; total: number }>('/tmdb/review', { query: { kind } }),
  resolve: (kind: TmdbKind, id: number, tmdb_id: number | null) => api<void>('/tmdb/review', { body: { kind, id, tmdb_id } }),
  aiReview: () => api<{ available: boolean; job: TmdbAiReviewJob | null }>('/tmdb/review/ai'),
  aiReviewStart: (kind: TmdbKind) => api<TmdbAiReviewJob>('/tmdb/review/ai', { body: { kind } }),
}

export const vodJobsApi = {
  list: (query: { kind?: 'movie' | 'episode'; item_id?: number; active?: boolean; per_page?: number }) =>
    api<Paged<VodJob>>('/vod-jobs', { query }),
  create: (body: { kind: 'movie' | 'episode'; ids: number[]; action: 'download' | 'reprocess'; storage_node_id?: number | null; keep_original?: boolean }) =>
    api<VodJobsResult>('/vod-jobs', { body }),
}

export const membershipApi = {
  get: (kind: MembershipKind, id: number) => api<{ bouquet_ids: number[] }>(`/bouquets/membership/${kind}/${id}`).then((r) => r.bouquet_ids),
  set: (kind: MembershipKind, id: number, bouquet_ids: number[]) =>
    api<{ bouquet_ids: number[] }>(`/bouquets/membership/${kind}/${id}`, { method: 'PUT', body: { bouquet_ids } }).then((r) => r.bouquet_ids),
}

export const seriesApi = {
  ...crud<Series, SeriesCreate>('/series'),
  duplicate: (id: number, body: Partial<DuplicateRequest>) => api<Series>(`/series/${id}/duplicate`, { body }),
  seasons: (id: number) => api<{ data: Season[] }>(`/series/${id}/seasons`).then((r) => r.data),
  createSeason: (id: number, body: SeasonCreate) => api<Season>(`/series/${id}/seasons`, { body }),
  updateSeason: (id: number, body: Partial<SeasonCreate>) => api<Season>(`/seasons/${id}`, { method: 'PATCH', body }),
  removeSeason: (id: number) => api<void>(`/seasons/${id}`, { method: 'DELETE' }),
  episodes: (id: number, query: ListParams = {}) => api<Paged<Episode>>(`/series/${id}/episodes`, { query }),
  createEpisode: (id: number, body: EpisodeCreate) => api<Episode>(`/series/${id}/episodes`, { body }),
  updateEpisode: (id: number, body: Partial<EpisodeCreate>) => api<Episode>(`/episodes/${id}`, { method: 'PATCH', body }),
  removeEpisode: (id: number) => api<void>(`/episodes/${id}`, { method: 'DELETE' }),
}

export const epgApi = {
  sources: crud<EpgSource, EpgSourceCreate>('/epg/sources'),
  refresh: (id: number) => api<Job>(`/epg/sources/${id}/refresh`, { method: 'POST' }),
  channels: list<EpgChannel>('/epg/channels'),
  mapping: list<EpgMappingRow>('/epg/mapping'),
  /** From now on, as far as the guide goes (14 days at most). */
  programmes: (id: number) =>
    api<{ data: EpgProgramme[]; timezone: string }>(`/epg/channels/${id}/programmes`, { query: { to: new Date(Date.now() + 13 * 86_400_000).toISOString() } }),
  setMapping: (mappings: EpgMapping[]) => api<BulkResult>('/epg/mapping', { method: 'PUT', body: { mappings } }),
  auto: (body: { stream_ids?: number[]; min_score?: number; apply?: boolean; source_id?: number }) =>
    api<{ data: EpgMappingRow[]; applied: number }>('/epg/mapping/auto', { body }),
}

export const importsApi = {
  m3u: (body: M3uImportRequest) => api<Job>('/imports/m3u', { body }),
  /** XUI migration; runs inside the request and returns the finished job. */
  panel: (body: PanelImportRequest) => api<Job>('/imports/panel', { body }),
  get: (id: number) => api<Job>(`/imports/${id}`),
  list: list<Job>('/imports'),
  cancel: (id: number) => api<Job>(`/imports/${id}/cancel`, { method: 'POST' }),
}

export const syncApi = {
  list: () => api<{ items: SyncSource[] }>('/sync/sources').then((r) => r.items),
  create: (body: SyncSourceInput) => api<SyncSource>('/sync/sources', { body }),
  update: (id: number, body: SyncSourceInput) => api<SyncSource>(`/sync/sources/${id}`, { method: 'PUT', body }),
  remove: (id: number) => api<void>(`/sync/sources/${id}`, { method: 'DELETE' }),
  run: (id: number) => api<void>(`/sync/sources/${id}/run`, { method: 'POST' }),
  balance: (id: number) => api<void>(`/sync/sources/${id}/balance`, { method: 'POST' }),
  added: (id: number) => api<{ data: SyncAddedItem[]; total: number }>(`/sync/sources/${id}/added`),
  groups: (url: string, kinds: string[]) => api<{ groups: Record<string, string[]>; adult: Record<string, string[]> }>('/sync/groups', { body: { url, kinds } }),
  /** Categories a source may use as destinations. */
  categories: (id: number | null, bouquets: number[]) =>
    api<{ items: SyncCategory[] }>('/sync/categories', { query: { bouquet_ids: bouquets.join(','), source_id: id ?? undefined } }).then((r) => r.items),
}

export const nodesApi = {
  all: () => api<Paged<Node>>('/nodes', { query: { per_page: 500 } }).then((r) => r.data),
  streams: (id: number, streamIds: number[]) =>
    api<Paged<NodeStream>>(`/nodes/${id}/streams`, { query: { per_page: 500, stream_ids: streamIds.join(',') } }).then((r) => r.data),
}

export const systemApi = {
  ffmpeg: () => api<FfmpegInfo>('/system/ffmpeg'),
}

export const aiApi = {
  explain: (body: AiExplainRequest) => api<AiExplanation>('/ai/explain', { body }),
}
