import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, type PanInfo } from 'motion/react'
import { ArrowLeft, ArrowRight, Bot, DoorOpen, Eye, Hourglass, LogOut, Newspaper, OctagonPause, UserPlus } from 'lucide-react'
import { Trader, type Mood } from './art/Trader'
import type { ActiveMarket, Chip, Fill, MatchEvent, Ticket } from '@/engine/match'
import type { LevelDef, LimitArrival, MarketArrival } from '@/engine/levels'
import type { Side } from '@/engine/types'

export type ChipView = Chip & { mood: Mood }
export type Recent = { ev: MatchEvent; key: number }
type Peek = { kind: 'limit'; a: LimitArrival } | { kind: 'market'; a: MarketArrival }

interface BoardProps {
  def: LevelDef
  bids: ChipView[][]
  asks: ChipView[][]
  markets: ActiveMarket[]
  pending: MarketArrival[]
  /** Patience left per market id, 0..1. */
  patience: Record<number, number>
  /** The market order the player is filling (selected, or the oldest). */
  focus: ActiveMarket | null
  /** Side `focus` takes from, and its best lane. */
  takeSide: Side | null
  bestLane: number
  selectedMarket?: number | null
  tray?: (Ticket & { left: number })[]
  selectedTicket?: number | null
  recent: Recent[]
  /** Auto-clerk level and how far along its timer is, 0..1. */
  clerk?: { level: number; progress: number }
  peek?: Peek[]
  halted?: boolean
  /** A news shock just landed. */
  news?: boolean
  onTap?: (side: Side, lane: number, id: number) => void
  onLane?: (side: Side, lane: number) => void
  onSelectMarket?: (id: number) => void
  onSelectTicket?: (id: number) => void
  onDropTicket?: (id: number, side: Side, lane: number) => void
  onDropMarket?: (id: number, side: Side, lane: number) => void
  /** An empty board for menus. */
  idle?: boolean
}

type Drag = { kind: 'ticket'; side: Side; lane: number } | { kind: 'market'; side: Side } | null

/** Which lane, if any, is under a point on screen. */
function dropTarget(info: PanInfo): { side: Side; lane: number } | null {
  const x = info.point.x - window.scrollX
  const y = info.point.y - window.scrollY
  for (const el of document.elementsFromPoint(x, y)) {
    const d = (el as HTMLElement).dataset?.drop
    if (d) {
      const [side, lane] = d.split(':')
      return { side: side as Side, lane: Number(lane) }
    }
  }
  return null
}

