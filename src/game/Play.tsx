import { useEffect, useReducer, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Flame, Heart, OctagonPause, Scale } from 'lucide-react'
import { Board, Tape, type ChipView, type Recent } from './Board'
import { CLERK_MS, Match, POINTS, multiplier, type Upgrades } from '@/engine/match'
import { ENDLESS_LIVES, type LevelDef } from '@/engine/levels'
import type { Side } from '@/engine/types'
import { buzz, sfx } from './sound'

/** How long an operation tag stays on screen, ms (matches .op-tag in game.css). */
const TAG_MS = 1100

type Float = { key: number; points: number; wall: number }

/**
 * One run of a level. Owns the game clock (paused with the game or a
 * hidden tab), feeds it to the Match every frame, and turns the Match's
 * event log into sounds, shakes and operation tags.
 */
export function Play({
  def,
  upgrades,
  paused,
  onPause,
  onDone,
}: {
  def: LevelDef
  upgrades: Upgrades
  paused: boolean
  onPause: () => void
  onDone: (m: Match) => void
}) {
  const [m] = useState(() => new Match(def, def.policy, upgrades))
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [selMarket, setSelMarket] = useState<number | null>(null)
  const [selTicket, setSelTicket] = useState<number | null>(null)
  const clock = useRef({ base: 0, since: performance.now(), running: true })
  const seen = useRef(m.log.length)
  const recent = useRef<(Recent & { wall: number })[]>([])
  const floats = useRef<Float[]>([])
  const shakeUntil = useRef(0)
  const newsUntil = useRef(0)
  const keySeq = useRef(0)
  const finished = useRef(false)

  const now = () => {
    const c = clock.current
    return Math.round(c.base + (c.running ? performance.now() - c.since : 0))
  }

  // Pause and resume the clock.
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

  // A hidden tab pauses the game.
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && !paused) onPause()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [paused, onPause])

  /** Turn new log entries into sounds, shakes, floating points and tags. */
  const drain = () => {
    const wall = performance.now()
    const ouch = () => {
      shakeUntil.current = wall + 320
      buzz()
    }
    for (; seen.current < m.log.length; seen.current++) {
      const ev = m.log[seen.current]
      let tag = false
      switch (ev.type) {
        case 'enqueue':
          if (ev.by === 'start') continue
          if (ev.by === 'player') sfx.route()
          else if (ev.by !== 'news') sfx.join()
          if (ev.by === 'late') ouch()
          tag = true
          break
        case 'ticket':
          sfx.ready()
          break
        case 'market':
          if (ev.at > 0) sfx.ready()
          break
        case 'misroute':
          sfx.wrong()
          ouch()
          tag = true
          break
        case 'fill':
          if (ev.by === 'clerk') sfx.clerk()
          else if (ev.ok) sfx.serve(ev.combo)
          else {
            sfx.wrong()
            ouch()
          }
          tag = true
          break
        case 'expire':
          sfx.wrong()
          ouch()
          break
        case 'cancel-request':
          sfx.ask()
          break
        case 'cancel':
          sfx.cancel()
          tag = true
          break
        case 'cancel-miss':
          sfx.wrong()
          ouch()
          tag = true
          break
        case 'news':
          sfx.news()
          shakeUntil.current = wall + 450
          newsUntil.current = wall + 1300
          break
        case 'halt':
          sfx.halt()
          break
      }
      if (tag) recent.current.push({ ev, key: keySeq.current++, wall })
      if ('points' in ev && ev.points !== 0) floats.current.push({ key: keySeq.current++, points: ev.points, wall })
    }
    recent.current = recent.current.filter((r) => wall - r.wall < TAG_MS)
    floats.current = floats.current.filter((f) => wall - f.wall < 900).slice(-4)
  }

  // The frame loop.
  useEffect(() => {
    let raf = 0
    const tick = () => {
      m.advance(now())
      drain()
      if (m.done && !finished.current) {
        finished.current = true
        sfx.done()
        window.setTimeout(() => onDone(m), 800)
      }
      render()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const live = () => !paused && !m.done
  const after = () => {
    drain()
    render()
  }

  // The market order being filled: the one the player picked, else the oldest.
  const focus = m.active.find((a) => a.id === selMarket) ?? m.active[0] ?? null
  const ticket = m.tray.find((t) => t.id === selTicket) ? selTicket : null

  const fill = (lane?: number, id?: number, market = focus?.id) => {
    if (!live() || market === undefined) return
    if (!m.tap(now(), lane, id, market)) sfx.nope()
    after()
  }

  const route = (id: number, side: Side, lane: number) => {
    if (!live()) return
    const ev = m.route(now(), id, side, lane)
    if (ev?.type === 'enqueue') setSelTicket(null)
    after()
  }

  const cancel = (id: number) => {
    if (!live()) return
    if (!m.cancel(now(), id)) sfx.nope()
    after()
  }

  const halt = () => {
    if (!live()) return
    if (!m.halt(now())) sfx.nope()
    after()
  }

  /** Tapping a chip: process its cancel, or fill the focused market order from it. */
  const onChip = (side: Side, lane: number, id: number) => {
    const chip = m.lanes(side)[lane]?.toArray().find((c) => c.id === id)
    if (chip?.wantsCancel) return cancel(id)
    if (!focus || side !== m.takeSide(focus)) return sfx.nope()
    fill(lane, id)
  }

  /** Tapping a price: route the selected ticket there, or fill from that lane. */
  const onLane = (side: Side, lane: number) => {
    if (ticket !== null) return route(ticket, side, lane)
    if (!focus || side !== m.takeSide(focus)) return sfx.nope()
    fill(lane)
  }

  const onDropMarket = (id: number, side: Side, lane: number) => {
    const a = m.active.find((x) => x.id === id)
    if (!a || side !== m.takeSide(a)) return sfx.nope()
    setSelMarket(id)
    fill(lane, undefined, id)
  }

  // Keys: Space fills by the rule at the best price; 1-9 route the picked ticket
  // or fill from a lane; T picks the next ticket, M the next market order;
  // C processes the oldest cancel; H halts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      const onControl = el instanceof Element && el.closest('button, a, input, summary, select, textarea')
      const k = e.key.toLowerCase()
      if ((e.key === ' ' || e.key === 'Enter') && !onControl) {
        e.preventDefault()
        fill()
      } else if (/^[1-9]$/.test(e.key)) {
        const n = Number(e.key) - 1
        const tk = m.tray.find((t) => t.id === ticket)
        if (tk) route(tk.id, tk.side, n)
        else if (focus) fill(n)
      } else if (k === 't' && m.tray.length) {
        const i = m.tray.findIndex((t) => t.id === ticket)
        setSelTicket(m.tray[(i + 1) % m.tray.length].id)
      } else if (k === 'm' && m.active.length) {
        const i = m.active.findIndex((a) => a.id === focus?.id)
        setSelMarket(m.active[(i + 1) % m.active.length].id)
      } else if (k === 'c') {
        const flagged = (['buy', 'sell'] as Side[])
          .flatMap((s) => m.lanes(s).flatMap((l) => l.toArray()))
          .filter((c) => c.wantsCancel)
          .sort((a, b) => (a.cancelBy ?? 0) - (b.cancelBy ?? 0))[0]
        if (flagged) cancel(flagged.id)
        else sfx.nope()
      } else if (k === 'h' && def.halt) halt()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const view = (side: Side): ChipView[][] => m.lanes(side).map((l) => l.toArray().map((c) => ({ ...c, mood: m.mood(c) })))
  const side = focus ? m.takeSide(focus) : null
  const fairness = m.fills === 0 ? 1 : m.fairFills / m.fills
  const served = m.log.filter((e) => e.type === 'done-market' || e.type === 'expire').length
  const patience = Object.fromEntries(m.active.map((a) => [a.id, m.patience(a)]))
  const wall = performance.now()
  const clerkMs = CLERK_MS[m.upgrades.clerk]
  const halted = m.t < m.haltUntil

  return (
    <div className="flex flex-col gap-3">
      <Hud
        score={m.score}
        combo={m.combo}
        fairness={fairness}
        served={served}
        total={m.marketsIn.length}
        endless={def.endless ? { lives: ENDLESS_LIVES - m.missed, t: m.t } : undefined}
        floats={floats.current}
        halt={
          def.halt
            ? {
                ready: m.canHalt(),
                halted,
                // cooldown progress 0..1
                charge: m.canHalt() ? 1 : Math.min(1, 1 - (m.haltReadyAt - m.t) / def.haltCooldownMs),
                onHalt: halt,
              }
            : undefined
        }
      />
      <div className={wall < shakeUntil.current ? 'shake' : ''}>
        <Board
          def={m.def}
          bids={view('buy')}
          asks={view('sell')}
          markets={m.active}
          pending={m.pending}
          patience={patience}
          focus={focus}
          takeSide={side}
          bestLane={side ? m.bestLane(side) : -1}
          selectedMarket={m.def.multi > 1 ? focus?.id ?? null : null}
          tray={m.tray.map((t) => ({ ...t, left: Math.max(0, Math.min(1, (t.by - m.t) / def.trayMs)) }))}
          selectedTicket={ticket}
          recent={recent.current}
          clerk={clerkMs ? { level: m.upgrades.clerk, progress: Math.max(0, Math.min(1, 1 - (m.clerkNext - m.t) / clerkMs)) } : undefined}
          peek={m.upgrades.peek ? m.upcoming(3).map((x) => (x.kind === 'limit' ? { kind: 'limit', a: x.a } : { kind: 'market', a: x.a })) : undefined}
          halted={halted}
          news={wall < newsUntil.current}
          onTap={onChip}
          onLane={onLane}
          onSelectMarket={(id) => setSelMarket(id)}
          onSelectTicket={(id) => setSelTicket((s) => (s === id ? null : id))}
          onDropTicket={route}
          onDropMarket={onDropMarket}
        />
      </div>
      <Tape fills={m.tape()} />
    </div>
  )
}

function Hud({
  score,
  combo,
  fairness,
  served,
  total,
  endless,
  floats,
  halt,
}: {
  score: number
  combo: number
  fairness: number
  served: number
  total: number
  endless?: { lives: number; t: number }
  floats: Float[]
  halt?: { ready: boolean; halted: boolean; charge: number; onHalt: () => void }
}) {
  const x = multiplier(combo)
  const pct = Math.round(fairness * 100)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border-[3px] border-ink bg-paper px-3 py-2 sm:px-4">
      <div className="relative flex items-baseline gap-1.5" aria-live="off">
        <span className="font-sign text-[28px] leading-none tabular-nums">{score}</span>
        <span className="text-sm text-ink-soft">pts</span>
        {/* floating +/- points */}
        <AnimatePresence>
          {floats.map((f) => (
            <motion.span
              key={f.key}
              initial={{ y: 0, opacity: 1 }}
              animate={{ y: -26, opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
              className={`pointer-events-none absolute -top-1 left-full ml-1 whitespace-nowrap font-sign text-lg ${f.points > 0 ? 'text-good' : 'text-bad'}`}
              aria-hidden="true"
            >
              {f.points > 0 ? `+${f.points}` : `−${-f.points}`}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
      <span
        className={`flex items-center gap-1 rounded-full border-2 border-ink px-2 font-sign text-base leading-6 ${x > 1 ? 'bg-gold' : 'bg-transparent text-ink-soft'}`}
        aria-label={`Combo ${combo}, points times ${x}`}
      >
        <Flame className="size-4" strokeWidth={2.6} aria-hidden="true" />×{x}
      </span>

      {/* fairness: share of fills that took the oldest chip at the best price */}
      <div className="flex min-w-[140px] flex-1 items-center gap-2" role="meter" aria-label="Fairness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <Scale className="size-5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
        <div className="relative h-3.5 flex-1 overflow-hidden rounded-full border-2 border-ink bg-bg">
          <div className={`h-full rounded-full transition-[width] duration-300 ${pct >= 90 ? 'bg-good' : pct >= 70 ? 'bg-gold' : 'bg-bad'}`} style={{ width: `${pct}%` }} />
          {/* the 90% mark a star needs */}
          <span className="absolute inset-y-0 left-[90%] w-0.5 bg-ink/50" aria-hidden="true" />
        </div>
        <span className="w-10 text-right font-sign text-base tabular-nums">{pct}%</span>
      </div>

      {halt && (
        <button
          type="button"
          onClick={halt.onHalt}
          disabled={!halt.ready}
          aria-label={halt.halted ? 'Arrivals halted' : halt.ready ? `Halt arrivals for a few seconds, costs ${-POINTS.halt} points (H)` : 'Halt is cooling down'}
          className={`relative flex h-9 items-center gap-1.5 overflow-hidden rounded-full border-2 border-ink px-3 font-sign text-base ${
            halt.halted ? 'bg-bad text-paper' : halt.ready ? 'bg-paper hover:bg-bg-hi' : 'bg-paper text-ink-soft'
          }`}
        >
          {!halt.ready && !halt.halted && <span className="absolute inset-y-0 left-0 bg-ink/10" style={{ width: `${halt.charge * 100}%` }} aria-hidden="true" />}
          <OctagonPause className="relative size-4" strokeWidth={2.6} aria-hidden="true" />
          <span className="relative">Halt</span>
          <span className="relative text-xs opacity-70">{POINTS.halt}</span>
        </button>
      )}

      {endless ? (
        <span className="flex items-center gap-2 font-sign text-base tabular-nums">
          <span className="flex gap-0.5" role="img" aria-label={`${endless.lives} misses left`}>
            {Array.from({ length: ENDLESS_LIVES }, (_, i) => (
              <Heart key={i} className={`size-4 ${i < endless.lives ? 'fill-bad text-ink' : 'fill-transparent text-ink/30'}`} strokeWidth={2.4} />
            ))}
          </span>
          <span className="text-ink-soft">{Math.floor(endless.t / 1000)}s</span>
        </span>
      ) : (
        <span className="font-sign text-base tabular-nums text-ink-soft" aria-label={`${served} of ${total} market orders done`}>
          {served}/{total}
        </span>
      )}
    </div>
  )
}
