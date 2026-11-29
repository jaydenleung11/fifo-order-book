import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeftRight,
  Bot,
  Check,
  Boxes,
  DoorOpen,
  GraduationCap,
  Eye,
  HandCoins,
  Infinity as InfinityIcon,
  Layers,
  Lock,
  LogOut,
  Newspaper,
  OctagonPause,
  Pause,
  Presentation,
  Play as PlayIcon,
  RotateCcw,
  Route,
  Rows3,
  Star,
  Store,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { ENDLESS, ENDLESS_LIVES, LEVELS, withDifficulty, type Difficulty, type LevelDef } from '@/engine/levels'
import { CLERK_MS, Match, type Result, type Upgrades } from '@/engine/match'
import { missionsFor, newlyCompleted } from '@/engine/missions'
import { sideBySide, type SideBySide } from '@/engine/replay'
import type { TraderGame, TraderResult } from '@/engine/trader'
import type { Side } from '@/engine/types'
import { Play } from './Play'
import { TraderPlay } from './TraderMode'
import { Learn } from './Learn'
import { Replay } from './Replay'
import { Sandbox } from './Sandbox'
import { Classroom } from './Classroom'
import { decode, emptySandbox, type Sandbox as SandboxBook, type Scenario } from '@/engine/sandbox'
import { Board } from './Board'
import { Trader } from './art/Trader'
import { isMuted, setMuted, sfx } from './sound'
import { PRICES, loadProgress, saveProgress, type Progress } from './progress'

type Screen =
  | { name: 'menu' }
  | { name: 'intro'; level: number }
  | { name: 'play'; level: number; run: number }
  | { name: 'summary'; level: number; result: Result; fresh: string[]; bonus: number }
  | { name: 'reveal' }
  | { name: 'compare'; level: number; replay: SideBySide }
  | { name: 'shop'; then: number | null }
  | { name: 'trader-pick' }
  | { name: 'trader-play'; side: Side; run: number }
  | { name: 'trader-done'; side: Side; result: TraderResult }
  | { name: 'learn'; lesson: number }
  | { name: 'sandbox'; book: SandboxBook; scenario?: Scenario; key: number }
  | { name: 'classroom' }

/** Move focus to the main button only with a mouse; on phones it would pop the keyboard or jump the page. */
const FINE = typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches

const lvl = (id: number) => (id === ENDLESS.id ? ENDLESS : LEVELS.find((l) => l.id === id)!)
/** The shop opens once level 4 has a star; its upgrades work in level 5 and Endless. */
const shopOpen = (p: Progress) => (p.stars[4] ?? 0) > 0

/** A share link (#sandbox=...) opens the sandbox with that book. */
function firstScreen(): Screen {
  if (typeof location === 'undefined') return { name: 'menu' }
  const m = /^#sandbox=(.+)$/.exec(location.hash)
  const book = m ? decode(decodeURIComponent(m[1])) : null
  return book ? { name: 'sandbox', book, key: Date.now() } : { name: 'menu' }
}

