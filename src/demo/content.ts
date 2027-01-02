/** Demo catalog: categories, bouquets, live channels, radios, 24/7 channels, movies and series. Names are generic on purpose. */
import type {
  Bouquet,
  Category,
  CreatedChannel,
  Episode,
  Movie,
  Season,
  Series,
  Stream,
  StreamHealth,
  StreamNodeStats,
} from '@/api/types'
import { DAY, HOUR, iso, logo, pick, poster, rng } from './util'

const r = rng(7)

const cat = (id: number, kind: Category['kind'], name: string, position: number): Category => ({
  id,
  kind,
  name,
  position,
  item_count: 0,
  created_at: iso(-90 * DAY),
})

export const categories: Category[] = [
  cat(1, 'live', 'News', 1),
  cat(2, 'live', 'Sports', 2),
  cat(3, 'live', 'Kids', 3),
  cat(4, 'live', 'Movies', 4),
  cat(5, 'live', 'Music', 5),
  cat(6, 'live', 'Documentary', 6),
  cat(7, 'live', 'Local', 7),
  cat(20, 'movie', 'Action', 1),
  cat(21, 'movie', 'Comedy', 2),
  cat(22, 'movie', 'Drama', 3),
  cat(23, 'movie', 'Family', 4),
  cat(30, 'series', 'Drama Series', 1),
  cat(31, 'series', 'Comedy Series', 2),
  cat(32, 'series', 'Documentary Series', 3),
  cat(40, 'radio', 'Radio Hits', 1),
  cat(41, 'radio', 'Talk Radio', 2),
]

const LIVE: [string, number][] = [
  ['News 24', 1], ['World News HD', 1], ['Business Today', 1], ['City News Live', 1], ['Politics Now', 1], ['Morning Report', 1],
  ['Sports Arena 1', 2], ['Sports Arena 2', 2], ['Sports Arena 3', 2], ['Football Plus', 2], ['Racing Channel', 2],
  ['Tennis Live', 2], ['Fight Night', 2], ['Extreme Sports', 2], ['Esports Live', 2],
  ['Kids Fun', 3], ['Kids Fun Plus', 3], ['Cartoon Time', 3], ['Junior Learning', 3], ['Toon Planet', 3],
  ['Cinema Classic', 4], ['Cinema Action', 4], ['Cinema Premiere', 4], ['Drama Box', 4], ['Comedy Lounge', 4], ['Horror Nights', 4],
  ['Music Hits', 5], ['Rock Station', 5], ['Jazz Lounge', 5], ['Latin Beats', 5], ['Pop Countdown', 5],
  ['Nature World', 6], ['Science Lab', 6], ['History Vault', 6], ['Travel Escape', 6], ['Food and Taste', 6],
  ['City Weather', 7], ['Traffic Cam Live', 7], ['Community TV', 7], ['Shopping Deals', 7],
]

const COLOR: Record<StreamHealth['state'], StreamHealth['color']> = {
  running: 'green',
  starting: 'yellow',
  fallback: 'yellow',
  idle: 'grey',
  stopped: 'grey',
  error: 'red',
  frozen: 'red', offline_video: 'yellow',
}

