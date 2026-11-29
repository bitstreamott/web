<script setup lang="ts">
import { CircleUser, Compass, Languages, LogOut, Moon, Sparkles, Sun } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toggleTheme, useTheme } from '@/composables/useTheme'
import { startTour } from '@/composables/useTour'
import { LOCALES, setLocale, type Locale } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const { t, locale } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const mode = useTheme()
const flipTheme = () => toggleTheme(mode)
const initials = computed(() => (auth.user?.username ?? '?').slice(0, 2).toUpperCase())
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" class="h-9 gap-2 rounded-full pr-1 pl-1 md:rounded-lg md:pr-2" data-tour="user-menu" :aria-label="t('shell.userMenu')">
        <Avatar class="size-7">
          <AvatarFallback class="bg-primary text-[11px] font-semibold text-primary-foreground">{{ initials }}</AvatarFallback>
        </Avatar>
        <span class="hidden max-w-28 truncate text-sm font-medium lg:inline">{{ auth.user?.username }}</span>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-60">
      <DropdownMenuLabel class="font-normal">
        <div class="text-sm font-medium text-foreground">{{ auth.user?.username }}</div>
        <div class="text-xs text-muted-foreground">{{ auth.role ? t(`roles.${auth.role}`) : '' }}</div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="router.push(auth.role === 'reseller' ? '/account' : '/settings')">
        <CircleUser /> {{ t('shell.myAccount') }}
      </DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><Languages /> {{ t('shell.language') }}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup :model-value="locale" @update:model-value="(v) => setLocale(v as Locale)">
            <DropdownMenuRadioItem v-for="l in LOCALES" :key="l.code" :value="l.code" :lang="l.code">{{ l.label }}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem @select.prevent="flipTheme()"><Sun class="dark:hidden" /><Moon class="hidden dark:block" /> {{ t('shell.theme') }}</DropdownMenuItem>
      <DropdownMenuItem @select="startTour()"><Compass /> {{ t('tour.restart') }}</DropdownMenuItem>
      <DropdownMenuItem @select="router.push('/welcome')"><Sparkles /> {{ t('welcome.menu') }}</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="auth.logout()"><LogOut /> {{ t('auth.signOut') }}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
