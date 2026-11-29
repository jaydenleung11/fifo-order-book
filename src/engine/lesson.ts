/**
 * Learn mode: seven short, untimed, scripted lessons. Pure and immutable:
 * act(state, action) returns the next state. A wrong choice returns the
 * same position with a one-sentence note on the rule, so the player
 * retries from exactly where they were.
 *
 * Each lane is one price on one side of the book: sellers wait on the ask
 * side, buyers on the bid side. Lessons 1-4 only have sellers, and an
 * incoming buyer takes shares from them; lesson 5 adds buyers, and an
 * incoming seller takes from the bids. Lesson 6 gives the incoming order a
 * limit: it trades only at its price or better, and whatever is left waits
 * in the book at the limit price. Lesson 7 cancels waiting orders, from
 * the middle of a line as well as the front.
 */
export type Side = 'ask' | 'bid'

export interface Person {
  /** Arrival number: a smaller number arrived earlier. */
  id: number
  name: string
  shares: number
  look: number
  /** Limit price, for lessons that route by price. */
  price?: number
  /** Which side the person waits on (sellers: ask, the default). */
  side?: Side
}

export interface LessonLane {
  price: number
  /** Sellers (ask) or buyers (bid). Defaults to ask. */
  side?: Side
  people: Person[]
}

export type Prompt = 'arrive' | 'place' | 'route' | 'serve' | 'peek' | 'empty' | 'cancel' | 'done'

type Step =
  | { prompt: 'arrive'; person: Person }
  /**
   * Someone arrives to trade right away. `from: 'bid'` means a seller who takes from the buyers.
   * With a `limit`, they trade only at that price or better and the rest waits in the book.
   */
  | { prompt: 'serve'; want: number; from?: Side; limit?: number; who?: Who }
  /** Look at the front of a lane without serving anyone. */
  | { prompt: 'peek' }
  /** A buyer arrives while the line is empty: the only right move is to wait. */
  | { prompt: 'empty'; want: number }
  /** A waiting order (by arrival number) cancels: take it out of the line, wherever it is. */
  | { prompt: 'cancel'; id: number }

/** A named incoming order (limit order lessons). */
export interface Who {
  id: number
  name: string
  look: number
}

/** The person trading right now: a buyer takes from the asks, a seller from the bids. */
export interface Taker {
  want: number
  got: number
  /** Which side this person trades against. */
  from: Side
  /** Worst acceptable price: the most a buyer pays, the least a seller takes. */
  limit?: number
  who?: Who
}

export interface LessonState {
  lesson: number
  step: number
  prompt: Prompt
  lanes: LessonLane[]
  arriving: Person | null
  buyer: Taker | null
  /** Lane chosen for the next fill (lessons with several prices). */
  pickedLane: number | null
  note: { tone: 'ok' | 'bad'; text: string } | null
  /** The person a peek last looked at (nobody moved). */
  peeked: { lane: number; id: number } | null
  fills: { price: number; id: number; qty: number }[]
}

export type LessonAction =
  | { kind: 'arrive' }
  | { kind: 'place'; end: 'front' | 'back' }
  | { kind: 'route'; lane: number }
  | { kind: 'lane'; lane: number }
  | { kind: 'serve'; lane: number; id: number }
  | { kind: 'peek'; lane: number }
  | { kind: 'wait' }
  /** Leave what is left of a limit order waiting in the book at its limit price. */
  | { kind: 'rest' }
  /** Take a waiting order out of the line. */
  | { kind: 'cancel'; lane: number; id: number }

interface Script {
  title: string
  lanes: LessonLane[]
  steps: Step[]
  /** Shown when the lesson is done: the name for the rule they just used. */
  outro: string
}

const p = (id: number, name: string, shares: number, look: number, price?: number, side?: Side): Person => ({
  id,
  name,
  shares,
  look,
  ...(price ? { price } : {}),
  ...(side ? { side } : {}),
})

