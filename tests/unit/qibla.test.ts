import { describe, expect, it } from 'vitest'
import {
  compassPoint,
  formatDistance,
  headingFromWebAlpha,
  isFacing,
  smoothHeading,
  turnToQibla,
} from '@shared/qibla'

const units = { m: (n: string) => `${n} m`, km: (n: string) => `${n} km` }

describe('qibla compass math', () => {
  it('names the nearest compass point', () => {
    expect(compassPoint(0)).toBe('N')
    expect(compassPoint(44)).toBe('NE')
    expect(compassPoint(350)).toBe('N')
    expect(compassPoint(-90)).toBe('W')
  })

  it('turns the short way round', () => {
    expect(turnToQibla(10, 350)).toBe(20)
    expect(turnToQibla(350, 10)).toBe(-20)
    expect(turnToQibla(180, 0)).toBe(-180)
  })

  it('smooths across north without spinning the long way', () => {
    expect(smoothHeading(null, 370)).toBe(10)
    expect(smoothHeading(350, 10, 0.5)).toBe(0)
  })

  it('needs twice the angle to stop facing, so it does not flicker', () => {
    expect(isFacing(5, false)).toBe(true)
    expect(isFacing(8, false)).toBe(false)
    expect(isFacing(8, true)).toBe(true)
  })

  it('reads the web alpha as a clockwise heading', () => {
    expect(headingFromWebAlpha(90)).toBe(270)
  })

  it('formats distances by size', () => {
    expect(formatDistance(0.444, units)).toBe('440 m')
    expect(formatDistance(1.25, units)).toBe('1.3 km')
    expect(formatDistance(4321.6, units)).toBe('4,322 km')
  })
})
