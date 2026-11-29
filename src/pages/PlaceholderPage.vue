<script setup lang="ts">
import { Hammer } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { navLabelKey } from '@/config/navigation'
import { useAuthStore } from '@/stores/auth'

/** Shown for every menu item that does not have a page yet. */
const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const title = computed(() => (route.meta.nav ? t(navLabelKey(route.meta.nav, auth.role)) : ''))
</script>

<template>
  <PageHeader :title="title" />
  <EmptyState :icon="Hammer" :title="t('placeholder.title')" :description="t('placeholder.body')" />
</template>
