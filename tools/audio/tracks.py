"""The game's music briefs: one shared identity (F major / D minor, tempos in the 116 family: 87 = 3/4, 145 = 5/4,
174 = 3/2 of 116), one caption per MusicId. `gen_music.py` turns these into ACE-Step jobs, `master.py` into the files
in public/audio/music. Edit here, regenerate, and record the result in tools/audio/README.md."""

THEME = ("a catchy, hummable eight-bar main melody that keeps coming back, simple and singable, "
         "kids' heist comedy, mischievous and warm")

FORM = "[Intro - short]\n[Main Theme]\n[Variation]\n[Main Theme]\n[Bridge]\n[Main Theme]\n[Outro]"

TRACKS = {
    "title": {
        "caption": "Playful orchestral film theme for a kids' heist comedy: pizzicato strings, glockenspiel playing "
                   "the melody, clarinet answers, soft brushed drums, upright bass, tiptoe rhythm, cinematic, "
                   f"bright, {THEME}",
        "bpm": 116, "key": "F major", "duration": 96, "loop": True, "bars": 32,
    },
    "laundry": {
        "caption": "Sneaky cartoon stealth music: bouncy upright bass, marimba playing the melody, finger snaps, "
                   "light shaker, pizzicato strings, tiptoeing, curious, playful, cinematic, "
                   f"{THEME}",
        "bpm": 116, "key": "D minor", "duration": 96, "loop": True, "bars": 32,
    },
    "house": {
        "caption": "Funky cartoon heist groove: slap bass, wah guitar, clavinet, marimba melody, tight funk drums, "
                   f"brass stabs, playful, sneaky, groovy, fun, {THEME}",
        "bpm": 116, "key": "F major", "duration": 96, "loop": True, "bars": 32,
    },
    "office": {
        "caption": "Lo-fi hip hop beat: dusty vinyl crackle, mellow Rhodes electric piano playing the melody, "
                   "typewriter clicks as percussion, soft boom bap drums, warm bass, cozy, playful, late night "
                   f"home office, {THEME}",
        "bpm": 87, "key": "F major", "duration": 96, "loop": True, "bars": 24,
    },
    "dad": {
        "caption": "Over-the-top heavy metal parody: epic action, chugging distorted guitars, double bass drums, "
                   "a shredding lead guitar playing the melody, power chords, dramatic choir pads, bombastic, "
                   f"comedic, instrumental, {THEME}",
        "bpm": 174, "key": "D minor", "duration": 96, "loop": True, "bars": 48,
    },
    "boss": {
        "caption": "Epic orchestral electronic boss battle: a pounding washing-machine spin-cycle rhythm, whirring "
                   "mechanical synth arpeggios, big brass, timpani, driving staccato strings, industrial "
                   f"percussion, intense, playful villain, {THEME}",
        "bpm": 145, "key": "D minor", "duration": 96, "loop": True, "bars": 40,
    },
    "victory": {
        "caption": "Short triumphant orchestral fanfare: bright brass, timpani roll, glockenspiel, cymbal crash, "
                   "joyful cartoon victory, a big final chord that rings out",
        "bpm": 116, "key": "F major", "duration": 14, "loop": False, "seconds": 11.0,
        "form": "[Intro - fanfare]\n[Outro - big final chord]",
    },
    "credits": {
        "caption": "Gentle, warm, a little emotional: soft felt piano, glockenspiel, pizzicato strings, warm cello, "
                   f"music box, the evening winding down, tender, nostalgic, {THEME}",
        "bpm": 87, "key": "F major", "duration": 100, "loop": True, "bars": 28,
    },
}

# The cover pass: each track re-styled from the chosen title take, so the theme itself reappears.
COVER_STYLE = {k: v["caption"] for k, v in TRACKS.items() if k != "title"}
