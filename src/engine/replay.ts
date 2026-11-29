import { Match, type Fill, type Result, type Upgrades } from './match'
import type { LevelDef } from './levels'
import type { Priority, Side } from './types'

/**
 * A frame-by-frame recording of one rule (FIFO or LIFO) playing a level,
 * for the side-by-side replay. It runs exactly the same loop as autoplay()
 * (same orders, same timing, same actions) and keeps a snapshot of the book
 * after every step, so the two rules can be scrubbed in lockstep.
 */

export interface FrameChip {
  id: number
  left: number
  /** Someone who joined later was filled while this chip waited. */
  jumped: boolean
  /** How long it has been waiting, in ms. */
  waited: number
}

export interface FrameLane {
  side: Side
  price: number
  /** Head (next under FIFO) first, tail (next under LIFO) last. */
  chips: FrameChip[]
}

export interface FrameTrade {
  chip: number
  side: Side
  price: number
  qty: number
  /** Filled while an older chip in the same lane was still waiting. */
  fair: boolean
  /** The older chips in that lane it went ahead of. */
  skipped: number[]
}

export interface Frame {
  t: number
  /** Asks from the highest price down, then bids from the highest down. */
  lanes: FrameLane[]
  /** Trades made during this step. */
  trades: FrameTrade[]
  fills: number
  fairFills: number
  /** Fills so far that went ahead of an older chip. */
  jumps: number
  /** The longest anyone resting right now has waited, in ms. */
  longestWait: number
}

function lanesOf(m: Match, t: number, skipped: Set<number>): FrameLane[] {
  const out: FrameLane[] = []
  for (const side of ['sell', 'buy'] as Side[]) {
    const prices = m.prices(side)
    // Lanes are listed best first; show the book top-down (highest price first).
    const order = prices.map((price, i) => ({ price, i })).sort((a, b) => b.price - a.price)
    for (const { price, i } of order) {
      out.push({
        side,
        price,
        chips: m.lanes(side)[i].toArray().map((c) => ({ id: c.id, left: c.left, jumped: c.jumped || skipped.has(c.id), waited: Math.max(0, t - c.joinedAt) })),
      })
    }
  }
  return out
}

/** Record a level played by one rule. Mirrors autoplay() step for step. */
export function record(def: LevelDef, policy: Priority, stepMs = 400, upgrades?: Upgrades): { frames: Frame[]; match: Match } {
  const m = new Match(def, policy, upgrades)
  const frames: Frame[] = []
  let fills = 0
  let fairFills = 0
  let jumps = 0
  // Chips a rule has gone past (the engine only flags the player's own mistakes).
  const passed = new Set<number>()
  const snap = (t: number, trades: FrameTrade[]) => {
    const lanes = lanesOf(m, t, passed)
    const longestWait = lanes.reduce((w, l) => l.chips.reduce((x, c) => Math.max(x, c.waited), w), 0)
    frames.push({ t, lanes, trades, fills, fairFills, jumps, longestWait })
  }
  snap(0, [])
  let t = 0
  while (!m.done && t < m.def.maxMs + m.shift) {
    t += stepMs
    m.advance(t)
    for (const tk of [...m.tray]) m.route(t, tk.id, tk.side, tk.lane)
    for (const side of ['buy', 'sell'] as Side[]) for (const l of m.lanes(side)) for (const c of l.toArray()) if (c.wantsCancel) m.cancel(t, c.id)
    // Who was waiting, in joining order, just before the fills of this step.
    const before = new Map<string, { id: number; seq: number }[]>()
    for (const side of ['buy', 'sell'] as Side[]) m.lanes(side).forEach((l, i) => before.set(`${side}${i}`, l.toArray().map((c) => ({ id: c.id, seq: c.seq }))))
    const start = m.log.length
    for (const a of [...m.active]) m.tap(t, undefined, undefined, a.id)
    const trades: FrameTrade[] = []
    for (const e of m.log.slice(start)) {
      if (e.type !== 'fill') continue
      const f = e as Fill
      const lane = before.get(`${f.side}${f.lane}`) ?? []
      const seq = lane.find((c) => c.id === f.chip)?.seq ?? Infinity
      const still = new Set(m.lanes(f.side)[f.lane].toArray().map((c) => c.id))
      const skipped = lane.filter((c) => c.seq < seq && still.has(c.id)).map((c) => c.id)
      fills++
      if (f.fair) fairFills++
      if (skipped.length) jumps++
      for (const id of skipped) passed.add(id)
      trades.push({ chip: f.chip, side: f.side, price: f.price, qty: f.qty, fair: f.fair, skipped })
    }
    snap(t, trades)
  }
  m.advance(Math.max(t, m.t))
  return { frames, match: m }
}

export interface SideBySide {
  fifo: Frame[]
  lifo: Frame[]
  /** Number of steps; the shorter recording holds its last frame. */
  steps: number
  /** First step where the two rules trade differently, or -1. */
  firstDifference: number
  /** Final results, the same as autoplay() gives. */
  results: { fifo: Result; lifo: Result }
}

export function sideBySide(def: LevelDef, stepMs = 400, upgrades?: Upgrades): SideBySide {
  const a = record(def, 'fifo', stepMs, upgrades)
  const b = record(def, 'lifo', stepMs, upgrades)
  const fifo = a.frames
  const lifo = b.frames
  const steps = Math.max(fifo.length, lifo.length)
  const key = (f?: Frame) => (f ? f.trades.map((x) => `${x.chip}:${x.qty}`).join(',') : '')
  let firstDifference = -1
  for (let i = 0; i < steps; i++) {
    if (key(fifo[i]) !== key(lifo[i])) {
      firstDifference = i
      break
    }
  }
  return { fifo, lifo, steps, firstDifference, results: { fifo: a.match.result(), lifo: b.match.result() } }
}

/** The frame at a step, holding the last one once a recording has ended. */
export const frameAt = (frames: Frame[], step: number): Frame => frames[Math.min(step, frames.length - 1)]

/** The next (dir 1) or previous (dir -1) step where either rule trades. */
export function tradeStep(r: SideBySide, from: number, dir: 1 | -1): number {
  for (let i = from + dir; i >= 0 && i < r.steps; i += dir) {
    if ((r.fifo[i]?.trades.length ?? 0) > 0 || (r.lifo[i]?.trades.length ?? 0) > 0) return i
  }
  return from
}
