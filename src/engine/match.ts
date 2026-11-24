import { Line } from './line'
import { ENDLESS_LIVES, scriptFor, withExtraLane, type LevelDef, type LimitArrival, type MarketArrival } from './levels'
import type { Priority, Side } from './types'

/**
 * "Match the Book" as a pure simulation: the player is the matching engine.
 *
 * - New limit orders either join the TAIL of their price lane at once, or
 *   (routing levels) wait in an incoming tray until the player drags them to
 *   the right price (enqueue, O(1)).
 * - Market orders arrive (several at a time in later levels). The player
 *   fills one by tapping chips on the opposite side. The rule: best price
 *   first, and the HEAD of that lane (FIFO) - or the tail under LIFO.
 * - Some resting chips ask to cancel; the player removes them from the
 *   middle of their lane (O(n), unlike head and tail).
 * - News shocks bring a crowd at once; Halt holds back new arrivals.
 * - The auto-clerk upgrade is a small matching engine of its own: on a timer
 *   it fills the head of the best lane for the oldest market order.
 *
 * Nothing here knows about React or real time. The UI calls advance(t)
 * with the game clock, and tap/route/cancel/halt when the player acts.
 * Every action goes into an input log, so replay(def, inputs) rebuilds the
 * same game, and autoplay() plays both rules on the same orders.
 */

export interface Chip extends LimitArrival {
  /** Size still resting. Shrinks on a partial fill. */
  left: number
  /** Someone behind this chip was filled first. */
  jumped: boolean
  /** When it joined its lane, and its place in the joining order. */
  joinedAt: number
  seq: number
  /** It has asked to cancel and is waiting to be removed. */
  wantsCancel: boolean
  cancelAt?: number
  cancelBy?: number
}

/** A new limit order waiting in the incoming tray. */
export interface Ticket extends LimitArrival {
  since: number
  /** After this it is routed late, with a penalty. */
  by: number
}

export interface ActiveMarket extends MarketArrival {
  left: number
  /** When it became active (its patience starts here). */
  since: number
}

export interface Upgrades {
  /** Auto-clerk level, 0 (none) to 3. */
  clerk: number
  extraLane: boolean
  peek: boolean
}
export const NO_UPGRADES: Upgrades = { clerk: 0, extraLane: false, peek: false }
/** Time between auto-clerk fills at each level. */
export const CLERK_MS = [0, 3000, 2000, 1300]

export type Input =
  | { kind: 'tap'; at: number; market?: number; lane?: number; id?: number }
  | { kind: 'route'; at: number; id: number; side: Side; lane: number }
  | { kind: 'cancel'; at: number; id: number }
  | { kind: 'halt'; at: number }

export type Mistake = 'jump' | 'price'

export interface Fill {
  type: 'fill'
  at: number
  market: number
  /** Side the chip rests on. */
  side: Side
  lane: number
  price: number
  chip: number
  qty: number
  ok: boolean
  fair: boolean
  mistake?: Mistake
  points: number
  /** How the chip left: dequeue (head), pop (tail), cut (middle), or partial (stayed). */
  op: 'dequeue' | 'pop' | 'cut' | 'partial'
  combo: number
  by: 'player' | 'clerk'
}

export type MatchEvent =
  | { type: 'enqueue'; at: number; side: Side; lane: number; chip: number; by: 'start' | 'player' | 'late' | 'news' | 'auto'; points: number }
  | { type: 'ticket'; at: number; chip: number }
  | { type: 'misroute'; at: number; side: Side; lane: number; chip: number; points: number }
  | { type: 'market'; at: number; market: number }
  | Fill
  | { type: 'done-market'; at: number; market: number }
  | { type: 'expire'; at: number; market: number; left: number; points: number }
  | { type: 'cancel-request'; at: number; side: Side; lane: number; chip: number }
  | { type: 'cancel'; at: number; side: Side; lane: number; chip: number; op: 'dequeue' | 'pop' | 'cut'; points: number }
  | { type: 'cancel-miss'; at: number; side: Side; lane: number; chip: number; points: number }
  | { type: 'news'; at: number }
  | { type: 'halt'; at: number; until: number; points: number }

