import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play as PlayIcon, SkipBack, SkipForward, Split } from 'lucide-react'
import { frameAt, tradeStep, type Frame, type FrameTrade, type SideBySide } from '@/engine/replay'

const SPEEDS = [1, 2, 4] as const

/**
 * The expanded FIFO vs LIFO replay: the same orders and timing played by a
 * queue (FIFO) and a stack (LIFO), side by side and in lockstep. Play it,
 * step through it, jump trade to trade, or jump to the first moment the two
 * rules disagree. Chips a rule went past are marked in red while they wait.
 */
export function Replay({ r, stepMs = 400 }: { r: SideBySide; stepMs?: number }) {
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(2)
  const last = r.steps - 1

  // Playback: one step per tick until the end.
  useEffect(() => {
    if (!playing) return
    if (step >= last) {
      setPlaying(false)
      return
    }
    const id = window.setTimeout(() => setStep((s) => Math.min(last, s + 1)), stepMs / speed)
    return () => window.clearTimeout(id)
  }, [playing, step, last, speed, stepMs])

  const go = (s: number) => {
    setPlaying(false)
    setStep(Math.max(0, Math.min(last, s)))
  }
  const prevTrade = () => go(tradeStep(r, step, -1))
  const nextTrade = () => go(tradeStep(r, step, 1))
  const toggle = () => {
    if (step >= last) setStep(0)
    setPlaying((p) => !p)
  }

  // Keys: Space play/pause, ←/→ one step, Shift+←/→ previous/next trade, D first difference.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'INPUT') {
        e.preventDefault()
        toggle()
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && tag !== 'INPUT') {
        e.preventDefault()
        const dir = e.key === 'ArrowLeft' ? -1 : 1
        if (e.shiftKey) go(tradeStep(r, step, dir))
        else go(step + dir)
      } else if ((e.key === 'd' || e.key === 'D') && r.firstDifference >= 0) go(r.firstDifference)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const f = frameAt(r.fifo, step)
  const l = frameAt(r.lifo, step)
  const differs = step === r.firstDifference

  return (
    <section aria-label="Side-by-side replay" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <IconBtn label="Previous trade" onClick={prevTrade}>
          <SkipBack className="size-5" strokeWidth={2.6} />
        </IconBtn>
        <IconBtn label="Back one step" onClick={() => go(step - 1)}>
          <ChevronLeft className="size-5" strokeWidth={2.6} />
        </IconBtn>
        <button
          type="button"
          onClick={toggle}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[3px] border-ink bg-gold px-4 font-sign text-lg shadow-[0_3px_0_var(--ink)] active:translate-y-0.5 active:shadow-none"
        >
          {playing ? <Pause className="size-5" strokeWidth={2.6} aria-hidden="true" /> : <PlayIcon className="size-5" strokeWidth={2.6} aria-hidden="true" />}
          {playing ? 'Pause' : step >= last ? 'Replay' : 'Play'}
        </button>
        <IconBtn label="Forward one step" onClick={() => go(step + 1)}>
          <ChevronRight className="size-5" strokeWidth={2.6} />
        </IconBtn>
        <IconBtn label="Next trade" onClick={nextTrade}>
          <SkipForward className="size-5" strokeWidth={2.6} />
        </IconBtn>
        {r.firstDifference >= 0 && (
          <button
            type="button"
            onClick={() => go(r.firstDifference)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-3 font-sign text-base hover:bg-bg-hi"
          >
            <Split className="size-4" strokeWidth={2.6} aria-hidden="true" /> First difference
          </button>
        )}
        <div className="ml-auto flex overflow-hidden rounded-xl border-2 border-ink" role="group" aria-label="Playback speed">
          {SPEEDS.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={speed === x}
              onClick={() => setSpeed(x)}
              className={`min-h-10 px-2.5 font-sign text-base tabular-nums ${speed === x ? 'bg-ink text-paper' : 'bg-paper hover:bg-bg-hi'}`}
            >
              {x}×
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={last}
          value={step}
          onChange={(e) => go(Number(e.target.value))}
          aria-label="Replay time"
          aria-valuetext={`${(f.t / 1000).toFixed(1)} seconds`}
          className="h-2 flex-1 cursor-pointer accent-[var(--ink)]"
        />
        <span className="w-16 text-right font-sign text-lg tabular-nums">{(Math.max(f.t, l.t) / 1000).toFixed(1)}s</span>
      </div>

      <p className={`min-h-6 font-sign text-base ${differs ? 'text-bad' : 'text-ink-soft'}`} aria-live="polite">
        {differs ? 'Here the two rules first pick different chips.' : step === 0 ? 'Both books start the same.' : ' '}
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <BookPanel title="Queue" sub="FIFO: the head trades first" frame={f} good />
        <BookPanel title="Stack" sub="LIFO: the newest trades first" frame={l} good={false} />
      </div>

      <p className="text-sm text-ink-soft">
        Keys: <Kbd>Space</Kbd> play or pause, <Kbd>←</Kbd>/<Kbd>→</Kbd> one step, <Kbd>Shift</Kbd>+<Kbd>←</Kbd>/<Kbd>→</Kbd> trade to trade
        {r.firstDifference >= 0 && (
          <>
            , <Kbd>D</Kbd> first difference
          </>
        )}
        . Red chips have been skipped by someone newer.
      </p>
    </section>
  )
}

function BookPanel({ title, sub, frame, good }: { title: string; sub: string; frame: Frame; good: boolean }) {
  const skippedNow = new Set(frame.trades.flatMap((t) => t.skipped))
  const fairPct = frame.fills ? Math.round((frame.fairFills / frame.fills) * 100) : 100
  return (
    <div className={`rounded-2xl border-[3px] border-ink p-3 ${good ? 'bg-[#eef9f2]' : 'bg-[#fff1ed]'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-sign text-2xl leading-none">{title}</p>
        <p className="font-sign text-xl tabular-nums">
          {fairPct}% <span className="font-sans text-xs font-bold">fair</span>
        </p>
      </div>
      <p className="text-sm text-ink-soft">{sub}</p>
      <dl className="mt-2 grid grid-cols-3 gap-1 text-center text-[13px]">
        <Stat k="Trades" v={String(frame.fills)} />
        <Stat k="Skipped ahead" v={String(frame.jumps)} />
        <Stat k="Longest wait" v={`${(frame.longestWait / 1000).toFixed(1)}s`} />
      </dl>

      <div className="mt-2 flex flex-col gap-1" aria-label={`${title} book`}>
        {frame.lanes.map((lane) => (
          <div key={`${lane.side}${lane.price}`} className="flex items-center gap-1.5">
            <span
              className={`w-14 shrink-0 rounded-md border-2 border-ink text-center font-sign text-sm leading-6 tabular-nums ${lane.side === 'sell' ? 'bg-ask-soft' : 'bg-bid-soft'}`}
              aria-label={`${lane.side === 'sell' ? 'Ask' : 'Bid'} $${lane.price}`}
            >
              ${lane.price}
            </span>
            <div className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-1" aria-label={lane.chips.length ? `${lane.chips.length} waiting, head first` : 'empty'}>
              {lane.chips.map((c, i) => (
                <span
                  key={c.id}
                  title={`#${c.id}: ${c.left} left, waited ${(c.waited / 1000).toFixed(1)}s${c.jumped ? ', skipped by someone newer' : ''}`}
                  className={`grid h-6 min-w-8 place-items-center rounded-md border-2 px-1 font-sign text-xs tabular-nums ${
                    skippedNow.has(c.id) ? 'border-bad bg-bad text-paper' : c.jumped ? 'border-bad bg-[#ffe3dd] text-bad' : 'border-ink bg-paper'
                  } ${i === 0 ? 'ring-2 ring-ink/30 ring-offset-1' : ''}`}
                >
                  #{c.id}
                  {c.left > 1 && <sub className="ml-px text-[9px]">×{c.left}</sub>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 min-h-12 rounded-xl bg-paper/80 px-2 py-1.5 text-[14px]" aria-live="polite">
        {frame.trades.length === 0 ? <span className="text-ink-soft">No trade this step.</span> : frame.trades.map((t, i) => <TradeLine key={i} t={t} />)}
      </div>
    </div>
  )
}

function TradeLine({ t }: { t: FrameTrade }) {
  const what = `#${t.chip} ${t.side === 'sell' ? 'sold' : 'bought'} ${t.qty} at $${t.price}`
  if (t.skipped.length === 0) return <p className="font-bold text-good">{what}, from the front of the line.</p>
  return (
    <p className="font-bold text-bad">
      {what}, ahead of older {t.skipped.map((x) => `#${x}`).join(', ')}.
    </p>
  )
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg bg-paper/70 px-1 py-0.5">
      <dt className="text-ink-soft">{k}</dt>
      <dd className="font-sign text-lg leading-tight tabular-nums">{v}</dd>
    </div>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="grid size-11 place-items-center rounded-xl border-2 border-ink bg-paper hover:bg-bg-hi">
      {children}
    </button>
  )
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-md border-2 border-ink bg-paper px-1 py-px text-xs font-bold text-ink">{children}</kbd>
}