export const LESSONS: Script[] = [
  {
    title: 'One line',
    lanes: [{ price: 101, people: [p(1, 'Ana', 1, 0), p(2, 'Ben', 1, 3), p(3, 'Cara', 1, 6)] }],
    steps: [{ prompt: 'arrive', person: p(4, 'Dev', 1, 1) }, { prompt: 'serve', want: 1 }, { prompt: 'serve', want: 1 }],
    outro: 'First in, first out: FIFO. A line that works this way is a queue.',
  },
  {
    title: 'Partial fill',
    lanes: [{ price: 101, people: [p(1, 'Ana', 5, 2), p(2, 'Ben', 2, 5), p(3, 'Cara', 3, 7)] }],
    steps: [
      { prompt: 'serve', want: 2 },
      { prompt: 'serve', want: 2 },
    ],
    outro: 'A partial fill: part of an order trades, and the rest keeps its place in line.',
  },
  {
    title: 'Peek and empty',
    lanes: [{ price: 101, people: [p(1, 'Ana', 2, 3), p(2, 'Ben', 1, 0)] }],
    steps: [{ prompt: 'peek' }, { prompt: 'serve', want: 3 }, { prompt: 'empty', want: 1 }, { prompt: 'arrive', person: p(3, 'Dev', 1, 5) }, { prompt: 'serve', want: 1 }],
    outro: 'Peek looks at the front without removing anyone. An empty queue has no front: check before you serve.',
  },
  {
    title: 'Two prices',
    lanes: [
      { price: 101, people: [] },
      { price: 102, people: [p(1, 'Omar', 3, 4), p(2, 'Lena', 2, 1)] },
    ],
    steps: [{ prompt: 'arrive', person: p(3, 'Nia', 2, 6, 101) }, { prompt: 'serve', want: 4 }],
    outro: 'Best price first, then first in line: price-time priority. Each price is its own FIFO queue.',
  },
  {
    title: 'Bids and asks',
    lanes: [
      { price: 102, side: 'ask', people: [p(4, 'Omar', 2, 4, 102)] },
      { price: 100, side: 'bid', people: [p(1, 'Kim', 2, 2, 100, 'bid')] },
      { price: 99, side: 'bid', people: [p(2, 'Sam', 3, 7, 99, 'bid')] },
    ],
    steps: [
      { prompt: 'arrive', person: p(5, 'Tia', 2, 5, 100, 'bid') },
      { prompt: 'arrive', person: p(6, 'Lena', 1, 1, 102, 'ask') },
      { prompt: 'serve', want: 3, from: 'bid' },
    ],
    outro: 'Buyers wait on the bid side and sellers on the ask side. A seller trades with the highest bid first, a buyer with the lowest ask.',
  },
  {
    title: 'Limit orders',
    lanes: [
      { price: 103, side: 'ask', people: [p(4, 'Ivy', 2, 6, 103)] },
      { price: 102, side: 'ask', people: [p(2, 'Lena', 2, 1, 102)] },
      { price: 101, side: 'ask', people: [p(1, 'Omar', 1, 4, 101)] },
      { price: 100, side: 'bid', people: [p(3, 'Kim', 1, 2, 100, 'bid')] },
    ],
    steps: [
      { prompt: 'serve', want: 4, from: 'ask', limit: 102, who: { id: 5, name: 'Max', look: 3 } },
      { prompt: 'serve', want: 1, from: 'bid', limit: 102, who: { id: 6, name: 'Zoe', look: 7 } },
    ],
    outro: 'A limit order trades only at its price or better. Whatever is left waits in the book at that price, at the back of the line like everyone else.',
  },
  {
    title: 'Cancellations',
    lanes: [{ price: 101, people: [p(1, 'Ana', 2, 3), p(2, 'Ben', 1, 0), p(3, 'Cara', 3, 6), p(4, 'Dev', 1, 1)] }],
    steps: [
      { prompt: 'cancel', id: 2 },
      { prompt: 'serve', want: 3 },
      { prompt: 'cancel', id: 3 },
      { prompt: 'serve', want: 1 },
    ],
    outro:
      'A cancelled order just leaves, and everyone behind keeps their order. A plain queue can only remove from the front, so a real order book also needs a fast way to take an order out of the middle.',
  },
]

const cap = (t: string) => t[0].toUpperCase() + t.slice(1)
export const sideOf = (l: LessonLane): Side => l.side ?? 'ask'
const word = (side: Side) => (side === 'bid' ? 'buyers' : 'sellers')

