<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '@/components/common/PageHeader.vue'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import EpgMappingTab from './EpgMappingTab.vue'
import EpgSourcesTab from './EpgSourcesTab.vue'

/** EPG: guide sources (XMLTV) and which channel each stream uses. Tab is kept in the URL. Lives in Settings (embedded: no page header). */
defineProps<{ embedded?: boolean }>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const tab = computed({
  get: () => (route.query.tab === 'mapping' ? 'mapping' : 'sources'),
  set: (v: string) => void router.replace({ query: { ...route.query, tab: v === 'sources' ? undefined : v } }),
})
</script>

<template>
  <PageHeader v-if="!embedded" :title="t('content.epg.title')" :description="t('content.epg.subtitle')" />
  <Tabs :model-value="tab" @update:model-value="(v) => (tab = String(v))">
    <TabsList class="mb-4 h-10">
      <TabsTrigger value="sources" class="px-3">{{ t('content.epg.sources') }}</TabsTrigger>
      <TabsTrigger value="mapping" class="px-3">{{ t('content.epg.mapping') }}</TabsTrigger>
    </TabsList>
  </Tabs>
  <EpgSourcesTab v-if="tab === 'sources'" />
  <EpgMappingTab v-else />
</template>
