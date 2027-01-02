<script setup lang="ts">
import {
  BadgeCheck,
  Bot,
  CircleUser,
  Globe,
  ChevronRight,
  Clapperboard,
  KeyRound,
  LockKeyhole,
  MonitorSmartphone,
  Palette,
  ScrollText,
  Settings2,
  Shield,
  SquarePlay,
  Power,
  TvMinimal,
  Zap,
  CalendarRange,
} from '@lucide/vue'
import { useQuery } from '@tanstack/vue-query'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { domainsApi } from '@/api/domains'
import { settingsApi } from '@/api/ops'
import PageHeader from '@/components/common/PageHeader.vue'
import QueryError from '@/components/common/QueryError.vue'
import SectionNav from '@/components/common/SectionNav.vue'
import { LOCALES } from '@/i18n'
import AiSection from './AiSection.vue'
import BrandingSection from './BrandingSection.vue'
import TmdbSection from './TmdbSection.vue'
import YouTubeSection from './YouTubeSection.vue'
import EpgPage from '@/pages/content/epg/EpgPage.vue'
import ApiKeysSection from './ApiKeysSection.vue'
import AuditSection from './AuditSection.vue'
import CacheSection from './CacheSection.vue'
import HostControlPage from '@/pages/nodes/HostControlPage.vue'
import CertificatesCard from './CertificatesCard.vue'
import CloudflareCard from './CloudflareCard.vue'
import ExtraPanelDomains from '@/pages/domains/ExtraPanelDomains.vue'
import DomainsPlanCard from '@/pages/domains/DomainsPlanCard.vue'
import AddressesCard from '@/pages/domains/AddressesCard.vue'
import GeoipSection from './GeoipSection.vue'
import LicenseSection from './LicenseSection.vue'
import NoticesSection from './NoticesSection.vue'
import SettingsGroupForm, { type SettingsField } from './SettingsGroupForm.vue'
import SkeletonForm from '@/components/common/skeletons/SkeletonForm.vue'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const SECTIONS: { id: string; icon: Component }[] = [
  { id: 'general', icon: Settings2 },
  { id: 'branding', icon: Palette },
  { id: 'streaming', icon: Clapperboard },
  { id: 'notices', icon: TvMinimal },
  { id: 'clientApi', icon: MonitorSmartphone },
  { id: 'security', icon: Shield },
  { id: 'geoip', icon: Globe },
  { id: 'ai', icon: Bot },
  { id: 'tmdb', icon: Clapperboard },
  { id: 'epg', icon: CalendarRange },
  { id: 'youtube', icon: SquarePlay },
  { id: 'domains', icon: LockKeyhole },
  { id: 'apiKeys', icon: KeyRound },
  { id: 'auditLog', icon: ScrollText },
  { id: 'cache', icon: Zap },
  { id: 'server', icon: Power },
  { id: 'license', icon: BadgeCheck },
  { id: 'account', icon: CircleUser },
]
// Nav items that open this page on their own section (see src/router/ops.ts).
const fromRoute: Record<string, string> = { epg: 'epg', domains: 'domains', ai: 'ai', tmdb: 'tmdb', cache: 'cache', hostControl: 'server', license: 'license', apiKeys: 'apiKeys', auditLog: 'auditLog' }

// Domains and HTTPS: one tab per subject, kept in the URL (?tab=). The names of the old tabs
// (plan, servers, links, extra) open the addresses.
const DOMAIN_TABS = ['addresses', 'cloudflare', 'certificates'] as const
const domainTab = computed({
  get: () => (DOMAIN_TABS as readonly string[]).includes(String(route.query.tab)) ? String(route.query.tab) : 'addresses',
  set: (tab: string) => void router.replace({ query: { ...route.query, tab } }),
})
const section = computed({
  get: () => {
    const q = route.query.section
    if (typeof q === 'string' && SECTIONS.some((s) => s.id === q)) return q
    return fromRoute[String(route.name)] ?? 'general'
  },
  // Lists keep their filters in the query string, so a new section starts clean.
  set: (id: string) => void router.replace({ query: { section: id } }),
})

const plan = useQuery({ queryKey: ['domains'], queryFn: domainsApi.get, enabled: computed(() => section.value === 'domains'), meta: { silent: true } })
// Rare setups keep their screens, only where they are used (or asked for by link).
const fullPlan = computed(() => plan.data.value?.plan.panel_hosting === 'external' || Boolean(plan.data.value?.plan.reseller_panel))
const extraHosts = computed(() => route.query.tab === 'extra' || Boolean(plan.data.value?.plan.extra_hosts?.length))

