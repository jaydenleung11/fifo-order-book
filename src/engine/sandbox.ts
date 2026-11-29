import type { Priority, Side } from './types'

/**
 * The sandbox: a free order book with no clock and no score. Place limit and
 * market orders on either side, cancel any resting order, and switch the rule
 * between a queue (FIFO) and a stack (LIFO) at each price. Pure and immutable,
 * so the screen can undo by keeping old states.
 *
 * Matching is price first, then the rule: an incoming buy takes the cheapest
 * ask (and a sell the highest bid) up to its limit; within one price the
 * queue takes the oldest order and the stack the newest.
 */

export interface SbOrder {
  id: number
  side: Side
  price: number
  /** Shares still resting. */
  qty: number
  /** Shares when it was placed. */
  size: number
}

export interface SbTrade {
  /** The incoming order. */
  taker: number
  /** The resting order it traded with. */
  maker: number
  /** Side of the incoming order. */
  side: Side
  price: number
  qty: number
  /** Older orders at the same price still waiting when this one filled (LIFO only). */
  skipped: number[]
}

export interface Sandbox {
  rule: Priority
  /** Resting orders, oldest first. */
  orders: SbOrder[]
  /** Id for the next order. */
  next: number
  /** Every trade so far, oldest first. */
  tape: SbTrade[]
}

export interface Ticket {
  side: Side
  qty: number
  /** Limit price; leave out for a market order. */
  price?: number
}

export interface Level {
  side: Side
  price: number
  /** Oldest first. */
  orders: SbOrder[]
}

export const LIMITS = { minPrice: 1, maxPrice: 999, maxQty: 99, maxOrders: 60 }

export const emptySandbox = (rule: Priority = 'fifo'): Sandbox => ({ rule, orders: [], next: 1, tape: [] })

const opposite = (s: Side): Side => (s === 'buy' ? 'sell' : 'buy')
const reaches = (t: Ticket, price: number) => t.price === undefined || (t.side === 'buy' ? price <= t.price : price >= t.price)

/** Resting orders an incoming ticket could trade with, in the order it would take them. */
function queueFor(s: Sandbox, t: Ticket): SbOrder[] {
  const book = s.orders.filter((o) => o.side === opposite(t.side) && reaches(t, o.price))
  const prices = [...new Set(book.map((o) => o.price))].sort((a, b) => (t.side === 'buy' ? a - b : b - a))
  return prices.flatMap((p) => {
    const at = book.filter((o) => o.price === p)
    return s.rule === 'fifo' ? at : at.reverse()
  })
}

/** The resting order that would fill first, or null if nothing can trade. */
export function nextFill(s: Sandbox, t: Ticket): SbOrder | null {
  return queueFor(s, t)[0] ?? null
}

export interface Submitted {
  state: Sandbox
  id: number
  fills: SbTrade[]
  /** The part of a limit order left resting in the book. */
  rested: SbOrder | null
  /** Shares of a market order nobody was there to fill. */
  unfilled: number
}

export function submit(s: Sandbox, t: Ticket): Submitted {
  const qty = Math.max(1, Math.min(LIMITS.maxQty, Math.round(t.qty)))
  const price = t.price === undefined ? undefined : Math.max(LIMITS.minPrice, Math.min(LIMITS.maxPrice, Math.round(t.price)))
  const ticket: Ticket = { side: t.side, qty, price }
  const id = s.next
  let left = qty
  const fills: SbTrade[] = []
  const used = new Map<number, number>()
  for (const o of queueFor(s, ticket)) {
    if (left === 0) break
    const q = Math.min(left, o.qty)
    const skipped = s.orders.filter((x) => x.side === o.side && x.price === o.price && x.id < o.id && (used.get(x.id) ?? 0) < x.qty).map((x) => x.id)
    fills.push({ taker: id, maker: o.id, side: t.side, price: o.price, qty: q, skipped })
    used.set(o.id, q)
    left -= q
  }
  let orders = s.orders.map((o) => (used.has(o.id) ? { ...o, qty: o.qty - used.get(o.id)! } : o)).filter((o) => o.qty > 0)
  let rested: SbOrder | null = null
  if (price !== undefined && left > 0) {
    rested = { id, side: t.side, price, qty: left, size: qty }
    orders = [...orders, rested]
  }
  return {
    state: { ...s, orders, next: id + 1, tape: [...s.tape, ...fills] },
    id,
    fills,
    rested,
    unfilled: price === undefined ? left : 0,
  }
}

export function cancel(s: Sandbox, id: number): Sandbox {
  if (!s.orders.some((o) => o.id === id)) return s
  return { ...s, orders: s.orders.filter((o) => o.id !== id) }
}

export const setRule = (s: Sandbox, rule: Priority): Sandbox => (s.rule === rule ? s : { ...s, rule })

