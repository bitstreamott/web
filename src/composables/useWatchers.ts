import { ref } from 'vue'

/** created channels play as live; a series opens the viewers of all its episodes; a line opens its own connections. */
export type WatchTarget = { kind: 'live' | 'radio' | 'movie' | 'episode' | 'series' | 'line'; id: number; name: string }

/** One dialog for the whole app, rendered by <WatchersDialog /> in the layout. */
export const watchTarget = ref<WatchTarget | null>(null)

export const showWatchers = (t: WatchTarget) => (watchTarget.value = t)
