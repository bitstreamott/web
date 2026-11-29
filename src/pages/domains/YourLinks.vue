<script setup lang="ts">
import { Link } from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { domainsApi } from '@/api/domains'
import CopyField from '@/components/common/CopyField.vue'
import QueryError from '@/components/common/QueryError.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { DOCS_URL } from '@/config/docs'

/** "Your links": every address of this install, in the setup wizard's last step and in Settings > Domains. */
const { t } = useI18n()
const links = useQuery({ queryKey: ['domain-links'], queryFn: domainsApi.links, meta: { silent: true } })
const rows = computed(() => {
  const out = (links.data.value ?? []).map((l) => ({
    key: `${l.key}-${l.node_id ?? ''}-${l.url}`,
    label: l.key === 'node' ? t('domainsPlan.links.node', { name: l.name ?? '' }) : t(`domainsPlan.links.${l.key}`),
    url: l.url,
  }))
  if (DOCS_URL) out.push({ key: 'docs', label: t('domainsPlan.links.docs'), url: DOCS_URL })
  return out
})
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><Link class="size-4 text-muted-foreground" aria-hidden="true" /> {{ t('domainsPlan.links.title') }}</CardTitle>
      <CardDescription>{{ t('domainsPlan.links.subtitle') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-3">
      <QueryError v-if="links.error.value" compact :error="links.error.value" @retry="links.refetch()" />
      <template v-else-if="links.isPending.value">
        <Skeleton v-for="i in 4" :key="i" class="h-9 w-full" />
      </template>
      <template v-else>
        <CopyField v-for="r in rows" :key="r.key" :label="r.label" :value="r.url" mono />
      </template>
    </CardContent>
  </Card>
</template>
