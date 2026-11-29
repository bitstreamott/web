<script setup lang="ts">
/** One block of an editor page. The id is the anchor used by the section nav. */
defineProps<{ id: string; title: string; description?: string }>()
</script>

<template>
  <section :id="id" :aria-labelledby="`${id}-title`" class="scroll-mt-20 rounded-xl border bg-card p-4 sm:p-6">
    <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 :id="`${id}-title`" class="text-base font-semibold tracking-[-0.01em]">{{ title }}</h2>
        <p v-if="description" class="mt-1 max-w-prose text-sm text-muted-foreground">{{ description }}</p>
      </div>
      <slot name="actions" />
    </header>
    <div class="flex flex-col gap-5"><slot /></div>
  </section>
</template>
