# Match the Book

A small game about **queues** for NYU CSCI-UA.0102-060 Data Structures, Fall 2026, by
Aarav Kyparlis (ak13728) and Jayden Leung (jal9756).

- **Match the Book** at <https://fifo-order-book.vercel.app/>
- **Version 1 · First in, first filled** at <https://fifo-order-book.vercel.app/v1/>
- **Repository** at <https://github.com/jaydenleung11/fifo-order-book>

You are the matching engine of an order book. Bids sit on the left and asks on the right. Each
price level is a **lane**, and each lane is a FIFO queue of order chips. A chip shows its arrival
number and size, and a small trader. New limit orders slide onto the **tail** of their lane
(`enqueue`, O(1)). Market orders arrive in the middle, each with a size and a patience ring. You
fill them by tapping the **head** chip of the best-priced lane (`dequeue`, O(1)).

## Learn mode

New players start with **New here? Learn** at the top of the menu: seven short, untimed
lessons with no prior knowledge needed. They begin with an ordinary line of people and only name
the rules (FIFO, price-time priority, bids and asks, limit orders, cancellations) after the player has already used them.

| Lesson | What the player does |
| --- | --- |
| 1. One line | Brings in the next arrival and chooses where they stand (front or back), then picks who is served next, twice. Ends with "first in, first out: FIFO". |
| 2. Partial fill | Ana is at the front with 5 shares; a buyer takes 2. Her card now shows 3, she keeps her place, and the player picks who is served next. |
| 3. Peek and empty | A buyer only asks who sells next: the player peeks at the front without serving anyone. After the line is served empty, a new buyer arrives; peeking or serving is wrong, and waiting is right. The next seller is then both the front and the back. Ends with "an empty queue has no front". |
| 4. Two prices | Routes a new seller (2 shares at $101) to the $101 line. A buyer wants 4: the player picks a price, then a person, for each fill. The right sequence is 2 at $101, then 2 from the older of the two $102 sellers, leaving 1 at the front of the $102 line. Ends with "price-time priority". |
| 5. Bids and asks | Buyers now wait too. A buyer (Tia, 2 at $100) goes to the $100 bid line and a seller (Lena, 1 at $102) to the $102 ask line. Then a seller wants to sell 3: the player picks the highest bid ($100, not $99), and within it Kim before Tia. Kim buys 2, Tia buys 1 and keeps her place with 1 left. |
| 6. Limit orders | Max wants to buy 4 but pays at most $102. He takes 1 at $101 and 2 at $102; the $103 seller is too expensive, so his last share waits in line as a new $102 bid. Then Zoe wants to sell 1 for at least $102: she trades with Max, not with the $100 bid. Waiting in line too early, or trading past the limit, is explained. |
| 7. Cancellations | Ben, second in line, cancels: the player takes him out of the middle, and Ana, Cara and Dev keep their order. A buyer wants 3: Ana sells 2, then Cara (not Dev) sells 1. Cara then cancels her last 2; the share she already sold stays sold. Ends with why a real order book needs more than a plain queue: it must remove orders from the middle. |

Every step waits for an explicit choice. A wrong choice explains the rule in one sentence and
leaves the line exactly as it was, so the player retries from the same spot. There is a Restart
button, a **First person** toggle (you stand at the counter and each line runs away from you,
so the person at the front is closest; the side view is the default), and keyboard controls:
`N` next arrival, `F`/`B` front or back, `P` peek, `W` wait (or wait in line), `1`–`5` a price, `Tab` then `Enter`
a person, `V` switch view, `R` restart.

## Levels

Each level adds one idea and keeps the ones before it.

