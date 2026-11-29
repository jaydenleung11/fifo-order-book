import { describe, expect, it } from 'vitest'
import { SCENARIOS, best, cancel, decode, emptySandbox, encode, fromOrders, levels, nextFill, setRule, submit } from './sandbox'

const ids = (s: ReturnType<typeof emptySandbox>) => s.orders.map((o) => `${o.id}:${o.qty}`)

describe('sandbox order book', () => {
  it('rests a limit order that cannot trade', () => {
    const r = submit(emptySandbox(), { side: 'buy', price: 99, qty: 3 })
    expect(r.fills).toEqual([])
    expect(r.rested).toMatchObject({ id: 1, side: 'buy', price: 99, qty: 3 })
    expect(best(r.state, 'buy')).toBe(99)
    expect(best(r.state, 'sell')).toBeNull()
  })

  it('FIFO fills the oldest order at a price first, with partial fills', () => {
    const s = fromOrders('fifo', [['sell', 101, 2], ['sell', 101, 1], ['sell', 101, 3]])
    const r = submit(s, { side: 'buy', qty: 4 })
    expect(r.fills.map((f) => [f.maker, f.qty])).toEqual([[1, 2], [2, 1], [3, 1]])
    expect(r.fills.every((f) => f.skipped.length === 0)).toBe(true)
    expect(ids(r.state)).toEqual(['3:2'])
  })

  it('LIFO fills the newest first and records who it went ahead of', () => {
    const s = fromOrders('lifo', [['sell', 101, 2], ['sell', 101, 1], ['sell', 101, 3]])
    const r = submit(s, { side: 'buy', qty: 3 })
    expect(r.fills.map((f) => f.maker)).toEqual([3])
    expect(r.fills[0].skipped).toEqual([1, 2])
    expect(ids(r.state)).toEqual(['1:2', '2:1'])
  })

  it('takes the better price before the earlier order', () => {
    const s = fromOrders('fifo', [['sell', 102, 2], ['sell', 101, 2]])
    expect(nextFill(s, { side: 'buy', qty: 1 })?.id).toBe(2)
    const sells = fromOrders('fifo', [['buy', 99, 1], ['buy', 100, 1]])
    expect(nextFill(sells, { side: 'sell', qty: 1 })?.id).toBe(2)
  })

  it('a market order walks the book and drops what nobody can fill', () => {
    const s = fromOrders('fifo', [['sell', 103, 5], ['sell', 102, 3], ['sell', 101, 2]])
    const r = submit(s, { side: 'buy', qty: 12 })
    expect(r.fills.map((f) => [f.price, f.qty])).toEqual([[101, 2], [102, 3], [103, 5]])
    expect(r.unfilled).toBe(2)
    expect(r.rested).toBeNull()
    expect(r.state.orders).toEqual([])
  })

  it('a crossing limit order trades up to its limit and rests the rest', () => {
    const s = fromOrders('fifo', [['buy', 100, 1], ['buy', 99, 2], ['buy', 98, 4]])
    const r = submit(s, { side: 'sell', price: 99, qty: 5 })
    expect(r.fills.map((f) => [f.price, f.qty])).toEqual([[100, 1], [99, 2]])
    expect(r.rested).toMatchObject({ side: 'sell', price: 99, qty: 2 })
    expect(best(r.state, 'sell')).toBe(99)
    expect(best(r.state, 'buy')).toBe(98)
  })

  it('cancels from anywhere, and the rule can change without touching the book', () => {
    const s = fromOrders('fifo', [['sell', 101, 1], ['sell', 101, 2], ['sell', 101, 1]])
    const c = cancel(s, 2)
    expect(ids(c)).toEqual(['1:1', '3:1'])
    expect(cancel(c, 2)).toBe(c)
    expect(nextFill(setRule(c, 'lifo'), { side: 'buy', qty: 1 })?.id).toBe(3)
    expect(setRule(c, 'fifo')).toBe(c)
  })

  it('lists levels top-down: asks high to low, then bids high to low', () => {
    const s = fromOrders('fifo', [['buy', 98, 1], ['sell', 101, 1], ['buy', 99, 1], ['sell', 103, 1]])
    expect(levels(s).map((l) => `${l.side}${l.price}`)).toEqual(['sell103', 'sell101', 'buy99', 'buy98'])
  })

  it('round-trips a book through a share string and rejects junk', () => {
    const s = fromOrders('lifo', [['sell', 101, 2], ['buy', 99, 3], ['sell', 101, 1]])
    const text = encode(s)
    expect(text).toBe('l.s101x2.b99x3.s101x1')
    expect(decode(text)).toEqual(s)
    for (const bad of ['', 'x.b1x1', 'f.b100', 'f.b100x0', 'f.<script>', 'f.b1000x1']) expect(decode(bad)).toBeNull()
  })

  it('every classroom scenario has something to trade against', () => {
    for (const sc of SCENARIOS) {
      if (sc.id === 'cancel') continue
      expect(nextFill(sc.book, sc.ticket)).not.toBeNull()
    }
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length)
  })
})
