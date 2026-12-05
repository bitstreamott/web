<script setup lang="ts">
import { Languages, Moon, Sun } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toggleTheme, useTheme } from '@/composables/useTheme'
import { LOCALES, setLocale, type Locale } from '@/i18n'

/** Language and theme buttons for the top bar (desktop). On phones they live in the user menu. */
const { t, locale } = useI18n()
const mode = useTheme()
const flipTheme = () => toggleTheme(mode)
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" size="icon" class="size-10 rounded-full border bg-card" :aria-label="t('shell.language')">
        <Languages />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-52">
      <DropdownMenuLabel>{{ t('shell.language') }}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup :model-value="locale" @update:model-value="(v) => setLocale(v as Locale)">
        <DropdownMenuRadioItem v-for="l in LOCALES" :key="l.code" :value="l.code" :lang="l.code">{{ l.label }}</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>

  <!-- One click flips light and dark. -->
  <Button variant="ghost" size="icon" class="size-10 rounded-full border bg-card" :aria-label="t('shell.theme')" @click="flipTheme()">
    <Sun class="dark:hidden" /><Moon class="hidden dark:block" />
  </Button>
</template>
