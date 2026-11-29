<script setup lang="ts">
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import LoadingRegion from './LoadingRegion.vue'

/** Form cards like SettingsGroupForm: title, description, label + input pairs in two columns, save button. */
withDefaults(defineProps<{ sections?: number; fields?: number; footer?: boolean; bare?: boolean }>(), { sections: 1, fields: 6, footer: true })
</script>

<template>
  <LoadingRegion :bare="bare" class="flex flex-col gap-4">
    <Card v-for="s in sections" :key="s">
      <CardHeader>
        <Skeleton class="h-[22px] w-40" />
        <Skeleton class="h-5 w-72 max-w-full" />
      </CardHeader>
      <CardContent class="grid gap-5 sm:grid-cols-2">
        <div v-for="f in fields" :key="f" class="flex flex-col gap-1.5">
          <Skeleton class="h-5 w-28" />
          <Skeleton class="h-11 w-full rounded-lg md:h-9" />
        </div>
      </CardContent>
      <CardFooter v-if="footer" class="mt-1 justify-end"><Skeleton class="h-10 w-full rounded-lg sm:h-8 sm:w-32" /></CardFooter>
    </Card>
  </LoadingRegion>
</template>