| Level | What it adds |
| --- | --- |
| 1. Serve the front | One ask lane. Fill each market order from the head. |
| 2. Route the orders | Three ask prices. New limit orders wait in an incoming tray; drag each one (or tap it, then tap a price) to the lane for its price, where it joins the tail with an `enqueue O(1)` tag. A wrong lane is a mistake and the ticket stays in the tray; a ticket left too long joins late. After this level one screen names the rule: price-time priority. |
| 3. Rush | Both sides, three prices each, and two or three market orders at once, each with its own size and patience ring. Pick an order (tap it, or drag it onto a lane), then fill it from the best price. Big orders take several partial fills. |
| 4. Cancels | Some chips start flashing: their trader wants to leave. Tap one in time to remove it. Taking a chip out of the middle of a lane is tagged `cancel: walk the lane O(n)`, unlike head or tail (`O(1)`). A missed cancel costs points. |
| 5. Market news | News shocks drop a crowd of orders into the book at once. **Halt** stops arrivals for 4 seconds, costs 30 points, then cools down for 12 seconds. The shop's upgrades work here. |

**After a level** the summary offers **FIFO vs LIFO**: the same orders, with the same timing,
played by the same bot under both rules. A side-by-side replay shows the queue (FIFO) and the
stack (LIFO) books in lockstep: play or pause at 1×, 2× or 4×, step one tick at a time, jump
from trade to trade, scrub the timeline, or jump to the **first difference**, where the two
rules first pick different chips. Each trade says whether it came from the front of the line or
went ahead of older chips, and chips that were skipped stay red while they wait. Running
fairness, trade count, skips and longest wait update as it plays. Keys: `Space` play or pause,
`←`/`→` one step, `Shift`+`←`/`→` trade to trade, `D` first difference. The final totals
(fairness, longest wait, fills ahead of an older chip, fill order) are below the replay.

**Missions.** Each level has three optional missions, shown on its intro card and ticked on the
summary. They reward how you play, not just the score, and count only on a run with at least one
star. Each pays its bonus into the shop bank once, and the menu shows how many each level has done.

| Level | Missions (bonus each) |
|---|---|
| 1 | No mistakes · reach a 10× combo · no missed orders (60) |
| 2 | Route 10 tickets with none to the wrong lane · no mistakes · 10× combo (80) |
| 3 | 15× combo · no missed orders · 100% fair (100) |
| 4 | Clear every cancel in time · no mistakes · 15× combo (120) |
| 5 | 25× combo · no missed orders · 100% fair with no mistakes (150) |

**Endless.** Level 5's book, with arrivals that keep speeding up. Five missed market orders end
the run; the best score is kept.

**Shop.** Opens once level 4 has a star. Points earned in every run go into a bank, to spend on:
- **Auto-clerk** (300 / 600 / 900): a small matching engine that dequeues the head of the best
  lane on its own, every 3, 2 or 1.3 seconds.
- **Extra lane** (400): one more, worse, price on each side.
- **Peek** (250): shows the next three arrivals.

Upgrades apply in level 5 and Endless.

**Trader mode.** The other side of the counter: buy (or sell) 12 shares before the bell. Tap a
price to rest an order of the chosen size. A better price sits in a line that fills sooner but
costs more per share; each price shows a rough time to fill. Your chip shows its place in line
(`#4`), which moves up as market orders eat the book and back if a better-priced order arrives.
**Now** buys at once at $101; whatever is left at the bell costs $103. Stars depend on the
average price against $100.

**Sandbox.** A free order book with no clock and no score. Place buy or sell orders, as a limit
(with a price) or at market, on either side. An order that can trade does so straight away: price
first (the cheapest ask or the highest bid), then the rule at that price. Whatever a limit order
does not fill rests in the book, and whatever a market order cannot fill is dropped. Click any
resting order to cancel it. Switch the rule between **Queue (FIFO)** and **Stack (LIFO)** at any
time. **Undo** steps back (up to 50 steps) and **Clear** empties the book. A ring marks the order
that would fill first, and the trade tape lists every trade, in red when it went ahead of older
orders at the same price.

**Classroom.** Six ready-made books for a projector, each opening in the sandbox with an order
to try: first come, first served; price before time; walking the book; queue or stack;
a limit order that crosses; and cancelling from the middle. Two tools for teaching:
- **Predict** (in the sandbox) stops before each trade and asks which resting order fills
  first. Click the class's answer to see if it was right, and why.
