import { describe, expect, it } from 'vitest'
import { LEVELS } from './levels'
import { autoplay, type Result } from './match'
import { MISSIONS, completed, missionsFor, newlyCompleted } from './missions'

const level = (id: number) => LEVELS.find((l) => l.id === id)!

describe('arcade missions', () => {
  it('gives every level three missions with unique ids', () => {
    for (const l of LEVELS) expect(missionsFor(l.id)).toHaveLength(3)
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length)
  })

  it('can all be completed by playing FIFO perfectly', () => {
    for (const l of LEVELS) {
      const r = autoplay(l, 'fifo').result()
      expect(completed(l.id, r).map((m) => m.id)).toEqual(missionsFor(l.id).map((m) => m.id))
    }
  })

  it('fairness missions fail under LIFO', () => {
    for (const id of [3, 5]) {
      const r = autoplay(level(id), 'lifo').result()
      expect(completed(id, r).some((m) => m.id === `${id}-fair` || m.id === `${id}-perfect`)).toBe(false)
    }
  })

  it('a run with no stars completes nothing', () => {
    const r: Result = { ...autoplay(level(1), 'fifo').result(), stars: 0 }
    expect(completed(1, r)).toEqual([])
  })

  it('pays each mission only once', () => {
    const r = autoplay(level(1), 'fifo').result()
    const first = newlyCompleted(1, r, {})
    expect(first.missions).toHaveLength(3)
    expect(first.reward).toBe(180)
    const done = Object.fromEntries(first.missions.map((m) => [m.id, true as const]))
    expect(newlyCompleted(1, r, done)).toEqual({ missions: [], reward: 0 })
  })
})
