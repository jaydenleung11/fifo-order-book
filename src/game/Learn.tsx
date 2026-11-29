import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, DoorOpen, HandCoins, Hourglass, RotateCcw, ScanEye, ShoppingBag, User, UserPlus, X } from 'lucide-react'
import { LESSONS, act, cancelling, sideOf, startLesson, type LessonAction, type LessonLane, type LessonState, type Person, type Side, type Taker } from '@/engine/lesson'
import { Trader } from './art/Trader'
import { buzz, sfx } from './sound'

/**
 * Learn mode: seven untimed, scripted lessons. Every step waits for an
 * explicit choice. A wrong choice explains the rule in one sentence and
 * leaves the line exactly as it was, so the player tries again.
 *
 * Two views of the same lines: the side view (default), and a first-person
 * view from the counter, where each line runs away from you and the person
 * at the front is the closest.
 */
export function Learn({ lesson, onLesson, onPlay }: { lesson: number; onLesson: (n: number) => void; onPlay: () => void }) {
  const [s, setS] = useState(() => startLesson(lesson))
  const [fp, setFp] = useState(false)
  const [shake, setShake] = useState(0)
  const [done, setDone] = useState<Set<number>>(() => new Set())

  useEffect(() => setS(startLesson(lesson)), [lesson])

  const go = (a: LessonAction) => {
    const n = act(s, a)
    if (n === s) return sfx.nope()
    if (n.note?.tone === 'bad') {
      sfx.wrong()
      buzz()
      setShake((k) => k + 1)
    } else if (a.kind === 'arrive') sfx.ready()
    else if (a.kind === 'place' || a.kind === 'route') sfx.route()
    else if (a.kind === 'serve') sfx.serve(n.fills.length)
    else sfx.join()
    if (n.prompt === 'done' && s.prompt !== 'done') {
      sfx.done()
      setDone((d) => new Set(d).add(n.lesson))
    }
    setS(n)
  }
  const restart = () => setS(startLesson(lesson))
  const multi = s.lanes.length > 1
  const sided = s.lanes.some((l) => sideOf(l) === 'bid')
  const script = LESSONS[lesson - 1]
  // Peek and Wait are offered at every serving step of the lesson that teaches them,
  // so choosing one is a real decision rather than a hint.
  const peekable = script.steps.some((st) => st.prompt === 'peek')
  const asking = peekable && (s.prompt === 'peek' || s.prompt === 'serve' || s.prompt === 'empty')
  // A limit order can always choose to stop and wait in the book; doing it too early is explained.
  const resting = s.prompt === 'serve' && s.buyer?.limit !== undefined ? s.buyer : null
  const limitLesson = script.steps.some((st) => st.prompt === 'serve' && st.limit !== undefined)

  // Keys: N next arrival, F/B front or back, P peek, W wait, 1-9 a price lane, V view, R restart.
  // Space and Enter press whichever chip or button has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'n') go({ kind: 'arrive' })
      else if (k === 'f' && s.prompt === 'place') go({ kind: 'place', end: 'front' })
      else if (k === 'b' && s.prompt === 'place') go({ kind: 'place', end: 'back' })
      else if (k === 'r') restart()
      else if (k === 'v') setFp((v) => !v)
      else if (k === 'p' && peekable) go({ kind: 'peek', lane: 0 })
      else if (k === 'w' && peekable) go({ kind: 'wait' })
      else if (k === 'w' && resting) go({ kind: 'rest' })
      else if (/^[1-9]$/.test(k) && multi) {
        const lane = Number(k) - 1
        if (s.prompt === 'route') go({ kind: 'route', lane })
        else if (s.prompt === 'serve') go({ kind: 'lane', lane })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const laneProps = (lane: LessonLane, i: number): LaneProps => ({
    lane,
    i,
    s,
    multi,
    sided,
    go,
  })

  return (
    <div className="flex flex-col gap-3">
      {/* lessons, view, restart */}
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1.5" aria-label="Lessons">
          {LESSONS.map((l, i) => (
            <button
              key={l.title}
              type="button"
              onClick={() => onLesson(i + 1)}
              aria-current={lesson === i + 1 ? 'step' : undefined}
              className={`flex items-center gap-1.5 rounded-full border-2 border-ink px-3 py-1 font-sign text-base ${lesson === i + 1 ? 'bg-ink text-paper' : 'bg-paper hover:bg-bg-hi'}`}
            >
              {done.has(i + 1) ? <Check className="size-4" strokeWidth={3} aria-label="done" /> : <span>{i + 1}</span>}
              {l.title}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex gap-1.5">
          <button
            type="button"
            onClick={() => setFp((v) => !v)}
            aria-pressed={fp}
            className={`flex items-center gap-1.5 rounded-full border-2 border-ink px-3 py-1 font-sign text-base ${fp ? 'bg-gold' : 'bg-paper hover:bg-bg-hi'}`}
          >
            <User className="size-4" strokeWidth={2.6} aria-hidden="true" /> First person
          </button>
          <button type="button" onClick={restart} className="flex items-center gap-1.5 rounded-full border-2 border-ink bg-paper px-3 py-1 font-sign text-base hover:bg-bg-hi">
            <RotateCcw className="size-4" strokeWidth={2.6} aria-hidden="true" /> Restart
          </button>
        </div>
      </div>

      <div key={shake} className={`rounded-[22px] border-[3px] border-ink bg-paper p-3 shadow-[0_6px_0_var(--ink)] sm:p-5 ${shake ? 'shake' : ''}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="min-w-0 flex-1 text-balance font-sign text-[clamp(22px,3.4vw,30px)] leading-tight" aria-live="polite">
            {promptText(s)}
          </h2>
          {s.buyer && <TakerCard b={s.buyer} />}
        </div>

        {/* who is arriving */}
        <div className="mt-3 flex min-h-[64px] items-center gap-3">
          {s.prompt === 'arrive' && (
            <button
              type="button"
              onClick={() => go({ kind: 'arrive' })}
              className="flex min-h-12 items-center gap-2 rounded-2xl border-[3px] border-ink bg-gold px-4 font-sign text-xl shadow-[0_4px_0_var(--ink)] transition-[transform,box-shadow] hover:-translate-y-0.5 active:translate-y-1 active:shadow-none"
            >
              <UserPlus className="size-5" strokeWidth={2.6} aria-hidden="true" /> Next arrival
              <kbd className="rounded bg-ink px-1 text-[11px] text-paper">N</kbd>
            </button>
          )}
          {resting && (
            <ChoiceButton onClick={() => go({ kind: 'rest' })} icon={<Hourglass className="size-5" strokeWidth={2.6} aria-hidden="true" />} hint="W">
              Wait in line at ${resting.limit}
            </ChoiceButton>
          )}
          {asking && (
            <div className="flex flex-wrap gap-2">
              <ChoiceButton onClick={() => go({ kind: 'peek', lane: 0 })} icon={<ScanEye className="size-5" strokeWidth={2.6} aria-hidden="true" />} hint="P">
                Peek at the front
              </ChoiceButton>
              <ChoiceButton onClick={() => go({ kind: 'wait' })} icon={<Hourglass className="size-5" strokeWidth={2.6} aria-hidden="true" />} hint="W">
                Wait
              </ChoiceButton>
            </div>
          )}
          <AnimatePresence>
            {s.arriving && (
              <motion.div key={s.arriving.id} initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="flex items-center gap-2">
                <span className="font-sign text-base text-ink-soft">New:</span>
                <PersonCard p={s.arriving} showPrice={multi} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* the lines */}
        {fp ? (
          <div className="mt-3 flex items-stretch justify-center-safe gap-2 overflow-x-auto pb-1 sm:gap-4" role="group" aria-label="The lines, seen from the counter">
            {s.lanes.map((lane, i) => (
              <FirstPersonLane key={`${sideOf(lane)}${lane.price}`} {...laneProps(lane, i)} />
            ))}
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {s.lanes.map((lane, i) => (
              <div key={`${sideOf(lane)}${lane.price}`} className="flex flex-col gap-1.5">
                {sided && (i === 0 || sideOf(s.lanes[i - 1]) !== sideOf(lane)) && <SideHeading side={sideOf(lane)} />}
                <SideLane {...laneProps(lane, i)} />
              </div>
            ))}
          </div>
        )}

        {/* feedback: one sentence */}
        <p
          role="status"
          className={`mt-3 flex min-h-[44px] items-start gap-2 rounded-xl px-3 py-2 text-[16px] font-bold ${
            !s.note ? 'text-ink-soft' : s.note.tone === 'bad' ? 'border-2 border-bad bg-[#ffe3dd] text-bad' : 'border-2 border-good bg-[#e2f6e9] text-good'
          }`}
        >
          {s.note?.tone === 'bad' && <X className="mt-0.5 size-5 shrink-0" strokeWidth={3} aria-label="Not quite:" />}
          {s.note?.tone === 'ok' && <Check className="mt-0.5 size-5 shrink-0" strokeWidth={3} aria-label="Right:" />}
          <span>{s.note?.text ?? ' '}</span>
        </p>

        {s.prompt === 'done' && (
          <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-bg-hi p-3">
            <p className="min-w-[220px] flex-1 font-sign text-xl leading-snug">{script.outro}</p>
            <button
              type="button"
              autoFocus
              onClick={() => (lesson < LESSONS.length ? onLesson(lesson + 1) : onPlay())}
              className="min-h-12 rounded-2xl border-[3px] border-ink bg-gold px-5 font-sign text-xl shadow-[0_4px_0_var(--ink)] active:translate-y-1 active:shadow-none"
            >
              {lesson < LESSONS.length ? 'Next lesson' : 'Play level 1'}
            </button>
          </motion.div>
        )}
      </div>

      <p className="px-1 text-sm text-ink-soft">
        Tap a person or a spot to choose. Keys: <Kbd>N</Kbd> next arrival, <Kbd>F</Kbd>/<Kbd>B</Kbd> front or back,{' '}
        {limitLesson && (
          <>
            <Kbd>W</Kbd> wait in line,{' '}
          </>
        )}
        {peekable && (
          <>
            <Kbd>P</Kbd> peek, <Kbd>W</Kbd> wait,{' '}
          </>
        )}
        {multi && (
          <>
            <Kbd>1</Kbd>–<Kbd>{s.lanes.length}</Kbd> price,{' '}
          </>
        )}
        <Kbd>Tab</Kbd> then <Kbd>Enter</Kbd> a person, <Kbd>V</Kbd> view, <Kbd>R</Kbd> restart.
      </p>
    </div>
  )
}

function promptText(s: LessonState): string {
  const step = s.step
  const sided = s.lanes.some((l) => sideOf(l) === 'bid')
  if (s.prompt === 'done') return 'Lesson done.'
  if (s.prompt === 'arrive') {
    if (sided) return 'Someone new is on the way. Buying or selling?'
    return s.lanes.length > 1 ? 'A new seller is on the way.' : 'Someone new wants to sell. Bring them in.'
  }
  if (s.prompt === 'place') return `Where does ${s.arriving?.name} stand: front or back?`
  if (s.prompt === 'route') {
    const a = s.arriving!
    if (!sided) return `${a.name} asks $${a.price}. Which line?`
    return a.side === 'bid' ? `${a.name} wants to buy ${a.shares} at $${a.price}. Which line?` : `${a.name} wants to sell ${a.shares} at $${a.price}. Which line?`
  }
  if (s.prompt === 'peek') return 'A buyer only asks who sells next, and how many. Find out without serving anyone.'
  if (s.prompt === 'cancel') {
    const c = cancelling(s)
    const sold = c ? s.fills.some((x) => x.id === c.id) : false
    return sold ? `${c?.name} cancels what is left. Take that order out of the line.` : `${c?.name} cancels. Take ${c?.name}’s order out of the line.`
  }
  if (s.prompt === 'empty') return 'A new buyer wants 1 share. What now?'
  const b = s.buyer!
  const want = b.want - b.got
  const who = b.from === 'bid' ? 'seller' : 'buyer'
  if (b.limit !== undefined && b.who && s.pickedLane === null) {
    const more = b.got ? ' more' : ''
    return b.from === 'bid'
      ? `${b.who.name} wants to sell ${want}${more}, for at least $${b.limit}. Pick a price, or wait in line.`
      : `${b.who.name} wants to buy ${want}${more}, paying at most $${b.limit}. Pick a price, or wait in line.`
  }
  if (s.lanes.length > 1) {
    if (s.pickedLane === null) {
      if (b.from === 'bid' && b.got === 0) return `A seller wants to sell ${want} now. Pick a price, then a person.`
      return `A ${who} wants ${b.from === 'bid' ? 'to sell ' : ''}${want}${b.got ? ' more' : ''}. Pick a price, then a person.`
    }
    return `Who ${b.from === 'bid' ? 'buys' : 'sells'} first at $${s.lanes[s.pickedLane].price}?`
  }
  if (s.lesson === 2 && step > 0) return `Another buyer wants ${want}. Who sells next?`
  return `A buyer wants ${want} ${want === 1 ? 'share' : 'shares'}. Who sells first?`
}

interface LaneProps {
  lane: LessonLane
  i: number
  s: LessonState
  multi: boolean
  sided: boolean
  go: (a: LessonAction) => void
}

/** What a lane offers right now: shared by both views so they behave the same. */
function laneState({ lane, i, s, sided }: LaneProps) {
  const side = sideOf(lane)
  const routeHere = s.prompt === 'route'
  const serving = s.prompt === 'serve'
  return {
    side,
    routeHere,
    serving,
    picked: s.pickedLane === i,
    // At the peek prompt people stay clickable, so serving by mistake gets its explanation.
    clickable: serving || s.prompt === 'peek' || s.prompt === 'cancel',
    emptyAsk: s.prompt === 'empty',
    name: `$${lane.price}${sided ? (side === 'bid' ? ' bid' : ' ask') : ''} line`,
  }
}

const laneTint = (side: Side, picked: boolean) => (picked ? 'border-ink bg-gold/30' : side === 'bid' ? 'border-ink/20 bg-bid-soft/60' : 'border-ink/20 bg-ask-soft/50')

function personLabel(p: Person, k: number, peeked: boolean) {
  return `${p.name}, number ${p.id} in arrival order, ${p.shares} ${p.shares === 1 ? 'share' : 'shares'}${k === 0 ? ', at the front' : ''}${peeked ? ', just peeked at' : ''}`
}

function PriceButton({ lane, i, s, go, compact }: LaneProps & { compact?: boolean }) {
  const { routeHere, serving, picked, name } = laneState({ lane, i, s, go, multi: true, sided: s.lanes.some((l) => sideOf(l) === 'bid') })
  return (
    <button
      type="button"
      onClick={() => go(routeHere ? { kind: 'route', lane: i } : { kind: 'lane', lane: i })}
      disabled={!routeHere && !serving}
      aria-pressed={serving ? picked : undefined}
      aria-label={`${routeHere ? 'Send to' : 'Choose'} the ${name} (${i + 1})`}
      className={`flex shrink-0 items-center justify-center gap-1 rounded-xl border-2 border-ink font-sign text-xl ${compact ? 'w-full flex-row py-1' : 'w-12 flex-col sm:w-16'} ${
        picked ? 'bg-gold' : 'bg-paper'
      } ${routeHere || serving ? 'cursor-pointer hover:bg-bg-hi' : 'cursor-default'}`}
    >
      ${lane.price}
      <kbd className="rounded bg-ink px-1 text-[10px] text-paper">{i + 1}</kbd>
    </button>
  )
}

/** The default view: each line runs left to right, front on the left. */
function SideLane(props: LaneProps) {
  const { lane, i, s, multi, go } = props
  const { side, routeHere, picked, clickable, emptyAsk, name } = laneState(props)
  return (
    <div className={`flex items-stretch gap-1.5 rounded-2xl border-2 p-1.5 sm:gap-2 sm:p-2 ${laneTint(side, picked)}`}>
      {multi && <PriceButton {...props} />}
      <div className="flex min-w-0 flex-1 items-end gap-1.5 overflow-x-auto pb-1 pt-3 sm:gap-2">
        <EndMark
          end="front"
          active={s.prompt === 'place' || emptyAsk}
          hint={s.prompt === 'place'}
          label={emptyAsk ? 'Serve the front of the line' : undefined}
          onClick={() => go(emptyAsk ? { kind: 'serve', lane: i, id: -1 } : { kind: 'place', end: 'front' })}
        />
        {lane.people.length === 0 && (
          <span className="flex flex-1 items-center justify-center self-stretch rounded-xl border-2 border-dashed border-ink/30 px-2 font-sign text-base text-ink-soft">Empty line</span>
        )}
        <AnimatePresence initial={false} mode="popLayout">
          {lane.people.map((p, k) => {
            const peeked = s.peeked?.lane === i && s.peeked.id === p.id
            return (
              <motion.div
                key={p.id}
                layout="position"
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ y: -24, opacity: 0, transition: { duration: 0.25 } }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              >
                <PersonCard p={p} peeked={peeked} onClick={clickable ? () => go({ kind: s.prompt === 'cancel' ? 'cancel' : 'serve', lane: i, id: p.id }) : undefined} label={personLabel(p, k, peeked)} />
              </motion.div>
            )
          })}
        </AnimatePresence>
        <EndMark
          end="back"
          active={s.prompt === 'place' || routeHere}
          hint={s.prompt === 'place'}
          label={routeHere ? `Send to the back of the ${name}` : undefined}
          onClick={() => go(routeHere ? { kind: 'route', lane: i } : { kind: 'place', end: 'back' })}
        />
      </div>
    </div>
  )
}

/**
 * First-person view: you stand at the counter. Each line runs away from you,
 * so the person at the front is closest and largest, and the back of the
 * line is far away at the top.
 */
function FirstPersonLane(props: LaneProps) {
  const { lane, i, s, multi, sided, go } = props
  const { side, routeHere, picked, clickable, emptyAsk, name } = laneState(props)
  return (
    <div className="flex w-[92px] shrink-0 flex-col items-center gap-1.5 sm:w-[150px]">
      {sided && <span className={`rounded-full border-2 border-ink px-2 font-sign text-sm ${side === 'bid' ? 'bg-bid-soft' : 'bg-ask-soft'}`}>{side === 'bid' ? 'Buyers' : 'Sellers'}</span>}
      <div className="relative flex w-full flex-1 flex-col items-center px-1 pb-2 pt-1">
        {/* the floor of the line, narrowing toward the far end */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 border-2 ${laneTint(side, picked)}`}
          style={{ clipPath: 'polygon(34% 0, 66% 0, 100% 100%, 0 100%)' }}
        />
        <EndMark
          end="back"
          flat
          active={s.prompt === 'place' || routeHere}
          hint={s.prompt === 'place'}
          label={routeHere ? `Send to the back of the ${name}` : undefined}
          onClick={() => go(routeHere ? { kind: 'route', lane: i } : { kind: 'place', end: 'back' })}
        />
        <div className="relative flex min-h-[150px] w-full flex-1 flex-col-reverse items-center justify-start sm:min-h-[190px]">
          {lane.people.length === 0 && <span className="my-auto font-sign text-base text-ink-soft">Empty line</span>}
          <AnimatePresence initial={false} mode="popLayout">
            {lane.people.map((p, k) => {
              const peeked = s.peeked?.lane === i && s.peeked.id === p.id
              // Further back is further away: smaller, and tucked behind the person in front.
              const zoom = Math.max(0.5, 1 - k * 0.17)
              return (
                <motion.div
                  key={p.id}
                  layout="position"
                  initial={{ y: -30, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 40, opacity: 0, transition: { duration: 0.25 } }}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  style={{ zIndex: 20 - k, marginBottom: k === 0 ? 0 : -6 }}
                  className="relative"
                >
                  <div style={{ zoom }}>
                    <PersonCard p={p} peeked={peeked} onClick={clickable ? () => go({ kind: s.prompt === 'cancel' ? 'cancel' : 'serve', lane: i, id: p.id }) : undefined} label={personLabel(p, k, peeked)} />
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
        <EndMark
          end="front"
          flat
          active={s.prompt === 'place' || emptyAsk}
          hint={s.prompt === 'place'}
          label={emptyAsk ? 'Serve the front of the line' : undefined}
          onClick={() => go(emptyAsk ? { kind: 'serve', lane: i, id: -1 } : { kind: 'place', end: 'front' })}
        />
      </div>
      {/* the counter, where you stand */}
      {multi ? <PriceButton {...props} compact /> : <span className="w-full rounded-xl border-2 border-ink bg-paper py-1 text-center font-sign text-base">You</span>}
    </div>
  )
}

function SideHeading({ side }: { side: Side }) {
  return (
    <h3 className={`flex items-center gap-1.5 font-sign text-lg ${side === 'bid' ? 'text-bid' : 'text-ask'}`}>
      {side === 'bid' ? <ShoppingBag className="size-5" strokeWidth={2.6} aria-hidden="true" /> : <HandCoins className="size-5" strokeWidth={2.6} aria-hidden="true" />}
      {side === 'bid' ? 'Buyers waiting (bids)' : 'Sellers waiting (asks)'}
    </h3>
  )
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-md border-2 border-ink bg-paper px-1 py-px text-xs font-bold text-ink">{children}</kbd>
}

/** The front (where people are served) or the back (where new people join). */
function EndMark({ end, active, hint, flat, label, onClick }: { end: 'front' | 'back'; active: boolean; hint?: boolean; flat?: boolean; label?: string; onClick: () => void }) {
  const front = end === 'front'
  const inner = (
    <>
      {front ? <DoorOpen className="size-5" strokeWidth={2.6} aria-hidden="true" /> : <UserPlus className="size-5" strokeWidth={2.6} aria-hidden="true" />}
      <span className="font-sign text-sm leading-none">{front ? 'Front' : 'Back'}</span>
      {active && hint && <kbd className="rounded bg-ink px-1 text-[10px] text-paper">{front ? 'F' : 'B'}</kbd>}
    </>
  )
  const cls = flat
    ? 'relative z-30 my-1 flex min-h-9 w-[86%] items-center justify-center gap-1 rounded-xl border-2'
    : `flex w-[42px] shrink-0 sm:w-[58px] flex-col items-center justify-center gap-1 self-stretch rounded-xl border-2 ${front ? 'order-first' : ''}`
  if (!active) return <div className={`${cls} border-transparent text-ink-soft`}>{inner}</div>
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? (front ? 'Stand at the front' : 'Stand at the back')}
      className={`${cls} border-dashed border-ink bg-paper hover:bg-gold/40`}
    >
      {inner}
    </button>
  )
}

/** The person trading right now: a buyer taking from the sellers, or a seller taking from the buyers. */
function TakerCard({ b }: { b: Taker }) {
  const { want, got, limit } = b
  const seller = b.from === 'bid'
  const who = b.who?.name ?? (seller ? 'Seller' : 'Buyer')
  const cap = limit === undefined ? '' : seller ? `, at least $${limit}` : `, at most $${limit}`
  return (
    <div
      className={`flex items-center gap-2 rounded-2xl border-[3px] border-ink px-3 py-1.5 ${seller ? 'bg-ask-soft' : 'bg-bid-soft'}`}
      aria-label={seller ? `${who} wants to sell ${want}${cap}, has sold ${got}` : `${who} wants to buy ${want}${cap}, has ${got}`}
    >
      {seller ? <HandCoins className="size-6 text-ask" strokeWidth={2.4} aria-hidden="true" /> : <ShoppingBag className="size-6 text-bid" strokeWidth={2.4} aria-hidden="true" />}
      <span className="font-sign text-lg leading-none">{who}</span>
      {limit !== undefined && (
        <span className="rounded-md border-2 border-ink bg-paper px-1.5 font-sign text-sm leading-5 tabular-nums" aria-hidden="true">
          {seller ? '≥' : '≤'} ${limit}
        </span>
      )}
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: want }, (_, i) => (
          <span key={i} className={`size-4 rounded-[4px] border-2 border-ink ${i < got ? 'bg-ink' : 'bg-paper'}`} />
        ))}
      </span>
      <span className="font-sign text-lg tabular-nums">
        {got}/{want}
      </span>
    </div>
  )
}

function ChoiceButton({ onClick, icon, hint, children }: { onClick: () => void; icon: React.ReactNode; hint: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 items-center gap-2 rounded-2xl border-[3px] border-ink bg-paper px-4 font-sign text-xl shadow-[0_4px_0_var(--ink)] transition-[transform,box-shadow] hover:-translate-y-0.5 hover:bg-bg-hi active:translate-y-1 active:shadow-none"
    >
      {icon} {children}
      <kbd className="rounded bg-ink px-1 text-[11px] text-paper">{hint}</kbd>
    </button>
  )
}

function PersonCard({ p, showPrice, peeked, onClick, label }: { p: Person; showPrice?: boolean; peeked?: boolean; onClick?: () => void; label?: string }) {
  const buyer = p.side === 'bid'
  const body = (
    <>
      <span className="block size-11 sm:size-[54px]">
        <Trader look={p.look} mood="happy" />
      </span>
      <span className="text-[13px] font-bold leading-none">{p.name}</span>
      <motion.span
        key={p.shares}
        initial={{ scale: 1.5 }}
        animate={{ scale: 1 }}
        className={`mt-0.5 whitespace-nowrap rounded-md border-2 border-ink px-1 font-sign text-[13px] leading-5 tabular-nums sm:px-1.5 sm:text-[15px] ${buyer ? 'bg-bid-soft' : 'bg-ask-soft'}`}
      >
        {buyer ? 'buys ' : ''}
        {p.shares} {buyer ? '' : p.shares === 1 ? 'share' : 'shares'}
      </motion.span>
      {showPrice && p.price && (
        <span className="whitespace-nowrap font-sign text-sm leading-none">
          {buyer ? 'bids' : 'asks'} ${p.price}
        </span>
      )}
    </>
  )
  const cls = 'relative flex w-[72px] shrink-0 flex-col items-center gap-1 rounded-2xl border-[3px] border-ink bg-paper px-2 pb-2 pt-3 shadow-[0_3px_0_var(--ink)] sm:w-[86px]'
  const badge = (
    <>
      <span className="absolute -left-2 -top-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1 font-sign text-xs text-paper">#{p.id}</span>
      {peeked && (
        <span className="absolute -right-2 -top-2.5 flex items-center gap-0.5 rounded-full border-2 border-ink bg-gold px-1.5 font-sign text-xs leading-5">
          <ScanEye className="size-3.5" strokeWidth={2.6} aria-hidden="true" /> Peek
        </span>
      )}
    </>
  )
  if (!onClick)
    return (
      <div className={cls} aria-label={label}>
        {badge}
        {body}
      </div>
    )
  return (
    <button type="button" onClick={onClick} aria-label={label} className={`${cls} cursor-pointer transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_5px_0_var(--ink)] active:translate-y-0.5 active:shadow-none`}>
      {badge}
      {body}
    </button>
  )
}
