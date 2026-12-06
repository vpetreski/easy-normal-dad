# Credits

## Music

All eight tracks were generated on a local machine with **ACE-Step 1.5** (`acestep-v15-xl-turbo` checkpoint),
then cut into loops, mastered and encoded by this repository's own tools (`tools/audio/`, how: `tools/audio/README.md`).

- Code: MIT License — "This project is licensed under MIT", https://github.com/ace-step/ACE-Step-1.5
  (LICENSE: "MIT License, Copyright (c) 2026 ACEStep").
- Weights: MIT License — model card "License: mit", https://huggingface.co/ACE-Step/Ace-Step1.5 and
  https://huggingface.co/ACE-Step/acestep-v15-xl-turbo.
- Generated music: the model cards place no licence on outputs and allow commercial use ("You can strictly use the
  generated music for commercial purposes", Ace-Step1.5 card; "Generated music can be used for commercial
  purposes", acestep-v15-xl-turbo card). The repository README asks users to "verify the originality of generated
  works, clearly disclose AI involvement": this file is that disclosure.

## Sound effects and voices

Synthesized in-house: every sound effect and machine loop is built at runtime with the Web Audio API
(`src/audio/synth.ts`, `src/audio/loops.ts`); the sock's four screams and the kids' cheer are formant synthesis
(`tools/audio/voice.py`). No recordings of anyone and no voice model were used. Same licence as the game (MIT).

## Fonts

- Fredoka — SIL Open Font License 1.1, via `@fontsource/fredoka`.
- JetBrains Mono — SIL Open Font License 1.1, via `@fontsource/jetbrains-mono`.
