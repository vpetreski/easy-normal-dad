# Easy, Normal, Dad — design

> One brief, typed by an 11-year-old in plan mode: *a game where a sock looks for its other sock, and the washing
> machine is the bad guy.* Her 9-year-old brother added one requirement: when the washing machine catches the sock,
> the sock screams. The difficulty menu reads Easy, Normal, Dad.

This document is the source of truth for what the game is. `src/contracts.ts` is the source of truth for how the
modules talk. When they disagree, fix one of them; never ship the disagreement.

## Pillars

1. **Funny first.** Every screen has a joke, and every joke comes from the story: socks, laundry, permission prompts,
   plan mode, a dad who has not won, a pizza he said no to, a head massage with no dependencies.
2. **Readable in one second.** A child must understand what to do without text: the pink sock is you, the washing
   machine is bad, the glowing sniff meter says warmer or colder.
3. **Juicy.** Squash and stretch, screen shake (off with reduced motion), particles, sound on every action, music that
   rises as the machine gets close.
4. **Film-set look.** Rooms are lit like Lorena lit them: warm desk lamps, a cold phone torch, dark corners, a
   vignette and a little film grain. The camera is a tripod: one room fits the screen, no scrolling.
5. **Fair, except on Dad.** Easy and Normal are fair. Dad is technically winnable and emotionally unwinnable.

## The cast

- **The Sock** (hero): pink, ankle-high, a little brown bear face on the side, white cuff. Big expressive eyes on
  the cuff. Squashes when it stops, stretches when it dashes, shivers when the machine is near, flattens into a puddle
  of fabric when it hides under furniture (only the toe peeks out).
- **The Other Sock** (the pair): the same sock, mirrored, waiting somewhere in the dark. Hums a tiny tune (a sound
  you can follow). On Dad it is behind the radiator.
- **The Washing Machine** (antagonist): a front-loader with a round glass door like an eye, a drum that spins faster
  when angry, a control panel that blinks like eyebrows. It waddles, rattles and leaves soap suds. It telegraphs a
  spin dash (shakes, door glows, a rising whine) and then charges in a straight line; it thuds into furniture and is
  stunned for a moment. Asleep, it snores bubbles.
- **The Dryer** (Dad mode only): slower but relentless, hums, blows warm lint clouds that make the sock float off
  course. It never sleeps: the head massage does not work on it ("Dryers have dependencies.").

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | arrows / WASD | left stick / d-pad | left thumb (floating stick) |
| Dash | Space / Shift | A | right side button |
| Answer a permission prompt | Y / N or 1 2 3 (Enter = yes, Esc = no; arrows and dash keep moving the sock) | Y / X | tap the button (never dashes) |
| Pause | P / Esc | Start | pause button top-right |

## Flow

