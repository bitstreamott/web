<script setup lang="ts">
import { defineAsyncComponent, h } from 'vue'
import PageSkeleton from '@/components/common/skeletons/PageSkeleton.vue'
import { useAuthStore } from '@/stores/auth'

// Separate chunks: resellers never download the admin charts and map.
// The page shape shows at once while a chunk loads (delay 0), never a blank frame.
const AdminDashboard = defineAsyncComponent({
  loader: () => import('./AdminDashboard.vue'),
  loadingComponent: { render: () => h(PageSkeleton, { variant: 'dashboard' }) },
  delay: 0,
})
const ResellerHome = defineAsyncComponent({
  loader: () => import('./ResellerHome.vue'),
  loadingComponent: { render: () => h(PageSkeleton, { variant: 'table' }) },
  delay: 0,
})
const auth = useAuthStore()
</script>

<template>
  <ResellerHome v-if="auth.role === 'reseller'" />
  <AdminDashboard v-else />
</template>
