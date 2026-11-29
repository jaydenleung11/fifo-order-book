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
    expect(ok.buyer).toEqual({ want: 4, got: 0 })
  })

  it('fills 2 at $101, then 2 at $102 from the older seller, leaving 1 at the front', () => {
    let s = routed()
    // The older $102 sellers do not beat a better price.
    expect(act(s, { kind: 'lane', lane: 1 }).note?.tone).toBe('bad')
    s = act(s, { kind: 'lane', lane: 0 })
    expect(s.pickedLane).toBe(0)
    s = act(s, { kind: 'serve', lane: 0, id: 3 })
    expect(s.buyer).toEqual({ want: 4, got: 2 })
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