- **Share link** copies a link to the book on screen and its rule, e.g.
  `…/#sandbox=f.s101x2.s101x1.b99x3` (the rule, then each order oldest first). Opening it
  loads that book. Nothing about the person is in the link.

The **progress card** sums up this browser's stars, missions, Endless best and Trader stars per
level. Type a name (it is not saved), then **Print** prints only the card, or saves it as a PDF
to hand in.

**Speed.** Calm, Normal or Rush hour on the menu: the same orders, played slower or faster.

**Mistakes.** Filling a chip that is not the head is a *queue jump*: an `✕ queue jump O(n)` tag,
−25 points, the combo resets, and every chip that was skipped turns angry (frown, brows, steam).
Filling from a worse price is a *price violation* (`✕ worse price`). A wrong lane in routing,
a late ticket, a missed cancel and a missed market order also lose points. Each mistake gets a
shape or icon (✕, the angry face, a red tape entry), a short shake and a buzz on phones, never
colour alone. Bids point up and asks point down and are hatched.

**Scoring.** 10 points per correct fill, times a combo multiplier that grows by ×1 every 4
correct fills (up to ×4). Routing +5 (wrong lane −15, late −5), cancel +10 (missed −15), a
missed market order −10, Halt −30, an auto-clerk fill +5. Points float up next to the score.
The fairness meter is the share of fills that took the oldest chip at the best price. Stars: 1
for finishing, 1 for at least 90% fairness with at most one missed order, 1 for the level's
score target. Stars, the bank, upgrades, the Endless best and the speed setting are saved in
this browser only.

**Controls.** Tap or click chips, tickets and prices; drag tickets and market orders onto a lane.

| Key | Arcade | Trader mode |
| --- | --- | --- |
| `Space` / `Enter` | fill the selected order by the rule at the best price | |
| `1`–`9` | route the selected ticket, or fill from that lane | rest an order at that price |
| `T` / `M` | select the next ticket / market order | |
| `C` | process the oldest cancel | |
| `H` | Halt (level 5 and Endless) | |
| `+` / `-` | | order size |
| `N` / `X` | | buy now / pull your order |
| `P` / `Esc` | pause | pause |

The game pauses when the tab is hidden. Sound is synthesized (no files) and has a mute button.
"How it works" starts collapsed. Animations follow `prefers-reduced-motion`. Tested at 1366×820
and 375×812.

## How it is built