export function Board(p: BoardProps) {
  const [drag, setDrag] = useState<Drag>(null)
  const hasBids = p.def.bids.length > 0
  const hasAsks = p.def.asks.length > 0
  const both = hasBids && hasAsks
  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      {p.def.route && !p.idle && <Tray {...p} setDrag={setDrag} />}
      <div
        className={`relative grid items-stretch gap-2 sm:gap-3 ${
          both ? 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(150px,200px)_minmax(0,1fr)]' : 'grid-cols-1 sm:grid-cols-[minmax(150px,200px)_minmax(0,1fr)]'
        }`}
      >
        {hasBids && <Panel side="buy" {...p} drag={drag} />}
        <div className={`${both ? 'order-first col-span-2 sm:order-none sm:col-span-1' : 'order-first'}`}>
          <Center {...p} setDrag={setDrag} />
        </div>
        {hasAsks && <Panel side="sell" {...p} drag={drag} />}
        <AnimatePresence>
          {p.news && (
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute left-1/2 top-1/2 z-[400] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-2xl border-[3px] border-ink bg-gold px-4 py-2 font-sign text-2xl shadow-[0_6px_0_var(--ink)]"
              role="status"
            >
              <Newspaper className="size-7" strokeWidth={2.4} aria-hidden="true" /> News!
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ tray */

function Tray({ tray = [], selectedTicket, onSelectTicket, onDropTicket, halted, def, setDrag, recent }: BoardProps & { setDrag: (d: Drag) => void }) {
  const dragged = useRef(false)
  const bad = recent.filter((r) => r.ev.type === 'misroute').slice(-1)
  return (
    <section
      aria-label="Incoming orders: drag each to its price"
      className={`relative flex min-h-[62px] items-center gap-2 rounded-2xl border-[3px] border-dashed border-ink/40 bg-paper/60 px-2 py-1.5 ${halted ? 'halted' : ''}`}
    >
      <span className="flex shrink-0 flex-col items-center font-sign text-xs leading-none text-ink-soft">
        <UserPlus className="mb-0.5 size-5" strokeWidth={2.4} aria-hidden="true" />
        new
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        <AnimatePresence initial={false} mode="popLayout">
          {tray.map((t) => {
            const price = (t.side === 'buy' ? def.bids : def.asks)[t.lane]
            const sel = selectedTicket === t.id
            return (
              <motion.button
                key={t.id}
                layout="position"
                type="button"
                drag
                dragSnapToOrigin
                dragMomentum={false}
                whileDrag={{ scale: 1.12, zIndex: 500, rotate: -3 }}
                onDragStart={() => {
                  dragged.current = true
                  setDrag({ kind: 'ticket', side: t.side, lane: t.lane })
                }}
                onDragEnd={(_, info) => {
                  setDrag(null)
                  const at = dropTarget(info)
                  if (at) onDropTicket?.(t.id, at.side, at.lane)
                  window.setTimeout(() => (dragged.current = false), 50)
                }}
                onClick={() => !dragged.current && onSelectTicket?.(t.id)}
                initial={{ y: -20, opacity: 0, scale: 0.8 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.2 } }}
                aria-pressed={sel}
                aria-label={`New ${t.side === 'buy' ? 'bid' : 'ask'} #${t.id} for ${t.size} at $${price}`}
                className={`relative flex h-[50px] touch-none select-none flex-col items-center justify-center rounded-xl border-2 border-ink px-2 shadow-[0_3px_0_var(--ink)] ${
                  t.side === 'buy' ? 'bg-bid-soft' : 'hatch bg-ask-soft'
                } ${sel ? '-translate-y-1 outline-3 outline-offset-2 outline-ink' : ''} ${t.left < 0.3 ? 'hurry' : ''}`}
              >
                <span className="absolute -left-1.5 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 font-sign text-[10px] leading-none text-paper">{t.id}</span>
                <span className="flex items-center gap-0.5 font-sign text-lg leading-none">
                  <span className={`text-xs ${t.side === 'buy' ? 'text-bid' : 'text-ask'}`} aria-hidden="true">
                    {t.side === 'buy' ? '▲' : '▼'}
                  </span>
                  ${price}
                </span>
                <span className="font-sign text-xs leading-none text-ink-soft">×{t.size}</span>
                {/* time left before it is routed late */}
                <span className="absolute inset-x-1.5 bottom-0.5 h-[3px] overflow-hidden rounded-full bg-ink/15" aria-hidden="true">
                  <span className={`block h-full ${t.left < 0.3 ? 'bg-bad' : 'bg-ink/60'}`} style={{ width: `${t.left * 100}%` }} />
                </span>
              </motion.button>
            )
          })}
        </AnimatePresence>
        {tray.length === 0 && <span className="self-center text-sm text-ink-soft/70" aria-hidden="true">·</span>}
      </div>
      <div className="pointer-events-none absolute right-2 top-1">
        <OpTags items={bad} align="right" below />
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- centre */

function Center({ markets, pending, patience, focus, idle, def, onSelectMarket, onDropMarket, setDrag, clerk, peek, halted, recent }: BoardProps & { setDrag: (d: Drag) => void }) {
  const multi = def.multi > 1
  const clerkTags = recent.filter((r) => r.ev.type === 'fill' && r.ev.by === 'clerk').slice(-1)
  return (
    <div className={`relative flex h-full flex-col items-center justify-center gap-2 rounded-[20px] border-[3px] border-ink bg-paper p-2 sm:p-3 ${halted ? 'halted' : ''}`}>
      {/* incoming market orders wait in a queue of their own */}
      <div className="flex min-h-6 flex-wrap items-center justify-center gap-1" aria-label={`${pending.length} market orders waiting`}>
        {halted && <OctagonPause className="size-5 text-bad" strokeWidth={2.6} aria-label="Arrivals halted" />}
        {pending.slice(0, 5).map((m) => (
          <span key={m.id} className={`grid h-6 min-w-6 place-items-center rounded-md border-2 border-ink px-1 font-sign text-xs ${m.side === 'buy' ? 'bg-bid-soft' : 'hatch bg-ask-soft'}`}>
            {m.side === 'buy' ? '▲' : '▼'}
            {m.size}
          </span>
        ))}
        {pending.length > 5 && <span className="font-sign text-sm">+{pending.length - 5}</span>}
      </div>

      <div className={`flex items-center justify-center gap-2 ${multi ? 'flex-row flex-wrap sm:flex-col' : ''}`}>
        <AnimatePresence mode="popLayout" initial={false}>
          {!idle &&
            markets.map((m) => (
              <MarketCard
                key={m.id}
                m={m}
                patience={patience[m.id] ?? 1}
                focused={focus?.id === m.id}
                small={multi}
                both={def.bids.length > 0 && def.asks.length > 0}
                onSelect={() => onSelectMarket?.(m.id)}
                onDrop={(side, lane) => onDropMarket?.(m.id, side, lane)}
                setDrag={setDrag}
              />
            ))}
          {(idle || markets.length === 0) && (
            <motion.div key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid size-[64px] place-items-center rounded-full border-[3px] border-dashed border-ink/30 sm:size-[88px]">
              <Hourglass className="size-7 text-ink/40" strokeWidth={2.4} aria-label="Waiting for a market order" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {clerk && clerk.level > 0 && !idle && (
        <div className="relative flex w-full max-w-[170px] items-center gap-1.5 rounded-full border-2 border-ink bg-bg-hi px-2 py-0.5" title="Auto-clerk: a small matching engine">
          <Bot className="size-4 shrink-0" strokeWidth={2.6} aria-hidden="true" />
          <span className="font-mono text-[10px] font-semibold" translate="no">
            engine ×{clerk.level}
          </span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/15" aria-hidden="true">
            <span className="block h-full bg-ink" style={{ width: `${clerk.progress * 100}%` }} />
          </span>
          <div className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2">
            <OpTags items={clerkTags} align="left" />
          </div>
        </div>
      )}

      {peek && peek.length > 0 && !idle && (
        <div className="flex items-center gap-1" aria-label="Next arrivals">
          <Eye className="size-4 text-ink-soft" strokeWidth={2.4} aria-hidden="true" />
          {peek.map((x, i) =>
            x.kind === 'market' ? (
              <span key={i} className="grid h-5 min-w-5 place-items-center rounded-full border-2 border-ink bg-paper px-0.5 font-sign text-[11px]">
                {x.a.side === 'buy' ? '▲' : '▼'}
                {x.a.size}
              </span>
            ) : (
              <span key={i} className={`grid h-5 min-w-5 place-items-center rounded-md border-2 border-ink/50 px-0.5 font-sign text-[11px] ${x.a.side === 'buy' ? 'bg-bid-soft' : 'hatch bg-ask-soft'}`}>
                {x.a.side === 'buy' ? '▲' : '▼'}
                {x.a.size}
              </span>
            ),
          )}
        </div>
      )}
    </div>
  )
}

function MarketCard({
  m,
  patience,
  focused,
  small,
  both,
  onSelect,
  onDrop,
  setDrag,
}: {
  m: ActiveMarket
  patience: number
  focused: boolean
  small: boolean
  both: boolean
  onSelect: () => void
  onDrop: (side: Side, lane: number) => void
  setDrag: (d: Drag) => void
}) {
  const dragged = useRef(false)
  const take: Side = m.side === 'buy' ? 'sell' : 'buy'
  const size = small ? 'size-[58px] sm:size-[64px]' : 'size-[72px] sm:size-[100px]'
  return (
    <motion.button
      type="button"
      layout="position"
      drag
      dragSnapToOrigin
      dragMomentum={false}
      whileDrag={{ scale: 1.1, zIndex: 500 }}
      onDragStart={() => {
        dragged.current = true
        setDrag({ kind: 'market', side: take })
      }}
      onDragEnd={(_, info) => {
        setDrag(null)
        const at = dropTarget(info)
        if (at) onDrop(at.side, at.lane)
        window.setTimeout(() => (dragged.current = false), 50)
      }}
      onClick={() => !dragged.current && onSelect()}
      initial={{ y: -30, opacity: 0, scale: 0.9 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ scale: 0.8, opacity: 0, transition: { duration: 0.2 } }}
      aria-pressed={small ? focused : undefined}
      aria-label={`Market ${m.side} order for ${m.size}, ${m.size - m.left} filled${focused ? ', selected' : ''}`}
      className={`relative flex touch-none select-none items-center gap-1.5 rounded-2xl p-1 ${small ? 'flex-col' : 'flex-row sm:flex-col'} ${
        patience < 0.25 ? 'hurry' : ''
      } ${small && focused ? 'bg-gold/40 outline-3 outline-gold' : ''}`}
    >
      <span className={`relative grid shrink-0 place-items-center ${size}`}>
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="44" fill={m.side === 'buy' ? 'var(--bid-soft)' : 'var(--ask-soft)'} stroke="color-mix(in srgb, var(--ink) 15%, transparent)" strokeWidth="8" />
          <circle cx="50" cy="50" r="44" fill="none" stroke={patience < 0.25 ? 'var(--bad)' : 'var(--ink)'} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${patience * 276.5} 276.5`} />
        </svg>
        <span className="relative flex flex-col items-center leading-none">
          <span className={`${small ? 'text-base' : 'text-2xl'} ${m.side === 'buy' ? 'text-bid' : 'text-ask'}`} aria-hidden="true">
            {m.side === 'buy' ? '▲' : '▼'}
          </span>
          <span className={`font-sign ${small ? 'text-[22px]' : 'text-[28px] sm:text-[34px]'}`}>{m.left}</span>
        </span>
      </span>
      <span className="flex flex-col items-center gap-1">
        {m.size > 1 && <Pips total={m.size} filled={m.size - m.left} side={m.side} big={!small} />}
        {/* which way it goes: a buy takes from the asks, a sell from the bids */}
        <span className={`flex items-center gap-0.5 rounded-full border-2 border-ink px-2 font-sign ${small ? 'text-xs' : 'py-0.5 text-base'} ${take === 'sell' ? 'bg-ask-soft' : 'bg-bid-soft'}`}>
          {take === 'buy' && both && <ArrowLeft className="size-3.5" strokeWidth={3} aria-hidden="true" />}
          {m.side === 'buy' ? 'Buy' : 'Sell'}
          {(take === 'sell' || !both) && <ArrowRight className="size-3.5" strokeWidth={3} aria-hidden="true" />}
        </span>
      </span>
    </motion.button>
  )
}

function Pips({ total, filled, side, big }: { total: number; filled: number; side: Side; big?: boolean }) {
  return (
    <span className="flex flex-wrap justify-center gap-0.5" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`${big ? 'size-3' : 'size-1.5'} rounded-[3px] border border-ink ${i < filled ? 'bg-ink' : side === 'buy' ? 'bg-bid-soft' : 'bg-ask-soft'}`} />
      ))}
    </span>
  )
}

/* ----------------------------------------------------------------- lanes */

function Panel({ side, def, bids, asks, takeSide, idle, drag, ...rest }: BoardProps & { side: Side; drag: Drag }) {
  const prices = side === 'buy' ? def.bids : def.asks
  const lanes = side === 'buy' ? bids : asks
  const live = !idle && takeSide === side
  const dim = !idle && !drag && takeSide !== null && takeSide !== side && !(rest.selectedTicket != null)
  return (
    <section
      aria-label={side === 'buy' ? 'Bids' : 'Asks'}
      className={`rounded-[20px] border-[3px] border-ink p-2 transition-[opacity] sm:p-3 ${side === 'buy' ? 'bg-bid-soft/70' : 'bg-ask-soft/70'} ${dim ? 'opacity-55' : 'opacity-100'}`}
    >
      <h2 className={`mb-1.5 flex items-center gap-1.5 font-sign text-lg leading-none ${side === 'buy' ? 'justify-end text-bid' : 'text-ask'}`}>
        <span aria-hidden="true">{side === 'buy' ? '▲' : '▼'}</span>
        {side === 'buy' ? 'Bids' : 'Asks'}
      </h2>
      <div className="flex flex-col gap-1.5">
        {prices.map((price, i) => (
          <Lane
            key={price}
            side={side}
            lane={i}
            price={price}
            chips={lanes[i] ?? []}
            live={live}
            multi={prices.length > 1}
            policy={def.policy}
            idle={idle}
            target={drag ? (drag.kind === 'ticket' ? drag.side === side : drag.side === side) : false}
            {...rest}
          />
        ))}
      </div>
    </section>
  )
}

function chipWidth(width: number, multi: boolean) {
  if (width >= 420) return multi ? 50 : 62
  if (width >= 260) return multi ? 42 : 50
  return 34
}

export interface LaneProps {
  side: Side
  lane: number
  price: number
  chips: ChipView[]
  /** The focused market order takes from this side. */
  live: boolean
  multi: boolean
  policy: 'fifo' | 'lifo'
  idle?: boolean
  /** Something is being dragged that could land here. */
  target?: boolean
  bestLane: number
  recent: Recent[]
  selectedTicket?: number | null
  /** Trader mode: the player's own chip, and its place in line. */
  mine?: number
  mineRank?: number
  /** Small note under the price (Trader mode: time to fill from here). */
  note?: string
  laneLabel?: string
  onTap?: (side: Side, lane: number, id: number) => void
  onLane?: (side: Side, lane: number) => void
}

export function Lane({ side, lane, price, chips, live, multi, policy, idle, target, bestLane, recent, selectedTicket, mine, mineRank, note, laneLabel, onTap, onLane }: LaneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(400)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const bid = side === 'buy'
  const w = chipWidth(width, multi)
  const h = Math.round(w * 1.42)
  const n = chips.length
  // Room left for chips after the tail marker; chips overlap when the lane is crowded.
  const room = width - 38
  const step = n > 1 ? Math.max(8, Math.min(w + 4, (room - w) / (n - 1))) : w + 4
  const lifo = policy === 'lifo'
  const isBest = live && lane === bestLane
  const mineTags = recent.filter((r) => 'side' in r.ev && r.ev.side === side && 'lane' in r.ev && r.ev.lane === lane)
  const tailTags = mineTags.filter((r) => r.ev.type === 'enqueue' || r.ev.type === 'misroute' || (r.ev.type === 'fill' && lifo))
  const headTags = mineTags.filter((r) => (r.ev.type === 'fill' && !lifo && r.ev.by !== 'clerk') || r.ev.type === 'cancel' || r.ev.type === 'cancel-miss')
  // The chip the rule fills next: head (FIFO) or tail (LIFO).
  const ruleIdx = lifo ? n - 1 : 0
  const priceAction = !idle && onLane && (live || selectedTicket != null || laneLabel)

  return (
    <div data-drop={`${side}:${lane}`} className={`flex items-stretch gap-1.5 rounded-2xl ${bid ? 'flex-row-reverse' : ''} ${target ? 'drop-target' : ''}`}>
      {/* the price, at the inner edge where the head is */}
      <button
        type="button"
        disabled={!priceAction}
        onClick={() => onLane?.(side, lane)}
        aria-label={laneLabel ?? (selectedTicket != null ? `Route to $${price}` : `Fill from $${price}`)}
        className={`relative flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border-2 sm:w-14 ${isBest ? 'border-ink bg-gold' : 'border-ink/25 bg-paper/70'} ${
          priceAction ? 'cursor-pointer hover:border-ink' : 'cursor-default'
        } ${selectedTicket != null && !idle ? 'border-dashed border-ink' : ''}`}
      >
        <span className="font-sign text-[clamp(15px,2vw,20px)] leading-none">${price}</span>
        {multi && !idle && !laneLabel && <kbd className="mt-0.5 rounded bg-ink px-1 text-[10px] font-bold text-paper">{lane + 1}</kbd>}
        {note && <span className="mt-0.5 font-mono text-[9.5px] font-semibold leading-none text-ink-soft">{note}</span>}
      </button>

      {/* the queue */}
      <div ref={ref} className={`relative flex min-w-0 flex-1 items-end pt-6 ${bid ? 'flex-row-reverse' : ''}`} style={{ minHeight: h + 24 }}>
        <AnimatePresence initial={false} mode="popLayout">
          {chips.map((c, i) => {
            const isMine = mine === c.id
            return (
              <motion.button
                key={c.id}
                layout="position"
                type="button"
                tabIndex={-1}
                initial={{ x: bid ? -50 : 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ y: -28, opacity: 0, scale: 0.7, transition: { duration: 0.3 } }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                onClick={() => onTap?.(side, lane, c.id)}
                className={`relative shrink-0 cursor-pointer rounded-xl border-2 border-ink text-left shadow-[0_3px_0_var(--ink)] transition-[box-shadow] hover:shadow-[0_5px_0_var(--ink)] active:shadow-none ${
                  isMine ? 'bg-gold' : bid ? 'bg-paper' : 'hatch bg-paper'
                } ${!idle && isBest && i === ruleIdx && !c.wantsCancel ? 'head-glow-ring' : ''} ${c.wantsCancel ? 'cancel-flash' : ''}`}
                style={{
                  width: w,
                  height: h,
                  zIndex: c.wantsCancel || isMine ? 120 : 100 - i,
                  // the gap toward the head; the head chip itself has none
                  [bid ? 'marginRight' : 'marginLeft']: i === 0 ? 0 : step - w,
                }}
                aria-label={`${isMine ? 'Your order' : `Order ${c.id}`}, ${c.left} of ${c.size} left${c.wantsCancel ? ', wants to cancel' : `, ${c.mood}`}`}
              >
                <span className="absolute -left-1.5 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 font-sign text-[11px] leading-none text-paper">
                  {isMine ? 'you' : c.id}
                </span>
                <span className={`absolute right-1 top-0.5 text-[10px] ${bid ? 'text-bid' : 'text-ask'}`} aria-hidden="true">
                  {bid ? '▲' : '▼'}
                </span>
                <span className="absolute inset-x-1 top-2 block" style={{ height: h * 0.5 }}>
                  <Trader look={c.look} mood={c.mood} />
                </span>
                <span className="absolute inset-x-0 bottom-1 flex flex-col items-center gap-0.5">
                  <motion.span key={c.left} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="font-sign text-[15px] leading-none">
                    {c.left}
                  </motion.span>
                  {c.size > 1 && <Pips total={c.size} filled={c.size - c.left} side={side} />}
                </span>
                {c.wantsCancel && (
                  <span className="absolute -right-2 -top-2.5 grid size-6 place-items-center rounded-full border-2 border-ink bg-paper" aria-hidden="true">
                    <LogOut className="size-3.5 text-bad" strokeWidth={3} />
                  </span>
                )}
                {isMine && mineRank !== undefined && (
                  <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-ink bg-paper px-1.5 font-sign text-[11px] leading-4">#{mineRank}</span>
                )}
                {i === 0 && (
                  <span className="absolute -top-5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-gold px-1.5 font-mono text-[9.5px] font-semibold leading-4 text-ink" translate="no">
                    <DoorOpen className="size-2.5" strokeWidth={3} aria-hidden="true" />
                    head
                  </span>
                )}
              </motion.button>
            )
          })}
        </AnimatePresence>

        {/* tail marker: new orders join here */}
        <motion.div layout="position" className={`relative z-[150] flex shrink-0 flex-col items-center self-end ${bid ? 'mr-1.5' : 'ml-1.5'}`} aria-hidden="true">
          <span className="grid size-6 place-items-center rounded-full border-2 border-ink bg-paper">
            <UserPlus className="size-3.5" strokeWidth={2.6} />
          </span>
          <span className="font-mono text-[9.5px] font-semibold" translate="no">
            tail
          </span>
          <OpTags items={tailTags} align={bid ? 'left' : 'right'} />
        </motion.div>

        <div className={`pointer-events-none absolute top-0 z-[200] ${bid ? 'right-0' : 'left-0'}`}>
          <OpTags items={headTags} align={bid ? 'right' : 'left'} below />
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------- op tags */

type Tone = 'ok' | 'bad' | 'note'
function label(ev: MatchEvent): { text: string; cost: string; tone: Tone; bot?: boolean } | null {
  switch (ev.type) {
    case 'enqueue':
      return ev.by === 'late' ? { text: 'late enqueue', cost: 'O(1)', tone: 'bad' } : { text: 'enqueue', cost: 'O(1)', tone: 'note' }
    case 'misroute':
      return { text: 'wrong price', cost: '', tone: 'bad' }
    case 'cancel':
      return ev.op === 'cut' ? { text: 'cancel: walk the lane', cost: 'O(n)', tone: 'ok' } : { text: ev.op === 'dequeue' ? 'cancel head' : 'cancel tail', cost: 'O(1)', tone: 'ok' }
    case 'cancel-miss':
      return { text: 'missed cancel', cost: '', tone: 'bad' }
    case 'fill':
      if (ev.by === 'clerk') return { text: 'dequeue', cost: 'O(1)', tone: 'ok', bot: true }
      if (ev.mistake === 'jump') return { text: 'queue jump', cost: 'O(n)', tone: 'bad' }
      if (ev.mistake === 'price') return { text: 'worse price', cost: '', tone: 'bad' }
      if (ev.op === 'partial') return { text: `partial −${ev.qty}`, cost: '', tone: 'note' }
      if (ev.op === 'pop') return { text: 'pop tail', cost: 'O(1)', tone: 'bad' }
      return { text: 'dequeue', cost: 'O(1)', tone: 'ok' }
    default:
      return null
  }
}

export function OpTags({ items, align, below }: { items: Recent[]; align: 'left' | 'right'; below?: boolean }) {
  return (
    <div className={`pointer-events-none absolute flex flex-col gap-1 ${align === 'left' ? 'left-0 items-start' : 'right-0 items-end'} ${below ? 'top-0' : 'bottom-full mb-1'}`}>
      {items.slice(-2).map(({ ev, key }) => {
        const l = label(ev)
        if (!l) return null
        const pts = 'points' in ev ? ev.points : 0
        return (
          <div
            key={key}
            translate="no"
            className={`op-tag flex items-center gap-1 whitespace-nowrap rounded-full border-2 px-1.5 font-mono text-[10.5px] font-semibold leading-[16px] shadow-sm ${
              l.tone === 'bad' ? 'border-bad bg-[#ffe3dd] text-bad' : l.tone === 'ok' ? 'border-good bg-[#e2f6e9] text-good' : 'border-ink/30 bg-paper text-ink'
            }`}
          >
            {l.tone === 'bad' && <span aria-hidden="true">✕</span>}
            {l.bot && <Bot className="size-3" strokeWidth={2.8} aria-label="auto-clerk" />}
            {l.text}
            {l.cost && <span className="opacity-70">{l.cost}</span>}
            {pts !== 0 && <span className="font-sign text-[12px] font-normal">{pts > 0 ? `+${pts}` : `−${-pts}`}</span>}
          </div>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- tape */

export function Tape({ fills }: { fills: Fill[] }) {
  const ref = useRef<HTMLOListElement>(null)
  useEffect(() => {
    ref.current?.scrollTo({ left: ref.current.scrollWidth })
  }, [fills.length])
  return (
    <div className="flex items-center gap-2 rounded-2xl border-2 border-ink/20 bg-paper/70 px-3 py-2">
      <span className="shrink-0 font-sign text-sm text-ink-soft">Tape</span>
      <ol ref={ref} className="flex min-h-7 flex-1 gap-1 overflow-x-auto" aria-label="Trades, oldest first">
        {fills.map((f, i) => (
          <li
            key={i}
            className={`flex shrink-0 items-center gap-0.5 rounded-md border-2 px-1.5 font-sign text-[13px] leading-6 ${
              f.ok ? (f.side === 'buy' ? 'border-bid/50 bg-bid-soft' : 'hatch border-ask/50 bg-ask-soft') : 'border-bad bg-[#ffe3dd] text-bad'
            }`}
            aria-label={`Order ${f.chip}, ${f.qty} at ${f.price}${f.ok ? '' : ', mistake'}${f.by === 'clerk' ? ', by the auto-clerk' : ''}`}
          >
            {!f.ok && <span aria-hidden="true">✕</span>}
            {f.by === 'clerk' && <Bot className="size-3" strokeWidth={2.8} aria-hidden="true" />}#{f.chip}
            <span className="text-ink-soft">×{f.qty}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