const settings = useQuery({
  queryKey: ['settings'],
  queryFn: settingsApi.all,
  enabled: computed(() => ['general', 'streaming', 'clientApi', 'security'].includes(section.value)),
  meta: { silent: true },
})

const opt = (group: string, key: string, values: string[], withHint = false) =>
  values.map((v) => ({
    value: v,
    label: t(`ops.settings.o.${group}.${key}.${v}`),
    hint: withHint ? t(`ops.settings.o.${group}.${key}.${v}Hint`) : undefined,
  }))

// Every IANA zone the browser knows, plus UTC (some browsers leave it out).
const TIMEZONES = ['UTC', ...Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')].map((z) => ({ value: z, label: z.replaceAll('_', ' ') }))
const general = computed<SettingsField[]>(() => [
  { key: 'server_name', kind: 'text' },
  { key: 'timezone', kind: 'select', options: TIMEZONES },
  { key: 'panel_url', kind: 'text', plain: true, inputmode: 'url' },
  { key: 'client_url', kind: 'text', plain: true, inputmode: 'url' },
  { key: 'default_locale', kind: 'select', options: LOCALES.map((l) => ({ value: l.code, label: l.label })) },
  { key: 'message_of_day', kind: 'textarea' },
  { key: 'maintenance_mode', kind: 'switch' },
  { key: 'maintenance_message', kind: 'textarea' },
  { key: 'share_template', kind: 'textarea' },
  { key: 'phone_country_code', kind: 'text', plain: true, inputmode: 'numeric' },
  { key: 'cache_images', kind: 'switch' },
])
const streaming = computed<SettingsField[]>(() => [
  { key: 'default_mode', kind: 'select', options: opt('streaming', 'default_mode', ['ffmpeg', 'llod_ffmpeg', 'llod', 'direct'], true) },
  { key: 'default_user_agent', kind: 'text', plain: true },
  { key: 'default_headers', kind: 'textarea' },
  { key: 'default_on_demand', kind: 'switch' },
  { key: 'default_idle_timeout_s', kind: 'number' },
  { key: 'source_failover_seconds', kind: 'number' },
  { key: 'primary_return_healthy_seconds', kind: 'number' },
  { key: 'warm_backup_delay_seconds', kind: 'number' },
  { key: 'warm_backup_min_pause_ms', kind: 'number' },
  { key: 'scheduled_restarts_at_once', kind: 'number' },
  { key: 'ts_buffer_seconds', kind: 'number' },
  { key: 'client_prebuffer_seconds', kind: 'number' },
  { key: 'restreamer_prebuffer_seconds', kind: 'number' },
  { key: 'on_demand_start_wait_seconds', kind: 'number' },
  { key: 'slow_client_queue_mb', kind: 'number' },
  { key: 'slow_client_stall_seconds', kind: 'number' },
  { key: 'default_probe_size', kind: 'number' },
  { key: 'default_analyze_duration_ms', kind: 'number' },
  { key: 'hls_segment_seconds', kind: 'number' },
  { key: 'hls_window_segments', kind: 'number' },
  { key: 'max_stream_buffer_mb', kind: 'number' },
  { key: 'max_concurrent_starts_per_node', kind: 'number' },
  { key: 'vod_speed_limit', kind: 'switch' },
  { key: 'vod_max_mbps', kind: 'number' },
  { key: 'vod_burst_mb', kind: 'number' },
  { key: 'restreamer_bypass_proxy', kind: 'switch' },
  { key: 'keepalive', kind: 'switch' },
  { key: 'auto_hls', kind: 'switch' },
])
const clientApi = computed<SettingsField[]>(() => [
  { key: 'ip_check', kind: 'select', options: opt('client_api', 'ip_check', ['prefix', 'exact', 'off']) },
  { key: 'ip_check_vod', kind: 'select', options: opt('client_api', 'ip_check_vod', ['off', 'prefix', 'exact']) },
  { key: 'max_failed_logins_per_ip', kind: 'number' },
  { key: 'allow_ts', kind: 'switch' },
  { key: 'allow_hls', kind: 'switch' },
  { key: 'playlist_enabled', kind: 'switch' },
  { key: 'legacy_urls', kind: 'switch' },
  { key: 'vod_sort_newest', kind: 'switch' },
  { key: 'expired_video_url', kind: 'text', plain: true, inputmode: 'url' },
  { key: 'trusted_proxies', kind: 'lines', cidr: true },
])
const security = computed<SettingsField[]>(() => [
  { key: 'panel_allowed_ips', kind: 'lines', cidr: true },
  { key: 'panel_domain_only', kind: 'switch' },
  { key: 'login_max_attempts', kind: 'number' },
  { key: 'login_lockout_minutes', kind: 'number' },
  { key: 'login_attempts_retention_days', kind: 'number' },
  { key: 'session_days', kind: 'number' },
  { key: 'require_2fa_admins', kind: 'switch' },
  { key: 'auto_block_bruteforce', kind: 'switch' },
])

const forms = computed(() => {
  const s = settings.data.value
  if (!s) return []
  const map = {
    general: [{ group: 'general' as const, fields: general.value, values: s.general }],
    streaming: [{ group: 'streaming' as const, fields: streaming.value, values: s.streaming }],
    clientApi: [{ group: 'client_api' as const, fields: clientApi.value, values: s.client_api }],
    security: [{ group: 'security' as const, fields: security.value, values: s.security }],
  } as const
  return map[section.value as keyof typeof map] ?? []
})
const isGroup = computed(() => ['general', 'streaming', 'clientApi', 'security'].includes(section.value))
</script>

<template>
  <PageHeader pinned :title="t('ops.settings.title')" :description="t('ops.settings.subtitle')" />

  <div class="grid grid-cols-1 gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
    <SectionNav
      :label="t('ops.settings.sectionsLabel')"
      :active="section"
      :items="SECTIONS.map((s) => ({ ...s, label: t(`ops.settings.sections.${s.id}`) }))"
      @select="(id) => (section = id)"
    />

    <section :aria-label="t(`ops.settings.sections.${section}`)" class="flex min-w-0 flex-col gap-4">
      <template v-if="isGroup">
        <QueryError v-if="settings.error.value" :error="settings.error.value" @retry="settings.refetch()" />
        <SkeletonForm v-else-if="!settings.data.value" :fields="6" />
        <SettingsGroupForm
          v-for="f in forms"
          v-else
          :key="f.group"
          :group="f.group"
          :fields="f.fields"
          :values="f.values"
          :title="t(`ops.settings.sections.${section}`)"
          :description="t(`ops.settings.about.${section}`)"
        />
      </template>
      <BrandingSection v-else-if="section === 'branding'" />
      <NoticesSection v-else-if="section === 'notices'" />
      <AiSection v-else-if="section === 'ai'" />
      <TmdbSection v-else-if="section === 'tmdb'" />
      <EpgPage v-else-if="section === 'epg'" embedded />
      <YouTubeSection v-else-if="section === 'youtube'" />
      <GeoipSection v-else-if="section === 'geoip'" />
      <template v-else-if="section === 'domains'">
        <Tabs :model-value="domainTab" @update:model-value="(v) => (domainTab = String(v))">
          <TabsList class="h-10">
            <TabsTrigger v-for="k in DOMAIN_TABS" :key="k" :value="k" class="px-3">{{ t(`ops.settings.domainTabs.${k}`) }}</TabsTrigger>
          </TabsList>
        </Tabs>
        <template v-if="domainTab === 'addresses'">
          <AddressesCard @go="(tab) => (domainTab = tab)" />
          <DomainsPlanCard v-if="fullPlan" />
          <ExtraPanelDomains v-if="extraHosts" />
        </template>
        <CloudflareCard v-else-if="domainTab === 'cloudflare'" />
        <CertificatesCard v-else />
      </template>
      <ApiKeysSection v-else-if="section === 'apiKeys'" />
      <AuditSection v-else-if="section === 'auditLog'" />
      <CacheSection v-else-if="section === 'cache'" />
      <HostControlPage v-else-if="section === 'server'" />
      <LicenseSection v-else-if="section === 'license'" />
      <RouterLink
        v-else-if="section === 'account'"
        to="/profile"
        class="group flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-primary/30 hover:bg-accent/25"
      >
        <span class="grid size-10 place-items-center rounded-full bg-accent text-accent-foreground"><CircleUser class="size-5" aria-hidden="true" /></span>
        <span class="min-w-0 flex-1">
          <span class="block font-medium">{{ t('ops.settings.accountCard.title') }}</span>
          <span class="block text-sm text-muted-foreground">{{ t('ops.settings.accountCard.body') }}</span>
        </span>
        <ChevronRight class="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </RouterLink>
    </section>
  </div>
</template>
