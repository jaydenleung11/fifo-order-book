import type { Difficulty } from '@/engine/levels'
import { NO_UPGRADES, type Upgrades } from '@/engine/match'

/** Everything the game remembers, kept in this browser only. */
export interface Progress {
  /** Best stars per level id. */
  stars: Record<number, number>
  /** Points earned so far, to spend in the shop. */
  bank: number
  upgrades: Upgrades
  endlessBest: number
  /** Best Trader-mode stars per side. */
  trader: { buy: number; sell: number }
  difficulty: Difficulty
  /** Arcade missions finished, by mission id. Each pays once. */
  missions: Record<string, true>
}

const KEY = 'mtb-progress'
const FRESH: Progress = { stars: {}, bank: 0, upgrades: NO_UPGRADES, endlessBest: 0, trader: { buy: 0, sell: 0 }, difficulty: 'normal', missions: {} }

export function loadProgress(): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Progress>
    return { ...FRESH, ...raw, upgrades: { ...NO_UPGRADES, ...raw.upgrades }, trader: { ...FRESH.trader, ...raw.trader }, missions: { ...raw.missions } }
  } catch {
    return FRESH
  }
}

export function saveProgress(p: Progress): Progress {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* blocked storage: progress lasts for this visit only */
  }
  return p
}

/** Shop prices. The auto-clerk has three levels. */
export const PRICES = { clerk: [300, 600, 900], extraLane: 400, peek: 250 }
