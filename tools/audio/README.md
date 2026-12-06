# Audio tools

How every sound in the game was made, and how to make it again. Runtime code: `src/audio/`. Shipped files:
`public/audio/music/` (8 tracks, AAC `.m4a` + Opus `.webm`), `public/audio/voice/` (4 screams + the cheer).
Python tools need Python 3.10+ with numpy, scipy and soundfile (the ACE-Step virtualenv has all three).

| File | What it does |
|---|---|
| `tracks.py` | The briefs: caption, bpm, key, length and loop bars per `MusicId` |
| `acestep_jobs.py` | ACE-Step 1.5 job runner (text2music and cover), runs in the ACE-Step checkout's own venv |
| `gen_music.py` | Builds the jobs for tracks x seeds and runs them; takes go to a work dir, never into git |
| `analyze.py` | Listening by measurement: BS.1770 loudness, 4x true peak, clipping, silence gaps, tempo grid, key, tonal clarity, theme repetition, cross-track theme similarity, loop-seam metric |
| `score_takes.py` | Scores every candidate take (grid fit, repetition, theme similarity, clarity; penalties for gaps, clipping, wrong key, tempo drift) |
| `picks.json` | The take chosen per track |
| `master.py` | Bar-grid loop cut, crossfade, cyclic loudness normalization, encode, manifest (`src/audio/music-manifest.json`), `master-report.json` |
| `voice.py` | The screams and the cheer, by formant synthesis |
| `browser-check.ts` | Chromium + WebKit (Playwright, Vite dev server): every file decodes; `renderOffline` of a demo log and of the title across its loop point, written as WAVs |

## Regenerate

```sh
export ACESTEP_ROOT=/path/to/ACE-Step-1.5          # checkout with .venv and checkpoints/
PY=$ACESTEP_ROOT/.venv/bin/python; W=/tmp/end-audio  # any work dir outside the repo

# 1. candidates (xl-turbo, 8 steps; about 20-30 s per 96 s take on an M-series Mac)
$PY tools/audio/gen_music.py --work $W --tracks title --seeds 11,12,13,14,15
$PY tools/audio/gen_music.py --work $W --tracks laundry,house --seeds 21,22,23
$PY tools/audio/gen_music.py --work $W --tracks office,dad --seeds 31,32,33
$PY tools/audio/gen_music.py --work $W --tracks boss,credits --seeds 41,42,43
$PY tools/audio/gen_music.py --work $W --tracks victory --seeds 51,52,53,54,55,56

# 2. covers of the chosen title take, each first time-stretched to its track's tempo (pitch kept, ffmpeg atempo)
T=$W/title-xl-turbo-text2music-s15.wav; S=$W/src; mkdir -p $S
for t in laundry house; do cp $T $S/src-$t.wav; done
ffmpeg -i $T -af atempo=0.75 $S/src-office.wav; cp $S/src-office.wav $S/src-credits.wav
ffmpeg -i $T -af atempo=1.5 $S/src-dad.wav; ffmpeg -i $T -af atempo=1.25 $S/src-boss.wav
ffmpeg -i $T -t 14 -af afade=t=out:st=12:d=2 $S/src-victory.wav
$PY tools/audio/gen_music.py --work $W --tracks laundry,house,boss,dad --seeds 61 --cover "$S/src-{track}.wav" --strength 0.5 --prefix t15
$PY tools/audio/gen_music.py --work $W --tracks office,credits,victory --seeds 61 --cover "$S/src-{track}.wav" --strength 0.5 --prefix t15
$PY tools/audio/gen_music.py --work $W --tracks laundry,house,boss,dad,office,credits --seeds 62 --cover "$S/src-{track}.wav" --strength 0.3 --prefix t15
$PY tools/audio/gen_music.py --work $W --tracks laundry,house,boss,dad,office --seeds 63 --cover "$S/src-{track}.wav" --strength 0.8 --key "F major" --prefix t15

# 3. score, pick (edit picks.json), master, voices, browser check
$PY tools/audio/score_takes.py $W $T > $W/scores.json
$PY tools/audio/master.py --picks tools/audio/picks.json --work $W --out public/audio/music --manifest src/audio/music-manifest.json
$PY tools/audio/voice.py --out public/audio/voice --wav-dir $W/voice
node tools/audio/browser-check.ts $W/browser
```