/** The book top-down: asks from the highest price, then bids from the highest. */
export function levels(s: Sandbox): Level[] {
  const out: Level[] = []
  for (const side of ['sell', 'buy'] as Side[]) {
    const prices = [...new Set(s.orders.filter((o) => o.side === side).map((o) => o.price))].sort((a, b) => b - a)
    for (const price of prices) out.push({ side, price, orders: s.orders.filter((o) => o.side === side && o.price === price) })
  }
  return out
}

export function best(s: Sandbox, side: Side): number | null {
  const ps = s.orders.filter((o) => o.side === side).map((o) => o.price)
  if (!ps.length) return null
  return side === 'buy' ? Math.max(...ps) : Math.min(...ps)
}

/**
 * A book as a short text for share links, e.g. "f.b100x3.s102x4": the rule,
 * then each resting order oldest first. Ids are renumbered from 1 on load.
 */
export function encode(s: Sandbox): string {
  return [s.rule === 'fifo' ? 'f' : 'l', ...s.orders.map((o) => `${o.side === 'buy' ? 'b' : 's'}${o.price}x${o.qty}`)].join('.')
}

/** Read a share string back; null if it is not one. Crossed orders are matched as they load. */
export function decode(text: string): Sandbox | null {
  const parts = text.trim().split('.')
  if (parts[0] !== 'f' && parts[0] !== 'l') return null
  let s = emptySandbox(parts[0] === 'f' ? 'fifo' : 'lifo')
  for (const p of parts.slice(1, LIMITS.maxOrders + 1)) {
    const m = /^([bs])(\d{1,3})x(\d{1,2})$/.exec(p)
    if (!m) return null
    const price = Number(m[2])
    const qty = Number(m[3])
    if (price < LIMITS.minPrice || qty < 1) return null
    s = submit(s, { side: m[1] === 'b' ? 'buy' : 'sell', price, qty }).state
  }
  return { ...s, tape: [] }
}

export function fromOrders(rule: Priority, list: [Side, number, number][]): Sandbox {
  let s = emptySandbox(rule)
  for (const [side, price, qty] of list) s = submit(s, { side, price, qty }).state
  return { ...s, tape: [] }
}

/** Ready-made books for teaching, each with something to try. */
export interface Scenario {
  id: string
  title: string
  /** What it shows. */
  idea: string
  /** What to do with it. */
  task: string
  /** The order to try, prefilled in the ticket. */
  ticket: Ticket
  book: Sandbox
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'time',
    title: 'First come, first served',
    idea: 'Three sellers ask the same price. The queue serves them in the order they arrived.',
    task: 'Buy 3 at market. Who sells first, and who is left?',
    ticket: { side: 'buy', qty: 3 },
    book: fromOrders('fifo', [['sell', 101, 2], ['sell', 101, 1], ['sell', 101, 3], ['buy', 99, 2]]),
  },
  {
    id: 'price',
    title: 'Price before time',
    idea: 'An older seller asks $102; a newer one asks $101. A better price beats an earlier arrival.',
    task: 'Buy 1 at market. Does the older order or the cheaper order fill?',
    ticket: { side: 'buy', qty: 1 },
    book: fromOrders('fifo', [['sell', 102, 2], ['sell', 101, 2], ['buy', 99, 3]]),
  },
  {
    id: 'walk',
    title: 'Walking the book',
    idea: 'A big market order uses up the best price, then moves to the next one.',
    task: 'Buy 6 at market. What prices does it pay?',
    ticket: { side: 'buy', qty: 6 },
    book: fromOrders('fifo', [['sell', 103, 5], ['sell', 102, 3], ['sell', 101, 2], ['buy', 100, 2], ['buy', 99, 4]]),
  },
  {
    id: 'stack',
    title: 'Queue or stack?',
    idea: 'The same three sellers as the first book, but the rule is a stack: the newest order trades first.',
    task: 'Buy 3 at market, then switch the rule to Queue, undo, and try again.',
    ticket: { side: 'buy', qty: 3 },
    book: fromOrders('lifo', [['sell', 101, 2], ['sell', 101, 1], ['sell', 101, 3], ['buy', 99, 2]]),
  },
  {
    id: 'cross',
    title: 'A limit order that crosses',
    idea: 'A sell limit at or below the best bid trades right away; whatever is left rests in the book.',
    task: 'Sell 5 with a limit of $99. How much trades, and where does the rest go?',
    ticket: { side: 'sell', qty: 5, price: 99 },
    book: fromOrders('fifo', [['buy', 100, 1], ['buy', 99, 2], ['buy', 98, 4], ['sell', 101, 3]]),
  },
  {
    id: 'cancel',
    title: 'Cancel from the middle',
    idea: 'Cancelling takes an order out from anywhere in the line, not just the front, and the rest keep their places.',
    task: 'Cancel #2, then buy 2 at market. Who fills now?',
    ticket: { side: 'buy', qty: 2 },
    book: fromOrders('fifo', [['sell', 101, 1], ['sell', 101, 2], ['sell', 101, 1], ['buy', 99, 2]]),
  },
]
