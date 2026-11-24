import { describe, expect, it } from 'vitest'
import { Line } from './line'
import { ENDLESS, ENDLESS_LIVES, LEVELS, scriptFor, withDifficulty, type LevelDef } from './levels'
import { CLERK_MS, Match, autoplay, jumpedCount, replay, type Input } from './match'

const level = (id: number) => LEVELS.find((l) => l.id === id)!

/** A small, fast level: chips at the start only, a market order every 100 ms after 1.2 s. */
const tiny = (over: Partial<LevelDef> = {}): LevelDef => ({
  ...level(1),
  initial: 5,
  limits: 0,
  markets: 5,
  marketGap: [100, 100],
  marketSize: [1, 1],
  limitSize: [1, 1],
  patienceMs: 60_000,
  ...over,
})

/** Two ask lanes, routing on, nothing resting yet. */
const routing = (over: Partial<LevelDef> = {}): LevelDef =>
  tiny({ asks: [101, 102, 103], route: true, initial: 0, limits: 6, limitGap: [100, 100], markets: 1, trayMs: 5000, ...over })

describe('Line (one price level)', () => {
  it('is first in, first out', () => {
    const q = new Line<number>()
    ;[1, 2, 3].forEach((n) => q.enqueue(n))
    expect([q.dequeue(), q.dequeue(), q.dequeue()]).toEqual([1, 2, 3])
  })

  it('takes an item out of the middle and keeps the rest in order', () => {
    const q = new Line<number>()
    ;[1, 2, 3, 4].forEach((n) => q.enqueue(n))
    expect(q.removeWhere((n) => n === 2)).toBe(2)
    expect(q.toArray()).toEqual([1, 3, 4])
  })
})

describe('FIFO in one lane', () => {
  it('fills chips in arrival order', () => {
    const m = new Match(tiny())
    m.advance(3000)
    for (let i = 0; i < 5; i++) m.tap(3000 + i)
    const r = m.result()
    expect(r.order).toEqual([1, 2, 3, 4, 5])
    expect(r.fairness).toBe(1)
    expect(m.done).toBe(true)
  })

  it('punishes a queue jump and angers the chips it skipped', () => {
    const m = new Match(tiny())
    m.advance(3000)
    const f = m.tap(3000, 0, 3)!
    expect(f).toMatchObject({ ok: false, fair: false, mistake: 'jump', op: 'cut' })
    expect(f.points).toBeLessThan(0)
    const [c1, c2, c4] = m.asks[0].toArray()
    expect([c1.jumped, c2.jumped, c4.jumped]).toEqual([true, true, false])
    expect(m.mood(c1)).toBe('angry')
  })

  it('does nothing without a market order to fill', () => {
    expect(new Match(tiny()).tap(500)).toBeNull()
  })

  it('builds a combo multiplier on correct fills', () => {
    const m = new Match(tiny({ initial: 9, markets: 9 }))
    m.advance(3000)
    const pts = Array.from({ length: 9 }, (_, i) => m.tap(3000 + i)!.points)
    expect([pts[0], pts[4], pts[8]]).toEqual([10, 20, 30])
  })

  it('a market order that runs out of patience is missed', () => {
    const m = new Match(tiny({ patienceMs: 1000 }))
    m.advance(2500)
    expect(m.missed).toBe(1)
    expect(m.log.some((e) => e.type === 'expire')).toBe(true)
  })
})

describe('partial fills', () => {
  it('shrinks the head chip and keeps it at the head until it is used up', () => {
    const m = new Match(tiny({ initial: 2, markets: 3, limitSize: [3, 3], marketSize: [2, 2] }))
    m.advance(1300)
    expect(m.tap(1300)).toMatchObject({ chip: 1, qty: 2, op: 'partial' })
    expect(m.asks[0].peek()).toMatchObject({ id: 1, left: 1 })
    m.advance(1400)
    const b = m.tap(1400)!
    expect(b).toMatchObject({ chip: 1, qty: 1, op: 'dequeue' })
    expect(m.tap(1401)).toMatchObject({ chip: 2, qty: 1, op: 'partial', market: b.market })
  })
})

