// The device's location and compass heading, for Nearby and the Qibla screen.
import { headingFromWebAlpha } from '@shared/qibla'

export interface GeoFix {
  lat: number
  lon: number
}

export type GeoResult = { ok: true; fix: GeoFix } | { ok: false; reason: 'denied' | 'unavailable' }

export function getLocation(): Promise<GeoResult> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve({ ok: false, reason: 'unavailable' })
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, fix: { lat: pos.coords.latitude, lon: pos.coords.longitude } }),
      (err) =>
        resolve({
          ok: false,
          reason: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable',
        }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  })
}

export interface CompassReading {
  /** Degrees clockwise from north. */
  heading: number
  /** Degrees from flat. */
  tilt: number
}

type OrientationPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

/** iOS Safari asks before sharing the compass, and only after a tap. */
export function compassNeedsPermission(): boolean {
  return (
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof (DeviceOrientationEvent as OrientationPermission).requestPermission === 'function'
  )
}

export async function requestCompassPermission(): Promise<boolean> {
  try {
    return (
      (await (DeviceOrientationEvent as OrientationPermission).requestPermission!()) === 'granted'
    )
  } catch {
    return false
  }
}

/**
 * Calls back with each compass reading. iOS gives webkitCompassHeading; Android Chrome gives an
 * absolute alpha on deviceorientationabsolute. Relative readings are ignored: they are not a compass.
 */
export function watchHeading(onReading: (reading: CompassReading) => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const handler = (e: Event): void => {
    const ev = e as DeviceOrientationEvent & { webkitCompassHeading?: number }
    const tilt = Math.max(Math.abs(ev.beta ?? 0), Math.abs(ev.gamma ?? 0))
    if (typeof ev.webkitCompassHeading === 'number') {
      onReading({ heading: ev.webkitCompassHeading, tilt })
    } else if (ev.absolute && ev.alpha !== null) {
      onReading({ heading: headingFromWebAlpha(ev.alpha), tilt })
    }
  }
  const eventName =
    'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation'
  window.addEventListener(eventName, handler)
  return () => window.removeEventListener(eventName, handler)
}
