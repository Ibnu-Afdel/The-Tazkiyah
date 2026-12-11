<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import IconBookBookmark from '~icons/ph/book-bookmark'
import IconBookBookmarkFill from '~icons/ph/book-bookmark-fill'
import IconBookOpen from '~icons/ph/book-open'
import IconBookOpenFill from '~icons/ph/book-open-fill'
import IconSun from '~icons/ph/sun'
import IconSunFill from '~icons/ph/sun-fill'
import IconUserCircle from '~icons/ph/user-circle'
import IconUserCircleFill from '~icons/ph/user-circle-fill'
import IconUsersThree from '~icons/ph/users-three'
import IconUsersThreeFill from '~icons/ph/users-three-fill'
import { useSessionStore } from '@/stores/session'

const { t } = useI18n()
const route = useRoute()
const session = useSessionStore()

const showIftarDot = computed(() => {
  const inRamadan = session.dates?.hijri.month === 9
  return inRamadan && session.unseenIftarUpdates > 0
})

const tabs = computed(() => [
  {
    key: 'today',
    to: '/',
    label: t('nav.today'),
    active: route.path === '/',
    icon: IconSun,
    activeIcon: IconSunFill,
    dot: false,
  },
  {
    key: 'learn',
    to: '/learn',
    label: t('nav.learn'),
    active: route.path.startsWith('/learn'),
    icon: IconBookOpen,
    activeIcon: IconBookOpenFill,
    dot: false,
  },
  {
    key: 'quran',
    to: '/quran',
    label: t('nav.quran'),
    active: route.path.startsWith('/quran'),
    icon: IconBookBookmark,
    activeIcon: IconBookBookmarkFill,
    dot: false,
  },
  {
    key: 'together',
    to: '/together',
    label: t('nav.together'),
    active: route.path.startsWith('/together') || route.path.startsWith('/iftar'),
    icon: IconUsersThree,
    activeIcon: IconUsersThreeFill,
    dot: showIftarDot.value,
  },
  {
    key: 'me',
    to: '/me',
    label: t('nav.me'),
    active: route.path.startsWith('/me') || route.path.startsWith('/settings'),
    icon: IconUserCircle,
    activeIcon: IconUserCircleFill,
    dot: false,
  },
])
</script>

<template>
  <nav
    :aria-label="t('app.name')"
    class="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--hairline)] bg-[var(--surface)]/95 pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-md"
  >
    <div class="mx-auto grid h-[56px] max-w-[560px] grid-cols-5">
      <RouterLink
        v-for="tab in tabs"
        :key="tab.key"
        :to="tab.to"
        class="press-row relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 text-[11px] font-semibold transition-colors"
        :class="
          tab.active ? 'text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
        "
      >
        <span class="relative inline-flex">
          <component :is="tab.active ? tab.activeIcon : tab.icon" class="h-6 w-6" />
          <span
            v-if="tab.dot"
            class="absolute -end-1 -top-0.5 h-2 w-2 rounded-full bg-[var(--flame)]"
          />
        </span>
        <span class="max-w-full truncate">{{ tab.label }}</span>
      </RouterLink>
    </div>
  </nav>
</template>
