import './assets/main.css'

import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { i18n } from '@/i18n'
import { setUnauthorizedHandler } from '@/lib/api'
import { useSessionStore } from '@/stores/session'
import App from './App.vue'
import router from './router'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(i18n)
app.use(router)

setUnauthorizedHandler(() => {
  const session = useSessionStore(pinia)
  session.clearLocalSession()
  const current = router.currentRoute.value
  if (current.name !== 'welcome') {
    void router.replace({
      name: 'welcome',
      query: current.fullPath !== '/' ? { redirect: current.fullPath } : undefined,
    })
  }
})

app.mount('#app')