ACE-Step output is deterministic for a model, seed and parameters on one machine; another machine or library
version may produce a different take from the same seed, so re-run the scoring rather than trusting the seed alone.

## The music (generated 2026-12-06)

Model: ACE-Step 1.5 `acestep-v15-xl-turbo` (8 steps, shift 3, no guidance), no 5 Hz planner, instrumental only
(structure tags `[Intro - short] [Main Theme] [Variation] [Main Theme] [Bridge] [Main Theme] [Outro]`; the victory
fanfare uses `[Intro - fanfare] [Outro - big final chord]`). Captions: `tracks.py` (each ends in the shared
"catchy, hummable eight-bar main melody that keeps coming back ... kids' heist comedy, mischievous and warm").

Shared identity: F major / D minor, tempos in the 116 family (87 = 3/4, 145 = 5/4, 174 = 3/2 of 116). The title
take was chosen first; office, dad, boss and credits are ACE-Step *covers* of it (the title stretched to their tempo
as the source, re-styled by their caption). Measured honestly: the cover task keeps the title's form and groove
but not measurably its melody — beat-synchronous chroma similarity to the title is 0.39-0.61 for the 22 covers
against 0.40-0.60 for the independent text2music takes (0.99 for a time-stretched copy of the title), and raising
`audio_cover_strength` to 0.8 or `cover_noise_strength` to 0.9 did not raise it. The family resemblance therefore
rests on key, tempo family, form and instrumentation more than on a literally repeated tune.

29 text2music takes and 22 covers were generated and scored (`score_takes.py`). Picks, with the scores that
decided them (repetition = how strongly a 4-bar phrase recurs, 1 = exactly; grid fit = beat-grid contrast at the
asked tempo, 1 = no grid):

| Track | Take (task, seed) | Key measured | Repetition | Grid fit | Why |
|---|---|---|---|---|---|
| title | text2music s15, 116 bpm F major | F major | 0.896 | 2.85 | best score of 5: right key, steady, the most recurrent theme |
| laundry | text2music s23, 116 bpm D minor | D minor | 0.944 | 4.00 | best of 10 (3 text2music, 7 covers) |
| house | text2music s23, 116 bpm F major | F major | 0.916 | 3.15 | best of 6 |
| office | cover of title (strength 0.8) s63, 87 bpm | F major | 0.945 | 2.64 | best of 6, in key |
| dad | cover of title (strength 0.8) s63, 174 bpm | F major | 0.863 | 2.73 | best of 6; the text2music takes drifted off 174 bpm |
| boss | cover of title (strength 0.8) s63, 145 bpm | F major | 0.917 | 3.18 | best of 6 |
| victory | text2music s54, 116 bpm F major, 14 s | F major | – | 2.20 | best of 7 in key: loud from the first beat, a natural ring-out ending at 10.1 s |
| credits | cover of title (strength 0.5) s61, 87 bpm | F major | 0.887 | 1.98 | best of 5 |

(The boss and laundry text2music takes measured A minor, not the D minor asked: ACE-Step treats the key as a hint.)

### Mastering

