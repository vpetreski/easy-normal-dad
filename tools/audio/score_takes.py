"""Score every candidate take: the measurements of analyze.py plus how strongly the title theme recurs in it.

  python3 tools/audio/score_takes.py WORKDIR THEME.wav > scores.json

score = grid fit (steady tempo) + repetition (a phrase that comes back) + theme similarity (the title's melody)
        + tonal clarity, minus penalties for clipping, silence gaps, wrong key family and tempo drift.
"""

import glob
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from analyze import measure, read, repetition, theme_similarity  # noqa: E402
from tracks import TRACKS  # noqa: E402


def score(m: dict) -> float:
    s = min(m.get("grid_fit", 1.0), 4.0) * 0.5 + m["repetition"] * 2.0 + m.get("theme", 0.0) * 3.0
    s += (m["tonal_clarity"] - 4.5) * 0.5
    s -= 2.0 * len(m["gaps"]) + 0.5 * min(m["clipped_runs"], 10)
    s -= 0.0 if m.get("key_ok") else 0.3
    s -= 0.5 * min(abs(m.get("tempo_err_pct", 0.0)), 3.0)
    return round(s, 3)


def main() -> None:
    work, theme = Path(sys.argv[1]), Path(sys.argv[2])
    td, tsr = read(theme)
    out = []
    for f in sorted(glob.glob(str(work / "*.wav"))):
        name = Path(f).name.split("-")[0]
        t = TRACKS[name]
        m = measure(f, t["bpm"], t["key"])
        d, sr = read(f)
        if name != "victory":
            m["repetition"] = round(repetition(d, sr, t["bpm"]), 3)
            m["theme"] = round(theme_similarity(td, tsr, 116.0, d, sr, t["bpm"]), 3)
        else:
            m["repetition"] = 0.0
            m["theme"] = round(theme_similarity(td, tsr, 116.0, d, sr, t["bpm"], bars=2), 3)
        m["track"] = name
        m["score"] = score(m)
        out.append(m)
        print(f"{Path(f).name:44s} score {m['score']:5.2f} theme {m['theme']:.3f} rep {m['repetition']:.3f} "
              f"fit {m.get('grid_fit', 0):.2f} key {m['key']:9s} tempo {m.get('tempo', 0):.2f} gaps {len(m['gaps'])}",
              file=sys.stderr)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
