import { describe, expect, it } from 'vitest'
import { act, startLesson } from './lesson'

const names = (s: ReturnType<typeof startLesson>, lane = 0) => s.lanes[lane].people.map((p) => `${p.name}:${p.shares}`)

describe('Learn 1: one line', () => {
  it('a new arrival joins the back; the front is served first', () => {
    let s = startLesson(1)
    expect(s.prompt).toBe('arrive')
    s = act(s, { kind: 'arrive' })
    expect(s.prompt).toBe('place')
    s = act(s, { kind: 'place', end: 'back' })
    expect(names(s)).toEqual(['Ana:1', 'Ben:1', 'Cara:1', 'Dev:1'])
    expect(s.prompt).toBe('serve')
    s = act(s, { kind: 'serve', lane: 0, id: 1 })
    s = act(s, { kind: 'serve', lane: 0, id: 2 })
    expect(s.prompt).toBe('done')
    expect(names(s)).toEqual(['Cara:1', 'Dev:1'])
  })

  it('a wrong choice explains the rule and keeps the same position', () => {
    let s = act(startLesson(1), { kind: 'arrive' })
    const front = act(s, { kind: 'place', end: 'front' })
    expect(front.note?.tone).toBe('bad')
    expect(front.lanes).toEqual(s.lanes)
    expect(front.prompt).toBe('place')
    s = act(s, { kind: 'place', end: 'back' })
    const skip = act(s, { kind: 'serve', lane: 0, id: 3 })
    expect(skip.note).toMatchObject({ tone: 'bad', text: expect.stringContaining('Ana') })
    expect(skip.lanes).toEqual(s.lanes)
  })

  it('needs an explicit arrival first', () => {
    const s = startLesson(1)
    expect(act(s, { kind: 'serve', lane: 0, id: 1 })).toBe(s)
  })
})

describe('Learn 2: partial fill', () => {
  it('the front seller keeps the place with what is left', () => {
    let s = act(startLesson(2), { kind: 'serve', lane: 0, id: 1 })
    expect(names(s)).toEqual(['Ana:3', 'Ben:2', 'Cara:3'])
    expect(s.prompt).toBe('serve')
    const wrong = act(s, { kind: 'serve', lane: 0, id: 2 })
    expect(wrong.note).toMatchObject({ tone: 'bad', text: expect.stringContaining('still has 3') })
    s = act(s, { kind: 'serve', lane: 0, id: 1 })
    expect(names(s)).toEqual(['Ana:1', 'Ben:2', 'Cara:3'])
    expect(s.prompt).toBe('done')
  })
})

describe('Learn 4: two price lanes', () => {
  const routed = () => act(act(startLesson(4), { kind: 'arrive' }), { kind: 'route', lane: 0 })

  it('routes the arrival to the lane for its price', () => {
    const s = act(startLesson(4), { kind: 'arrive' })
    expect(s.prompt).toBe('route')
    const wrong = act(s, { kind: 'route', lane: 1 })
    expect(wrong.note?.tone).toBe('bad')
    expect(wrong.lanes).toEqual(s.lanes)
    const ok = act(s, { kind: 'route', lane: 0 })
    expect(names(ok, 0)).toEqual(['Nia:2'])
    expect(ok.buyer).toEqual({ want: 4, got: 0, from: 'ask' })
  })

  it('fills 2 at $101, then 2 at $102 from the older seller, leaving 1 at the front', () => {
    let s = routed()
    // The older $102 sellers do not beat a better price.
    expect(act(s, { kind: 'lane', lane: 1 }).note?.tone).toBe('bad')
    s = act(s, { kind: 'lane', lane: 0 })
    expect(s.pickedLane).toBe(0)
    s = act(s, { kind: 'serve', lane: 0, id: 3 })
    expect(s.buyer).toEqual({ want: 4, got: 2, from: 'ask' })
    s = act(s, { kind: 'lane', lane: 1 })
    // FIFO within the $102 lane: Omar before Lena.
    const lena = act(s, { kind: 'serve', lane: 1, id: 2 })
    expect(lena.note).toMatchObject({ tone: 'bad', text: expect.stringContaining('Omar came first') })
    s = act(s, { kind: 'serve', lane: 1, id: 1 })
    expect(s.fills).toEqual([
      { price: 101, id: 3, qty: 2 },
      { price: 102, id: 1, qty: 2 },
    ])
    expect(names(s, 0)).toEqual([])
    expect(names(s, 1)).toEqual(['Omar:1', 'Lena:2'])
    expect(s.prompt).toBe('done')
  })

  it('an empty lane cannot be chosen', () => {
    let s = routed()
    s = act(act(s, { kind: 'lane', lane: 0 }), { kind: 'serve', lane: 0, id: 3 })
    const empty = act(s, { kind: 'lane', lane: 0 })
    expect(empty.note).toMatchObject({ tone: 'bad', text: expect.stringContaining('Nobody') })
  })
})