/** Mostly running, a few idle on-demand, one of each problem state. */
function stateFor(i: number): StreamHealth['state'] {
  const special: Record<number, StreamHealth['state']> = { 4: 'error', 13: 'idle', 18: 'idle', 24: 'fallback', 29: 'stopped', 33: 'idle', 37: 'error', 39: 'starting' }
  return special[i] ?? 'running'
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** Streaming nodes in ops.ts: 1, 2 and 4 (4 is offline, so nothing runs there now). */
const STREAM_NODES = [1, 2]

export const streams: Stream[] = LIVE.map(([name, category_id], i) => {
  const state = stateFor(i)
  const running = state === 'running' || state === 'fallback'
  const sports = category_id === 2
  const clients = running ? Math.round((sports ? 40 : 6) + r() * (sports ? 160 : 70)) : 0
  return {
    id: 101 + i,
    kind: 'live',
    name,
    category_id,
    epg_channel_id: i % 5 === 4 ? null : 500 + i,
    logo_url: i % 9 === 8 ? '' : logo(name, i),
    mode: i % 11 === 5 ? 'direct' : i % 7 === 3 ? 'llod' : 'ffmpeg',
    on_demand: state === 'idle',
    enabled: state !== 'stopped',
    position: i + 1,
    health: {
      state,
      color: COLOR[state],
      clients,
      bitrate_kbps: running ? Math.round((sports ? 6500 : 3200) + r() * 2500) : undefined,
      reason: state === 'error' ? 'refused' : state === 'fallback' ? 'Using the backup source.' : undefined,
    },
    sources: [
      { id: 1000 + i * 2, position: 1, url: `http://origin1.example.com/live/${slug(name)}.ts`, enabled: true, url_module_on: false, last_status: state === 'error' ? 'error' : 'ok' },
      { id: 1001 + i * 2, position: 2, url: `http://origin2.example.com/live/${slug(name)}.m3u8`, enabled: true, url_module_on: false, last_status: 'ok' },
    ],
    node_ids: i % 3 === 0 ? [1, 2] : [STREAM_NODES[i % 2] as number],
    created_at: iso(-(60 + i) * DAY),
    updated_at: iso(-(i % 10) * HOUR),
  }
})

export const radios: Stream[] = ['Radio Hits FM', 'Smooth Radio Mix', 'Talk City AM', 'Country Roads Radio', 'Classic Gold Radio'].map((name, i) => ({
  id: 201 + i,
  kind: 'radio',
  name,
  category_id: i === 2 ? 41 : 40,
  logo_url: logo(name, i + 4),
  on_demand: false,
  enabled: true,
  position: i + 1,
  health: { state: 'running', color: 'green', clients: Math.round(3 + r() * 30), bitrate_kbps: 128 },
  node_ids: [1],
  created_at: iso(-50 * DAY),
  updated_at: iso(-3 * HOUR),
}))

/** What each node reports for the channels it runs (/nodes/{id}/streams). */
export function nodeStreams(nodeId: number) {
  const sr = rng(nodeId * 31)
  return [...streams, ...radios]
    .filter((s) => s.node_ids?.includes(nodeId))
    .map((s) => {
      const h = s.health
      const share = s.node_ids?.length ?? 1
      const stats: StreamNodeStats = {
        node_id: nodeId,
        state: h.state,
        active_source_position: h.state === 'fallback' ? 2 : h.state === 'running' ? 1 : null,
        uptime_s: h.state === 'running' || h.state === 'fallback' ? Math.round(3600 + sr() * 9 * DAY / 1000) : 0,
        clients: Math.round(h.clients / share),
        input_bitrate_kbps: h.bitrate_kbps,
        fps: s.kind === 'radio' ? undefined : pick(sr, [25, 30, 50, 60]),
        speed: 1,
        video_codec: s.kind === 'radio' ? undefined : 'h264',
        audio_codec: 'aac',
        width: s.kind === 'radio' ? undefined : 1920,
        height: s.kind === 'radio' ? undefined : 1080,
        restarts_24h: h.state === 'error' ? 14 : Math.floor(sr() * 2),
        last_error: h.state === 'error' ? 'Connection refused by the source.' : undefined,
        last_error_code: h.state === 'error' ? 'refused' : '',
        pid: h.state === 'running' || h.state === 'fallback' ? 20000 + s.id * 7 + nodeId : null,
        cpu_pct: Math.round(sr() * 40) / 10,
        mem_bytes: Math.round((40 + sr() * 60) * 1024 * 1024),
      }
      return { stream_id: s.id, name: s.name, kind: s.kind, parent_node_id: null, stats }
    })
}

const MOVIES: [string, number, number, string][] = [
  ['The Silent Harbor', 22, 2021, 'Drama'],
  ['Midnight Express Lane', 20, 2022, 'Action, Thriller'],
  ['A Summer in Lisbon', 22, 2019, 'Romance, Drama'],
  ['Robot Garden', 23, 2023, 'Animation, Family'],
  ['Desert Run', 20, 2020, 'Action, Adventure'],
  ['Uncle Bob Moves In', 21, 2018, 'Comedy'],
  ['Northern Lights Mystery', 22, 2024, 'Mystery'],
  ['Pizza Wars', 21, 2022, 'Comedy, Family'],
  ['The Last Lighthouse', 22, 2017, 'Drama'],
  ['Skyline Heist', 20, 2025, 'Action, Crime'],
]

export const movies: Movie[] = MOVIES.map(([name, category_id, year, genre], i) => ({
  node_ids: i % 3 === 0 ? [1] : [],
  viewers: [3, 0, 1, 0, 0, 7, 0, 2][i % 8],
  id: 301 + i,
  name,
  category_id,
  year,
  genre,
  plot: 'A fictional story made for the demo.',
  rating: Math.round((5.8 + r() * 3) * 10) / 10,
  duration_s: Math.round(85 + r() * 50) * 60,
  poster_url: poster(name, i),
  source_url: `http://vod.example.com/movies/${slug(name)}.mp4`,
  container: 'mp4',
  direct_source: false,
  enabled: true,
  position: i + 1,
  tmdb_status: 'skipped',
  probe: {},
  created_at: iso(-(40 - i) * DAY),
  updated_at: iso(-i * DAY),
}))

const SERIES: [string, number, number, number][] = [
  ['Harbor City', 30, 2020, 3],
  ['The Office Next Door', 31, 2021, 2],
  ['Wild Coasts', 32, 2022, 1],
  ['Small Town Secrets', 30, 2023, 2],
  ['Chef on Wheels', 31, 2019, 4],
  ['Planet Under Ice', 32, 2024, 1],
]

export const series: Series[] = SERIES.map(([name, category_id, year, seasons], i) => ({
  node_ids: [],
  viewers: [4, 0, 1, 0][i % 4],
  id: 401 + i,
  name,
  category_id,
  year,
  plot: 'A fictional series made for the demo.',
  genre: categories.find((c) => c.id === category_id)?.name ?? '',
  rating: Math.round((6.5 + r() * 2.5) * 10) / 10,
  cover_url: poster(name, i + 5),
  season_count: seasons,
  episode_count: seasons * 8,
  delivery: i % 3 === 0 ? ['proxy', 'direct'] : ['proxy'],
  enabled: true,
  position: i + 1,
  tmdb_status: 'skipped',
  created_at: iso(-(30 - i) * DAY),
  updated_at: iso(-i * DAY),
}))

export function seasonsOf(seriesId: number): Season[] {
  const s = series.find((x) => x.id === seriesId)
  return Array.from({ length: s?.season_count ?? 0 }, (_, n) => ({
    id: seriesId * 10 + n + 1,
    series_id: seriesId,
    season_number: n + 1,
    name: `Season ${n + 1}`,
    episode_count: 8,
  }))
}

export function episodesOf(seriesId: number): Episode[] {
  return seasonsOf(seriesId).flatMap((season) =>
    Array.from({ length: 8 }, (_, e) => ({
      id: season.id * 100 + e + 1,
      series_id: seriesId,
      season_number: season.season_number,
      episode_number: e + 1,
      viewers: e === 0 ? 2 : 0,
      title: `Episode ${e + 1}`,
      source_url: `http://vod.example.com/series/${seriesId}/s${season.season_number}e${e + 1}.mp4`,
      direct_source: false,
      duration_s: 2700,
      enabled: true,
      probe: {},
      created_at: iso(-20 * DAY),
    })),
  )
}

export const createdChannels: CreatedChannel[] = [
  ['Action Movies 24/7', [302, 305, 310]],
  ['Comedy Marathon', [306, 308]],
  ['Family Night', [304, 308]],
  ['Drama Classics 24/7', [301, 303, 309]],
  ['Harbor City Nonstop', []],
].map(([name, ids], i) => {
  const items = (ids as number[]).map((id) => {
    const m = movies.find((x) => x.id === id)
    return { movie_id: id, title: m?.name, duration_s: m?.duration_s ?? 5400 }
  })
  const running = i !== 4
  return {
    id: 501 + i,
    kind: 'created',
    name: name as string,
    category_id: 4,
    logo_url: logo(name as string, i + 2),
    on_demand: false,
    enabled: running,
    position: i + 1,
    shuffle: i % 2 === 0,
    items,
    total_duration_s: items.reduce((a, x) => a + (x.duration_s ?? 0), 0),
    node_ids: [1],
    health: running
      ? { state: 'running', color: 'green', clients: Math.round(4 + r() * 25), bitrate_kbps: 3800 }
      : { state: 'stopped', color: 'grey', clients: 0 },
    created_at: iso(-25 * DAY),
    updated_at: iso(-2 * DAY),
  }
})

const allLive = streams.map((s) => s.id)

const BOUQUETS: [string, number[], number[], number[], number[]][] = [
  ['Full Package', allLive, radios.map((s) => s.id), movies.map((m) => m.id), series.map((s) => s.id)],
  ['Sports Pack', streams.filter((s) => s.category_id === 2).map((s) => s.id), [], [], []],
  ['Family', streams.filter((s) => s.category_id === 3 || s.category_id === 6).map((s) => s.id), [], [304, 306, 308], [403, 406]],
  ['Movies and Series', [], [], movies.map((m) => m.id), series.map((s) => s.id)],
  ['News and Local', streams.filter((s) => s.category_id === 1 || s.category_id === 7).map((s) => s.id), [203], [], []],
]

export const bouquetItems = new Map(BOUQUETS.map(([, l, ra, m, s], i) => [601 + i, { live: l, radio: ra, movies: m, series: s }]))

export const bouquets: Bouquet[] = BOUQUETS.map(([name, l, ra, m, s], i) => ({
  id: 601 + i,
  name,
  position: i + 1,
  counts: { live: l.length, radio: ra.length, movies: m.length, series: s.length },
  created_at: iso(-80 * DAY),
  updated_at: iso(-5 * DAY),
}))

// Category item counts from the data above.
for (const c of categories) {
  const pool: { category_id?: number | null }[] =
    c.kind === 'live' ? [...streams, ...createdChannels] : c.kind === 'movie' ? movies : c.kind === 'series' ? series : radios
  Object.assign(c, { item_count: pool.filter((x) => x.category_id === c.id).length })
}

/** Three days of guide, one programme an hour, starting with the one on air. */
export function programmes() {
  const names = ['Morning News', 'Cooking at Home', 'Sports Today', 'Nature Documentary', 'City Report', 'Classic Movie', 'Late Talk']
  const first = Math.floor(Date.now() / HOUR) * HOUR
  return {
    timezone: 'America/Sao_Paulo',
    data: Array.from({ length: 72 }, (_, i) => ({
      start: new Date(first + i * HOUR).toISOString(),
      end: new Date(first + (i + 1) * HOUR).toISOString(),
      title: names[i % names.length] as string,
      description: i % 2 ? '' : 'Demo programme with a short description.',
    })),
  }
}
