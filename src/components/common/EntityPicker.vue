<script setup lang="ts">
import { Check, ChevronsUpDown, LoaderCircle, Plus } from '@lucide/vue'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxTrigger,
  ComboboxViewport,
} from 'reka-ui'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { errorMessage } from '@/api/errors'
import ResponsiveDialog from '@/components/common/ResponsiveDialog.vue'
import SkeletonList from '@/components/common/skeletons/SkeletonList.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuthStore } from '@/stores/auth'

export interface PickerOption {
  value: string
  label: string
}
/** Lets the person add a missing item without leaving the form. */
export interface PickerCreate {
  /** Scope needed to create. The option is hidden without it. */
  permission: string
  /** Dialog title and the option text when nothing is typed, like "New category". */
  title: string
  /** Creates the item (and refreshes its lists). Returns the new option, which gets selected. */
  run: (name: string) => Promise<PickerOption>
}

/**
 * Searchable picker over a list the page already has, with an optional "Create" entry.
 * Extra fields for the create dialog go in the `create-fields` slot.
 */
const props = defineProps<{
  options: PickerOption[]
  create?: PickerCreate
  id?: string
  ariaLabel?: string
  describedBy?: string
  invalid?: boolean
  placeholder?: string
  loading?: boolean
}>()
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const auth = useAuthStore()
const CREATE = '__create'

const root = ref<{ highlightFirstItem?: () => void }>()
const term = ref('')
const open = ref(false)
// The input shows the current label when closed. Only filter on what the person typed since opening.
const typed = ref(false)
watch(open, (o) => o && (typed.value = false))
const query = computed(() => (typed.value ? term.value.trim() : ''))
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const matches = computed(() => {
  const q = fold(query.value)
  return q ? props.options.filter((o) => fold(o.label).includes(q)) : props.options
})
const canCreate = computed(() => Boolean(props.create && auth.can(props.create.permission)))
const showCreate = computed(() => canCreate.value && !props.options.some((o) => fold(o.label) === fold(query.value) && query.value))
// Keep the top row highlighted while typing, so Enter creates when nothing matches.
watch(query, () => void nextTick(() => root.value?.highlightFirstItem?.()))

const known = ref(new Map<string, string>())
const display = (v: unknown) => (v == null || v === '' ? '' : (props.options.find((o) => o.value === v)?.label ?? known.value.get(v as string) ?? ''))

// Create dialog
const dialog = ref(false)
const name = ref('')
const error = ref('')
const busy = ref(false)
const formId = useId()

function select(v: unknown) {
  if (v === CREATE) {
    name.value = query.value
    error.value = ''
    dialog.value = true
    return
  }
  model.value = (v as string | null) ?? ''
}

async function submit() {
  if (!props.create || !name.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const o = await props.create.run(name.value.trim())
    known.value.set(o.value, o.label)
    model.value = o.value
    dialog.value = false
    toast.success(t('picker.created', { name: o.label }))
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ComboboxRoot
    ref="root"
    v-model:open="open"
    :model-value="model"
    ignore-filter
    open-on-click
    reset-search-term-on-blur
    class="relative"
    @update:model-value="select"
  >
    <ComboboxAnchor
      :class="[
        'flex h-11 w-full items-center rounded-lg border border-input bg-card pr-1 text-base focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30',
        invalid && 'border-destructive ring-destructive/20',
      ]"
    >
      <ComboboxInput
        :id="id"
        v-model="term"
        :display-value="display"
        :placeholder="placeholder ?? t('picker.search')"
        :aria-label="ariaLabel"
        :aria-describedby="describedBy"
        :aria-invalid="invalid || undefined"
        class="h-full min-w-0 flex-1 bg-transparent px-3 outline-none placeholder:text-muted-foreground"
        @input="typed = true"
      />
      <ComboboxTrigger class="grid size-8 place-items-center text-muted-foreground" :aria-label="t('picker.open')">
        <ChevronsUpDown class="size-4" />
      </ComboboxTrigger>
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        position="popper"
        :side-offset="4"
        class="z-50 max-h-72 w-(--reka-combobox-trigger-width) min-w-56 overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
      >
        <ComboboxViewport class="max-h-72 overflow-y-auto p-1">
          <SkeletonList v-if="loading && !options.length" dense :rows="5" />
          <p v-else-if="!matches.length && !showCreate" class="px-2 py-4 text-center text-sm text-muted-foreground">
            {{ t('picker.empty') }}
          </p>
          <ComboboxItem
            v-for="o in matches"
            :key="o.value"
            :value="o.value"
            class="relative flex cursor-default items-center rounded-md py-1.5 pr-8 pl-2 text-sm outline-none select-none data-highlighted:bg-muted"
          >
            <span class="truncate">{{ o.label }}</span>
            <ComboboxItemIndicator class="absolute right-2"><Check class="size-4" /></ComboboxItemIndicator>
          </ComboboxItem>
          <ComboboxItem
            v-if="showCreate && create"
            :value="CREATE"
            class="flex cursor-default items-center gap-2 rounded-md border-t py-1.5 pl-2 text-sm font-medium text-primary outline-none select-none first:border-t-0 data-highlighted:bg-muted"
          >
            <Plus class="size-4 shrink-0" aria-hidden="true" />
            <span class="truncate">{{ query ? t('picker.create', { name: query }) : create.title }}</span>
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>

  <ResponsiveDialog v-if="create" v-model:open="dialog" :title="create.title">
    <form :id="formId" class="flex flex-col gap-4 pb-1" @submit.prevent="submit">
      <div class="flex flex-col gap-1.5">
        <label :for="`${formId}-name`" class="text-sm font-medium">{{ t('picker.name') }}</label>
        <Input :id="`${formId}-name`" v-model="name" class="h-11 md:h-9" maxlength="128" autocomplete="off" required />
      </div>
      <slot name="create-fields" />
      <p v-if="error" class="text-[13px] font-medium text-destructive" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <Button variant="outline" size="lg" @click="dialog = false">{{ t('common.cancel') }}</Button>
      <Button type="submit" size="lg" :form="formId" :disabled="busy || !name.trim()">
        <LoaderCircle v-if="busy" class="animate-spin" /> {{ busy ? t('picker.creating') : t('picker.save') }}
      </Button>
    </template>
  </ResponsiveDialog>
</template>
