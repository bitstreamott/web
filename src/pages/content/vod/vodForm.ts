import { z } from 'zod'
import type { Movie, Series, TmdbDetails } from '@/api/types'
import { msg } from '@/lib/zod-form'
import { toNum } from '../shared/lib'
import { NONE } from '../streams/form'

/** Shared metadata of movies and series, as strings for the inputs. */
export interface MetaForm {
  name: string
  original_name: string
  category_id: string
  year: string
  enabled: boolean
  is_adult: boolean
  plot: string
  cast: string
  director: string
  genre: string
  release_date: string
  rating: string
  tmdb_id: string
  youtube_trailer: string
  backdrop_urls: string
}
export interface MovieForm extends MetaForm {
  poster_url: string
  source_kind: 'url' | 'local'
  source_url: string
  storage_node_id: string
  account_id: string
  container: string
  direct_source: boolean
  country: string
  duration_min: string
  collection: string
  /** Servers that deliver it. Empty: any online server. */
  node_ids: number[]
}
export interface SeriesForm extends MetaForm {
  cover_url: string
  episode_run_time: string
  node_ids: number[]
}

const num = (re = /^\d*$/) => z.string().regex(re, 'content.validation.number')
export const metaShape = {
  name: z.string().trim().min(1, 'validation.required').max(200, msg('content.validation.maxLength', { max: 200 })),
  year: num(),
  rating: z.string().refine((v) => v === '' || (Number(v) >= 0 && Number(v) <= 10), msg('content.validation.range', { min: 0, max: 10 })),
  tmdb_id: num(),
  release_date: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'content.validation.date')]),
}
export const movieSchema = z
  .object({
    ...metaShape,
    poster_url: z.union([z.literal(''), z.url('content.validation.url')]),
    source_url: z.string().trim().min(1, 'validation.required'),
    duration_min: num(),
  })
  .loose()
  .superRefine((v, ctx) => {
    if (v.source_kind === 'url' && !/^https?:\/\//i.test(v.source_url))
      ctx.addIssue({ code: 'custom', path: ['source_url'], message: 'content.validation.httpUrl' })
    if (v.source_kind === 'local' && !v.source_url.startsWith('/'))
      ctx.addIssue({ code: 'custom', path: ['source_url'], message: 'content.validation.absPath' })
    if (v.source_kind === 'local' && v.storage_node_id === NONE)
      ctx.addIssue({ code: 'custom', path: ['storage_node_id'], message: 'validation.required' })
  })
export const seriesSchema = z.object({ ...metaShape, cover_url: z.union([z.literal(''), z.url('content.validation.url')]), episode_run_time: num() }).loose()

const meta = (m?: Partial<Movie | Series>): MetaForm => ({
  name: m?.name ?? '',
  original_name: m?.original_name ?? '',
  category_id: m?.category_id ? String(m.category_id) : NONE,
  year: m?.year != null ? String(m.year) : '',
  enabled: m?.enabled !== false,
  is_adult: m?.is_adult ?? false,
  plot: m?.plot ?? '',
  cast: m?.cast ?? '',
  director: m?.director ?? '',
  genre: m?.genre ?? '',
  release_date: m?.release_date?.slice(0, 10) ?? '',
  rating: m?.rating != null ? String(m.rating) : '',
  tmdb_id: m?.tmdb_id != null ? String(m.tmdb_id) : '',
  youtube_trailer: m?.youtube_trailer ?? '',
  backdrop_urls: (m?.backdrop_urls ?? []).join('\n'),
})
const metaBody = (f: MetaForm) => ({
  name: f.name.trim(),
  original_name: f.original_name.trim(),
  category_id: f.category_id === NONE ? null : Number(f.category_id),
  year: toNum(f.year),
  enabled: f.enabled,
  is_adult: !!f.is_adult,
  plot: f.plot,
  cast: f.cast,
  director: f.director,
  genre: f.genre,
  release_date: f.release_date || null,
  rating: toNum(f.rating),
  tmdb_id: toNum(f.tmdb_id),
  youtube_trailer: f.youtube_trailer.trim(),
  backdrop_urls: f.backdrop_urls
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean),
})

export const toMovieForm = (m?: Movie): MovieForm => ({
  ...meta(m),
  poster_url: m?.poster_url ?? '',
  source_kind: m?.source_kind ?? 'url',
  source_url: m?.source_url ?? '',
  storage_node_id: m?.storage_node_id ? String(m.storage_node_id) : NONE,
  account_id: m?.account_id ? String(m.account_id) : NONE,
  container: m?.container ?? '',
  direct_source: m?.direct_source ?? false,
  country: m?.country ?? '',
  duration_min: m?.duration_s ? String(Math.round(m.duration_s / 60)) : '',
  collection: m?.collection ?? '',
  node_ids: m?.node_ids ?? [],
})
export const movieBody = (f: MovieForm) => ({
  ...metaBody(f),
  poster_url: f.poster_url.trim(),
  source_kind: f.source_kind,
  source_url: f.source_url.trim(),
  storage_node_id: f.source_kind === 'local' && f.storage_node_id !== NONE ? Number(f.storage_node_id) : null,
  account_id: f.account_id === NONE ? null : Number(f.account_id),
  container: f.container.trim(),
  direct_source: f.source_kind === 'url' && f.direct_source,
  country: f.country.trim(),
  duration_s: f.duration_min ? Number(f.duration_min) * 60 : null,
  collection: f.collection.trim(),
  node_ids: f.node_ids ?? [],
})
export const toSeriesForm = (s?: Series): SeriesForm => ({
  ...meta(s),
  cover_url: s?.cover_url ?? '',
  episode_run_time: s?.episode_run_time != null ? String(s.episode_run_time) : '',
  node_ids: s?.node_ids ?? [],
})
export const seriesBody = (f: SeriesForm) => ({
  ...metaBody(f),
  cover_url: f.cover_url.trim(),
  episode_run_time: toNum(f.episode_run_time),
  node_ids: f.node_ids ?? [],
})

/**
 * Form values from a TMDB pick. The name changes only when it is empty, so a
 * name you typed on purpose stays. Empty TMDB values keep what the form had.
 */
export function tmdbValues(d: TmdbDetails, current: { name: string }, kind: 'movie' | 'series'): Record<string, string> {
  const v: Record<string, string> = {
    tmdb_id: String(d.tmdb_id),
    original_name: d.original_title,
    plot: d.overview,
    cast: d.cast.join(', '),
    director: d.director,
    genre: d.genres.join(', '),
    release_date: d.release_date ?? '',
    year: d.year != null ? String(d.year) : '',
    rating: d.rating != null ? String(d.rating) : '',
    youtube_trailer: d.trailer,
    backdrop_urls: d.backdrop_urls.join(String.fromCharCode(10)),
  }
  if (!current.name.trim()) v.name = d.title
  if (kind === 'movie') {
    v.poster_url = d.poster_url
    v.country = d.country
    v.collection = d.collection
    if (d.runtime_min) v.duration_min = String(d.runtime_min)
  } else {
    v.cover_url = d.poster_url
    if (d.runtime_min) v.episode_run_time = String(d.runtime_min)
  }
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== ''))
}
