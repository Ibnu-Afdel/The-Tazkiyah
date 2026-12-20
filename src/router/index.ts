import { createRouter, createWebHistory } from 'vue-router'
import { useSessionStore } from '@/stores/session'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'today',
      component: () => import('@/views/TodayView.vue'),
    },
    {
      path: '/welcome',
      name: 'welcome',
      component: () => import('@/views/WelcomeView.vue'),
      meta: { hideTabs: true, public: true },
    },
    {
      path: '/auth/done',
      name: 'auth-done',
      component: () => import('@/views/AuthDoneView.vue'),
      meta: { hideTabs: true, public: true },
    },
    {
      path: '/learn',
      name: 'learn',
      component: () => import('@/views/LearnView.vue'),
    },
    {
      path: '/learn/lesson/:id',
      name: 'lesson',
      component: () => import('@/views/LessonPlayerView.vue'),
      meta: { hideTabs: true },
    },
    {
      path: '/learn/review',
      name: 'quick-review',
      component: () => import('@/views/QuickReviewView.vue'),
      meta: { hideTabs: true },
    },
    {
      path: '/learn/chapter/:id/review',
      name: 'chapter-review',
      component: () => import('@/views/ChapterReviewView.vue'),
      meta: { hideTabs: true },
    },
    {
      path: '/quran',
      name: 'quran',
      component: () => import('@/views/QuranView.vue'),
    },
    {
      path: '/quran/:surah',
      name: 'surah',
      component: () => import('@/views/QuranReaderView.vue'),
      meta: { subScreen: true, titleKey: 'quran.title' },
    },
    {
      path: '/recite',
      name: 'recite',
      component: () => import('@/views/ReciteView.vue'),
      meta: { subScreen: true, titleKey: 'recite.title' },
    },
    {
      path: '/qibla',
      name: 'qibla',
      component: () => import('@/views/QiblaView.vue'),
      meta: { subScreen: true, titleKey: 'qibla.title' },
    },
    {
      path: '/journey',
      name: 'journey',
      component: () => import('@/views/JourneyView.vue'),
      meta: { subScreen: true, titleKey: 'journey.label' },
    },
    {
      path: '/together',
      name: 'together',
      component: () => import('@/views/TogetherView.vue'),
    },
    {
      path: '/iftar/host',
      name: 'iftar-host',
      component: () => import('@/views/IftarHostView.vue'),
      meta: { hideTabs: true, subScreen: true, titleKey: 'iftar.hostTitle' },
    },
    {
      path: '/iftar/:id',
      name: 'iftar-detail',
      component: () => import('@/views/IftarDetailView.vue'),
      meta: { subScreen: true, titleKey: 'iftar.title' },
    },
    {
      path: '/join/:code',
      name: 'circle-join',
      component: () => import('@/views/CircleJoinView.vue'),
      meta: { subScreen: true, titleKey: 'together.title' },
    },
    {
      path: '/me',
      name: 'me',
      component: () => import('@/views/MeView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
      meta: { hideTabs: true, subScreen: true, titleKey: 'settings.title' },
    },
    {
      path: '/lab/tilawa',
      name: 'tilawa-lab',
      component: () => import('@/views/TilawaLabView.vue'),
      meta: { hideTabs: true, subScreen: true, titleKey: 'tilawaLab.title' },
    },
    {
      path: '/ramadan',
      name: 'ramadan',
      component: () => import('@/views/RamadanView.vue'),
      meta: { subScreen: true, titleKey: 'ramadan.title' },
    },
  ],
})

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (!session.ready) {
    await session.initSession()
  }

  const isPublic = to.meta.public === true
  if (!session.isAuthenticated && !isPublic) {
    return {
      name: 'welcome',
      query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined,
    }
  }

  if (session.isAuthenticated && !session.isOnboarded && to.name !== 'welcome') {
    return {
      name: 'welcome',
      query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined,
    }
  }

  if (session.isAuthenticated && session.isOnboarded && to.name === 'welcome') {
    const redirect = typeof to.query.redirect === 'string' ? to.query.redirect : '/'
    return redirect.startsWith('/') ? redirect : '/'
  }

  return true
})

export default router
