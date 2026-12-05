<script setup lang="ts">
// The owner's login background: their image, or the landscape art in the
// brand tone. Title and tagline sit on it when given (split layout).
import LandscapeArt from './LandscapeArt.vue'

defineProps<{ image?: string; title?: string; tagline?: string }>()
</script>

<template>
  <aside class="relative isolate overflow-hidden">
    <img v-if="image" :src="image" alt="" class="absolute inset-0 -z-10 size-full object-cover" />
    <LandscapeArt v-else class="absolute inset-0 -z-10" />
    <div v-if="title || tagline" class="hidden h-full flex-col justify-end p-6 md:flex lg:p-10">
      <div class="max-w-[640px] rounded-2xl bg-background/85 p-6 shadow-sm ring-1 ring-foreground/5 backdrop-blur-md lg:p-8 dark:bg-background/80">
        <p v-if="title" class="text-[clamp(1.75rem,3.2vw,2.75rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-foreground">
          {{ title }}
        </p>
        <p v-if="tagline" class="mt-4 max-w-[46ch] text-[15px] leading-relaxed whitespace-pre-line text-muted-foreground">{{ tagline }}</p>
      </div>
    </div>
  </aside>
</template>
