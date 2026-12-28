<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

/** One host name: [subdomain] . [domain of the list]. "Other" (or an empty list) types it freely. */
const props = defineProps<{
  id: string
  zones: string[]
  /** Subdomain suggested when a domain is picked: '' is the domain itself. */
  sub: string
  placeholder: string
  optional?: boolean
  invalid?: boolean
  describedby?: string
}>()
const host = defineModel<string>({ required: true })
const { t } = useI18n()

const OTHER = '*'
const typed = ref(false)
/** The domain of the list that holds the host (longest first), '' when empty, OTHER when none does. */
const zone = computed(() => {
  const h = host.value.toLowerCase()
  if (!h) return ''
  return [...props.zones].sort((a, b) => b.length - a.length).find((z) => h === z || h.endsWith(`.${z}`)) ?? OTHER
})
const listMode = computed(() => props.zones.length > 0 && !typed.value && zone.value !== OTHER)
const current = computed(() => (zone.value && zone.value !== OTHER ? host.value.slice(0, Math.max(0, host.value.length - zone.value.length - 1)) : ''))
const join = (s: string, z: string) => (s ? `${s}.${z}` : z)
function setSub(v: string) {
  if (zone.value && zone.value !== OTHER) host.value = join(v.trim().toLowerCase().replace(/^\.+|\.+$/g, ''), zone.value)
}
function setZone(z: string) {
  if (z === OTHER) typed.value = true
  else host.value = z ? join(zone.value ? current.value : props.sub, z) : ''
}
function useList() {
  typed.value = false
  if (zone.value === OTHER) host.value = ''
}
const input =
  'h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 font-mono text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:h-9 md:text-sm dark:bg-input/30'
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div v-if="listMode" class="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
      <input
        :id="id"
        :value="current"
        :disabled="!zone"
        :placeholder="props.sub || t('domainsPlan.pick.apex')"
        :aria-label="t('domainsPlan.pick.sub')"
        :aria-invalid="invalid"
        :aria-describedby="describedby"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        :class="[input, 'sm:w-40 disabled:opacity-50']"
        @input="setSub(($event.target as HTMLInputElement).value)"
      />
      <span class="font-mono text-muted-foreground" aria-hidden="true">.</span>
      <select :value="zone" :aria-label="t('domainsPlan.pick.domain')" :aria-describedby="describedby" :class="[input, 'flex-1 pr-2']" @change="setZone(($event.target as HTMLSelectElement).value)">
        <option value="" :disabled="!optional">{{ optional ? t('domainsPlan.pick.none') : t('domainsPlan.pick.choose') }}</option>
        <option v-for="z in zones" :key="z" :value="z">{{ z }}</option>
        <option :value="OTHER">{{ t('domainsPlan.pick.other') }}</option>
      </select>
    </div>
    <template v-else>
      <input
        :id="id"
        v-model.trim="host"
        :placeholder="placeholder"
        :aria-invalid="invalid"
        :aria-describedby="describedby"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        inputmode="url"
        :class="input"
      />
      <button v-if="zones.length" type="button" class="self-start text-[13px] text-primary underline-offset-4 hover:underline" @click="useList">
        {{ t('domainsPlan.pick.useList') }}
      </button>
    </template>
  </div>
</template>
