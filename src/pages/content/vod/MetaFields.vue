<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import FormInput from '@/components/form/FormInput.vue'
import FormTextarea from '@/components/form/FormTextarea.vue'

/** Details shared by movies and series. Fields bind to the parent form. */
const { t } = useI18n()
</script>

<template>
  <FormInput name="original_name" :label="t('content.vod.originalName')" />
  <FormTextarea name="plot" :label="t('content.vod.plot')" :rows="4" />
  <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
    <FormInput name="genre" :label="t('content.vod.genre')" />
    <FormInput name="director" :label="t('content.vod.director')" />
    <div class="sm:col-span-2"><FormInput name="cast" :label="t('content.vod.cast')" :description="t('content.vod.castHint')" /></div>
    <FormInput name="release_date" type="date" :label="t('content.vod.releaseDate')" />
    <FormInput name="rating" :label="t('content.vod.rating')" :description="t('content.vod.ratingHint')" inputmode="decimal" />
    <FormInput name="tmdb_id" :label="t('content.vod.tmdb')" inputmode="numeric" />
    <FormInput name="youtube_trailer" :label="t('content.vod.trailer')" :description="t('content.vod.trailerHint')" plain />
  </div>
  <FormTextarea name="backdrop_urls" :label="t('content.vod.backdrops')" :description="t('content.vod.backdropsHint')" :rows="2" />
</template>