1. **Boot** → loading line "loading the laundry…", then a tap/press-to-start screen (unlocks audio on iOS).
2. **Title = plan mode.** A terminal types the brief, Claude Code answers with the plan (one HTML file — "one
   HTML file" crossed out and replaced live with "okay, maybe a few files"), then `Approve plan? (y/n)`. Pressing
   yes (or n, which says "Too late, the kids already pressed yes") goes to the menu. Skippable with any key after
   first view.
3. **Menu.** Big title. Three cards: **Easy**, **Normal**, **Dad**. Dad's card has a sticker: "Dad has not won."
   (after a Dad win it changes to "Dad won once. Nobody believes him."). Settings: language EN/ES, music, SFX,
   reduced motion, high contrast. Achievements and best times per difficulty (only a run from the first room sets a
   best time, counts a Dad win or fills the drawer).
4. **Game.** Five rooms in order. Each room opens with a clapperboard "SCENE n — TAKE 1" and the room's name and
   tagline.
5. **Win** → reunion cinematic (the two socks spin together, hearts, confetti, a kids' cheer) → results (time,
   items, takes, prompts answered) → **ending**: a terminal `> we are all tired` and Claude Code's reply about the
   head massage, "No dependencies." → **credits**.

## Rules

- **Takes, not lives.** You get four takes per room. Caught → the sock screams (take 1..4 are four different screams;
  take 3 has a sniff in it; take 4 is the good one), the clapperboard snaps "TAKE n+1", the room restarts with items
  kept. After take 4 is used: "That's a wrap" → back to the start of the room on take 1 (Easy/Normal) or to the menu
  (Dad: "Dad has still not won.").
- **Goal per room:** collect the room's key item, then reach the exit door, which opens with a door sound; in the
  final room the goal is the pair itself.
- **Sniff meter:** a nose icon with a glow; the closer the pair (or the room goal), the stronger the glow and the
  faster a soft sniff ping. On Easy it also shows an arrow; on Dad it lies a little (noise).
- **Hiding:** move onto a hideable piece (bed, couch, desk, duvet booth, laundry basket) and stop: the sock slides under. The
  machine loses sight, goes to the last place it saw you, searches with a sweeping beam, then patrols.
- **Vision:** the machine sees in a cone (wider on Dad; the boss sees all around); walls and solid furniture block sight. Being lit makes you
  easier to see (in a lamp's light the cone range doubles).
- **Pickups:** coins (10), buttons (25), guitar picks (50), plastic bricks (100, and a brick lying loose on the
  floor makes the sock yelp "ouch" and slows it). The head-massage power-up (two little hands): the machine falls
  asleep for 6 s (Easy 9 s, Dad 4 s), snoring bubbles, HUD shows "No dependencies.".
- **The pizza** (Home Office): a 16-inch pizza box. Touch it and a permission prompt opens: `Claude wants to edit
  src/game/pizza.ts — add pizza to the game`. The **No** is pressed for you ("Dad said no."), the pizza disappears,
  a slice icon floats away toward the top of the screen ("Dad took a slice."), achievement **no-pizza**.
- **Dad mode prompts:** every 20–35 s on Dad a permission prompt pops up (`Claude wants to edit sock.ts`, `Allow
  washer.ts to go faster?`, `Run npm install socks?`...). The game does NOT pause: answer Y within 3 s or the
  machine gets a speed boost for 4 s. Answering Y to "Allow washer.ts to go faster?" makes it faster anyway ("You
  said yes. You always say yes."). Achievement **yes-man** after 10.

## Rooms

| # | Room | Theme | New idea | Music |
|---|---|---|---|---|
| 1 | The Laundry Room | laundry | tutorial: move, dash, the machine wakes up; hide in the laundry basket | laundry |
| 2 | The Hallway | hallway | long corridor, shoe rack, puddles (slippery), Lorena's phone torch on a stand sweeping like a lighthouse | house |
| 3 | The Kids' Room | kids | plastic bricks on the floor, beds to hide under, toy box, the duvet recording booth | house |
| 4 | The Home Office | office | desks, the glowing terminal, cables, the pizza, the head massage | office |
| 5 | Spin Cycle | spin | the boss: the machine at full rage in the laundry room at night; lure it into charging the radiator three times (each hit dents it, health pips) — then the pair is revealed; on Dad the pair is behind the radiator | boss |

Dad mode: `dad` music replaces `house`/`office`, darkness is higher, the Dryer joins from room 2, the machine is
faster (`machineSpeed.dad`), the pair in room 5 is behind the radiator (the sniff meter points at it from the start
and you must make the boss break the radiator cover to reach it).

## Tuning (base values, design px and seconds)

- Sock: max speed 230, accel 1800, friction 12; dash: 620 for 0.18 s, cooldown 1.1 s (HUD charge ring), brief
  invulnerability. Radius 15.
- Washer: patrol 70, chase 120 (× level × difficulty), turn rate 3.2 rad/s; charge telegraph 0.8 s (Dad 0.5 s), spin
  dash 520 for up to 0.9 s, stunned 1.4 s after a thud. Vision 300 px / 70° (Dad 380 / 90°). Radius 26.
- Dryer: 85, vision 260 / 360° (it hears you), lint push.
- Boss washer: radius 40, vision 520 / 360°, three hits, rage rises per hit (faster, shorter telegraph, suds trail).

## Score and achievements

Score = items + time bonus (par − time, × 10, min 0) + takes bonus (unused takes × 250) + prompt bonus (25 per
prompt answered Yes in time). Achievements are in `contracts.ts` (`AchievementId`); each has a funny title and a line in
both languages.

## Audio direction

- **Music:** playful, warm, a little cinematic — a kids' heist comedy. Title: pizzicato strings + glockenspiel +
  soft drums, a hummable theme. Laundry: bouncy bass + marimba, sneaky. House: same theme, funkier. Office: lo-fi
  hip-hop take on the theme with typewriter-ish percussion. Dad: the theme as an over-the-top action/metal parody.
  Boss: big orchestral-electronic "spin cycle" with a washing-machine rhythm. Victory: short triumphant fanfare
  (not a loop). Credits: gentle, warm, a little emotional — the evening winding down.
- **Tension:** as the machine nears, a low-pass opens and a tension layer comes in; when it loses you, it settles.
- **SFX:** soft, cartoonish, never harsh. Every SFX has 2–3 random variants or pitch jitter.
- **The scream:** four takes. Funny, cartoonish, high-pitched — a sock, not a person. Take 3 has a sniff in the
  middle. Take 4 is the best one and is the one heard from the fourth catch of a run on (takes 1–3 are used for the
  first three so the player hears the whole "recording session").

## Text and tone

Short, dry, warm. No cringe, no memes, no internet slang. EN and ES (Colombian Spanish, Paisa, warm). Examples:

- Level 1 tagline: "Where it all began." · Level 2: "Long. Dark. Slightly damp." · Level 3: "Mind the bricks." ·
  Level 4: "Dad's office. Touch nothing. Especially the pizza." · Level 5: "The machine remembers."
- Caught: "Take 3. There was a sniff in it." · Wrap: "That's a wrap." · Dad loss: "Dad has still not won."
- Loading tips: "The washing machine cannot climb stairs. There are no stairs." · "Socks are always in pairs. Until
  they go in the washing machine." · "On Dad, the sock is behind the radiator. Obviously."

## Accessibility

Remappable later; today: full keyboard, gamepad and touch; no flashing above 3 Hz; reduced motion (no shake, softer
transitions); high contrast (stronger outlines, lower darkness); subtitles for every voice-like sound
("*[sock screams, take 4]*"); pause on tab hidden.

## Privacy

No photos, recordings or names of real people. Credits by role, as in the article: Director (11), Head of
Screaming Requirements (9), Production design and sound (Lorena), Permission Granter (Dad), and Claude Code.
"Plastic bricks", never a toy brand.