export function Game() {
  const [screen, setScreen] = useState<Screen>(firstScreen)
  // Once a share link has opened its book, drop it from the address bar.
  useEffect(() => {
    if (location.hash.startsWith('#sandbox=')) history.replaceState(null, '', location.pathname + location.search)
  }, [])
  const [progress, setProgress] = useState(loadProgress)
  const [muted, setMute] = useState(isMuted)
  const [paused, setPaused] = useState(false)

  const save = (p: Progress) => setProgress(saveProgress(p))
  // finish() reads the latest progress without changing identity mid-game.
  const progressRef = useRef(progress)
  progressRef.current = progress
  const playDef = (id: number) => withDifficulty(lvl(id), progress.difficulty)

  const start = (level: number) => {
    setPaused(false)
    setScreen({ name: 'play', level, run: Date.now() })
  }
  const startTrader = (side: Side) => {
    setPaused(false)
    setScreen({ name: 'trader-play', side, run: Date.now() })
  }

  const finish = useCallback((m: Match) => {
    const result = m.result()
    const id = m.def.id
    // Missions finished for the first time pay their reward once.
    const fresh = m.def.endless ? [] : newlyCompleted(id, result, progressRef.current.missions).missions
    const bonus = fresh.reduce((s, x) => s + x.reward, 0)
    setProgress((p) =>
      saveProgress({
        ...p,
        stars: m.def.endless ? p.stars : { ...p.stars, [id]: Math.max(p.stars[id] ?? 0, result.stars) },
        bank: p.bank + result.score + bonus,
        endlessBest: m.def.endless ? Math.max(p.endlessBest, result.score) : p.endlessBest,
        missions: { ...p.missions, ...Object.fromEntries(fresh.map((x) => [x.id, true as const])) },
      }),
    )
    setScreen({ name: 'summary', level: id, result, fresh: fresh.map((x) => x.id), bonus })
  }, [])

  const finishTrader = useCallback((g: TraderGame) => {
    const result = g.result()
    const side = g.def.side
    setProgress((p) => saveProgress({ ...p, trader: { ...p.trader, [side]: Math.max(p.trader[side], result.stars) } }))
    setScreen({ name: 'trader-done', side, result })
  }, [])

  const pause = useCallback(() => setPaused(true), [])
  const playing = screen.name === 'play' || screen.name === 'trader-play'

  // P or Escape pauses during play.
  useEffect(() => {
    if (!playing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') setPaused((p) => !p)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [playing])

  const current = 'level' in screen ? screen.level : null
  const def = current ? playDef(current) : lvl(3)
  const restart = () => (screen.name === 'trader-play' ? startTrader(screen.side) : start(def.id))

  const compare = (level: number) => {
    // The same orders and the same timing; only the rule changes.
    setScreen({ name: 'compare', level, replay: sideBySide(playDef(level), 400, progress.upgrades) })
  }

  const next = (level: number) => {
    if (level === 2) setScreen({ name: 'reveal' })
    else if (level === 4) setScreen({ name: 'shop', then: 5 })
    else if (level === 5) setScreen({ name: 'trader-pick' })
    else setScreen({ name: 'intro', level: level + 1 })
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1180px] flex-col px-3 pb-6 pt-3 sm:px-6">
      <header className="flex items-center gap-2 py-2 sm:gap-3">
        <button type="button" onClick={() => setScreen({ name: 'menu' })} aria-label="Match the Book: levels" className="flex items-center gap-2 whitespace-nowrap font-sign text-[clamp(20px,3.2vw,30px)] leading-none">
          <Logo />
          <span className="max-[559px]:hidden">Match the Book</span>
        </button>
        <nav className="ml-auto flex items-center gap-1 sm:gap-2" aria-label="Levels">
          {LEVELS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setScreen({ name: 'intro', level: l.id })}
              aria-label={`Level ${l.id}: ${l.name}`}
              aria-current={current === l.id ? 'step' : undefined}
              className={`grid size-7 place-items-center rounded-full border-2 border-ink font-sign text-sm hover:bg-paper sm:size-8 sm:text-base ${
                current === l.id ? 'bg-ink text-paper hover:bg-ink' : progress.stars[l.id] ? 'bg-paper text-ink' : 'bg-transparent text-ink'
              }`}
            >
              {l.id}
            </button>
          ))}
        </nav>
        {playing && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Resume' : 'Pause'}
            className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper sm:size-9"
          >
            {paused ? <PlayIcon className="size-4" strokeWidth={2.6} /> : <Pause className="size-4" strokeWidth={2.6} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMuted(!muted)
            setMute(!muted)
          }}
          aria-label={muted ? 'Turn sound on' : 'Mute sound'}
          aria-pressed={muted}
          className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper sm:size-9"
        >
          {muted ? <VolumeX className="size-4" strokeWidth={2.6} /> : <Volume2 className="size-4" strokeWidth={2.6} />}
        </button>
      </header>

      <main className="relative mt-2 flex-1">
        {playing ? (
          <>
            {screen.name === 'play' ? (
              <>
                <h1 className="sr-only">{def.endless ? 'Endless' : `Level ${def.id}: ${def.name}`}</h1>
                <Play key={screen.run} def={def} upgrades={progress.upgrades} paused={paused} onPause={pause} onDone={finish} />
                <p className="mt-3 px-1 text-[15px] font-bold text-ink-soft">{def.hint}</p>
                <HowItWorks def={def} />
              </>
            ) : (
              <>
                <h1 className="sr-only">Trader mode</h1>
                <TraderPlay key={screen.run} side={screen.side} paused={paused} onPause={pause} onDone={finishTrader} />
                <p className="mt-3 px-1 text-[15px] font-bold text-ink-soft">Better price, longer wait. Fill all 12 before the bell.</p>
                <HowItWorks trader />
              </>
            )}
            {paused && (
              <div className="absolute inset-0 z-[600] flex items-start justify-center bg-bg/60 pt-10 backdrop-blur-[2px]">
                <Card>
                  <h2 className="text-balance font-sign text-3xl">Paused</h2>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Btn primary onClick={() => setPaused(false)} autoFocus>
                      Resume
                    </Btn>
                    <Btn onClick={restart}>Restart</Btn>
                    <Btn onClick={() => setScreen({ name: 'menu' })}>Levels</Btn>
                  </div>
                </Card>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-6 pt-2 sm:pt-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={screen.name + ('level' in screen ? screen.level : '')}
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
                className={`w-full ${screen.name === 'learn' || screen.name === 'compare' || screen.name === 'sandbox' ? 'max-w-[980px]' : screen.name === 'menu' || screen.name === 'classroom' ? 'max-w-[760px]' : 'max-w-[560px]'}`}
              >
                {screen.name === 'menu' && (
                  <Menu
                    progress={progress}
                    onPick={(id) => setScreen({ name: 'intro', level: id })}
                    onLearn={() => setScreen({ name: 'learn', lesson: 1 })}
                    onSandbox={() => setScreen({ name: 'sandbox', book: emptySandbox(), key: Date.now() })}
                    onClassroom={() => setScreen({ name: 'classroom' })}
                    onTrader={() => setScreen({ name: 'trader-pick' })}
                    onShop={() => setScreen({ name: 'shop', then: null })}
                    onDifficulty={(d) => save({ ...progress, difficulty: d })}
                  />
                )}
                {screen.name === 'learn' && (
                  <Learn lesson={screen.lesson} onLesson={(n) => setScreen({ name: 'learn', lesson: n })} onPlay={() => setScreen({ name: 'intro', level: 1 })} />
                )}
                {screen.name === 'sandbox' && <Sandbox key={screen.key} init={screen.book} scenario={screen.scenario} />}
                {screen.name === 'classroom' && (
                  <Classroom
                    progress={progress}
                    onOpen={(s) => setScreen({ name: 'sandbox', book: s.book, scenario: s, key: Date.now() })}
                    onSandbox={() => setScreen({ name: 'sandbox', book: emptySandbox(), key: Date.now() })}
                  />
                )}
                {screen.name === 'intro' && <Intro def={def} upgrades={progress.upgrades} best={progress.endlessBest} done={progress.missions} onStart={() => start(def.id)} />}
                {screen.name === 'summary' && (
                  <Summary
                    def={def}
                    result={screen.result}
                    best={progress.endlessBest}
                    done={progress.missions}
                    fresh={screen.fresh}
                    bonus={screen.bonus}
                    onRetry={() => start(def.id)}
                    onCompare={def.endless ? undefined : () => compare(def.id)}
                    onNext={def.endless ? () => setScreen({ name: 'menu' }) : () => next(def.id)}
                    nextLabel={def.endless ? 'Levels' : def.id === 4 && shopOpen(progress) ? 'Shop' : def.id === 5 ? 'Trader mode' : 'Next'}
                  />
                )}
                {screen.name === 'reveal' && <Reveal onNext={() => setScreen({ name: 'intro', level: 3 })} />}
                {screen.name === 'compare' && (
                  <Compare
                    replay={screen.replay}
                    onRetry={() => start(screen.level)}
                    onNext={() => next(screen.level)}
                  />
                )}
                {screen.name === 'shop' && (
                  <Shop
                    progress={progress}
                    open={shopOpen(progress)}
                    onBuy={(p) => {
                      sfx.buy()
                      save(p)
                    }}
                    onDone={() => (screen.then ? setScreen({ name: 'intro', level: screen.then }) : setScreen({ name: 'menu' }))}
                    doneLabel={screen.then ? `Level ${screen.then}` : 'Levels'}
                  />
                )}
                {screen.name === 'trader-pick' && <TraderPick best={progress.trader} onPick={startTrader} />}
                {screen.name === 'trader-done' && (
                  <TraderSummary
                    side={screen.side}
                    result={screen.result}
                    onRetry={() => startTrader(screen.side)}
                    onSwitch={() => startTrader(screen.side === 'buy' ? 'sell' : 'buy')}
                    onMenu={() => setScreen({ name: 'menu' })}
                  />
                )}
              </motion.div>
            </AnimatePresence>
            {screen.name === 'intro' && <Preview key={def.id} def={def} />}
          </div>
        )}
      </main>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-soft">
        <span>Aarav Kyparlis &amp; Jayden Leung, CSCI-UA.0102 Data Structures</span>
        <a href="v1/" className="underline underline-offset-2 hover:text-ink">Version 1</a>
      </footer>
    </div>
  )
}

/** The board as it looks when a level opens: its starting chips, nothing to fill yet. */
function Preview({ def }: { def: LevelDef }) {
  const [m] = useState(() => new Match(def))
  const view = (l: ReturnType<Match['lanes']>) => l.map((q) => q.toArray().map((c) => ({ ...c, mood: 'happy' as const })))
  return (
    <div className="pointer-events-none w-full opacity-80" aria-hidden="true">
      <Board def={m.def} bids={view(m.bids)} asks={view(m.asks)} markets={[]} pending={[]} patience={{}} focus={null} takeSide={null} bestLane={-1} recent={[]} idle />
    </div>
  )
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
      <rect x="2" y="5" width="13" height="22" rx="4" fill="var(--bid)" stroke="var(--ink)" strokeWidth="2.5" />
      <rect x="17" y="5" width="13" height="22" rx="4" fill="var(--ask)" stroke="var(--ink)" strokeWidth="2.5" />
      <path d="M8.5 11 l-3 4 h6 z M23.5 21 l-3 -4 h6 z" fill="var(--paper)" />
    </svg>
  )
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-[22px] border-[3px] border-ink bg-paper p-5 shadow-[0_8px_0_var(--ink)] sm:p-7 ${className}`}>{children}</div>
}

function Btn({ children, onClick, primary, autoFocus, disabled }: { children: React.ReactNode; onClick: () => void; primary?: boolean; autoFocus?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      autoFocus={autoFocus && FINE}
      className={`inline-flex min-h-12 items-center gap-2 rounded-2xl border-[3px] border-ink px-5 font-sign text-xl text-ink shadow-[0_4px_0_var(--ink)] transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_6px_0_var(--ink)] active:translate-y-1 active:shadow-none disabled:pointer-events-none disabled:opacity-45 ${
        primary ? 'bg-gold' : 'bg-paper'
      }`}
    >
      {children}
    </button>
  )
}

function Stars({ n, size = 'size-7' }: { n: number; size?: string }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} className={`${size} ${i < n ? 'fill-gold text-ink' : 'fill-transparent text-ink/35'}`} strokeWidth={2.2} />
      ))}
    </span>
  )
}

const ICON: Record<number, React.ReactNode> = {
  1: <DoorOpen className="size-6" strokeWidth={2.4} />,
  2: <Route className="size-6" strokeWidth={2.4} />,
  3: <Layers className="size-6" strokeWidth={2.4} />,
  4: <LogOut className="size-6" strokeWidth={2.4} />,
  5: <Newspaper className="size-6" strokeWidth={2.4} />,
  99: <InfinityIcon className="size-6" strokeWidth={2.4} />,
}

const DIFFS: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Calm' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Rush hour' },
]

function Menu({
  progress,
  onPick,
  onLearn,
  onSandbox,
  onClassroom,
  onTrader,
  onShop,
  onDifficulty,
}: {
  progress: Progress
  onPick: (id: number) => void
  onLearn: () => void
  onSandbox: () => void
  onClassroom: () => void
  onTrader: () => void
  onShop: () => void
  onDifficulty: (d: Difficulty) => void
}) {
  const stars = progress.stars
  const next = LEVELS.find((l) => !stars[l.id])?.id ?? 1
  const open = shopOpen(progress)
  const mode = 'flex w-full items-center gap-3 rounded-2xl border-[3px] border-ink bg-paper p-3 text-left transition-[background-color] hover:bg-bg-hi'
  return (
    <Card>
      <h1 className="text-balance font-sign text-[clamp(34px,6vw,52px)] leading-[0.95]">Match the Book</h1>
      <p className="mt-2 text-[17px]">You are the matching engine. Fill each market order from the right chip.</p>
      <button type="button" onClick={onLearn} className={`${mode} mt-5`}>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-gold">
          <GraduationCap className="size-6" strokeWidth={2.4} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-sign text-xl leading-tight">New here? Learn</span>
          <span className="text-sm text-ink-soft">Seven short lessons, no timer</span>
        </span>
      </button>
      <ol className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {LEVELS.map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => onPick(l.id)} autoFocus={l.id === next && FINE} className={`${mode} ${l.id === next ? 'bg-bg-hi' : ''}`}>
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${l.id % 2 ? 'bg-bid-soft' : 'hatch bg-ask-soft'}`}>{ICON[l.id]}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-sign text-xl leading-tight">
                  {l.id}. {l.name}
                </span>
                <span className="flex items-center gap-2">
                  <Stars n={stars[l.id] ?? 0} size="size-4" />
                  <MissionCount level={l.id} done={progress.missions} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
        <button type="button" onClick={() => onPick(ENDLESS.id)} className={mode}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-gold">{ICON[99]}</span>
          <span className="min-w-0">
            <span className="block font-sign text-xl leading-tight">Endless</span>
            <span className="text-sm tabular-nums text-ink-soft">best {progress.endlessBest}</span>
          </span>
        </button>
        <button type="button" onClick={onTrader} className={mode}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-gold">
            <HandCoins className="size-6" strokeWidth={2.4} />
          </span>
          <span className="min-w-0">
            <span className="block font-sign text-xl leading-tight">Trader</span>
            <span className="flex gap-2 text-sm text-ink-soft">
              <span aria-label={`Buy: ${progress.trader.buy} stars`}>▲{'★'.repeat(progress.trader.buy) || '·'}</span>
              <span aria-label={`Sell: ${progress.trader.sell} stars`}>▼{'★'.repeat(progress.trader.sell) || '·'}</span>
            </span>
          </span>
        </button>
        <button type="button" onClick={onShop} className={mode} aria-label={open ? `Shop, ${progress.bank} points to spend` : 'Shop, opens after level 4'}>
          <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${open ? 'bg-gold' : 'bg-bg'}`}>
            {open ? <Store className="size-6" strokeWidth={2.4} /> : <Lock className="size-6" strokeWidth={2.4} />}
          </span>
          <span className="min-w-0">
            <span className="block font-sign text-xl leading-tight">Shop</span>
            <span className="text-sm tabular-nums text-ink-soft">{open ? `${progress.bank} pts` : 'after level 4'}</span>
          </span>
        </button>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <button type="button" onClick={onSandbox} className={mode}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-bid-soft">
            <Boxes className="size-6" strokeWidth={2.4} />
          </span>
          <span className="min-w-0">
            <span className="block font-sign text-xl leading-tight">Sandbox</span>
            <span className="text-sm text-ink-soft">Your own book, no clock</span>
          </span>
        </button>
        <button type="button" onClick={onClassroom} className={mode}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-bid-soft">
            <Presentation className="size-6" strokeWidth={2.4} />
          </span>
          <span className="min-w-0">
            <span className="block font-sign text-xl leading-tight">Classroom</span>
            <span className="text-sm text-ink-soft">Books to teach with, progress card</span>
          </span>
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="font-sign text-base" id="speed-label">
          Speed
        </span>
        <div role="radiogroup" aria-labelledby="speed-label" className="flex rounded-full border-2 border-ink bg-bg p-0.5">
          {DIFFS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={progress.difficulty === d.id}
              onClick={() => onDifficulty(d.id)}
              className={`rounded-full px-3 py-1 font-sign text-sm ${progress.difficulty === d.id ? 'bg-ink text-paper' : 'hover:bg-paper'}`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
    </Card>
  )
}

function Intro({ def, upgrades, best, done, onStart }: { def: LevelDef; upgrades: Upgrades; best: number; done: Record<string, true>; onStart: () => void }) {
  return (
    <Card>
      <div className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl border-[3px] border-ink bg-gold font-sign text-4xl">{def.endless ? ICON[99] : def.id}</span>
        <div>
          <h2 className="text-balance font-sign text-[34px] leading-none">{def.name}</h2>
          <p className="mt-1.5 text-[17px]">{def.hint}</p>
        </div>
      </div>
      <IntroPicture def={def} />
      {!def.endless && <Missions level={def.id} done={done} />}
      {def.shop && (upgrades.clerk > 0 || upgrades.extraLane || upgrades.peek) && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-bold" aria-label="Your upgrades">
          {upgrades.clerk > 0 && (
            <span className="flex items-center gap-1 rounded-full border-2 border-ink px-2">
              <Bot className="size-4" strokeWidth={2.6} aria-hidden="true" /> ×{upgrades.clerk}
            </span>
          )}
          {upgrades.extraLane && (
            <span className="flex items-center gap-1 rounded-full border-2 border-ink px-2">
              <Rows3 className="size-4" strokeWidth={2.6} aria-hidden="true" /> +1
            </span>
          )}
          {upgrades.peek && (
            <span className="flex items-center gap-1 rounded-full border-2 border-ink px-2">
              <Eye className="size-4" strokeWidth={2.6} aria-hidden="true" /> 3
            </span>
          )}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Btn primary onClick={onStart} autoFocus>
          <PlayIcon className="size-5 fill-current" strokeWidth={2.4} /> Start
        </Btn>
        {def.endless && <span className="font-sign text-base tabular-nums text-ink-soft">best {best}</span>}
        <span className="text-sm text-ink-soft">
          <Keys def={def} />
        </span>
      </div>
    </Card>
  )
}

/** The level's three optional missions, ticked when done; fresh ones are marked new. */
function Missions({ level, done, fresh = [], compact }: { level: number; done: Record<string, true>; fresh?: string[]; compact?: boolean }) {
  const list = missionsFor(level)
  return (
    <section aria-label="Missions" className={compact ? 'mt-3' : 'mt-4'}>
      <h3 className={`flex items-center gap-1.5 font-sign leading-none ${compact ? 'justify-center text-lg' : 'text-xl'}`}>
        <Target className="size-5" strokeWidth={2.6} aria-hidden="true" /> Missions
        <span className="font-sans text-sm font-bold tabular-nums text-ink-soft">
          {list.filter((m) => done[m.id]).length}/{list.length}
        </span>
      </h3>
      <ul className="mt-2 flex flex-col gap-1.5">
        {list.map((m) => {
          const ok = !!done[m.id]
          const isNew = fresh.includes(m.id)
          return (
            <li
              key={m.id}
              className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-[15px] ${
                isNew ? 'border-ink bg-gold' : ok ? 'border-ink bg-bid-soft' : 'border-dashed border-ink/50 bg-paper'
              }`}
            >
              <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 border-ink ${ok ? 'bg-ink text-paper' : 'bg-paper'}`}>
                {ok && <Check className="size-3.5" strokeWidth={3.4} aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1 font-bold">
                {m.text}
                <span className="sr-only">{isNew ? ': done just now' : ok ? ': done' : ': not done yet'}</span>
              </span>
              <span className="shrink-0 font-sign text-base tabular-nums">{isNew ? `New +${m.reward}` : ok ? 'Done' : `+${m.reward}`}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function MissionCount({ level, done }: { level: number; done: Record<string, true> }) {
  const list = missionsFor(level)
  const n = list.filter((m) => done[m.id]).length
  return (
    <span className="flex items-center gap-0.5 text-xs font-bold tabular-nums text-ink-soft" aria-label={`${n} of ${list.length} missions done`}>
      <Target className="size-3.5" strokeWidth={2.8} aria-hidden="true" />
      {n}/{list.length}
    </span>
  )
}

function Keys({ def }: { def: LevelDef }) {
  const parts: React.ReactNode[] = [
    <span key="s">
      <Kbd>Space</Kbd> fill
    </span>,
  ]
  if (def.bids.length + def.asks.length > 1) parts.push(<span key="n"><Kbd>1</Kbd>–<Kbd>3</Kbd> lane</span>)
  if (def.route) parts.push(<span key="t"><Kbd>T</Kbd> ticket</span>)
  if (def.multi > 1) parts.push(<span key="m"><Kbd>M</Kbd> order</span>)
  if (def.cancelShare > 0) parts.push(<span key="c"><Kbd>C</Kbd> cancel</span>)
  if (def.halt) parts.push(<span key="h"><Kbd>H</Kbd> halt</span>)
  return <span className="flex flex-wrap gap-x-3 gap-y-1">{parts}</span>
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-md border-2 border-ink bg-paper px-1.5 py-px text-xs font-bold">{children}</kbd>
}

/** A tiny picture of the level's one new idea. */
function IntroPicture({ def }: { def: LevelDef }) {
  const chip = (id: number, opts: { pick?: boolean; cancel?: boolean; ghost?: boolean } = {}) => (
    <span
      key={id}
      className={`relative grid h-12 w-9 shrink-0 place-items-end rounded-lg border-2 border-ink bg-paper pb-0.5 ${opts.pick ? 'outline-3 outline-offset-2 outline-gold' : ''} ${
        opts.cancel ? 'cancel-flash' : ''
      } ${opts.ghost ? 'border-dashed opacity-60' : ''}`}
    >
      <span className="absolute -left-1.5 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-0.5 font-sign text-[10px] text-paper">{id}</span>
      <span className="absolute inset-x-1 top-1 h-6">
        <Trader look={id + 1} mood="happy" />
      </span>
      {opts.cancel && (
        <span className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full border-2 border-ink bg-paper">
          <LogOut className="size-3 text-bad" strokeWidth={3} />
        </span>
      )}
      <span className="w-full text-center font-sign text-xs leading-none">1</span>
    </span>
  )
  const lane = (price: number, ids: number[], pick: number | null, extra?: React.ReactNode, cancel?: number) => (
    <div className="flex items-center gap-2">
      <span className="w-11 shrink-0 font-sign text-lg">${price}</span>
      <span className="flex items-center gap-1.5">
        {ids.map((id, i) => chip(id, { pick: i === pick, cancel: id === cancel }))}
        {extra}
      </span>
    </div>
  )
  const ticket = (
    <span className="ml-1 flex items-center gap-1">
      <span className="font-sign text-lg" aria-hidden="true">
        ←
      </span>
      <span className="rounded-lg border-2 border-ink bg-ask-soft px-1.5 font-sign text-sm shadow-[0_2px_0_var(--ink)]">▼$102</span>
    </span>
  )
  const market = (n: number) => (
    <span className="grid size-10 place-items-center rounded-full border-[3px] border-ink bg-bid-soft font-sign text-sm leading-none">
      ▲{n}
    </span>
  )
  return (
    <div className="mt-5 flex flex-col gap-2 rounded-2xl border-2 border-ink/20 bg-ask-soft/60 p-3 pt-4" aria-hidden="true">
      {def.id === 1 && lane(101, [1, 2, 3, 4], 0)}
      {def.id === 2 && (
        <>
          {lane(101, [1, 3], 0)}
          {lane(102, [2], null, ticket)}
        </>
      )}
      {def.id === 3 && (
        <>
          <div className="flex gap-2">
            {market(3)}
            {market(1)}
            {market(2)}
          </div>
          {lane(101, [2, 5, 7], 0)}
        </>
      )}
      {def.id === 4 && lane(101, [2, 5, 7, 9], null, undefined, 5)}
      {(def.id === 5 || def.endless) && (
        <div className="flex items-center gap-3 font-sign text-lg">
          <span className="flex items-center gap-1 rounded-xl border-2 border-ink bg-gold px-2">
            <Newspaper className="size-5" strokeWidth={2.4} /> ×8
          </span>
          <span className="flex items-center gap-1 rounded-full border-2 border-ink bg-paper px-2">
            <OctagonPause className="size-5" strokeWidth={2.4} /> Halt
          </span>
          {def.endless && (
            <span className="flex items-center gap-1 text-base">
              {ENDLESS_LIVES}× <span className="text-bad">♥</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function Summary({
  def,
  result,
  best,
  done,
  fresh,
  bonus,
  onRetry,
  onCompare,
  onNext,
  nextLabel,
}: {
  def: LevelDef
  result: Result
  best: number
  done: Record<string, true>
  fresh: string[]
  bonus: number
  onRetry: () => void
  onCompare?: () => void
  onNext: () => void
  nextLabel: string
}) {
  const rows: [string, string][] = [
    ['Score', String(result.score)],
    ['Fairness', `${Math.round(result.fairness * 100)}%`],
    ['Best combo', String(result.bestCombo)],
    ['Mistakes', String(result.mistakes)],
    ['Missed orders', String(result.missed)],
  ]
  if (def.route) rows.push(['Routed / wrong', `${result.routed} / ${result.misroutes}`])
  if (def.cancelShare > 0) rows.push(['Cancels / missed', `${result.cancels} / ${result.missedCancels}`])
  if (result.clerkFills > 0) rows.push(['Auto-clerk fills', String(result.clerkFills)])
  return (
    <div className="mx-auto max-w-[380px]">
      <div className="receipt px-6 py-8 shadow-[0_10px_30px_rgba(42,33,64,.18)]">
        <p className="text-center font-sign text-2xl">{def.endless ? 'Endless' : `Level ${def.id}: ${def.name}`}</p>
        <div className="mt-3 flex justify-center">
          {def.endless ? (
            <p className="font-sign text-xl">{result.score >= best ? 'New best!' : `Best ${best}`}</p>
          ) : (
            <Stars n={result.stars} size="size-10" />
          )}
        </div>
        <dl className="mt-4 border-y-2 border-dashed border-ink/40 py-3 font-mono text-[15px]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between py-0.5">
              <dt>{k}</dt>
              <dd className="font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {!def.endless && <Missions level={def.id} done={done} fresh={fresh} compact />}
        <p className="mt-3 text-center text-sm text-ink-soft">
          +{result.score + bonus} pts to spend in the shop{bonus > 0 && ` (${bonus} from missions)`}
        </p>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Btn onClick={onRetry}>
          <RotateCcw className="size-5" strokeWidth={2.6} /> Again
        </Btn>
        {onCompare && (
          <Btn onClick={onCompare}>
            <ArrowLeftRight className="size-5" strokeWidth={2.6} /> FIFO vs LIFO
          </Btn>
        )}
        <Btn primary onClick={onNext} autoFocus>
          {nextLabel}
        </Btn>
      </div>
    </div>
  )
}

function Reveal({ onNext }: { onNext: () => void }) {
  return (
    <Card>
      <h2 className="text-balance font-sign text-[clamp(28px,5vw,40px)] leading-[1.05]">Best price first, then first in line: price-time priority.</h2>
      <div className="mt-5 flex items-center gap-2 rounded-2xl bg-bg-hi p-3 font-sign text-lg" aria-hidden="true">
        <span className="rounded-lg border-2 border-ink bg-gold px-2">$101</span>
        <span>›</span>
        <span className="rounded-lg border-2 border-ink bg-paper px-2">$102</span>
        <span>›</span>
        <span className="rounded-lg border-2 border-ink bg-paper px-2">$103</span>
        <span className="ml-auto flex items-center gap-1 text-base">
          <DoorOpen className="size-4" strokeWidth={2.6} /> head first
        </span>
      </div>
      <div className="mt-5">
        <Btn primary onClick={onNext} autoFocus>
          Next
        </Btn>
      </div>
    </Card>
  )
}

function Compare({ replay, onRetry, onNext }: { replay: SideBySide; onRetry: () => void; onNext: () => void }) {
  const { fifo, lifo } = replay.results
  const col = (title: string, sub: string, r: Result, good: boolean) => (
    <div className={`rounded-2xl border-[3px] border-ink p-4 ${good ? 'bg-[#e2f6e9]' : 'hatch bg-[#ffe3dd]'}`}>
      <p className="font-sign text-2xl leading-none">{title}</p>
      <p className="text-sm text-ink-soft">{sub}</p>
      <p className="mt-3 flex items-baseline gap-2 font-sign text-5xl leading-none tabular-nums">
        {Math.round(r.fairness * 100)}%<span className="font-sans text-sm font-bold">fair</span>
      </p>
      <dl className="mt-3 grid gap-0.5 text-[15px]">
        <div className="flex justify-between gap-2">
          <dt>Longest wait</dt>
          <dd className="font-bold tabular-nums">{(r.longestWait / 1000).toFixed(1)}s</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Filled ahead of an older chip</dt>
          <dd className="font-bold tabular-nums">{r.jumped}</dd>
        </div>
      </dl>
      <div className="mt-3 flex max-h-[104px] flex-wrap gap-1 overflow-hidden" aria-label={`Filled in this order: ${r.order.join(', ')}`}>
        {r.order.map((id) => (
          <span key={id} className="grid h-6 min-w-7 place-items-center rounded bg-paper px-1 font-sign text-sm">
            {id}
          </span>
        ))}
      </div>
    </div>
  )
  return (
    <Card>
      <h2 className="text-balance font-sign text-[clamp(28px,4.6vw,38px)] leading-none">Same orders. Same timing.</h2>
      <p className="mt-1 text-ink-soft">Watch a queue and a stack fill the same orders, step by step.</p>
      <div className="mt-4">
        <Replay r={replay} />
      </div>
      <h3 className="mt-6 font-sign text-2xl leading-none">At the end</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {col('Queue', 'FIFO: oldest chip first', fifo, true)}
        {col('Stack', 'LIFO: newest chip first', lifo, false)}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Btn onClick={onRetry}>
          <RotateCcw className="size-5" strokeWidth={2.6} /> Again
        </Btn>
        <Btn primary onClick={onNext}>
          Next
        </Btn>
      </div>
    </Card>
  )
}

function Shop({ progress, open, onBuy, onDone, doneLabel }: { progress: Progress; open: boolean; onBuy: (p: Progress) => void; onDone: () => void; doneLabel: string }) {
  const up = progress.upgrades
  const clerkPrice = up.clerk < 3 ? PRICES.clerk[up.clerk] : null
  const items: { key: string; icon: React.ReactNode; name: string; line: string; price: number | null; owned: string | null; buy: () => Progress }[] = [
    {
      key: 'clerk',
      icon: <Bot className="size-7" strokeWidth={2.4} />,
      name: up.clerk ? `Auto-clerk ×${up.clerk + (up.clerk < 3 ? 1 : 0)}` : 'Auto-clerk',
      line: `A matching engine: dequeues the best head every ${(CLERK_MS[Math.min(3, up.clerk + 1)] / 1000).toFixed(1)}s.`,
      price: clerkPrice,
      owned: up.clerk === 3 ? 'Max' : null,
      buy: () => ({ ...progress, bank: progress.bank - clerkPrice!, upgrades: { ...up, clerk: up.clerk + 1 } }),
    },
    {
      key: 'lane',
      icon: <Rows3 className="size-7" strokeWidth={2.4} />,
      name: 'Extra lane',
      line: 'One more price on each side: more depth.',
      price: PRICES.extraLane,
      owned: up.extraLane ? 'Owned' : null,
      buy: () => ({ ...progress, bank: progress.bank - PRICES.extraLane, upgrades: { ...up, extraLane: true } }),
    },
    {
      key: 'peek',
      icon: <Eye className="size-7" strokeWidth={2.4} />,
      name: 'Peek',
      line: 'See the next 3 arrivals.',
      price: PRICES.peek,
      owned: up.peek ? 'Owned' : null,
      buy: () => ({ ...progress, bank: progress.bank - PRICES.peek, upgrades: { ...up, peek: true } }),
    },
  ]
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-sign text-[34px] leading-none">Shop</h2>
        <span className="font-sign text-2xl tabular-nums" aria-label={`${progress.bank} points to spend`}>
          {progress.bank} pts
        </span>
      </div>
      {!open && (
        <p className="mt-3 flex items-center gap-2 font-bold">
          <Lock className="size-5" strokeWidth={2.4} aria-hidden="true" /> Opens after level 4.
        </p>
      )}
      <ul className="mt-4 grid gap-2.5">
        {items.map((it) => {
          const can = open && !it.owned && it.price !== null && progress.bank >= it.price
          return (
            <li key={it.key} className="flex items-center gap-3 rounded-2xl border-[3px] border-ink p-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-bg-hi">{it.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-sign text-xl leading-tight">{it.name}</span>
                <span className="block text-sm">{it.line}</span>
              </span>
              {it.owned ? (
                <span className="font-sign text-lg text-good">{it.owned}</span>
              ) : (
                <button
                  type="button"
                  disabled={!can}
                  onClick={() => onBuy(it.buy())}
                  aria-label={`Buy ${it.name} for ${it.price} points`}
                  className="min-h-11 shrink-0 rounded-xl border-[3px] border-ink bg-gold px-3 font-sign text-lg tabular-nums shadow-[0_3px_0_var(--ink)] active:translate-y-0.5 active:shadow-none disabled:bg-paper disabled:opacity-50 disabled:shadow-none"
                >
                  {it.price}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-sm text-ink-soft">Upgrades work in level 5 and Endless.</p>
      <div className="mt-4">
        <Btn primary onClick={onDone} autoFocus>
          {doneLabel}
        </Btn>
      </div>
    </Card>
  )
}

function TraderPick({ best, onPick }: { best: { buy: number; sell: number }; onPick: (s: Side) => void }) {
  return (
    <Card>
      <div className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl border-[3px] border-ink bg-gold">
          <HandCoins className="size-9" strokeWidth={2.2} />
        </span>
        <div>
          <h2 className="text-balance font-sign text-[34px] leading-none">Trader mode</h2>
          <p className="mt-1.5 text-[17px]">Now you place the orders. Get 12 at the best average price.</p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        {(['buy', 'sell'] as Side[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            autoFocus={s === 'buy' && FINE}
            className={`flex flex-col items-center gap-1 rounded-2xl border-[3px] border-ink p-4 shadow-[0_4px_0_var(--ink)] transition-[transform,box-shadow] hover:-translate-y-0.5 active:translate-y-1 active:shadow-none ${s === 'buy' ? 'bg-bid-soft' : 'hatch bg-ask-soft'}`}
          >
            <span className={`text-3xl ${s === 'buy' ? 'text-bid' : 'text-ask'}`} aria-hidden="true">
              {s === 'buy' ? '▲' : '▼'}
            </span>
            <span className="font-sign text-2xl">{s === 'buy' ? 'Buy 12' : 'Sell 12'}</span>
            <Stars n={best[s]} size="size-4" />
          </button>
        ))}
      </div>
    </Card>
  )
}

function TraderSummary({ side, result, onRetry, onSwitch, onMenu }: { side: Side; result: TraderResult; onRetry: () => void; onSwitch: () => void; onMenu: () => void }) {
  const buy = side === 'buy'
  const rows: [string, string][] = [
    [buy ? 'Bought' : 'Sold', String(result.filled)],
    ['Average price', `$${result.avg.toFixed(2)}`],
    ['Versus $100', `${result.edge >= 0 ? '+' : '−'}$${Math.abs(result.edge).toFixed(2)} each`],
    ['Filled at the bell', String(result.late)],
  ]
  return (
    <div className="mx-auto max-w-[380px]">
      <div className="receipt px-6 py-8 shadow-[0_10px_30px_rgba(42,33,64,.18)]">
        <p className="text-center font-sign text-2xl">Trader: {buy ? 'buy' : 'sell'} 12</p>
        <div className="mt-3 flex justify-center">
          <Stars n={result.stars} size="size-10" />
        </div>
        <dl className="mt-4 border-y-2 border-dashed border-ink/40 py-3 font-mono text-[15px]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between py-0.5">
              <dt>{k}</dt>
              <dd className="font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-center text-sm text-ink-soft">
          {buy ? 'Paid' : 'Received'} ${result.total} in all
        </p>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Btn onClick={onRetry}>
          <RotateCcw className="size-5" strokeWidth={2.6} /> Again
        </Btn>
        <Btn onClick={onSwitch}>{buy ? '▼ Sell' : '▲ Buy'}</Btn>
        <Btn primary onClick={onMenu} autoFocus>
          Levels
        </Btn>
      </div>
    </div>
  )
}

function HowItWorks({ def, trader }: { def?: LevelDef; trader?: boolean }) {
  return (
    <details className="mt-4 max-w-[640px] rounded-2xl border-2 border-ink/25 bg-paper/60 px-4 py-2.5">
      <summary className="cursor-pointer font-bold">How it works</summary>
      <ul className="mt-2 grid gap-1 font-mono text-[13.5px]" translate="no">
        {trader ? (
          <>
            <li>your order joins the tail of its price: enqueue, O(1)</li>
            <li>market orders fill the best price first, head first</li>
            <li>a better price that arrives later still goes ahead of you</li>
            <li>the same price that arrives later goes behind you</li>
            <li>pulling your order: removed from the middle, O(n); you lose your place</li>
          </>
        ) : (
          def && (
            <>
              <li>new limit order joins the tail: enqueue(chip), O(1)</li>
              <li>fill the head: dequeue(), O(1)</li>
              <li>fill anyone else: walk the lane, O(n)</li>
              {def.bids.length + def.asks.length > 1 && <li>one queue per price; best price first</li>}
              {def.route && <li>route a ticket: pick the queue by price, then enqueue</li>}
              {def.multi > 1 && <li>several market orders wait in their own queue</li>}
              {def.cancelShare > 0 && <li>cancel from the middle: find it, O(n); head or tail, O(1)</li>}
              {def.halt && <li>Halt: arrivals wait a few seconds, for a cost</li>}
              {def.shop && <li>auto-clerk: a tiny matching engine, dequeue() at the best price</li>}
            </>
          )
        )}
      </ul>
    </details>
  )
}
