import type { Result } from './match'

/**
 * Arcade missions: three optional goals per level, each paid once into the
 * shop bank. They reward how a level is played (clean, fast, fair), not just
 * the score, and only count on a run that earned at least one star.
 */
export interface Mission {
  /** Unique across levels, e.g. "1-clean". Saved in progress. */
  id: string
  level: number
  text: string
  reward: number
  check: (r: Result) => boolean
}

const clean = (level: number, reward: number): Mission => ({ id: `${level}-clean`, level, text: 'No mistakes', reward, check: (r) => r.mistakes === 0 })
const combo = (level: number, n: number, reward: number): Mission => ({ id: `${level}-combo`, level, text: `Reach a ${n}× combo`, reward, check: (r) => r.bestCombo >= n })
const nobodyLeft = (level: number, reward: number): Mission => ({ id: `${level}-missed`, level, text: 'No missed orders', reward, check: (r) => r.missed === 0 })

export const MISSIONS: Mission[] = [
  clean(1, 60),
  combo(1, 10, 60),
  nobodyLeft(1, 60),

  { id: '2-route', level: 2, text: 'Route 10 tickets, none to the wrong lane', reward: 80, check: (r) => r.routed >= 10 && r.misroutes === 0 },
  clean(2, 80),
  combo(2, 10, 80),

  combo(3, 15, 100),
  nobodyLeft(3, 100),
  { id: '3-fair', level: 3, text: '100% fair: always the front of the line', reward: 100, check: (r) => r.fairness === 1 },

  { id: '4-cancel', level: 4, text: 'Clear every cancel in time', reward: 120, check: (r) => r.cancels > 0 && r.missedCancels === 0 },
  clean(4, 120),
  combo(4, 15, 120),

  combo(5, 25, 150),
  nobodyLeft(5, 150),
  { id: '5-perfect', level: 5, text: '100% fair with no mistakes', reward: 150, check: (r) => r.fairness === 1 && r.mistakes === 0 },
]

export const missionsFor = (level: number) => MISSIONS.filter((m) => m.level === level)

/** Missions a run completes. A run with no stars completes none. */
export function completed(level: number, r: Result): Mission[] {
  if (r.stars < 1) return []
  return missionsFor(level).filter((m) => m.check(r))
}

/** Missions this run completes for the first time, and the points they pay. */
export function newlyCompleted(level: number, r: Result, done: Record<string, true>): { missions: Mission[]; reward: number } {
  const missions = completed(level, r).filter((m) => !done[m.id])
  return { missions, reward: missions.reduce((s, m) => s + m.reward, 0) }
}