export interface Result {
  score: number
  stars: number
  /** Share of fills that took the oldest chip at the best price, 0..1. */
  fairness: number
  mistakes: number
  bestCombo: number
  /** Market orders that ran out of patience. */
  missed: number
  /** Longest a chip waited from joining to being used up, ms. */
  longestWait: number
  /** Chips used up while an older chip at the same price still waited. */
  jumped: number
  /** Chip numbers in the order they were used up. */
  order: number[]
  routed: number
  misroutes: number
  cancels: number
  missedCancels: number
  clerkFills: number
}

export const POINTS = { fill: 10, mistake: -25, missed: -10, route: 5, misroute: -15, late: -5, cancel: 10, missedCancel: -15, halt: -30, clerk: 5 }
export const multiplier = (combo: number) => Math.min(4, 1 + Math.floor(combo / 4))

export class Match {
  readonly def: LevelDef
  readonly policy: Priority
  readonly upgrades: Upgrades
  readonly limits: LimitArrival[]
  readonly marketsIn: MarketArrival[]
  readonly news: number[]
  t = 0
  bids: Line<Chip>[]
  asks: Line<Chip>[]
  tray: Ticket[] = []
  /** Market orders that have arrived and wait for a free slot. */
  pending: MarketArrival[] = []
  /** Market orders the player can fill now (up to def.multi). */
  active: ActiveMarket[] = []
  score = 0
  combo = 0
  bestCombo = 0
  mistakes = 0
  missed = 0
  fills = 0
  fairFills = 0
  routed = 0
  misroutes = 0
  cancels = 0
  missedCancels = 0
  clerkFills = 0
  /** Arrivals scheduled after a Halt are pushed back by this much. */
  shift = 0
  haltUntil = 0
  haltReadyAt = 0
  clerkNext = Infinity
  done = false
  endAt = 0
  readonly log: MatchEvent[] = []
  readonly inputs: Input[] = []
  private nextLimit = 0
  private nextMarket = 0
  private nextNews = 0
  private seq = 0
  private usedUp: { seq: number; id: number; wait: number; lane: string }[] = []

  constructor(def: LevelDef, policy: Priority = def.policy, upgrades: Upgrades = NO_UPGRADES) {
    const up = def.shop ? upgrades : NO_UPGRADES
    this.def = up.extraLane ? withExtraLane(def) : def
    this.policy = policy
    this.upgrades = up
    const s = scriptFor(this.def)
    this.limits = s.limits
    this.marketsIn = s.markets
    this.news = s.news
    this.bids = this.def.bids.map(() => new Line<Chip>())
    this.asks = this.def.asks.map(() => new Line<Chip>())
    if (up.clerk > 0) this.clerkNext = CLERK_MS[up.clerk]
    this.advance(0)
  }

  lanes(side: Side): Line<Chip>[] {
    return side === 'buy' ? this.bids : this.asks
  }

  prices(side: Side): number[] {
    return side === 'buy' ? this.def.bids : this.def.asks
  }

  /** The side a market order takes from: a buy takes asks, a sell takes bids. */
  takeSide(m: MarketArrival | undefined = this.active[0]): Side | null {
    if (!m) return null
    return m.side === 'buy' ? 'sell' : 'buy'
  }

  /** Best lane with anything resting on a side (lanes are listed best first). */
  bestLane(side: Side): number {
    return this.lanes(side).findIndex((l) => l.size > 0)
  }

  /** The chip the rule fills next in a lane. */
  pick(side: Side, lane: number): Chip | undefined {
    const l = this.lanes(side)[lane]
    if (!l) return undefined
    return this.policy === 'fifo' ? l.peek() : l.peekTail()
  }

  /** Fraction of a market order's patience left, 0..1. */
  patience(m: ActiveMarket | undefined = this.active[0]): number {
    if (!m) return 1
    return Math.max(0, 1 - (this.t - m.since) / this.def.patienceMs)
  }

