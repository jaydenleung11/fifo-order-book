import { useState } from 'react'
import { Eraser, HelpCircle, Link2, Undo2 } from 'lucide-react'
import { LIMITS, best, cancel, encode, levels, nextFill, setRule, submit, type Sandbox as Book, type SbOrder, type SbTrade, type Scenario, type Ticket } from '@/engine/sandbox'
import type { Priority, Side } from '@/engine/types'

type Note = { tone: 'good' | 'bad' | 'plain'; text: string }

/**
 * Free play with an order book: no clock, no score. Place orders, cancel
 * them, switch the rule, undo. Predict mode asks who fills first before
 * each trade, for class discussion.
 */
export function Sandbox({ init, scenario }: { init: Book; scenario?: Scenario }) {
  const [book, setBook] = useState(init)
  const [history, setHistory] = useState<Book[]>([])
  const [side, setSide] = useState<Side>(scenario?.ticket.side ?? 'buy')
  const [market, setMarket] = useState(scenario ? scenario.ticket.price === undefined : false)
  const [price, setPrice] = useState(scenario?.ticket.price ?? (best(init, 'buy') ?? 99))
  const [qty, setQty] = useState(scenario?.ticket.qty ?? 1)
  const [predict, setPredict] = useState(false)
  const [guessFor, setGuessFor] = useState<Ticket | null>(null)
  const [lastFills, setLastFills] = useState<SbTrade[]>([])
  const [note, setNote] = useState<Note>({ tone: 'plain', text: scenario ? scenario.task : 'Place an order to start a book.' })
  const [shared, setShared] = useState('')

  const ticket: Ticket = { side, qty, price: market ? undefined : price }
  const apply = (next: Book) => {
    setHistory((h) => [...h.slice(-49), book])
    setBook(next)
    setShared('')
  }

  const place = (t: Ticket) => {
    const r = submit(book, t)
    apply(r.state)
    setLastFills(r.fills)
    const verb = t.side === 'buy' ? 'Buy' : 'Sell'
    const traded = r.fills.reduce((s, f) => s + f.qty, 0)
    const head = `#${r.id} ${verb} ${t.qty}${t.price === undefined ? ' at market' : ` limit $${t.price}`}`
    const parts: string[] = []
    if (traded) parts.push(`traded ${traded}`)
    if (r.rested) parts.push(`${traded ? 'the other ' : ''}${r.rested.qty} rest${r.rested.qty === 1 ? 's' : ''} in the book at $${r.rested.price}`)
    if (r.unfilled) parts.push(`${r.unfilled} found nobody to trade with`)
    if (!traded && !r.rested) parts.push('nothing to trade with')
    return `${head}: ${parts.join(', ')}.`
  }

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (book.orders.length >= LIMITS.maxOrders && !nextFill(book, ticket)) {
      setNote({ tone: 'bad', text: `The sandbox holds ${LIMITS.maxOrders} resting orders. Cancel some first.` })
      return
    }
    if (predict && nextFill(book, ticket)) {
      setGuessFor(ticket)
      setNote({ tone: 'plain', text: 'Predict: which resting order fills first? Click it in the book.' })
      return
    }
    setNote({ tone: 'plain', text: place(ticket) })
  }

  const onChip = (o: SbOrder) => {
    if (guessFor) {
      const first = nextFill(book, guessFor)!
      const why = `the best price is $${first.price}, and it is the ${book.rule === 'fifo' ? 'oldest order there (front of the queue)' : 'newest order there (top of the stack)'}`
      const result = place(guessFor)
      setGuessFor(null)
      setNote(
        o.id === first.id
          ? { tone: 'good', text: `Right, #${first.id} fills first: ${why}. ${result}` }
          : { tone: 'bad', text: `Not #${o.id}. #${first.id} fills first: ${why}. ${result}` },
      )
      return
    }
    apply(cancel(book, o.id))
    setLastFills([])
    setNote({ tone: 'plain', text: `#${o.id} cancelled: ${o.qty} ${o.side === 'buy' ? 'to buy' : 'to sell'} at $${o.price} left the book.` })
  }

  const undo = () => {
    const prev = history[history.length - 1]
    if (!prev) return
    setHistory((h) => h.slice(0, -1))
    setBook(prev)
    setLastFills([])
    setGuessFor(null)
    setShared('')
    setNote({ tone: 'plain', text: 'Undone.' })
  }

  const share = async () => {
    const url = `${location.origin}${location.pathname}#sandbox=${encode(book)}`
    setShared(url)
    try {
      await navigator.clipboard.writeText(url)
      setNote({ tone: 'good', text: 'Link copied. Anyone who opens it gets this book and rule.' })
    } catch {
      setNote({ tone: 'plain', text: 'Copy the link below to share this book.' })
    }
  }

  const rows = levels(book)
  const asks = rows.filter((l) => l.side === 'sell')
  const bids = rows.filter((l) => l.side === 'buy')
  const bestBid = best(book, 'buy')
  const bestAsk = best(book, 'sell')
  const hint = !predict && !guessFor ? nextFill(book, ticket)?.id : undefined
  const filled = new Set(lastFills.map((f) => f.maker))
  const label = `${side === 'buy' ? 'Buy' : 'Sell'} ${qty} ${market ? 'at market' : `at $${price}`}`

  return (
    <div className="rounded-[28px] border-[3px] border-ink bg-paper p-4 shadow-[0_6px_0_var(--ink)] sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-balance font-sign text-[clamp(28px,4.6vw,38px)] leading-none">{scenario ? scenario.title : 'Sandbox'}</h2>
          <p className="mt-1 text-ink-soft">{scenario ? scenario.idea : 'Your own order book. No clock, no score. Click a resting order to cancel it.'}</p>
        </div>
        <Segmented
          label="Rule"
          value={book.rule}
          options={[
            ['fifo', 'Queue (FIFO)'],
            ['lifo', 'Stack (LIFO)'],
          ]}
          onChange={(r) => {
            apply(setRule(book, r as Priority))
            setNote({ tone: 'plain', text: r === 'fifo' ? 'Queue: at each price the oldest order trades first.' : 'Stack: at each price the newest order trades first.' })
          }}
        />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-label="Order book" className="rounded-2xl border-[3px] border-ink bg-bg-hi p-2 sm:p-3">
          {rows.length === 0 && <p className="p-4 text-center text-ink-soft">The book is empty. Place a limit order to add one.</p>}
          {asks.map((l) => (
            <LevelRow key={`s${l.price}`} side="sell" price={l.price} orders={l.orders} hint={hint} filled={filled} guessing={!!guessFor} onChip={onChip} rule={book.rule} />
          ))}
          {rows.length > 0 && (
            <p className="my-1.5 border-y-2 border-dashed border-ink/30 py-1 text-center font-sign text-sm text-ink-soft">
              {bestBid !== null && bestAsk !== null ? `Spread $${bestAsk - bestBid}` : bestAsk === null ? 'No asks' : 'No bids'}
            </p>
          )}
          {bids.map((l) => (
            <LevelRow key={`b${l.price}`} side="buy" price={l.price} orders={l.orders} hint={hint} filled={filled} guessing={!!guessFor} onChip={onChip} rule={book.rule} />
          ))}
        </section>

        <div className="flex flex-col gap-3">
          <form onSubmit={onSubmit} className="rounded-2xl border-[3px] border-ink bg-paper p-3" aria-label="New order">
            <div className="flex flex-wrap gap-2">
              <Segmented
                label="Side"
                value={side}
                options={[
                  ['buy', 'Buy'],
                  ['sell', 'Sell'],
                ]}
                onChange={(v) => setSide(v as Side)}
              />
              <Segmented
                label="Type"
                value={market ? 'market' : 'limit'}
                options={[
                  ['limit', 'Limit'],
                  ['market', 'Market'],
                ]}
                onChange={(v) => setMarket(v === 'market')}
              />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <NumberField label="Shares" value={qty} min={1} max={LIMITS.maxQty} onChange={setQty} />
              <NumberField label="Limit $" value={price} min={LIMITS.minPrice} max={LIMITS.maxPrice} onChange={setPrice} disabled={market} />
            </div>
            <button
              type="submit"
              disabled={!!guessFor}
              className={`mt-3 w-full rounded-xl border-[3px] border-ink px-3 py-2 font-sign text-xl shadow-[0_3px_0_var(--ink)] active:translate-y-0.5 active:shadow-none disabled:opacity-50 ${side === 'buy' ? 'bg-bid-soft' : 'bg-ask-soft'}`}
            >
              {label}
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            <ToolBtn onClick={undo} disabled={!history.length} label="Undo">
              <Undo2 className="size-4" strokeWidth={2.6} aria-hidden="true" />
            </ToolBtn>
            <ToolBtn
              onClick={() => {
                apply({ ...book, orders: [] })
                setLastFills([])
                setGuessFor(null)
                setNote({ tone: 'plain', text: 'Book cleared. Undo brings it back.' })
              }}
              disabled={!book.orders.length}
              label="Clear"
            >
              <Eraser className="size-4" strokeWidth={2.6} aria-hidden="true" />
            </ToolBtn>
            <ToolBtn
              onClick={() => {
                setPredict((p) => !p)
                setGuessFor(null)
              }}
              pressed={predict}
              label="Predict"
            >
              <HelpCircle className="size-4" strokeWidth={2.6} aria-hidden="true" />
            </ToolBtn>
            <ToolBtn onClick={share} label="Share link">
              <Link2 className="size-4" strokeWidth={2.6} aria-hidden="true" />
            </ToolBtn>
          </div>
          {shared && (
            <input readOnly value={shared} aria-label="Share link" onFocus={(e) => e.target.select()} className="w-full rounded-lg border-2 border-ink bg-bg-hi px-2 py-1 font-mono text-xs" />
          )}
          {guessFor && (
            <button type="button" onClick={() => (setGuessFor(null), setNote({ tone: 'plain', text: 'Prediction skipped.' }))} className="self-start text-sm font-bold underline">
              Skip the prediction
            </button>
          )}
        </div>
      </div>

      <p
        className={`mt-3 min-h-12 rounded-xl px-3 py-2 text-[15px] font-bold ${note.tone === 'good' ? 'bg-bid-soft text-good' : note.tone === 'bad' ? 'bg-ask-soft text-bad' : 'bg-bg-hi'}`}
        aria-live="polite"
      >
        {note.text}
      </p>

      <section aria-label="Trade tape" className="mt-3">
        <h3 className="font-sign text-xl leading-none">Trades</h3>
        {book.tape.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft">No trades yet.</p>
        ) : (
          <ol className="mt-1.5 flex max-h-48 flex-col gap-1 overflow-y-auto text-[14px]">
            {[...book.tape].reverse().map((t, i) => (
              <li key={book.tape.length - i} className={`rounded-lg px-2 py-1 ${t.skipped.length ? 'bg-ask-soft' : 'bg-bg-hi'}`}>
                <span className="font-bold">
                  #{t.taker} {t.side === 'buy' ? 'bought' : 'sold'} {t.qty} {t.side === 'buy' ? 'from' : 'to'} #{t.maker} at ${t.price}
                </span>
                {t.skipped.length > 0 && <span className="text-bad">, ahead of older {t.skipped.map((x) => `#${x}`).join(', ')}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function LevelRow({
  side,
  price,
  orders,
  hint,
  filled,
  guessing,
  rule,
  onChip,
}: {
  side: Side
  price: number
  orders: SbOrder[]
  hint?: number
  filled: Set<number>
  guessing: boolean
  rule: Priority
  onChip: (o: SbOrder) => void
}) {
  const ask = side === 'sell'
  return (
    <div className="flex items-center gap-2 py-0.5">
      <span className={`w-16 shrink-0 rounded-lg border-2 border-ink text-center font-sign text-base leading-7 tabular-nums ${ask ? 'hatch bg-ask-soft' : 'bg-bid-soft'}`}>
        <span className="sr-only">{ask ? 'Ask' : 'Bid'} </span>${price}
      </span>
      <ol className="flex min-w-0 flex-1 flex-wrap items-center gap-1" aria-label={`${ask ? 'Sellers' : 'Buyers'} at $${price}, oldest first`}>
        {orders.map((o, i) => {
          const isHead = rule === 'fifo' ? i === 0 : i === orders.length - 1
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => onChip(o)}
                aria-label={guessing ? `Guess #${o.id}` : `Cancel #${o.id}, ${o.qty} at $${o.price}`}
                title={guessing ? 'This one fills first' : 'Cancel this order'}
                className={`flex h-8 items-center gap-1 rounded-lg border-2 px-1.5 font-sign text-sm tabular-nums transition-colors ${
                  guessing ? 'border-ink bg-gold hover:bg-paper' : 'border-ink bg-paper hover:border-bad hover:bg-ask-soft'
                } ${o.id === hint ? 'ring-[3px] ring-ink ring-offset-1' : ''}`}
              >
                #{o.id}
                <span className="font-sans text-xs font-bold">×{o.qty}</span>
                {filled.has(o.id) && <span className="font-sans text-[10px] font-bold text-good">part filled</span>}
                {isHead && orders.length > 1 && !guessing && <span className="sr-only">(trades first at this price)</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full border-2 border-ink bg-bg p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`rounded-full px-3 py-1 font-sign text-sm ${value === v ? 'bg-ink text-paper' : 'hover:bg-paper'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function NumberField({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <label className={`flex flex-col text-sm font-bold ${disabled ? 'opacity-40' : ''}`}>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value))
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)))
        }}
        className="mt-0.5 rounded-lg border-2 border-ink bg-bg-hi px-2 py-1.5 font-sign text-lg tabular-nums"
      />
    </label>
  )
}

function ToolBtn({ children, label, onClick, disabled, pressed }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink px-3 font-sign text-sm disabled:opacity-40 ${pressed ? 'bg-ink text-paper' : 'bg-paper hover:bg-bg-hi'}`}
    >
      {children}
      {label}
    </button>
  )
}
