import { Line } from './line'
import { rng } from './rng'
import type { Side } from './types'

/**
 * Trader mode: the same book, seen from a trader's seat instead of the
 * exchange's. The player has to buy (or sell) `goal` units before the bell.
 *
 * They rest a limit order on one of their side's price lanes. A better
 * price (a higher bid / a lower ask) puts it in a lane that fills sooner,
 * but costs more per unit. Other traders keep joining - a better-priced
 * newcomer goes ahead of you even if you were first (price beats time),
 * while one at your price goes behind you (time decides). Market orders
 * from the other side arrive and sweep the book in price-time order.
 * Anything left at the bell is bought at a bad "late" price; "Now" takes
 * the other side's best price at once.
 *
 * Pure and deterministic, like Match: seeded arrivals, an input log, and
 * replay().
 */
export interface TraderDef {
  seed: number
  /** The player's side. */
  side: Side
  goal: number
  /** The player's side's prices, best (most aggressive) first. */
  prices: number[]
  /** Taking the other side right now costs this per unit. */
  now: number
  /** Price for whatever is left at the bell. */
  late: number
  initial: number
  limits: number
  limitGap: [number, number]
  limitSize: [number, number]
  markets: number
  marketGap: [number, number]
  marketSize: [number, number]
  maxMs: number
}

export function traderDef(side: Side, seed = 777): TraderDef {
  const buy = side === 'buy'
  return {
    seed,
    side,
    goal: 12,
    prices: buy ? [100, 99, 98, 97] : [100, 101, 102, 103],
    now: buy ? 101 : 99,
    late: buy ? 103 : 97,
    initial: 10,
    limits: 32,
    limitGap: [1300, 2100],
    limitSize: [1, 2],
    markets: 25,
    marketGap: [1800, 2600],
    marketSize: [1, 4],
    maxMs: 60_000,
  }
}

export interface TChip {
  id: number
  size: number
  left: number
  look: number
  mine: boolean
  at: number
}

export type TraderInput = { kind: 'place'; at: number; lane: number; size: number } | { kind: 'cancel'; at: number } | { kind: 'now'; at: number; size: number }

export type TraderEvent =
  | { type: 'join'; at: number; lane: number; chip: number; mine: boolean }
  | { type: 'cancel'; at: number; lane: number; chip: number }
  | { type: 'market'; at: number; market: number; size: number }
  | { type: 'fill'; at: number; lane: number; price: number; chip: number; qty: number; mine: boolean }
  | { type: 'now'; at: number; qty: number; price: number }
  | { type: 'late'; at: number; qty: number; price: number }

export interface TraderResult {
  filled: number
  /** Total paid (buy) or received (sell). */
  total: number
  avg: number
  /** Better than the 100 midpoint by this much per unit (higher is better). */
  edge: number
  stars: number
  late: number
}

interface Arrival {
  at: number
  kind: 'limit' | 'market'
  lane: number
  size: number
  look: number
}

const between = (r: () => number, [lo, hi]: [number, number]) => lo + Math.floor(r() * (hi - lo + 1))

/** Others' orders and the other side's market orders, fixed by the seed. */
export function traderScript(def: TraderDef): Arrival[] {
  const r = rng(def.seed)
  // Few others are as aggressive as the best price; most rest one level back.
  const W = [0.06, 0.44, 0.3, 0.2]
  const lanePick = () => {
    let x = r()
    for (let i = 0; i < W.length; i++) if ((x -= W[i]) < 0) return Math.min(i, def.prices.length - 1)
    return def.prices.length - 1
  }
  const out: Arrival[] = []
  let at = 0
  for (let i = 0; i < def.initial + def.limits; i++) {
    if (i >= def.initial) at += between(r, def.limitGap)
    // Nobody starts at the best price: that lane is the player's to take.
    const lane = i < def.initial ? 1 + Math.floor(r() * (def.prices.length - 1)) : lanePick()
    out.push({ at, kind: 'limit', lane, size: between(r, def.limitSize), look: i % 8 })
  }
  let mt = 2500
  for (let k = 0; k < def.markets; k++) {
    out.push({ at: mt, kind: 'market', lane: 0, size: between(r, def.marketSize), look: 0 })
    mt += between(r, def.marketGap)
  }
  return out.map((a, i) => ({ a, i })).sort((x, y) => x.a.at - y.a.at || x.i - y.i).map(({ a }) => a)
}

export class TraderGame {
  readonly def: TraderDef
  readonly arrivals: Arrival[]
  lanes: Line<TChip>[]
  t = 0
  filled = 0
  total = 0
  lateQty = 0
  open: { chip: TChip; lane: number } | null = null
  done = false
  readonly log: TraderEvent[] = []
  readonly inputs: TraderInput[] = []
  private next = 0
  private ids = 0
  private markets = 0

  constructor(def: TraderDef) {
    this.def = def
    this.arrivals = traderScript(def)
    this.lanes = def.prices.map(() => new Line<TChip>())
    this.advance(0)
  }

  /** Units still to trade, not counting what is resting. */
  remaining(): number {
    return this.def.goal - this.filled - (this.open?.chip.left ?? 0)
  }

