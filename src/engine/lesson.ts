/**
 * Learn mode: four short, untimed, scripted lessons. Pure and immutable:
 * act(state, action) returns the next state. A wrong choice returns the
 * same position with a one-sentence note on the rule, so the player
 * retries from exactly where they were.
 *
 * Everyone in these lessons is selling; a buyer takes shares from them.
 * Lanes are listed best price first (lowest ask first).
 */
export interface Person {
  /** Arrival number: a smaller number arrived earlier. */
  id: number
  name: string
  shares: number
  look: number
  /** Asking price (lesson 3 routing). */
  price?: number
}

export interface LessonLane {
  price: number
  people: Person[]
}

export type Prompt = 'arrive' | 'place' | 'route' | 'serve' | 'peek' | 'empty' | 'done'

type Step =
  | { prompt: 'arrive'; person: Person }
  | { prompt: 'serve'; want: number }
  /** Look at the front of a lane without serving anyone. */
  | { prompt: 'peek' }
  /** A buyer arrives while the line is empty: the only right move is to wait. */
  | { prompt: 'empty'; want: number }

export interface LessonState {
  lesson: number
  step: number
  prompt: Prompt
  lanes: LessonLane[]
  arriving: Person | null
  buyer: { want: number; got: number } | null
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

interface Script {
  title: string
  lanes: LessonLane[]
  steps: Step[]
  /** Shown when the lesson is done: the name for the rule they just used. */
  outro: string
}

const p = (id: number, name: string, shares: number, look: number, price?: number): Person => ({ id, name, shares, look, ...(price ? { price } : {}) })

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
]

function enter(s: LessonState): LessonState {
  const script = LESSONS[s.lesson - 1]
  const step = script.steps[s.step]
  if (!step) return { ...s, prompt: 'done', buyer: null, pickedLane: null }
  if (step.prompt === 'serve') return { ...s, prompt: 'serve', buyer: { want: step.want, got: 0 }, pickedLane: null }
  if (step.prompt === 'empty') return { ...s, prompt: 'empty', buyer: { want: step.want, got: 0 }, pickedLane: null }
  if (step.prompt === 'peek') return { ...s, prompt: 'peek', buyer: null, pickedLane: null }
  return { ...s, prompt: 'arrive', buyer: null, pickedLane: null }
}

export function startLesson(n: number): LessonState {
  const script = LESSONS[n - 1]
  return enter({
    lesson: n,
    step: 0,
    prompt: 'arrive',
    lanes: script.lanes.map((l) => ({ price: l.price, people: l.people.map((x) => ({ ...x })) })),
    arriving: null,
    buyer: null,
    pickedLane: null,
    note: null,
    peeked: null,
    fills: [],
  })
}

const bad = (s: LessonState, text: string): LessonState => ({ ...s, note: { tone: 'bad', text } })
const best = (s: LessonState) => s.lanes.findIndex((l) => l.people.length > 0)

export function act(s: LessonState, a: LessonAction): LessonState {
  if (s.prompt === 'done') return s
  const step = LESSONS[s.lesson - 1].steps[s.step]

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
    if (s.lanes[a.lane].price !== who.price) return bad(s, `${who.name} is asking $${who.price}, so ${who.name} joins the $${who.price} line, not the $${s.lanes[a.lane].price} line.`)
    const lanes = s.lanes.map((l, i) => (i === a.lane ? { ...l, people: [...l.people, who] } : l))
    return enter({ ...s, lanes, arriving: null, step: s.step + 1, note: { tone: 'ok', text: `${who.name} joins the back of the $${who.price} line.` } })
  }

  // Choosing a price lane (and, with 'serve', a person in it).
  if (s.prompt !== 'serve' || !s.buyer) return s
  const lane = a.lane
  if (!s.lanes[lane]) return s
  if (s.lanes.length > 1) {
    if (s.lanes[lane].people.length === 0) return bad(s, `Nobody is selling at $${s.lanes[lane].price} right now.`)
    const b = best(s)
    if (lane !== b) {
      const cheap = s.lanes[b].price
      return bad(s, `The buyer pays less at $${cheap}, so the cheaper line goes first, even though the $${s.lanes[lane].price} sellers came earlier.`)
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
  const text =
    s.lesson === 1
      ? `${front.name} waited the longest, so ${front.name} is served first and leaves the line.`
      : left > 0
      ? `${front.name} sells ${qty}${price} and still has ${left}, so ${front.name} stays at the front.`
      : `${front.name} sells ${qty}${price} and leaves the line.`
  const next: LessonState = { ...s, lanes, buyer, fills, pickedLane: null, peeked: null }
  if (buyer.got < buyer.want) return { ...next, note: { tone: 'ok', text: `${text} The buyer still wants ${buyer.want - buyer.got}.` } }
  return enter({ ...next, step: s.step + 1, note: { tone: 'ok', text } })
}
