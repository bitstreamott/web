<script setup lang="ts">
import { Lock } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import { modulesApi } from '@/api/modules'
import QueryError from '@/components/common/QueryError.vue'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'

/** Safe mode: stops every plugin at once. */
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const qc = useQueryClient()

const cfg = useQuery({ queryKey: ['modules', 'config'], queryFn: modulesApi.config, meta: { silent: true } })
const set = useMutation({
  mutationFn: (on: boolean) => modulesApi.setConfig({ safe_mode: on }),
  meta: { silent: true },
  onSuccess: (c) => {
    qc.setQueryData(['modules', 'config'], c)
    toast.success(t('modules.toast.configSaved'))
    emit('changed')
  },
  onError: (e) => toast.error(errorMessage(e)),
})
</script>

<template>
  <Card>
    <CardContent>
      <QueryError v-if="cfg.error.value" compact :error="cfg.error.value" @retry="cfg.refetch()" />
      <Skeleton v-else-if="!cfg.data.value" class="h-12" />
      <div v-else class="flex items-start justify-between gap-4 text-sm">
        <div>
          <p class="font-medium">{{ t('modules.system.safe') }}</p>
          <p class="text-muted-foreground">{{ t('modules.system.safeHint') }}</p>
          <p v-if="cfg.data.value.safe_mode_env" class="mt-1 flex items-center gap-1.5 font-medium">
            <Lock class="size-3.5" aria-hidden="true" /> {{ t('modules.system.safeEnv') }}
          </p>
        </div>
        <Switch
          :model-value="cfg.data.value.safe_mode || cfg.data.value.safe_mode_env"
          :disabled="cfg.data.value.safe_mode_env || set.isPending.value"
          :aria-label="t('modules.system.safe')"
          @update:model-value="set.mutate($event)"
        />
      </div>
    </CardContent>
  </Card>
</template>