  canHalt(): boolean {
    return this.def.halt && !this.done && this.t >= this.haltReadyAt
  }

  /** The next few arrivals (the peek upgrade). */
  upcoming(n = 3): ({ kind: 'limit'; at: number; a: LimitArrival } | { kind: 'market'; at: number; a: MarketArrival })[] {
    const out: ({ kind: 'limit'; at: number; a: LimitArrival } | { kind: 'market'; at: number; a: MarketArrival })[] = []
    let i = this.nextLimit
    let j = this.nextMarket
    while (out.length < n && (i < this.limits.length || j < this.marketsIn.length)) {
      const l = this.limits[i]
      const m = this.marketsIn[j]
      if (l && (!m || l.at <= m.at)) out.push({ kind: 'limit', at: l.at + this.shift, a: l }), i++
      else out.push({ kind: 'market', at: m.at + this.shift, a: m }), j++
    }
    return out
  }

  private activate(at: number) {
    while (this.active.length < this.def.multi && this.pending.length > 0) {
      const m = this.pending.shift()!
      this.active.push({ ...m, left: m.size, since: at })
      this.log.push({ type: 'market', at, market: m.id })
    }
  }

  private enqueue(l: LimitArrival, at: number, by: 'start' | 'player' | 'late' | 'news' | 'auto', points = 0) {
    const chip: Chip = { ...l, left: l.size, jumped: false, joinedAt: at, seq: this.seq++, wantsCancel: false }
    if (l.cancelAfter !== undefined) chip.cancelAt = at + l.cancelAfter
    this.lanes(l.side)[l.lane].enqueue(chip)
    this.log.push({ type: 'enqueue', at, side: l.side, lane: l.lane, chip: l.id, by, points })
  }

  private chips(): { chip: Chip; side: Side; lane: number }[] {
    const out: { chip: Chip; side: Side; lane: number }[] = []
    for (const side of ['buy', 'sell'] as Side[]) this.lanes(side).forEach((l, lane) => { for (const chip of l) out.push({ chip, side, lane }) })
    return out
  }

  private nextCancelEvent(): { at: number; chip: Chip; side: Side; lane: number } | null {
    let best: { at: number; chip: Chip; side: Side; lane: number } | null = null
    for (const c of this.chips()) {
      const at = c.chip.wantsCancel ? c.chip.cancelBy : c.chip.cancelAt
      if (at !== undefined && (!best || at < best.at)) best = { at, ...c }
    }
    return best
  }

  private add(points: number) {
    this.score = Math.max(0, this.score + points)
  }

