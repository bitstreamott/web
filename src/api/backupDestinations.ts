import { api } from './client'
import type { components } from './schema'
import type { Backup } from './types'

type S = components['schemas']
export type BackupDestination = S['BackupDestination']
export type BackupDestinationType = BackupDestination['type']
export type BackupDestinationInput = S['BackupDestinationUpdate']

const base = '/backups/destinations'

export const backupDestinationsApi = {
  list: () => api<S['BackupDestinationList']>(base),
  create: (body: S['BackupDestinationCreate']) => api<BackupDestination>(base, { body }),
  update: (id: number, body: BackupDestinationInput) => api<BackupDestination>(`${base}/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => api<void>(`${base}/${id}`, { method: 'DELETE' }),
  test: (id: number) => api<S['BackupDestinationTest']>(`${base}/${id}/test`, { method: 'POST' }),
  hostKey: (body: { host: string; port: number }) => api<S['BackupHostKey']>(`${base}/host-key`, { body }),
  send: (backupId: number) => api<Backup>(`/backups/${backupId}/send`, { method: 'POST' }),
}