`master.py`: tempo measured within 3 % of the generation bpm (every pick came out on it, error 0.00-0.02 %),
downbeat from low-band onsets; every N-bar window after bar 2 and 4 s before the end is scored by how alike the
bars around its two ends are, the 8 best are cut for real and the one whose seam looks most like an ordinary bar
line wins. The last 60 ms of the loop are crossfaded (equal power) with the audio just before its start. The loop
body is normalized cyclically (a look-ahead true-peak limiter on body+body+body, middle copy kept) to -16 LUFS
integrated, true peak <= -1 dBTP. File layout: [last 0.5 s of the loop][loop][first 0.5 s of the loop],
`loopStart` = 0.5 s: any decoder priming offset up to 0.5 s still loops seamlessly (measured: Chromium decodes the
AAC files 6 ms longer than the source, WebKit 13 ms). AAC-LC 80 kbps CVBR (AudioToolbox) in `.m4a` with faststart;
Opus 64 kbps VBR in `.webm`.

Seam metric (`analyze.seam_metric`): the spectral flux at the loop seam over the median flux at the piece's own bar
lines (1.0 = the seam is a change like any downbeat in the music; > 1.5 would be an audible splice), measured on the
decoded `.m4a`. Also checked in the browser: the title rendered through `renderOffline` in Chromium across its
loop point gives 0.56.

| Track | Seconds (loop) | Bars @ bpm | LUFS (m4a) | True peak dBTP (m4a / webm) | Seam vs bars | m4a kB | webm kB |
|---|---|---|---|---|---|---|---|
| title | 67.21 (66.21) | 32 @ 116 | -16.08 | -5.1 / -5.8 | 0.53 | 737 | 590 |
| laundry | 67.21 (66.21) | 32 @ 116 | -16.03 | -3.5 / -3.4 | 0.96 | 704 | 608 |
| house | 67.21 (66.21) | 32 @ 116 | -16.07 | -4.6 / -5.0 | 0.67 | 688 | 591 |
| office | 67.21 (66.21) | 24 @ 87 | -16.04 | -2.9 / -2.9 | 1.06 | 699 | 582 |
| dad | 56.17 (55.17) | 40 @ 174 | -16.11 | -3.9 / -4.3 | 0.71 | 624 | 485 |
| boss | 67.21 (66.21) | 40 @ 145 | -16.09 | -5.5 / -5.4 | 0.86 | 745 | 598 |
| victory | 10.10 (one-shot) | – | -16.07 | -6.6 / -6.3 | – | 107 | 96 |
| credits | 78.26 (77.26) | 28 @ 87 | -16.05 | -4.7 / -5.6 | 0.82 | 822 | 669 |

Totals: 5.25 MB of `.m4a`, 4.32 MB of `.webm` (9.57 MB both; a browser downloads one set). Full numbers:
`master-report.json`.

## SFX and loops

All synthesized at runtime (`src/audio/synth.ts`, `src/audio/loops.ts`): sines, triangles, soft squares under a
low-pass, filtered noise, FM bells and plucks, a palette in F major. Every SFX has 3 variants and pitch jitter
(±0.8 semitone; footsteps ±1.5, typing ±1.2, UI ±0.3, the sniff none — its pitch is the `pitch` option). The
variant, jitter and seed are logged with the event so an offline replay sounds the same. Loops (`washerRumble`,
`dryerHum`, `spinCycle`) scale every frequency and LFO with `rate` and follow `volume`, both with ramps. Peak
levels in the Chromium render: -20 to -4 dBFS per sound.

## The screams and the cheer

`voice.py`, formant synthesis: additive harmonics on a gliding pitch with vibrato and slow drift, vowel formants
(a child's, scaled up 18 % for a small creature) that move through each take, formant-filtered breath, light tanh
saturation, a tiny early-reflection room. Normalized to -14 LUFS. Take 1 "eep! aah!" (1.25 s), take 2 a wail
that cracks into a squeak (1.75 s), take 3 "AAAH" – two quick nasal sniffs – a bigger "AAAAH" (2.35 s), take 4 a
stuttered "a-a-a", a swelling scream with growing vibrato, a squeal to the top, a last "eep" and a deflating sigh
(3.2 s). The cheer: seven synthesized kid voices gliding "yay" across the stereo field with claps (1.6 s). No
recordings and no voice model were used.