  /** Run the clock: arrivals, tray deadlines, cancels, patience, the auto-clerk. */
  advance(to: number): void {
    if (this.done) return
    for (;;) {
      if (this.done) return
      const lim = this.limits[this.nextLimit]
      const mkt = this.marketsIn[this.nextMarket]
      const news = this.news[this.nextNews]
      const limAt = lim ? lim.at + this.shift : Infinity
      const mktAt = mkt ? mkt.at + this.shift : Infinity
      const newsAt = news !== undefined ? news + this.shift : Infinity
      const exp = this.active.reduce<ActiveMarket | null>((b, a) => (!b || a.since < b.since ? a : b), null)
      const expAt = exp ? exp.since + this.def.patienceMs : Infinity
      const tk = this.tray.reduce<Ticket | null>((b, a) => (!b || a.by < b.by ? a : b), null)
      const tkAt = tk ? tk.by : Infinity
      const cx = this.nextCancelEvent()
      const cxAt = cx ? cx.at : Infinity
      const clerkAt = this.clerkNext
      const next = Math.min(limAt, mktAt, newsAt, expAt, tkAt, cxAt, clerkAt)
      if (next > to || next === Infinity) break
      this.t = next
      if (newsAt === next) {
        this.log.push({ type: 'news', at: next })
        this.nextNews++
      } else if (limAt === next) {
        this.nextLimit++
        if (!this.def.route || lim.direct) this.enqueue(lim, next, lim.at === 0 ? 'start' : lim.direct ? 'news' : 'auto')
        else {
          this.tray.push({ ...lim, since: next, by: next + this.def.trayMs })
          this.log.push({ type: 'ticket', at: next, chip: lim.id })
        }
      } else if (mktAt === next) {
        this.pending.push(mkt)
        this.nextMarket++
        this.activate(next)
      } else if (expAt === next) {
        const a = exp!
        this.log.push({ type: 'expire', at: next, market: a.id, left: a.left, points: POINTS.missed })
        this.missed++
        this.combo = 0
        this.add(POINTS.missed)
        this.active = this.active.filter((m) => m !== a)
        this.activate(next)
        this.checkDone(next)
      } else if (tkAt === next) {
        // Nobody routed it in time: it goes to its lane anyway, late.
        this.tray = this.tray.filter((x) => x !== tk)
        this.add(POINTS.late)
        this.enqueue(tk!, next, 'late', POINTS.late)
      } else if (cxAt === next) {
        const { chip, side, lane } = cx!
        if (!chip.wantsCancel) {
          chip.wantsCancel = true
          chip.cancelBy = next + this.def.cancelWindowMs
          this.log.push({ type: 'cancel-request', at: next, side, lane, chip: chip.id })
        } else {
          // The cancel was never processed: the order is pulled anyway, with a penalty.
          this.lanes(side)[lane].removeWhere((c) => c === chip)
          this.missedCancels++
          this.combo = 0
          this.add(POINTS.missedCancel)
          this.log.push({ type: 'cancel-miss', at: next, side, lane, chip: chip.id, points: POINTS.missedCancel })
        }
      } else {
        // The auto-clerk: a tiny matching engine. Best price, head of the lane, oldest order.
        this.clerkNext = next + CLERK_MS[this.upgrades.clerk]
        const a = this.active[0]
        const side = this.takeSide(a)
        if (a && side) {
          const best = this.bestLane(side)
          if (best >= 0) this.fill(next, a, side, best, this.pick(side, best)!, 'clerk')
        }
      }
    }
    this.t = Math.max(this.t, to)
    this.checkDone(to)
    if (to >= this.def.maxMs + this.shift) this.finish(this.def.maxMs + this.shift)
  }

  private checkDone(at: number) {
    if (this.def.endless) {
      if (this.missed >= ENDLESS_LIVES) this.finish(at)
      return
    }
    if (this.nextMarket >= this.marketsIn.length && this.active.length === 0 && this.pending.length === 0) this.finish(at)
  }

  /**
   * The player taps a chip to fill a market order (the oldest one unless
   * `market` is given). Returns the fill, or null if nothing could trade.
   */
  tap(at: number, lane?: number, id?: number, market?: number): Fill | null {
    this.advance(at)
    if (this.done) return null
    const a = market === undefined ? this.active[0] : this.active.find((m) => m.id === market)
    if (!a) return null
    const side = this.takeSide(a)!
    const best = this.bestLane(side)
    if (best < 0) return null
    const ln = lane ?? best
    const line = this.lanes(side)[ln]
    if (!line || line.size === 0) return null
    const chip = id === undefined ? this.pick(side, ln)! : line.toArray().find((c) => c.id === id)
    if (!chip) return null
    this.inputs.push({ kind: 'tap', at, market, lane, id })
    return this.fill(at, a, side, ln, chip, 'player')
  }

