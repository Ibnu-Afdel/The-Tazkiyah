// Plays a list of ayah recordings one after another, warming the next one while
// the current plays. Used by Recite cards.
export interface AyahQueueEvents {
  /** The recording at `index` started. */
  ayah(index: number): void
  ended(): void
  error(): void
  buffering(waiting: boolean): void
}

export interface AyahQueue {
  play(urls: readonly string[]): void
  stop(): void
}

export function createAyahQueue(on: AyahQueueEvents): AyahQueue {
  const audio = new Audio()
  audio.preload = 'auto'
  let queue: readonly string[] = []
  let index = 0
  let warm: HTMLAudioElement | null = null

  function start(i: number): void {
    index = i
    const url = queue[i]
    if (!url) {
      on.ended()
      return
    }
    audio.src = url
    on.ayah(i)
    audio.play().catch(() => on.error())
    const next = queue[i + 1]
    if (next) {
      warm = new Audio()
      warm.preload = 'auto'
      warm.src = next
    }
  }

  audio.addEventListener('ended', () => start(index + 1))
  audio.addEventListener('error', () => {
    if (queue.length > 0) on.error()
  })
  audio.addEventListener('waiting', () => on.buffering(true))
  audio.addEventListener('playing', () => on.buffering(false))

  return {
    play(urls) {
      queue = urls
      start(0)
    },
    stop() {
      queue = []
      warm = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    },
  }
}
