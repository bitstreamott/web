import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { backupDestinationsApi } from '@/api/backupDestinations'

export function useDestinations() {
  const key = ['ops', 'backup-destinations']
  const q = useQuery({ queryKey: key, queryFn: backupDestinationsApi.list, meta: { silent: true } })
  return { q, key, list: computed(() => q.data.value?.data ?? []), limit: computed(() => q.data.value?.limit ?? 3) }
}
