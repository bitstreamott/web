<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/common/PageHeader.vue'
import AccountCard from './AccountCard.vue'
import PasswordCard from './PasswordCard.vue'
import SessionsCard from './SessionsCard.vue'
import TwoFactorCard from './TwoFactorCard.vue'
import WhatsAppCard from './WhatsAppCard.vue'

const { t } = useI18n()
</script>

<template>
  <PageHeader :title="t('ops.profile.title')" :description="t('ops.profile.subtitle')" />
  <div class="mx-auto flex max-w-[1280px] flex-col gap-4">
    <AccountCard />
    <WhatsAppCard />
    <div class="grid gap-4 lg:grid-cols-2">
      <PasswordCard />
      <TwoFactorCard />
    </div>
    <SessionsCard />
  </div>
</template>