describe('routing new orders (enqueue)', () => {
  it('puts a ticket in the tray, and the right lane enqueues it at the tail', () => {
    const m = new Match(routing())
    m.advance(250)
    expect(m.tray.map((t) => t.id)).toEqual([1, 2])
    const t = m.tray[0]
    const ev = m.route(250, t.id, t.side, t.lane)
    expect(ev).toMatchObject({ type: 'enqueue', by: 'player', points: 5 })
    expect(m.lanes(t.side)[t.lane].peekTail()!.id).toBe(t.id)
    expect(m.tray).toHaveLength(1)
  })

  it('a wrong lane is a mistake and the ticket stays in the tray', () => {
    const m = new Match(routing())
    m.advance(150)
    const t = m.tray[0]
    const wrong = (t.lane + 1) % 3
    expect(m.route(150, t.id, t.side, wrong)).toMatchObject({ type: 'misroute', points: -15 })
    expect(m.tray[0].id).toBe(t.id)
    expect(m.lanes(t.side)[wrong].size).toBe(0)
    expect(m.result()).toMatchObject({ misroutes: 1, mistakes: 1 })
  })

  it('a ticket nobody routes joins its lane late, with a penalty', () => {
    const m = new Match(routing({ limits: 1, trayMs: 1000 }))
    m.advance(1200)
    expect(m.tray).toHaveLength(0)
    expect(m.log.find((e) => e.type === 'enqueue')).toMatchObject({ by: 'late', points: -5 })
  })
})

describe('cancels from the middle', () => {
  const cancelling = () => tiny({ initial: 0, limits: 4, limitGap: [10, 10], cancelShare: 1, cancelAfter: [500, 500], cancelWindowMs: 1000, markets: 1 })

  it('a chip asks to cancel, and the player takes it out of the middle', () => {
    const m = new Match(cancelling())
    m.advance(560)
    const lane = m.asks[0]
    expect(lane.toArray().every((c) => c.wantsCancel)).toBe(true)
    const ev = m.cancel(560, 2)
    expect(ev).toMatchObject({ type: 'cancel', op: 'cut', points: 10 })
    expect(lane.toArray().map((c) => c.id)).toEqual([1, 3, 4])
  })

  it('cancelling the head or the tail is a plain dequeue or pop', () => {
    const m = new Match(cancelling())
    m.advance(560)
    expect(m.cancel(560, 1)).toMatchObject({ op: 'dequeue' })
    expect(m.cancel(560, 4)).toMatchObject({ op: 'pop' })
  })

  it('a chip that is not cancelling cannot be cancelled', () => {
    const m = new Match(cancelling())
    m.advance(100)
    expect(m.cancel(100, 1)).toBeNull()
  })

  it('a cancel left too long is pulled with a penalty', () => {
    const m = new Match(cancelling())
    m.advance(1600)
    expect(m.missedCancels).toBe(4)
    expect(m.asks[0].size).toBe(0)
    expect(m.log.filter((e) => e.type === 'cancel-miss')).toHaveLength(4)
  })
})

describe('several market orders at once (price-time priority)', () => {
  const book = () => ({ ...level(3), route: false, limits: 0, initial: 18, marketGap: [400, 400] as [number, number], patienceMs: 60_000 })

  it('market orders arrive together, up to the number of slots', () => {
    const m = new Match(book())
    m.advance(1300)
    expect(m.active.length).toBeGreaterThanOrEqual(2)
    expect(m.active.length).toBeLessThanOrEqual(3)
  })

  it('the player picks which order to fill, and it takes the best price, head first', () => {
    const m = new Match(book())
    m.advance(1300)
    const last = m.active[m.active.length - 1]
    const side = m.takeSide(last)!
    const best = m.bestLane(side)
    const head = m.lanes(side)[best].peek()!.id
    expect(m.tap(1300, undefined, undefined, last.id)).toMatchObject({ ok: true, market: last.id, lane: best, chip: head })
  })

  it('a worse lane is a price violation', () => {
    const m = new Match(book())
    m.advance(1300)
    const a = m.active[0]
    const side = m.takeSide(a)!
    const worse = m.lanes(side).findIndex((l, i) => i > m.bestLane(side) && l.size > 0)
    expect(m.tap(1300, worse, undefined, a.id)).toMatchObject({ ok: false, mistake: 'price' })
  })

  it('a buy takes from the asks at ask prices, a sell from the bids', () => {
    const m = autoplay(book(), 'fifo')
    for (const f of m.tape()) {
      const mk = m.marketsIn.find((x) => x.id === f.market)!
      expect(f.side).toBe(mk.side === 'buy' ? 'sell' : 'buy')
      expect(f.price > 100).toBe(f.side === 'sell')
    }
  })
})

describe('market events', () => {
  it('news brings five orders and three market orders at once', () => {
    const s = scriptFor(level(5))
    expect(s.news).toHaveLength(3)
    const t = s.news[0]
    expect(s.limits.filter((l) => l.at === t && l.direct).length).toBeGreaterThanOrEqual(5)
    expect(s.markets.filter((x) => x.at === t).length).toBeGreaterThanOrEqual(3)
  })

  it('Halt holds back arrivals, costs points, and cools down', () => {
    const def = level(5)
    const m = new Match(def)
    m.advance(8000)
    const before = m.upcoming(1)[0].at
    const ev = m.halt(8000)
    expect(ev).toMatchObject({ type: 'halt', until: 8000 + def.haltMs })
    expect(m.upcoming(1)[0].at).toBe(before + def.haltMs)
    expect(m.halt(9000)).toBeNull()
    m.advance(8000 + def.haltCooldownMs)
    expect(m.canHalt()).toBe(true)
  })
})

