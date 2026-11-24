import { useEffect, useReducer, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BellRing, Minus, Plus, Zap } from 'lucide-react'
import { Lane, type ChipView, type Recent } from './Board'
import { TraderGame, traderDef } from '@/engine/trader'
import type { Fill } from '@/engine/match'
import type { Side } from '@/engine/types'
import { buzz, sfx } from './sound'

const TAG_MS = 1100

/**
 * Trader mode: the player sits on the other side of the counter. They rest
 * one limit order at a time on their side's lanes and watch it move up the
 * line as market orders from the other side eat the book.
 */
export function TraderPlay({
  side,
  paused,
  onPause,
  onDone,
}: {
  side: Side
  paused: boolean
  onPause: () => void
  onDone: (g: TraderGame) => void
}) {
  const [g] = useState(() => new TraderGame(traderDef(side)))
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [size, setSize] = useState(4)
  const clock = useRef({ base: 0, since: performance.now(), running: true })
  const seen = useRef(g.log.length)
  const recent = useRef<(Recent & { wall: number })[]>([])
  const sweep = useRef<{ size: number; wall: number; key: number } | null>(null)
  const keySeq = useRef(0)
  const finished = useRef(false)
  const def = g.def

  const now = () => {
    const c = clock.current
    return Math.round(c.base + (c.running ? performance.now() - c.since : 0))
  }

  useEffect(() => {
    const c = clock.current
    if (paused && c.running) {
      c.base += performance.now() - c.since
      c.running = false
    } else if (!paused && !c.running) {
      c.since = performance.now()
      c.running = true
    }
  }, [paused])

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && !paused) onPause()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [paused, onPause])

  const drain = () => {
    const wall = performance.now()
    for (; seen.current < g.log.length; seen.current++) {
      const ev = g.log[seen.current]
      if (ev.type === 'market') {
        sweep.current = { size: ev.size, wall, key: keySeq.current++ }
      } else if (ev.type === 'fill') {
        if (ev.mine) sfx.buy()
        // Show it on the lane as a dequeue (or a partial fill).
        const still = g.lanes[ev.lane].toArray().some((c) => c.id === ev.chip)
        const f: Fill = { type: 'fill', at: ev.at, market: 0, side, lane: ev.lane, price: ev.price, chip: ev.chip, qty: ev.qty, ok: true, fair: true, points: 0, op: still ? 'partial' : 'dequeue', combo: 0, by: 'player' }
        recent.current.push({ ev: f, key: keySeq.current++, wall })
      } else if (ev.type === 'join' && !ev.mine && ev.at > 0) {
        sfx.join()
      } else if (ev.type === 'now') {
        sfx.buy()
      } else if (ev.type === 'late') {
        sfx.wrong()
        buzz()
      }
    }
    recent.current = recent.current.filter((r) => wall - r.wall < TAG_MS)
    if (sweep.current && wall - sweep.current.wall > 900) sweep.current = null
  }

  useEffect(() => {
    let raf = 0
    const tick = () => {
      g.advance(now())
      drain()
      if (g.done && !finished.current) {
        finished.current = true
        sfx.done()
        window.setTimeout(() => onDone(g), 900)
      }
      render()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const left = g.remaining()
  const qty = Math.max(1, Math.min(size, left))
  const canPlace = !paused && !g.done && !g.open && left > 0

  const place = (lane: number) => {
    if (!canPlace) return sfx.nope()
    if (g.place(now(), lane, qty)) sfx.route()
    drain()
    render()
  }
  const pull = () => {
    if (paused || !g.cancel(now())) return sfx.nope()
    sfx.cancel()
    render()
  }
  const takeNow = () => {
    if (paused || g.done || left < 1) return sfx.nope()
    g.now(now(), qty)
    drain()
    render()
  }

  // Keys: 1-4 place at a price, X pulls the order, N trades now, +/- size.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[1-9]$/.test(e.key)) {
        const n = Number(e.key) - 1
        if (n < def.prices.length) place(n)
      } else if (e.key === 'x' || e.key === 'X') pull()
      else if (e.key === 'n' || e.key === 'N') takeNow()
      else if (e.key === '+' || e.key === '=') setSize((s) => Math.min(def.goal, s + 1))
      else if (e.key === '-') setSize((s) => Math.max(1, s - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const pos = g.position()
  const flow = g.flow()
  const timeLeft = Math.max(0, def.maxMs - g.t)
  const r = g.result()
  const buy = side === 'buy'
  const mineId = g.open?.chip.id
  // Rough seconds to fill `qty` if placed in lane i now: everything at that price or better goes first.
  const etaAt = (i: number) => {
    let ahead = 0
    for (let k = 0; k <= i; k++) for (const c of g.lanes[k]) ahead += c.left
    return Math.round((ahead + qty) / flow / 1000)
  }
  const chips = (i: number): ChipView[] => g.lanes[i].toArray().map((c) => ({ ...c, side, lane: i, at: c.at, jumped: false, joinedAt: c.at, seq: c.id, wantsCancel: false, mood: 'happy' }))

  return (
    <div className="flex flex-col gap-3">
      {/* HUD: progress, average price, the bell */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border-[3px] border-ink bg-paper px-3 py-2 sm:px-4">
        <div className="flex items-center gap-1" role="img" aria-label={`${g.filled} of ${def.goal} ${buy ? 'bought' : 'sold'}`}>
          {Array.from({ length: def.goal }, (_, i) => (
            <span
              key={i}
              className={`size-3.5 rounded-[4px] border-2 border-ink ${i < g.filled ? 'bg-ink' : i < g.filled + (g.open?.chip.left ?? 0) ? 'bg-gold' : buy ? 'bg-bid-soft' : 'bg-ask-soft'}`}
            />
          ))}
        </div>
        <span className="font-sign text-base tabular-nums">
          {g.filled}/{def.goal}
        </span>
        <span className="font-sign text-base tabular-nums text-ink-soft" aria-label="Average price">
          avg {g.filled ? `$${r.avg.toFixed(2)}` : '—'}
        </span>
        <div className="flex min-w-[140px] flex-1 items-center gap-2" role="timer" aria-label={`${Math.ceil(timeLeft / 1000)} seconds to the bell`}>
          <BellRing className={`size-5 shrink-0 ${timeLeft < 10_000 ? 'text-bad' : ''}`} strokeWidth={2.4} aria-hidden="true" />
          <div className="h-3.5 flex-1 overflow-hidden rounded-full border-2 border-ink bg-bg">
            <div className={`h-full ${timeLeft < 10_000 ? 'bg-bad' : 'bg-ink'}`} style={{ width: `${(timeLeft / def.maxMs) * 100}%` }} />
          </div>
          <span className="w-9 text-right font-sign text-base tabular-nums">{Math.ceil(timeLeft / 1000)}s</span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
        {/* the player's side of the book */}
        <section
          aria-label={buy ? 'Bids: rest your buy order here' : 'Asks: rest your sell order here'}
          className={`relative rounded-[20px] border-[3px] border-ink p-2 sm:p-3 ${buy ? 'bg-bid-soft/70' : 'bg-ask-soft/70'}`}
        >
          <h2 className={`mb-1.5 flex items-center gap-1.5 font-sign text-lg leading-none ${buy ? 'justify-end text-bid' : 'text-ask'}`}>
            <span aria-hidden="true">{buy ? '▲' : '▼'}</span>
            {buy ? 'Bids' : 'Asks'}
          </h2>
          <div className="flex flex-col gap-1.5">
            {def.prices.map((price, i) => (
              <Lane
                key={price}
                side={side}
                lane={i}
                price={price}
                chips={chips(i)}
                live={false}
                multi
                policy="fifo"
                bestLane={-1}
                recent={recent.current}
                mine={mineId}
                mineRank={pos?.rank}
                note={canPlace ? `~${etaAt(i)}s` : undefined}
                laneLabel={`Rest ${qty} at $${price}, about ${etaAt(i)} seconds to fill`}
                onLane={canPlace ? (_s, l) => place(l) : undefined}
                onTap={(_s, _l, id) => id === mineId && pull()}
              />
            ))}
          </div>
          {/* a market order from the other side sweeps the book */}
          <AnimatePresence>
            {sweep.current && (
              <motion.div
                key={sweep.current.key}
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className={`pointer-events-none absolute top-2 flex items-center gap-1 rounded-full border-2 border-ink bg-paper px-2 font-sign text-sm ${buy ? 'left-3' : 'right-3'}`}
                aria-hidden="true"
              >
                <Zap className="size-3.5" strokeWidth={2.8} />
                {buy ? '▼' : '▲'}
                {sweep.current.size}
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* the order ticket */}
        <aside className="flex flex-col gap-2 rounded-[20px] border-[3px] border-ink bg-paper p-3" aria-label="Your order">
          <div className="flex items-center justify-between gap-2">
            <span className="font-sign text-lg">{buy ? 'Buy' : 'Sell'}</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setSize((s) => Math.max(1, s - 1))} aria-label="Smaller order" className="grid size-8 place-items-center rounded-full border-2 border-ink hover:bg-bg-hi">
                <Minus className="size-4" strokeWidth={3} />
              </button>
              <output className="w-8 text-center font-sign text-2xl tabular-nums" aria-label="Order size">
                {qty}
              </output>
              <button type="button" onClick={() => setSize((s) => Math.min(def.goal, s + 1))} aria-label="Bigger order" className="grid size-8 place-items-center rounded-full border-2 border-ink hover:bg-bg-hi">
                <Plus className="size-4" strokeWidth={3} />
              </button>
            </div>
          </div>

          {pos && g.open ? (
            <div className="rounded-xl border-2 border-ink bg-gold/60 p-2 text-center" aria-live="polite">
              <p className="font-sign text-3xl leading-none">#{pos.rank}</p>
              <p className="text-sm font-bold">in line at ${def.prices[g.open.lane]}</p>
              <p className="mt-1 font-mono text-xs">
                {pos.unitsAhead} ahead · ~{Math.round((g.eta() ?? 0) / 1000)}s
              </p>
              <button type="button" onClick={pull} className="mt-2 rounded-full border-2 border-ink bg-paper px-3 font-sign text-sm hover:bg-bg-hi">
                Pull order
              </button>
            </div>
          ) : (
            <p className="rounded-xl border-2 border-dashed border-ink/40 p-2 text-center text-sm">{left > 0 ? 'Tap a price to rest your order.' : 'Done.'}</p>
          )}

          <button
            type="button"
            onClick={takeNow}
            disabled={g.done || left < 1}
            className="mt-auto flex items-center justify-center gap-1.5 rounded-2xl border-[3px] border-ink bg-paper px-3 py-2 font-sign text-lg shadow-[0_3px_0_var(--ink)] hover:bg-bg-hi active:translate-y-0.5 active:shadow-none disabled:opacity-50"
          >
            <Zap className="size-4" strokeWidth={2.8} aria-hidden="true" />
            Now ${def.now}
          </button>
          <p className="flex items-center justify-center gap-1 text-xs text-ink-soft">
            <BellRing className="size-3.5" strokeWidth={2.6} aria-hidden="true" /> left at the bell: ${def.late}
          </p>
        </aside>
      </div>
    </div>
  )
}