  private fill(at: number, a: ActiveMarket, side: Side, ln: number, chip: Chip, by: 'player' | 'clerk'): Fill {
    const line = this.lanes(side)[ln]
    const best = this.bestLane(side)
    const head = this.lanes(side)[best].peek()!
    const priceOk = ln === best
    const timeOk = chip === this.pick(side, ln)
    const ok = priceOk && timeOk
    const fair = priceOk && chip === head
    const mistake: Mistake | undefined = !priceOk ? 'price' : !timeOk ? 'jump' : undefined

    let points: number
    if (by === 'clerk') {
      points = POINTS.clerk
      this.clerkFills++
    } else if (ok) {
      points = POINTS.fill * multiplier(this.combo)
      this.combo++
      this.bestCombo = Math.max(this.bestCombo, this.combo)
    } else {
      points = POINTS.mistake
      this.combo = 0
      this.mistakes++
      // Everyone ahead of the chip that jumped the queue saw it happen.
      for (const c of line) {
        if (c === chip) break
        c.jumped = true
      }
      if (mistake === 'price') for (const c of this.lanes(side)[best]) c.jumped = true
    }
    this.add(points)
    this.fills++
    if (fair) this.fairFills++

    const qty = Math.min(chip.left, a.left)
    chip.left -= qty
    a.left -= qty

    let op: Fill['op'] = 'partial'
    if (chip.left === 0) {
      if (line.peek() === chip) {
        line.dequeue()
        op = 'dequeue'
      } else if (line.peekTail() === chip) {
        line.popTail()
        op = 'pop'
      } else {
        line.removeWhere((c) => c === chip)
        op = 'cut'
      }
      this.usedUp.push({ seq: chip.seq, id: chip.id, wait: at - chip.joinedAt, lane: `${side}${ln}` })
    }
    const fill: Fill = { type: 'fill', at, market: a.id, side, lane: ln, price: this.prices(side)[ln], chip: chip.id, qty, ok, fair, mistake, points, op, combo: this.combo, by }
    this.log.push(fill)
    if (a.left === 0) {
      this.log.push({ type: 'done-market', at, market: a.id })
      this.active = this.active.filter((m) => m !== a)
      this.activate(at)
    }
    this.checkDone(at)
    return fill
  }

  /** Drop a tray ticket on a lane. Right price: it joins the tail. Wrong: a mistake, and it stays in the tray. */
  route(at: number, id: number, side: Side, lane: number): MatchEvent | null {
    this.advance(at)
    if (this.done) return null
    const tk = this.tray.find((x) => x.id === id)
    if (!tk || !this.lanes(side)[lane]) return null
    this.inputs.push({ kind: 'route', at, id, side, lane })
    if (tk.side === side && tk.lane === lane) {
      this.tray = this.tray.filter((x) => x !== tk)
      this.routed++
      this.add(POINTS.route)
      this.enqueue(tk, at, 'player', POINTS.route)
    } else {
      this.misroutes++
      this.mistakes++
      this.combo = 0
      this.add(POINTS.misroute)
      this.log.push({ type: 'misroute', at, side, lane, chip: id, points: POINTS.misroute })
    }
    return this.log[this.log.length - 1]
  }

  /** Process a chip's cancel: take it out of its lane, wherever it stands. */
  cancel(at: number, id: number): MatchEvent | null {
    this.advance(at)
    if (this.done) return null
    const c = this.chips().find((x) => x.chip.id === id)
    if (!c || !c.chip.wantsCancel) return null
    this.inputs.push({ kind: 'cancel', at, id })
    const line = this.lanes(c.side)[c.lane]
    const op = line.peek() === c.chip ? 'dequeue' : line.peekTail() === c.chip ? 'pop' : 'cut'
    line.removeWhere((x) => x === c.chip)
    this.cancels++
    this.add(POINTS.cancel)
    const ev: MatchEvent = { type: 'cancel', at, side: c.side, lane: c.lane, chip: id, op, points: POINTS.cancel }
    this.log.push(ev)
    return ev
  }

  /** Hold back new arrivals for haltMs, at a points cost. Then it cools down. */
  halt(at: number): MatchEvent | null {
    this.advance(at)
    if (!this.canHalt()) return null
    this.inputs.push({ kind: 'halt', at })
    this.shift += this.def.haltMs
    this.haltUntil = at + this.def.haltMs
    this.haltReadyAt = at + this.def.haltCooldownMs
    // Tray deadlines and cancel windows wait too.
    for (const tk of this.tray) tk.by += this.def.haltMs
    for (const { chip } of this.chips()) {
      if (chip.cancelAt !== undefined) chip.cancelAt += this.def.haltMs
      if (chip.cancelBy !== undefined) chip.cancelBy += this.def.haltMs
    }
    this.add(POINTS.halt)
    const ev: MatchEvent = { type: 'halt', at, until: this.haltUntil, points: POINTS.halt }
    this.log.push(ev)
    return ev
  }