  advance(to: number): void {
    while (!this.done && this.next < this.arrivals.length && this.arrivals[this.next].at <= to) {
      const a = this.arrivals[this.next++]
      this.t = a.at
      if (a.kind === 'limit') {
        const chip: TChip = { id: ++this.ids, size: a.size, left: a.size, look: a.look, mine: false, at: a.at }
        this.lanes[a.lane].enqueue(chip)
        this.log.push({ type: 'join', at: a.at, lane: a.lane, chip: chip.id, mine: false })
      } else this.sweep(a.at, a.size)
    }
    this.t = Math.max(this.t, to)
    if (!this.done && to >= this.def.maxMs) this.bell()
  }

  /** A market order from the other side: best price first, head of the lane first. */
  private sweep(at: number, size: number) {
    this.log.push({ type: 'market', at, market: ++this.markets, size })
    let q = size
    for (let lane = 0; lane < this.lanes.length && q > 0; lane++) {
      const line = this.lanes[lane]
      while (q > 0 && line.size > 0) {
        const c = line.peek()!
        const qty = Math.min(q, c.left)
        c.left -= qty
        q -= qty
        const price = this.def.prices[lane]
        if (c.mine) {
          this.filled += qty
          this.total += qty * price
        }
        this.log.push({ type: 'fill', at, lane, price, chip: c.id, qty, mine: c.mine })
        if (c.left === 0) {
          line.dequeue()
          if (c.mine) this.open = null
        }
      }
    }
    this.checkGoal()
  }

  /** Rest an order of `size` at lane `lane`'s price. One open order at a time. */
  place(at: number, lane: number, size: number): TraderEvent | null {
    this.advance(at)
    if (this.done || this.open || !this.lanes[lane] || size < 1 || size > this.remaining()) return null
    this.inputs.push({ kind: 'place', at, lane, size })
    const chip: TChip = { id: ++this.ids, size, left: size, look: 5, mine: true, at }
    this.lanes[lane].enqueue(chip)
    this.open = { chip, lane }
    const ev: TraderEvent = { type: 'join', at, lane, chip: chip.id, mine: true }
    this.log.push(ev)
    return ev
  }

  /** Pull the resting order (it loses its place in line). */
  cancel(at: number): TraderEvent | null {
    this.advance(at)
    if (this.done || !this.open) return null
    this.inputs.push({ kind: 'cancel', at })
    const { chip, lane } = this.open
    this.lanes[lane].removeWhere((c) => c === chip)
    this.open = null
    const ev: TraderEvent = { type: 'cancel', at, lane, chip: chip.id }
    this.log.push(ev)
    return ev
  }

  /** Trade `size` at once at the other side's price. */
  now(at: number, size: number): TraderEvent | null {
    this.advance(at)
    if (this.done || size < 1 || size > this.remaining()) return null
    this.inputs.push({ kind: 'now', at, size })
    this.filled += size
    this.total += size * this.def.now
    const ev: TraderEvent = { type: 'now', at, qty: size, price: this.def.now }
    this.log.push(ev)
    this.checkGoal()
    return ev
  }

  private checkGoal() {
    if (this.filled >= this.def.goal) this.finish()
  }

  private bell() {
    if (this.open) {
      // The bell pulls the resting order.
      const { chip, lane } = this.open
      this.lanes[lane].removeWhere((c) => c === chip)
      this.open = null
      this.log.push({ type: 'cancel', at: this.def.maxMs, lane, chip: chip.id })
    }
    const q = this.def.goal - this.filled
    if (q > 0) {
      this.filled += q
      this.lateQty = q
      this.total += q * this.def.late
      this.log.push({ type: 'late', at: this.def.maxMs, qty: q, price: this.def.late })
    }
    this.finish()
  }

  private finish() {
    this.done = true
  }

  /** Where the open order stands: orders and units ahead of it (better prices first, then earlier arrivals). */
  position(): { rank: number; ahead: number; unitsAhead: number } | null {
    if (!this.open) return null
    let ahead = 0
    let unitsAhead = 0
    for (let lane = 0; lane < this.lanes.length; lane++) {
      for (const c of this.lanes[lane]) {
        if (c === this.open.chip) return { rank: ahead + 1, ahead, unitsAhead }
        ahead++
        unitsAhead += c.left
      }
    }
    return null
  }

  /** Average units the other side trades per ms. */
  flow(): number {
    const [a, b] = this.def.marketSize
    const [g, h] = this.def.marketGap
    return (a + b) / 2 / ((g + h) / 2)
  }

  /** Rough time until the open order is completely filled, ms. */
  eta(): number | null {
    const p = this.position()
    if (!p || !this.open) return null
    return (p.unitsAhead + this.open.chip.left) / this.flow()
  }

  result(): TraderResult {
    const avg = this.filled ? this.total / this.filled : 0
    const edge = this.def.side === 'buy' ? 100 - avg : avg - 100
    const stars = !this.done ? 0 : edge >= 1.3 ? 3 : edge >= 0.3 ? 2 : 1
    return { filled: this.filled, total: this.total, avg, edge, stars, late: this.lateQty }
  }
}

export function traderReplay(def: TraderDef, inputs: TraderInput[], until?: number): TraderGame {
  const g = new TraderGame(def)
  for (const i of inputs) {
    if (i.kind === 'place') g.place(i.at, i.lane, i.size)
    else if (i.kind === 'cancel') g.cancel(i.at)
    else g.now(i.at, i.size)
  }
  if (until !== undefined) g.advance(until)
  return g
}