function enter(s: LessonState): LessonState {
  const script = LESSONS[s.lesson - 1]
  const step = script.steps[s.step]
  if (!step) return { ...s, prompt: 'done', buyer: null, pickedLane: null }
  if (step.prompt === 'serve') {
    const buyer: Taker = { want: step.want, got: 0, from: step.from ?? 'ask' }
    if (step.limit !== undefined) Object.assign(buyer, { limit: step.limit, who: step.who })
    return { ...s, prompt: 'serve', buyer, pickedLane: null }
  }
  if (step.prompt === 'empty') return { ...s, prompt: 'empty', buyer: { want: step.want, got: 0, from: 'ask' }, pickedLane: null }
  if (step.prompt === 'peek') return { ...s, prompt: 'peek', buyer: null, pickedLane: null }
  if (step.prompt === 'cancel') return { ...s, prompt: 'cancel', buyer: null, pickedLane: null }
  return { ...s, prompt: 'arrive', buyer: null, pickedLane: null }
}

export function startLesson(n: number): LessonState {
  const script = LESSONS[n - 1]
  return enter({
    lesson: n,
    step: 0,
    prompt: 'arrive',
    lanes: script.lanes.map((l) => ({ ...l, people: l.people.map((x) => ({ ...x })) })),
    arriving: null,
    buyer: null,
    pickedLane: null,
    note: null,
    peeked: null,
    fills: [],
  })
}

const bad = (s: LessonState, text: string): LessonState => ({ ...s, note: { tone: 'bad', text } })

/** Is this price allowed by the taker's limit (at or below for a buyer, at or above for a seller)? */
export const inLimit = (b: Taker, price: number) => b.limit === undefined || (b.from === 'ask' ? price <= b.limit : price >= b.limit)

/** Add someone to the back of the lane for a side and price, opening that lane in book order if needed. */
function addToLane(lanes: LessonLane[], side: Side, price: number, who: Person): LessonLane[] {
  const at = lanes.findIndex((l) => sideOf(l) === side && l.price === price)
  if (at >= 0) return lanes.map((l, i) => (i === at ? { ...l, people: [...l.people, who] } : l))
  // Book order: asks from high to low, then bids from high to low.
  const rank = (l: LessonLane) => (sideOf(l) === 'ask' ? 0 : 1)
  const fresh: LessonLane = { price, side, people: [who] }
  const next = lanes.findIndex((l) => rank(l) > rank(fresh) || (rank(l) === rank(fresh) && l.price < price))
  return next < 0 ? [...lanes, fresh] : [...lanes.slice(0, next), fresh, ...lanes.slice(next)]
}

/** The best non-empty lane on a side: the lowest ask, or the highest bid. */
function best(s: LessonState, side: Side): number {
  let at = -1
  s.lanes.forEach((l, i) => {
    if (sideOf(l) !== side || l.people.length === 0) return
    if (at < 0 || (side === 'ask' ? l.price < s.lanes[at].price : l.price > s.lanes[at].price)) at = i
  })
  return at
}

/** The waiting person who cancels at a cancel step. */
export function cancelling(s: LessonState): Person | null {
  const step = LESSONS[s.lesson - 1].steps[s.step]
  if (s.prompt !== 'cancel' || step?.prompt !== 'cancel') return null
  for (const l of s.lanes) for (const x of l.people) if (x.id === step.id) return x
  return null
}