describe('auto-clerk (a small matching engine)', () => {
  it('fills the head of the best lane on its own timer', () => {
    const def = { ...level(5), route: false, bursts: 0, cancelShare: 0 }
    const m = new Match(def, 'fifo', { clerk: 1, extraLane: false, peek: false })
    m.advance(CLERK_MS[1] * 4)
    const clerk = m.tape().filter((f) => f.by === 'clerk')
    expect(clerk.length).toBeGreaterThan(0)
    for (const f of clerk) expect(f).toMatchObject({ ok: true, fair: true, points: 5 })
  })

  it('does nothing in levels without the shop', () => {
    const m = new Match(level(3), 'fifo', { clerk: 3, extraLane: true, peek: true })
    m.advance(20_000)
    expect(m.tape().some((f) => f.by === 'clerk')).toBe(false)
    expect(m.def.asks).toHaveLength(3)
  })

  it('a faster clerk fills more', () => {
    const def = { ...level(5), route: false }
    const slow = new Match(def, 'fifo', { clerk: 1, extraLane: false, peek: false })
    const fast = new Match(def, 'fifo', { clerk: 3, extraLane: false, peek: false })
    slow.advance(40_000)
    fast.advance(40_000)
    expect(fast.clerkFills).toBeGreaterThan(slow.clerkFills)
  })

  it('the extra lane adds one worse price on each side', () => {
    const m = new Match(level(5), 'fifo', { clerk: 0, extraLane: true, peek: false })
    expect(m.def.bids).toEqual([99, 98, 97, 96])
    expect(m.def.asks).toEqual([101, 102, 103, 104])
  })
})

describe('FIFO vs LIFO on the identical order sequence', () => {
  it('LIFO is less fair: it fills newer chips while older ones wait', () => {
    for (const id of [3, 4, 5]) {
      const fifo = autoplay(level(id), 'fifo').result()
      const lifo = autoplay(level(id), 'lifo').result()
      expect(fifo.fairness).toBe(1)
      expect(fifo.jumped).toBe(0)
      expect(lifo.fairness).toBeLessThan(0.8)
      expect(lifo.jumped).toBeGreaterThan(0)
    }
  })

  it('counts queue jumps per lane', () => {
    expect(jumpedCount([{ id: 3, lane: 'a' }, { id: 1, lane: 'a' }, { id: 2, lane: 'b' }])).toBe(1)
  })
})

describe('every level can be finished with three stars', () => {
  for (const def of LEVELS) {
    it(`level ${def.id}: ${def.name}`, () => {
      const r = autoplay(def, 'fifo').result()
      expect(r.missed).toBe(0)
      expect(r.stars).toBe(3)
    })
  }

  it('and on hard', () => {
    for (const def of LEVELS) expect(autoplay(withDifficulty(def, 'hard'), 'fifo').result().stars).toBeGreaterThanOrEqual(2)
  })

  it('endless ends after five missed orders', () => {
    const m = new Match(ENDLESS)
    m.advance(400_000)
    expect(m.done).toBe(true)
    expect(m.missed).toBe(ENDLESS_LIVES)
  })
})

describe('determinism', () => {
  it('the same seed deals the same orders', () => {
    expect(scriptFor(level(4))).toEqual(scriptFor(level(4)))
  })

  it('replaying the input log rebuilds the same game', () => {
    const def = level(5)
    const up = { clerk: 1, extraLane: true, peek: false }
    const m = new Match(def, 'fifo', up)
    for (let t = 1300; t < 50_000; t += 450) {
      m.advance(t)
      const k = Math.floor(t / 450) % 5
      if (k === 0 && m.tray[0]) m.route(t, m.tray[0].id, m.tray[0].side, (m.tray[0].lane + (t % 2)) % 3)
      else if (k === 1) {
        const c = [...m.bids, ...m.asks].flatMap((l) => l.toArray()).find((x) => x.wantsCancel)
        if (c) m.cancel(t, c.id)
      } else if (k === 2 && t > 20_000) m.halt(t)
      else m.tap(t, t % 3000 < 450 ? 1 : undefined, undefined, m.active[m.active.length - 1]?.id)
    }
    m.advance(50_000)
    const kinds = new Set(m.inputs.map((i: Input) => i.kind))
    expect(kinds).toEqual(new Set(['tap', 'route', 'cancel', 'halt']))
    const again = replay(def, m.inputs, 50_000, 'fifo', up)
    expect(again.result()).toEqual(m.result())
    expect(again.log).toEqual(m.log)
  })
})
