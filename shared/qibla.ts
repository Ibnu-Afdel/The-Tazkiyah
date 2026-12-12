// Compass math for the qibla screen (pure functions). The bearing itself is computeQiblaBearing.

export const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
export type CompassPoint = (typeof COMPASS_POINTS)[number]

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/** Nearest of the eight compass points for a bearing. */
export function compassPoint(bearing: number): CompassPoint {
  return COMPASS_POINTS[Math.round(normalizeDeg(bearing) / 45) % 8]!
}

export interface DistanceUnits {
  m: (n: string) => string
  km: (n: string) => string
}

/** "450 m" under 1 km, "1.2 km" under 10 km, "37 km" above. */
export function formatDistance(km: number, units: DistanceUnits): string {
  if (km < 1) return units.m(String(Math.max(10, Math.round((km * 1000) / 10) * 10)))
  if (km < 10) return units.km(km.toFixed(1))
  return units.km(Math.round(km).toLocaleString('en-US'))
}

/** Compass heading from a web DeviceOrientationEvent alpha (degrees, counter-clockwise). */
export function headingFromWebAlpha(alphaDeg: number): number {
  return normalizeDeg(360 - alphaDeg)
}

/**
 * Eases a new compass reading into the previous one, around the circle (359° and 1° are
 * close). Raw magnetometer readings shake by several degrees; this keeps the dial steady.
 */
export function smoothHeading(previous: number | null, reading: number, weight = 0.25): number {
  if (previous === null) return normalizeDeg(reading)
  const delta = ((reading - previous + 540) % 360) - 180
  return normalizeDeg(previous + delta * weight)
}

/** Signed turn from the heading to the qibla, -180..180 (positive: turn right). */
export function turnToQibla(bearing: number, heading: number): number {
  return ((bearing - heading + 540) % 360) - 180
}

/** Within this many degrees counts as facing the qibla; leaving takes twice as far, so it does not flicker. */
export const FACING_DEG = 5

export function isFacing(turn: number, wasFacing: boolean): boolean {
  return Math.abs(turn) <= (wasFacing ? FACING_DEG * 2 : FACING_DEG)
}

/** Past this tilt (degrees from flat) a phone's compass reads badly. */
export const MAX_TILT_DEG = 50
