import type { Component } from 'vue'

export interface Column {
  /** Field name on the row and the sort key sent to the API. */
  key: string
  label: string
  /** Shown in the header instead of the label, which stays as its name and tooltip. */
  icon?: Component
  sortable?: boolean
  align?: 'left' | 'right'
  /** Extra classes for th and td (widths, sticky first column). */
  class?: string
  /** Column chooser: false keeps it always visible. */
  hideable?: boolean
  defaultHidden?: boolean
  /**
   * Phone card layout: 'title' is the bold first line, 'badge' sits top right,
   * 'meta' becomes a label/value row, false hides it on phones.
   */
  mobile?: 'title' | 'badge' | 'meta' | false
  /** Desktop: render after the row actions, at the end of the row (actions then stop being pinned). */
  afterActions?: boolean
  /** Computed cell text when the row has no such field (module columns). */
  value?: (row: Record<string, unknown>) => unknown
}

/** "-name" means descending. Empty string means the server default. */
export type SortValue = string

export function nextSort(current: SortValue, key: string): SortValue {
  if (current === key) return `-${key}`
  if (current === `-${key}`) return ''
  return key
}

export function sortDirection(current: SortValue, key: string): 'ascending' | 'descending' | 'none' {
  if (current === key) return 'ascending'
  if (current === `-${key}`) return 'descending'
  return 'none'
}
