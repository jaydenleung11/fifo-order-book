import { rng } from './rng'
import type { Priority, Side } from './types'

/**
 * The levels of "Match the Book". Each adds one idea. Prices are whole
 * dollars: bids below 100, asks above it. Lanes are listed best price
 * first (highest bid, lowest ask).
 */
export interface LevelDef {
  id: number
  name: string
  /** The one line of instruction the level gets. */
  hint: string
  bids: number[]
  asks: number[]
  /** Which end of a lane the rule fills first. */
  policy: Priority
  /** Limit orders already resting when the level starts. */
  initial: number
  /** Limit orders that arrive during the level. */
  limits: number
  limitGap: [number, number]
  limitSize: [number, number]
  /** Market orders in the level. */
  markets: number
  marketGap: [number, number]
  marketSize: [number, number]
  /** How many market orders arrive together. */
  marketBatch: [number, number]
  /** How many market orders can be waiting to be filled at once. */
  multi: number
  /** How long a market order waits to be filled, ms. */
  patienceMs: number
  /** New limit orders wait in the incoming tray for the player to route them. */
  route: boolean
  /** How long a ticket waits in the tray before it is routed late (with a penalty), ms. */
  trayMs: number
  /** Share of limit orders that later ask to be cancelled. */
  cancelShare: number
  /** When, after joining a lane, a chip asks to cancel, ms. */
  cancelAfter: [number, number]
  /** How long the player has to process a cancel, ms. */
  cancelWindowMs: number
  /** News shocks: a crowd of orders all at once. */
  bursts: number
  /** The Halt button: stops new arrivals for a while. */
  halt: boolean
  haltMs: number
  haltCooldownMs: number
  /** Shop upgrades (auto-clerk, extra lane, peek) apply in this level. */
  shop: boolean
  /** Endless: arrivals keep speeding up until too many orders are missed. */
  endless: boolean
  seed: number
  /** Score for the third star (0: no score star). */
  target: number
  maxMs: number
}

const BASE: Omit<LevelDef, 'id' | 'name' | 'hint' | 'seed' | 'target'> = {
  bids: [],
  asks: [101],
  policy: 'fifo',
  initial: 3,
  limits: 13,
  limitGap: [1500, 2300],
  limitSize: [1, 1],
  markets: 15,
  marketGap: [1700, 2500],
  marketSize: [1, 1],
  marketBatch: [1, 1],
  multi: 1,
  patienceMs: 6000,
  route: false,
  trayMs: 7000,
  cancelShare: 0,
  cancelAfter: [2500, 6000],
  cancelWindowMs: 3500,
  bursts: 0,
  halt: false,
  haltMs: 4000,
  haltCooldownMs: 12_000,
  shop: false,
  endless: false,
  maxMs: 60_000,
}

/** Both sides, three prices each: the book of levels 3 to 5. */
const BOOK = {
  bids: [99, 98, 97],
  asks: [101, 102, 103],
  initial: 14,
  limits: 32,
  limitGap: [1100, 1600] as [number, number],
  limitSize: [1, 3] as [number, number],
  markets: 15,
  marketGap: [5200, 6800] as [number, number],
  marketSize: [1, 4] as [number, number],
  marketBatch: [2, 3] as [number, number],
  multi: 3,
  patienceMs: 12_000,
  route: true,
  trayMs: 7000,
  maxMs: 70_000,
}

export const LEVELS: LevelDef[] = [
  { ...BASE, id: 1, name: 'Serve the front', hint: 'Fill from the head.', seed: 101, target: 330 },
  {
    ...BASE,
    id: 2,
    name: 'Route the orders',
    hint: 'Drag each new order to its price.',
    asks: [101, 102, 103],
    initial: 6,
    limits: 16,
    limitGap: [1700, 2500],
    markets: 13,
    marketGap: [2300, 3100],
    patienceMs: 8000,
    route: true,
    seed: 202,
    target: 340,
  },
  {
    ...BASE,
    ...BOOK,
    id: 3,
    name: 'Rush',
    hint: 'Several orders at once. Pick one, then hit the best price.',
    seed: 303,
    target: 760,
  },
  {
    ...BASE,
    ...BOOK,
    id: 4,
    name: 'Cancels',
    hint: 'Tap a flashing chip to cancel it.',
    cancelShare: 0.3,
    seed: 404,
    target: 850,
  },
  {
    ...BASE,
    ...BOOK,
    id: 5,
    name: 'Market news',
    hint: 'News brings a crowd. Halt buys time.',
    cancelShare: 0.2,
    bursts: 3,
    halt: true,
    shop: true,
    seed: 505,
    target: 1300,
  },
]

export const ENDLESS: LevelDef = {
  ...BASE,
  ...BOOK,
  id: 99,
  name: 'Endless',
  hint: 'It gets faster. Five missed orders end the run.',
  cancelShare: 0.2,
  bursts: 12,
  halt: true,
  shop: true,
  endless: true,
  limits: 700,
  markets: 320,
  seed: 909,
  target: 0,
  maxMs: 900_000,
}

/** Market orders an endless run may miss before it ends. */
export const ENDLESS_LIVES = 5

export type Difficulty = 'easy' | 'normal' | 'hard'
const SPEED: Record<Difficulty, number> = { easy: 0.75, normal: 1, hard: 1.3 }