describe('Learn 3: peek and empty', () => {
  it('peek looks at the front without moving anyone', () => {
    const s = startLesson(3)
    expect(s.prompt).toBe('peek')
    const served = act(s, { kind: 'serve', lane: 0, id: 1 })
    expect(served.note).toMatchObject({ tone: 'bad', text: expect.stringContaining('only looks') })
    expect(served.lanes).toEqual(s.lanes)
    const peeked = act(s, { kind: 'peek', lane: 0 })
    expect(peeked.note).toMatchObject({ tone: 'ok', text: expect.stringContaining('Ana is at the front with 2 shares') })
    expect(peeked.peeked).toEqual({ lane: 0, id: 1 })
    expect(peeked.lanes).toEqual(s.lanes)
    expect(peeked.prompt).toBe('serve')
  })

  it('an empty line has no front: the buyer waits, then the first arrival is front and back', () => {
    let s = act(startLesson(3), { kind: 'peek', lane: 0 })
    s = act(s, { kind: 'serve', lane: 0, id: 1 })
    s = act(s, { kind: 'serve', lane: 0, id: 2 })
    expect(names(s)).toEqual([])
    expect(s.prompt).toBe('empty')
    expect(act(s, { kind: 'peek', lane: 0 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('no front') })
    expect(act(s, { kind: 'serve', lane: 0, id: 1 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('has to wait') })
    s = act(s, { kind: 'wait' })
    expect(s.prompt).toBe('arrive')
    s = act(act(s, { kind: 'arrive' }), { kind: 'place', end: 'front' })
    expect(s.note).toMatchObject({ tone: 'ok', text: expect.stringContaining('both the front and the back') })
    expect(names(s)).toEqual(['Dev:1'])
    s = act(s, { kind: 'serve', lane: 0, id: 3 })
    expect(s.prompt).toBe('done')
  })

  it('waiting is wrong while someone is at the front', () => {
    const s = act(startLesson(3), { kind: 'peek', lane: 0 })
    expect(act(s, { kind: 'wait' }).note?.tone).toBe('bad')
  })
})

describe('Learn 5: bids and asks', () => {
  // Lanes: 0 = $102 ask, 1 = $100 bid, 2 = $99 bid.
  it('routes buyers to the bids and sellers to the asks', () => {
    let s = act(startLesson(5), { kind: 'arrive' })
    expect(s.prompt).toBe('route')
    expect(act(s, { kind: 'route', lane: 0 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('waits with the buyers') })
    expect(act(s, { kind: 'route', lane: 2 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('$100 line') })
    s = act(s, { kind: 'route', lane: 1 })
    expect(names(s, 1)).toEqual(['Kim:2', 'Tia:2'])
    s = act(s, { kind: 'arrive' })
    expect(act(s, { kind: 'route', lane: 1 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('waits with the sellers') })
    s = act(s, { kind: 'route', lane: 0 })
    expect(names(s, 0)).toEqual(['Omar:2', 'Lena:1'])
    expect(s.buyer).toEqual({ want: 3, got: 0, from: 'bid' })
  })

  it('an incoming seller trades with the highest bid, first come first served', () => {
    let s = startLesson(5)
    s = act(act(s, { kind: 'arrive' }), { kind: 'route', lane: 1 })
    s = act(act(s, { kind: 'arrive' }), { kind: 'route', lane: 0 })
    expect(act(s, { kind: 'lane', lane: 0 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('trades with the buyers') })
    expect(act(s, { kind: 'lane', lane: 2 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('higher bid goes first') })
    s = act(s, { kind: 'lane', lane: 1 })
    expect(act(s, { kind: 'serve', lane: 1, id: 5 }).note?.text).toContain('Kim came first')
    s = act(s, { kind: 'serve', lane: 1, id: 1 })
    s = act(act(s, { kind: 'lane', lane: 1 }), { kind: 'serve', lane: 1, id: 5 })
    expect(s.fills).toEqual([
      { price: 100, id: 1, qty: 2 },
      { price: 100, id: 5, qty: 1 },
    ])
    expect(names(s, 1)).toEqual(['Tia:1'])
    expect(names(s, 2)).toEqual(['Sam:3'])
    expect(s.prompt).toBe('done')
  })
})

describe('Learn 6: limit orders', () => {
  // Lanes: 0 = $103 ask, 1 = $102 ask, 2 = $101 ask, 3 = $100 bid.
  const serve = (s: ReturnType<typeof startLesson>, lane: number, id: number) => act(act(s, { kind: 'lane', lane }), { kind: 'serve', lane, id })

  it('a buyer with a limit trades up to the limit, then the rest waits as a bid', () => {
    let s = startLesson(6)
    expect(s.buyer).toMatchObject({ want: 4, limit: 102, from: 'ask', who: { name: 'Max' } })
    // Resting too early is wrong while asks inside the limit remain.
    expect(act(s, { kind: 'rest' }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('Omar still sells at $101') })
    s = serve(s, 2, 1)
    s = serve(s, 1, 2)
    expect(s.buyer).toMatchObject({ got: 3 })
    // $103 is beyond Max's limit.
    expect(act(s, { kind: 'lane', lane: 0 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('pays at most $102') })
    s = act(s, { kind: 'rest' })
    expect(s.note).toMatchObject({ tone: 'ok', text: expect.stringContaining('starts the $102 bid line') })
    expect(s.lanes.map((l) => `${l.side}${l.price}`)).toEqual(['ask103', 'ask102', 'ask101', 'bid102', 'bid100'])
    expect(names(s, 3)).toEqual(['Max:1'])
    expect(s.fills).toEqual([
      { price: 101, id: 1, qty: 1 },
      { price: 102, id: 2, qty: 2 },
    ])
  })

  it('the waiting limit order is the best bid for the next seller', () => {
    let s = startLesson(6)
    s = act(serve(serve(s, 2, 1), 1, 2), { kind: 'rest' })
    expect(s.buyer).toMatchObject({ want: 1, limit: 102, from: 'bid', who: { name: 'Zoe' } })
    expect(act(s, { kind: 'lane', lane: 4 }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('wants at least $102') })
    expect(act(s, { kind: 'rest' }).note).toMatchObject({ tone: 'bad', text: expect.stringContaining('Max still buys at $102') })
    s = serve(s, 3, 5)
    expect(names(s, 3)).toEqual([])
    expect(s.prompt).toBe('done')
  })
})

describe('Learn 7: cancellations', () => {
  it('a cancel removes one order from the middle and keeps everyone else in order', () => {
    let s = startLesson(7)
    expect(s.prompt).toBe('cancel')
    const wrong = act(s, { kind: 'cancel', lane: 0, id: 1 })
    expect(wrong.note).toMatchObject({ tone: 'bad', text: expect.stringContaining('Only Ben cancelled') })
    expect(wrong.lanes).toEqual(s.lanes)
    // Serving is not a choice at a cancel step.
    expect(act(s, { kind: 'serve', lane: 0, id: 1 })).toBe(s)
    s = act(s, { kind: 'cancel', lane: 0, id: 2 })
    expect(names(s)).toEqual(['Ana:2', 'Cara:3', 'Dev:1'])
    expect(s.prompt).toBe('serve')
    s = act(s, { kind: 'serve', lane: 0, id: 1 })
    // Cara moved up but is still ahead of Dev.
    expect(act(s, { kind: 'serve', lane: 0, id: 4 }).note?.tone).toBe('bad')
    s = act(s, { kind: 'serve', lane: 0, id: 3 })
    expect(names(s)).toEqual(['Cara:2', 'Dev:1'])
    expect(s.prompt).toBe('cancel')
  })

  it('cancelling a partly filled order keeps the trade that already happened', () => {
    let s = act(startLesson(7), { kind: 'cancel', lane: 0, id: 2 })
    s = act(act(s, { kind: 'serve', lane: 0, id: 1 }), { kind: 'serve', lane: 0, id: 3 })
    s = act(s, { kind: 'cancel', lane: 0, id: 3 })
    expect(s.note).toMatchObject({ tone: 'ok', text: expect.stringContaining('Cara already sold 1') })
    expect(names(s)).toEqual(['Dev:1'])
    s = act(s, { kind: 'serve', lane: 0, id: 4 })
    expect(s.prompt).toBe('done')
    expect(s.fills.map((x) => x.id)).toEqual([1, 3, 4])
  })
})
