# Easy, Normal, Dad

**A sock looks for its other sock. The washing machine is the bad guy.**

**[Play it → easy-normal-dad.vercel.app](https://easy-normal-dad.vercel.app)** — desktop, iPhone, Android, keyboard,
touch or gamepad.

It started as a one-line brief typed in plan mode by an 11-year-old. Her 9-year-old brother added one requirement:
*when the washing machine catches the sock, the sock screams.* The difficulty menu reads **Easy, Normal, Dad**. On
Dad, the machine is faster and the sock is behind the radiator. Dad has not won.

The story of the evening it was born: [Easy, Normal, Dad](https://vanja.io/claude-code-for-kids/).

## How to play

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | arrows / WASD | stick / d-pad | left thumb |
| Dash | Space / Shift | A | right button |
| Answer a permission prompt | Y / N | Y / X | tap |
| Pause | P / Esc | Start | ⏸ |
| Language EN ⇄ ES | L | — | EN · ES pill |

- Five rooms: the Laundry Room, the Hallway, the Kids' Room, the Home Office and the Spin Cycle.
- Find the guitar pick, the door opens, get out. In the last room, find the pair.
- Hide under beds, couches, desks, laundry baskets and the duvet recording booth. The machine sees in a cone (the
  last one sees all around) and remembers where it saw you.
- The nose is the sniff meter: socks can smell their twin.
- You get four takes per room. Each catch is a scream; take 3 has a sniff in it.
- Two little hands = a head massage. The machine falls asleep. No dependencies.
- There is a pizza in the office. Don't get your hopes up.
- On Dad, Claude asks for permission at the worst possible moments.

English and Spanish (Colombian, Paisa). Portrait phones get asked to turn sideways; add it to your home screen for
fullscreen.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # typecheck, lint, unit tests, build
npx playwright install chromium webkit
npm run e2e        # desktop, MacBook, iPhone (WebKit), Android, portrait
```

`/?debug` installs test hooks on `window.__END__`; `/?debug&autopilot=cinematic` lets the bot play;
`/art.html` is a gallery of every drawing in the game.

## How it is built

No engine, no image files. TypeScript, Vite and one Canvas 2D context.

- `src/contracts.ts` — the typed contracts between modules. They were written first, so four modules could be built
  in parallel against them.
- `src/engine` — fixed 60 Hz simulation with interpolated rendering, unified keyboard / gamepad / touch input,
  a letterboxed, devicePixelRatio-crisp canvas that respects the iPhone safe areas.
- `src/art` — every sprite is procedural vector art drawn in code: the sock, the machines, 21 kinds of furniture in
  five room themes, film-set lighting (half-resolution darkness with soft light holes), grain, the clapperboard and
  a pooled particle system.
- `src/game` — grid collision and line of sight, A* pathfinding, the washer / dryer / boss state machines,
  takes, scoring, achievements, and a bot that can play every room.
- `src/levels` — five rooms as ASCII maps plus furniture and lights, checked by a validator in the unit tests.
- `src/ui`, `src/scenes` — the plan-mode terminal intro, menus, HUD, permission prompts, results, credits, i18n.
- `src/audio` — a Web Audio mixer with gapless loops, a tension filter that opens as the machine gets close,
  runtime-synthesized sound effects, and an offline renderer that replays the game's sound log.
- `tools/audio` — how the music was generated and mastered. `tools/film/capture.mjs` — deterministic gameplay
  capture (frames plus the game's own audio) for trailers.

Tests: 149 unit tests (Vitest) and a Playwright suite across desktop, MacBook, iPhone (WebKit), Android and portrait.
The bot clears every room on Easy and Normal in CI. On Dad, over ten seeds, it finished one full run.

## Credits

Directed by the Director (11). Head of Screaming Requirements: her brother (9). Production design, lighting and
sound: Lorena. Permission Granter: Dad. Everything else: [Claude Code](https://claude.com/claude-code).

Music generated with ACE-Step 1.5; fonts Fredoka and JetBrains Mono (OFL). Details and licences in
[CREDITS.md](CREDITS.md). Code under the [MIT License](LICENSE).

No socks were harmed. One was washed.
