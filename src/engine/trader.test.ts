import { describe, expect, it } from 'vitest'
import { TraderGame, traderDef, traderReplay } from './trader'

describe('Trader mode: queue position', () => {
  it('a new order goes behind everyone at a better or equal price', () => {
    const g = new TraderGame(traderDef('buy'))
    const ahead = g.lanes[0].size + g.lanes[1].size + g.lanes[2].size
    g.place(0, 2, 3)
    expect(g.position()).toMatchObject({ rank: ahead + 1, ahead })
  })

  it('the best price lane starts empty: first in line', () => {
    const g = new TraderGame(traderDef('buy'))
    g.place(0, 0, 3)
    expect(g.position()).toMatchObject({ rank: 1, unitsAhead: 0 })
  })

  it('a newcomer at a better price goes ahead; one at the same price goes behind', () => {
    const g = new TraderGame(traderDef('buy'))
    g.place(0, 3, 2)
    let checked = 0
    for (const a of g.arrivals.filter((x) => x.at > 0)) {
      if (!g.open || g.done) break
      const before = g.position()!.rank
      g.advance(a.at)
      if (a.kind !== 'limit' || !g.open || g.arrivals.filter((x) => x.at === a.at).length > 1) continue
      // Lane 3 is the worst price, where the player's order rests.
      expect(g.position()!.rank).toBe(a.lane < 3 ? before + 1 : before)
      checked++
    }
    expect(checked).toBeGreaterThan(5)
  })

  it('fills move the order up the line until it trades', () => {
    const g = new TraderGame(traderDef('buy'))
    g.place(0, 1, 2)
    const start = g.position()!.unitsAhead
    g.advance(20_000)
    const p = g.position()
    expect(p === null || p.unitsAhead < start).toBe(true)
  })

  it('estimates time to fill from units ahead and the flow of market orders', () => {
    const g = new TraderGame(traderDef('buy'))
    g.place(0, 1, 2)
    const p = g.position()!
    expect(g.eta()).toBeCloseTo((p.unitsAhead + 2) / g.flow())
  })
})

describe('Trader mode: the result', () => {
  it('"now" trades at once at the other side’s price', () => {
    const g = new TraderGame(traderDef('buy'))
    g.now(0, 12)
    expect(g.done).toBe(true)
    expect(g.result()).toMatchObject({ filled: 12, avg: 101, stars: 1 })
  })

  it('whatever is left at the bell is filled at the late price', () => {
    const g = new TraderGame(traderDef('buy'))
    g.advance(60_000)
    expect(g.result()).toMatchObject({ filled: 12, avg: 103, late: 12 })
  })

  it('resting patiently at a good price beats paying up', () => {
    const def = traderDef('buy')
    const g = new TraderGame(def)
    // Keep a modest bid resting one level back; re-place as it fills.
    for (let t = 0; t <= 60_000 && !g.done; t += 250) {
      g.advance(t)
      if (!g.open && g.remaining() > 0) g.place(t, t < 40_000 ? 1 : 0, Math.min(4, g.remaining()))
    }
    g.advance(60_000)
    expect(g.result().edge).toBeGreaterThan(0)
    expect(g.result().stars).toBeGreaterThanOrEqual(2)
  })

  it('selling mirrors buying', () => {
    const g = new TraderGame(traderDef('sell'))
    g.now(0, 12)
    expect(g.result()).toMatchObject({ avg: 99, edge: -1 })
  })

  it('replay rebuilds the same session', () => {
    const def = traderDef('buy')
    const g = new TraderGame(def)
    g.place(1000, 1, 4)
    g.cancel(9000)
    g.place(9500, 0, 3)
    g.now(20_000, 2)
    g.advance(60_000)
    const again = traderReplay(def, g.inputs, 60_000)
    expect(again.log).toEqual(g.log)
    expect(again.result()).toEqual(g.result())
  })
})
