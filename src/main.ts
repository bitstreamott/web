import { VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { queryClient } from '@/api/query'
import { loadRuntimeConfig } from '@/config/runtime'
import { i18n } from '@/i18n'
import { router } from '@/router'
import App from './App.vue'
import './style.css'

// config.json first: the router's first navigation already calls the API.
void loadRuntimeConfig().then(() => {
  const app = createApp(App).use(createPinia()).use(i18n).use(router).use(VueQueryPlugin, { queryClient })
  // Mount once the first navigation (setup check, session refresh, page chunk) is done.
  // Until then index.html shows a static shell skeleton, so there is never a blank frame.
  void router.isReady().finally(() => app.mount('#app'))
})
