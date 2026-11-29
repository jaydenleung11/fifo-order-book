import { useState } from 'react'
import { Printer } from 'lucide-react'
import { LEVELS } from '@/engine/levels'
import { MISSIONS, missionsFor } from '@/engine/missions'
import { SCENARIOS, type Scenario } from '@/engine/sandbox'
import type { Progress } from './progress'

/**
 * Tools for a class: ready-made sandbox books to discuss, how to predict and
 * share, and a progress card a student can print or save as a PDF to hand in.
 */
export function Classroom({ progress, onOpen, onSandbox }: { progress: Progress; onOpen: (s: Scenario) => void; onSandbox: () => void }) {
  const [name, setName] = useState('')
  const done = MISSIONS.filter((m) => progress.missions[m.id]).length
  const stars = LEVELS.reduce((s, l) => s + (progress.stars[l.id] ?? 0), 0)
  const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-[28px] border-[3px] border-ink bg-paper p-5 shadow-[0_6px_0_var(--ink)] sm:p-7 print:hidden">
        <h2 className="text-balance font-sign text-[clamp(28px,4.6vw,38px)] leading-none">Classroom</h2>
        <p className="mt-1.5 text-[17px]">Books ready to put on a projector. Each opens in the sandbox with an order to try.</p>
        <ol className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {SCENARIOS.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(s)}
                className="flex h-full w-full flex-col gap-1 rounded-2xl border-[3px] border-ink bg-paper p-3 text-left transition-[background-color] hover:bg-bg-hi"
              >
                <span className="font-sign text-xl leading-tight">
                  {i + 1}. {s.title}
                </span>
                <span className="text-sm">{s.idea}</span>
                <span className="mt-auto pt-1 text-sm font-bold text-ink-soft">Try: {s.task}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-4 grid gap-2 text-[15px] sm:grid-cols-2">
          <p className="rounded-xl bg-bg-hi px-3 py-2">
            <b>Predict</b> in the sandbox stops before each trade and asks which resting order fills first. Let the class call it out, then click their answer.
          </p>
          <p className="rounded-xl bg-bg-hi px-3 py-2">
            <b>Share link</b> copies a link to the book on screen, with its rule. Post it so everyone starts from the same book.
          </p>
        </div>
        <button type="button" onClick={onSandbox} className="mt-4 font-sign text-lg underline underline-offset-4">
          Open an empty sandbox
        </button>
      </section>

      <section className="print-card rounded-[28px] border-[3px] border-ink bg-paper p-5 sm:p-7" aria-label="Progress card">
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h2 className="font-sign text-3xl leading-none">Progress card</h2>
            <p className="mt-1 text-ink-soft">Type your name, then print it or save it as a PDF to hand in. Your name stays on this page and is not saved.</p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border-[3px] border-ink bg-gold px-4 font-sign text-lg shadow-[0_3px_0_var(--ink)] active:translate-y-0.5 active:shadow-none"
          >
            <Printer className="size-5" strokeWidth={2.6} aria-hidden="true" /> Print
          </button>
        </div>
        <label className="mt-3 flex flex-col text-sm font-bold print:hidden">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            maxLength={60}
            className="mt-0.5 max-w-sm rounded-lg border-2 border-ink bg-bg-hi px-2 py-1.5 text-base"
          />
        </label>

        <div className="mt-4 rounded-2xl border-2 border-dashed border-ink/50 p-4">
          <p className="font-sign text-2xl leading-none">Match the Book</p>
          <p className="mt-1 text-[15px]">
            {name.trim() || 'Name: ____________________'} · {today}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <Fact k="Stars" v={`${stars}/${LEVELS.length * 3}`} />
            <Fact k="Missions" v={`${done}/${MISSIONS.length}`} />
            <Fact k="Endless best" v={String(progress.endlessBest)} />
            <Fact k="Trader stars" v={`${progress.trader.buy + progress.trader.sell}/6`} />
          </dl>
          <table className="mt-3 w-full text-left text-[15px]">
            <thead>
              <tr className="border-b-2 border-ink">
                <th className="py-1 font-sign font-normal">Level</th>
                <th className="py-1 font-sign font-normal">Stars</th>
                <th className="py-1 font-sign font-normal">Missions</th>
              </tr>
            </thead>
            <tbody>
              {LEVELS.map((l) => {
                const ms = missionsFor(l.id)
                const st = progress.stars[l.id] ?? 0
                return (
                  <tr key={l.id} className="border-b border-ink/20">
                    <td className="py-1">
                      {l.id}. {l.name}
                    </td>
                    <td className="py-1 tabular-nums" aria-label={`${st} of 3 stars`}>
                      {'★'.repeat(st)}
                      <span className="text-ink/25">{'★'.repeat(3 - st)}</span>
                    </td>
                    <td className="py-1 tabular-nums">
                      {ms.filter((m) => progress.missions[m.id]).length}/{ms.length}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-soft">Speed setting: {progress.difficulty}. Progress is kept in this browser only.</p>
        </div>
      </section>
    </div>
  )
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-bg-hi px-2 py-1.5">
      <dt className="text-xs font-bold text-ink-soft">{k}</dt>
      <dd className="font-sign text-2xl leading-tight tabular-nums">{v}</dd>
    </div>
  )
}
