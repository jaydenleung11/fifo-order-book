import { describe, expect, it } from 'vitest'
import { LEVELS } from './levels'
import { autoplay } from './match'
import { frameAt, record, sideBySide, tradeStep } from './replay'

const level = (id: number) => LEVELS.find((l) => l.id === id)!

describe('FIFO/LIFO replay recording', () => {
  it('plays exactly the same game as autoplay, for both rules', () => {
    for (const id of [1, 3, 5]) {
      for (const policy of ['fifo', 'lifo'] as const) {
        const { match, frames } = record(level(id), policy)
        expect(match.result()).toEqual(autoplay(level(id), policy).result())
        const last = frames[frames.length - 1]
        expect(last.fills).toBe(match.tape().length)
        // The frame tally of fills ahead of an older chip matches the engine's count of unfair fills.
        expect(last.fills - last.fairFills).toBe(match.tape().filter((f) => !f.fair).length)
      }
    }
  })

  it('FIFO never skips anyone; LIFO skips older chips and marks them', () => {
    const r = sideBySide(level(3))
    const fifoTrades = r.fifo.flatMap((f) => f.trades)
    const lifoTrades = r.lifo.flatMap((f) => f.trades)
    expect(fifoTrades.every((x) => x.skipped.length === 0)).toBe(true)
    const skips = lifoTrades.filter((x) => x.skipped.length > 0)
    expect(skips.length).toBeGreaterThan(0)
    // A chip LIFO went past shows as jumped while it is still waiting.
    const victim = skips[0].skipped[0]
    const after = r.lifo.find((f) => f.lanes.some((l) => l.chips.some((c) => c.id === victim && c.jumped)))
    expect(after).toBeDefined()
  })

  it('lines up both rules step by step and finds where they first differ', () => {
    const r = sideBySide(level(3))
    expect(r.firstDifference).toBeGreaterThan(0)
    const a = frameAt(r.fifo, r.firstDifference).trades.map((x) => x.chip)
    const b = frameAt(r.lifo, r.firstDifference).trades.map((x) => x.chip)
    expect(a).not.toEqual(b)
    // Before that step every trade was the same.
    for (let i = 0; i < r.firstDifference; i++) expect(frameAt(r.fifo, i).trades).toEqual(frameAt(r.lifo, i).trades)
    // Same orders, same timing: both books start identical.
    expect(r.fifo[0].lanes).toEqual(r.lifo[0].lanes)
  })

  it('steps to the next and previous trade', () => {
    const r = sideBySide(level(3))
    const first = tradeStep(r, 0, 1)
    expect(first).toBeGreaterThan(0)
    expect(r.fifo[first].trades.length + r.lifo[first].trades.length).toBeGreaterThan(0)
    expect(tradeStep(r, first, -1)).toBe(first)
    const second = tradeStep(r, first, 1)
    expect(second).toBeGreaterThan(first)
    expect(tradeStep(r, second, -1)).toBe(first)
  })

  it('lists the book top-down: asks high to low, then bids high to low', () => {
    const [f] = record(level(3), 'fifo').frames
    const asks = f.lanes.filter((l) => l.side === 'sell').map((l) => l.price)
    const bids = f.lanes.filter((l) => l.side === 'buy').map((l) => l.price)
    expect(asks).toEqual([...asks].sort((x, y) => y - x))
    expect(bids).toEqual([...bids].sort((x, y) => y - x))
    expect(f.lanes.findIndex((l) => l.side === 'buy')).toBe(asks.length)
  })
})