  /** Mood of a resting chip's trader. */
  mood(c: Chip, now = this.t): 'happy' | 'meh' | 'angry' {
    if (c.jumped) return 'angry'
    return now - c.joinedAt > 14_000 ? 'meh' : 'happy'
  }

  /** Every fill so far, oldest first (the trade tape). */
  tape(): Fill[] {
    return this.log.filter((e): e is Fill => e.type === 'fill')
  }

  private finish(at: number) {
    if (this.done) return
    this.done = true
    this.endAt = at
  }

  result(): Result {
    const fairness = this.fills === 0 ? 1 : this.fairFills / this.fills
    const allMarkets = this.def.endless || (this.nextMarket >= this.marketsIn.length && this.active.length === 0 && this.pending.length === 0)
    let stars = allMarkets ? 1 : 0
    if (allMarkets && fairness >= 0.9 && this.missed <= 1) stars++
    if (allMarkets && this.def.target > 0 && this.score >= this.def.target) stars++
    return {
      score: this.score,
      stars,
      fairness,
      mistakes: this.mistakes,
      bestCombo: this.bestCombo,
      missed: this.missed,
      longestWait: this.usedUp.reduce((m, u) => Math.max(m, u.wait), 0),
      jumped: jumpedCount(this.usedUp.map((u) => ({ id: u.seq, lane: u.lane }))),
      order: this.usedUp.map((u) => u.id),
      routed: this.routed,
      misroutes: this.misroutes,
      cancels: this.cancels,
      missedCancels: this.missedCancels,
      clerkFills: this.clerkFills,
    }
  }
}

/** Chips used up while an older chip in the same lane was still resting (ids in joining order). */
export function jumpedCount(used: { id: number; lane: string }[]): number {
  let n = 0
  const minAfter = new Map<string, number>()
  for (let i = used.length - 1; i >= 0; i--) {
    const { id, lane } = used[i]
    const m = minAfter.get(lane) ?? Infinity
    if (id > m) n++
    minAfter.set(lane, Math.min(m, id))
  }
  return n
}

/** Rebuild a game from its input log. Same inputs, same game. */
export function replay(def: LevelDef, inputs: Input[], until?: number, policy?: Priority, upgrades?: Upgrades): Match {
  const m = new Match(def, policy, upgrades)
  for (const i of inputs) {
    if (i.kind === 'tap') m.tap(i.at, i.lane, i.id, i.market)
    else if (i.kind === 'route') m.route(i.at, i.id, i.side, i.lane)
    else if (i.kind === 'cancel') m.cancel(i.at, i.id)
    else m.halt(i.at)
  }
  if (until !== undefined) m.advance(until)
  return m
}

/**
 * Play a level automatically under a rule, acting every `stepMs`: route
 * every ticket to its price, process every cancel, and fill each waiting
 * market order once from the chip the rule picks at the best price. Used to
 * compare FIFO and LIFO on the same orders with the same timing.
 */
export function autoplay(def: LevelDef, policy: Priority, stepMs = 400, upgrades?: Upgrades): Match {
  const m = new Match(def, policy, upgrades)
  let t = 0
  while (!m.done && t < m.def.maxMs + m.shift) {
    t += stepMs
    m.advance(t)
    for (const tk of [...m.tray]) m.route(t, tk.id, tk.side, tk.lane)
    for (const side of ['buy', 'sell'] as Side[]) for (const l of m.lanes(side)) for (const c of l.toArray()) if (c.wantsCancel) m.cancel(t, c.id)
    for (const a of [...m.active]) m.tap(t, undefined, undefined, a.id)
  }
  m.advance(Math.max(t, m.t))
  return m
}