```
src/engine/            pure TypeScript, no React or DOM
  queue.ts             OrderQueue: doubly linked list, O(1) enqueue / dequeue / peek
  line.ts              Line: OrderQueue plus removeWhere() (a queue jump, O(n))
  levels.ts            level settings and scriptFor(): the seeded order sequence
  rng.ts               Mulberry32 seeded random numbers
  match.ts             Match: the game as a simulation. advance(t) runs the clock
                       (arrivals, the tray, cancels, news, patience, the auto-clerk);
                       tap, route, cancel and halt are the player's actions. Every action
                       goes into an input log and every change into an event log.
                       replay() rebuilds a game from its inputs; autoplay() runs the
                       FIFO/LIFO comparison.
  replay.ts            record(): the autoplay loop with a book snapshot every step;
                       sideBySide() lines up FIFO and LIFO and finds the first difference
  replay.test.ts       Vitest: the recording matches autoplay, LIFO skips, stepping
  missions.ts          three optional missions per level, checked against a Result
  missions.test.ts     Vitest: perfect FIFO play completes them all, each pays once
  sandbox.ts           the sandbox book: submit() matches price then rule, cancel(),
                       share-link encode()/decode(), the classroom scenarios
  sandbox.test.ts      Vitest: FIFO and LIFO fills, price before time, walking the
                       book, crossing limits, cancels, share links
  trader.ts            TraderGame: Trader mode, with queue position, time-to-fill
                       estimate and its own replay
  lesson.ts            Learn mode: the seven scripted lessons; act(state, action)
                       returns the next state, or the same state with a one-line rule
                       on a wrong choice
  lesson.test.ts       Vitest for every lesson, right and wrong choices
  match.test.ts        Vitest: FIFO order, queue jumps, partial fills, routing,
                       mid-lane cancels, several market orders, news and Halt, the
                       auto-clerk, Endless, LIFO vs FIFO on identical orders, replay
  trader.test.ts       Vitest: queue position, fills, time to fill, the bell, replay
  orderBook.ts         the original Version 1 order book engine (still tested)
  session.ts           Version 1's event-log cursor
  engine.test.ts       Vitest for the Version 1 engine
src/game/              React UI
  Game.tsx             screens: menu, learn, intro, play, summary, reveal, compare,
                       shop, Trader mode, sandbox, classroom; opens #sandbox= links
  progress.ts          saved stars, bank, upgrades, missions and settings (localStorage)
  Learn.tsx            Learn mode: lesson tabs, lines, people, feedback, first-person view
  Replay.tsx           FIFO vs LIFO side-by-side replay: playback, stepping, first difference
  Sandbox.tsx          the sandbox: order ticket, book, cancel, undo, predict, share
  Classroom.tsx        classroom scenarios and the printable progress card
  Play.tsx             game clock, frame loop, keyboard, HUD, Halt
  Board.tsx            tray, lanes, chips, head/tail markers, market orders, drag and
                       drop, op tags, tape
  TraderMode.tsx       Trader mode screen
  art/Trader.tsx       trader portraits drawn in SVG, three moods, plus a top-down view
  sound.ts             Web Audio cues
```

The game is deterministic: orders come from a seeded script, and every action is logged with its
game-clock time, so `replay(level, inputs)` rebuilds exactly the same game and event log.

Stack: Vite 8, React 19, TypeScript, Tailwind CSS 4, Motion, Lucide icons, Vitest, and
self-hosted fonts via Fontsource. Version 1 also uses Three.js, React Three Fiber, Drei,
Radix primitives, and the Kokonut UI split-flap display.

## Design

A sunny trading-pit board on apricot paper. Bids are teal and point up; asks are coral, point
down and are hatched. Plum is the ink (never black) and gold marks the chip the rule fills next.
Fonts: Lilita One for prices and numbers, like a painted board; Atkinson Hyperlegible Next for
the few small words; JetBrains Mono only for the code tags (`enqueue O(1)`). All art is ours, in
SVG and CSS. Match the Book uses first names for its traders.

Design skills used (copied into `.claude/skills/`):
- **frontend-design:** the palette and type plan, one bold element (the board), sentence case,
  almost no text.
- **web-design-guidelines:** audited `src/game`. Fixes made: a heading on the play screen, hover
  feedback on chips, overscroll only with a mouse, `translate="no"` on code tags, autofocus only
  with a mouse, visible focus rings, tabular numbers.
- **ui-ux-pro-max** and **taste-skill:** used as checklists for touch targets and
  anti-template rules.

From **kokonutui**, the summary screen borrows the torn-paper look of its receipt component; we
drew our own simple version in CSS.

## Run it

```bash
npm ci
npm run dev        # / for Match the Book and /v1/ for the original order book
npm test           # Vitest: both engines
npm run build      # type-check + production build into dist/
```

## Deploy

The Vercel project is linked to this repository with the Vite preset (build `npm run build`,
output `dist`). Every push to `main` deploys to production. Vite builds `dist/index.html` for
Match the Book and `dist/v1/index.html` for Version 1. The Vercel route `/v1` redirects to `/v1/`.

A manual GitHub Pages workflow is also in `.github/workflows`; it builds with
`BASE_PATH=/<repo-name>/`.

## Version 1

*First in, first filled* is the original interactive 3D trading floor, archived under tag `v1`
and branch `v1-archive`. It includes a simulated live market, guides to FIFO and LIFO, a linked-list
view of each price queue, and the original financial firm names and logos. The orders are simulated.