export function act(s: LessonState, a: LessonAction): LessonState {
  if (s.prompt === 'done') return s
  const step = LESSONS[s.lesson - 1].steps[s.step]

  if (a.kind === 'cancel') {
    const target = cancelling(s)
    const chosen = s.lanes[a.lane]?.people.find((x) => x.id === a.id)
    if (!target || !chosen) return s
    if (chosen !== target) return bad(s, `Only ${target.name} cancelled, so ${chosen.name} stays in line and keeps the same place.`)
    const lanes = s.lanes.map((l, i) => (i === a.lane ? { ...l, people: l.people.filter((x) => x.id !== a.id) } : l))
    const sold = s.fills.filter((x) => x.id === a.id).reduce((n, x) => n + x.qty, 0)
    const text = sold
      ? `${target.name} already sold ${sold}, and that trade stands; only the ${target.shares} still waiting ${target.shares === 1 ? 'is' : 'are'} cancelled.`
      : `${target.name}'s order is cancelled and leaves the line. Everyone behind moves up, in the same order.`
    return enter({ ...s, lanes, step: s.step + 1, peeked: null, note: { tone: 'ok', text } })
  }
  if (s.prompt === 'cancel') return s

  if (a.kind === 'peek') {
    const line = s.lanes[a.lane]
    if (!line) return s
    if (line.people.length === 0) return bad(s, 'The line is empty, so there is no front to peek at.')
    const front = line.people[0]
    const looked: LessonState = {
      ...s,
      peeked: { lane: a.lane, id: front.id },
      note: { tone: 'ok', text: `Peek: ${front.name} is at the front with ${front.shares} ${front.shares === 1 ? 'share' : 'shares'}, and nobody moved.` },
    }
    // Peeking is always allowed; it only moves the lesson on when a peek was asked for.
    return s.prompt === 'peek' ? enter({ ...looked, step: s.step + 1 }) : looked
  }

  if (a.kind === 'wait') {
    if (s.prompt === 'empty') return enter({ ...s, step: s.step + 1, note: { tone: 'ok', text: 'Right: an empty line has nobody to serve, so the buyer waits for a seller.' } })
    if (s.prompt === 'serve' || s.prompt === 'peek') return bad(s, `${s.lanes[0].people[0]?.name ?? 'Someone'} is waiting at the front, so there is no need to wait.`)
    return s
  }

  if (s.prompt === 'empty' && a.kind === 'serve') return bad(s, 'The line is empty, so there is no front to serve; the buyer has to wait.')
  if (s.prompt === 'peek' && a.kind === 'serve') {
    const front = s.lanes[a.lane]?.people[0]
    return bad(s, `Serving would take ${front?.name ?? 'them'} out of the line; a peek only looks at the front.`)
  }

  if (a.kind === 'arrive') {
    if (s.prompt !== 'arrive' || step.prompt !== 'arrive') return s
    const person = { ...step.person }
    return { ...s, arriving: person, prompt: s.lanes.length > 1 ? 'route' : 'place', note: null }
  }

  if (a.kind === 'place') {
    if (s.prompt !== 'place' || !s.arriving) return s
    const empty = s.lanes[0].people.length === 0
    if (a.end === 'front' && !empty) return bad(s, 'Stepping in at the front would push ahead of everyone already waiting, so new arrivals join the back.')
    const who = s.arriving
    const lanes = s.lanes.map((l, i) => (i === 0 ? { ...l, people: [...l.people, who] } : l))
    const text = empty ? `The line was empty, so ${who.name} is now both the front and the back.` : `${who.name} joins the back of the line.`
    return enter({ ...s, lanes, arriving: null, peeked: null, step: s.step + 1, note: { tone: 'ok', text } })
  }

  if (a.kind === 'route') {
    if (s.prompt !== 'route' || !s.arriving || !s.lanes[a.lane]) return s
    const who = s.arriving
    const side = who.side ?? 'ask'
    const lane = s.lanes[a.lane]
    const two = s.lanes.some((l) => sideOf(l) === 'bid')
    if (sideOf(lane) !== side)
      return bad(s, `${who.name} wants to ${side === 'bid' ? 'buy' : 'sell'}, so ${who.name} waits with the ${word(side)}, not the ${word(sideOf(lane))}.`)
    if (lane.price !== who.price)
      return bad(s, `${who.name} ${side === 'bid' ? 'bids' : 'is asking'} $${who.price}, so ${who.name} joins the $${who.price} line, not the $${lane.price} line.`)
    const lanes = s.lanes.map((l, i) => (i === a.lane ? { ...l, people: [...l.people, who] } : l))
    const where = two ? ` ${side}` : ''
    return enter({ ...s, lanes, arriving: null, step: s.step + 1, note: { tone: 'ok', text: `${who.name} joins the back of the $${who.price}${where} line.` } })
  }

  if (a.kind === 'rest') {
    const b = s.buyer
    if (s.prompt !== 'serve' || !b || b.limit === undefined || !b.who) return s
    const name = b.who.name
    const at = best(s, b.from)
    if (at >= 0 && inLimit(b, s.lanes[at].price)) {
      const there = s.lanes[at]
      return bad(s, `${there.people[0].name} still ${b.from === 'ask' ? 'sells' : 'buys'} at $${there.price}, inside ${name}'s limit, so ${name} trades there first.`)
    }
    const left = b.want - b.got
    const side: Side = b.from === 'ask' ? 'bid' : 'ask'
    const exists = s.lanes.some((l) => sideOf(l) === side && l.price === b.limit && l.people.length > 0)
    const lanes = addToLane(s.lanes, side, b.limit, { id: b.who.id, name, shares: left, look: b.who.look, price: b.limit, side })
    const text = `Nothing is left within $${b.limit}, so ${name}'s last ${left} ${exists ? 'joins the back of' : 'starts'} the $${b.limit} ${side} line.`
    return enter({ ...s, lanes, step: s.step + 1, pickedLane: null, peeked: null, note: { tone: 'ok', text } })
  }

  // Choosing a price lane (and, with 'serve', a person in it).
  if (s.prompt !== 'serve' || !s.buyer) return s
  const lane = a.lane
  const from = s.buyer.from
  const taker = s.buyer.who?.name ?? (from === 'bid' ? 'the seller' : 'the buyer')
  if (!s.lanes[lane]) return s
  if (s.lanes.length > 1) {
    if (sideOf(s.lanes[lane]) !== from)
      return bad(s, `A ${from === 'bid' ? 'seller' : 'buyer'} trades with the ${word(from)}, so pick a ${from} line, not one of the ${word(sideOf(s.lanes[lane]))}.`)
    if (s.lanes[lane].people.length === 0) return bad(s, `Nobody is ${from === 'bid' ? 'buying' : 'selling'} at $${s.lanes[lane].price} right now.`)
    if (!inLimit(s.buyer, s.lanes[lane].price))
      return bad(
        s,
        from === 'ask'
          ? `${taker} pays at most $${s.buyer.limit}, so the $${s.lanes[lane].price} sellers are too expensive.`
          : `${taker} wants at least $${s.buyer.limit}, so the $${s.lanes[lane].price} bid is too low.`,
      )
    const b = best(s, from)
    if (lane !== b) {
      const top = s.lanes[b].price
      const older = Math.min(...s.lanes[lane].people.map((x) => x.id)) < Math.min(...s.lanes[b].people.map((x) => x.id))
      const since = older ? `, even though the $${s.lanes[lane].price} ${word(from)} came earlier` : ''
      return bad(
        s,
        from === 'bid'
          ? `The seller gets more at $${top}, so the higher bid goes first${since}.`
          : `The buyer pays less at $${top}, so the cheaper line goes first${since}.`,
      )
    }
    if (a.kind === 'lane') return { ...s, pickedLane: lane, note: null }
  } else if (a.kind === 'lane') return s

  if (a.kind !== 'serve') return s
  const line = s.lanes[lane].people
  const front = line[0]
  const chosen = line.find((x) => x.id === a.id)
  if (!chosen) return s
  if (chosen !== front) {
    if (s.lesson === 2 && front.shares < LESSONS[1].lanes[0].people[0].shares)
      return bad(s, `${front.name} still has ${front.shares} shares to sell and keeps the place at the front.`)
    if (s.lanes.length > 1) return bad(s, `${front.name} came first at $${s.lanes[lane].price}, so ${front.name} goes before ${chosen.name}.`)
    return bad(s, `${front.name} has waited the longest, so the person at the front is served first.`)
  }

  const qty = Math.min(front.shares, s.buyer.want - s.buyer.got)
  const left = front.shares - qty
  const people = left > 0 ? [{ ...front, shares: left }, ...line.slice(1)] : line.slice(1)
  const lanes = s.lanes.map((l, i) => (i === lane ? { ...l, people } : l))
  const buyer = { ...s.buyer, got: s.buyer.got + qty }
  const fills = [...s.fills, { price: s.lanes[lane].price, id: front.id, qty }]
  const price = s.lanes.length > 1 ? ` at $${s.lanes[lane].price}` : ''
  const verb = from === 'bid' ? 'buys' : 'sells'
  const text =
    s.lesson === 1
      ? `${front.name} waited the longest, so ${front.name} is served first and leaves the line.`
      : left > 0
      ? `${front.name} ${verb} ${qty}${price} and still has ${left}, so ${front.name} stays at the front.`
      : `${front.name} ${verb} ${qty}${price} and leaves the line.`
  const next: LessonState = { ...s, lanes, buyer, fills, pickedLane: null, peeked: null }
  if (buyer.got < buyer.want) return { ...next, note: { tone: 'ok', text: `${text} ${cap(taker)} still wants ${buyer.want - buyer.got}.` } }
  return enter({ ...next, step: s.step + 1, note: { tone: 'ok', text } })
}