/** The same level and the same orders, at another speed. */
export function withDifficulty(def: LevelDef, d: Difficulty): LevelDef {
  const s = SPEED[d]
  if (s === 1) return def
  const sc = ([a, b]: [number, number]): [number, number] => [Math.round(a / s), Math.round(b / s)]
  return {
    ...def,
    limitGap: sc(def.limitGap),
    marketGap: sc(def.marketGap),
    patienceMs: Math.round(def.patienceMs / s),
    trayMs: Math.round(def.trayMs / s),
    cancelWindowMs: Math.round(def.cancelWindowMs / s),
    maxMs: Math.round(def.maxMs / s),
    target: Math.round(def.target * Math.min(1, s)),
  }
}

/** The extra-lane upgrade: one more, worse, price on each side. */
export function withExtraLane(def: LevelDef): LevelDef {
  return {
    ...def,
    bids: def.bids.length ? [...def.bids, def.bids[def.bids.length - 1] - 1] : [],
    asks: def.asks.length ? [...def.asks, def.asks[def.asks.length - 1] + 1] : [],
    initial: def.initial + 4,
  }
}

export interface LimitArrival {
  /** Arrival number, 1-based. Shown on the chip. */
  id: number
  at: number
  side: Side
  /** Index into the side's price list. */
  lane: number
  size: number
  /** Which trader sprite to draw. */
  look: number
  /** If set, the chip asks to cancel this long after joining its lane. */
  cancelAfter?: number
  /** Goes straight into its lane (resting at the start, or a news crowd). */
  direct?: boolean
}

export interface MarketArrival {
  id: number
  at: number
  /** Buy takes from asks; sell takes from bids. */
  side: Side
  size: number
}

export interface Script {
  limits: LimitArrival[]
  markets: MarketArrival[]
  /** When news shocks hit. */
  news: number[]
}

const between = (r: () => number, [lo, hi]: [number, number]) => lo + Math.floor(r() * (hi - lo + 1))

/** Endless runs speed up: gaps shrink to 45% over four minutes. */
const pace = (def: LevelDef, at: number) => (def.endless ? Math.max(0.45, 1 - at / 440_000) : 1)

/**
 * The level's orders, fixed by its seed: the same level always deals the
 * same orders, which is what makes replays and the FIFO/LIFO comparison
 * fair. Lanes nearer the best price get more orders, as in real books.
 */
export function scriptFor(def: LevelDef): Script {
  const r = rng(def.seed)
  const sides: Side[] = [...(def.bids.length ? (['buy'] as Side[]) : []), ...(def.asks.length ? (['sell'] as Side[]) : [])]
  const lanePick = (n: number) => {
    // Weights halve with each step away from the best price.
    let x = r() * (2 - Math.pow(0.5, n - 1))
    for (let i = 0; i < n; i++) {
      x -= Math.pow(0.5, i)
      if (x < 0) return i
    }
    return n - 1
  }
  const limit = (at: number, direct: boolean): Omit<LimitArrival, 'id' | 'look'> => {
    const side = sides[Math.floor(r() * sides.length)]
    const lane = lanePick(side === 'buy' ? def.bids.length : def.asks.length)
    const size = between(r, def.limitSize)
    const cancel = !direct && r() < def.cancelShare
    return { at, side, lane, size, direct, ...(cancel ? { cancelAfter: between(r, def.cancelAfter) } : {}) }
  }
  const raw: Omit<LimitArrival, 'id' | 'look'>[] = []
  let at = 0
  for (let i = 1; i <= def.initial + def.limits; i++) {
    if (i > def.initial) at += Math.round(between(r, def.limitGap) * pace(def, at))
    raw.push(limit(at, i <= def.initial))
  }

  // A buy takes from the asks, a sell from the bids.
  const mSide = (): Side => (sides.length === 1 ? (sides[0] === 'sell' ? 'buy' : 'sell') : r() < 0.5 ? 'buy' : 'sell')
  const rawM: Omit<MarketArrival, 'id'>[] = []
  let mt = 1200
  while (rawM.length < def.markets) {
    const n = Math.min(between(r, def.marketBatch), def.markets - rawM.length)
    for (let k = 0; k < n; k++) rawM.push({ at: mt, side: mSide(), size: between(r, def.marketSize) })
    mt += Math.round(between(r, def.marketGap) * pace(def, mt))
  }

  // News shocks: five orders land in the book and three market orders arrive together.
  const news: number[] = []
  const span = def.endless ? 400_000 : mt
  for (let b = 0; b < def.bursts; b++) {
    const t = Math.round((span * (b + 0.6)) / (def.bursts + 0.5))
    news.push(t)
    for (let k = 0; k < 5; k++) raw.push(limit(t, true))
    for (let k = 0; k < 3; k++) rawM.push({ at: t, side: mSide(), size: between(r, def.marketSize) })
  }

  // Number everything in arrival order, so a smaller number always arrived first.
  const limits = raw
    .map((l, i) => ({ l, i }))
    .sort((a, b) => a.l.at - b.l.at || a.i - b.i)
    .map(({ l }, i) => ({ ...l, id: i + 1, look: (i * 3 + (l.size + l.lane)) % 8 }))
  const markets = rawM
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.at - b.m.at || a.i - b.i)
    .map(({ m }, i) => ({ ...m, id: i + 1 }))
  return { limits, markets, news }
}
