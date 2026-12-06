"""Master the chosen takes into the web files and the loop manifest.

  python3 tools/audio/master.py --picks tools/audio/picks.json --work WORKDIR --out public/audio/music \
      --manifest src/audio/music-manifest.json

For a loop: the measured tempo (searched within 3 % of the generation bpm) and downbeat give a bar grid; every
candidate N-bar window (skipping the intro and the outro) is scored by how alike the bar before its start and the
bar before its end are (chroma, loudness, spectrum), and the best one is cut. Its last CROSSFADE seconds are
crossfaded (equal power) with the audio just before its start, so the end flows into the first downbeat. The
body is normalized cyclically (the limiter sees body+body+body, the middle copy is kept, so the loop stays
periodic) to TARGET LUFS with true peak <= CEILING dBTP. The file is [last PAD s of body][body][first PAD s of
body] with loopStart = PAD, loopEnd = PAD + body: a decoder that adds or trims up to PAD seconds of codec priming
still loops seamlessly, because the audio around both loop points is identical.
Encoded as AAC-LC in .m4a (Safari/iOS, Chrome, Edge, Firefox where the OS has AAC) and Opus in .webm (Chrome,
Firefox, Edge, Safari 17+); the game decodes the first and falls back to the second.
"""

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from analyze import (chroma, downbeat_phase, lufs, onset_env, read, seam_metric, stft_mag, tempo_near,  # noqa: E402
                     to_loudness, true_peak_db, limit)
from tracks import TRACKS  # noqa: E402

TARGET = -16.0
CEILING = -1.0
PAD = 0.5
CROSSFADE = 0.06
SR = 48000


def bar_features(data: np.ndarray, sr: int, a: float, b: float) -> np.ndarray:
    seg = data[int(a * sr):int(b * sr)].mean(axis=1)
    ch = chroma(seg, sr, 0.05).mean(axis=0)
    ch = ch / (np.linalg.norm(ch) or 1.0)
    mag = stft_mag(seg, 2048, 512).mean(axis=0)
    bands = np.array([mag[lo:hi].mean() for lo, hi in ((1, 8), (8, 32), (32, 128), (128, 512), (512, 1024))])
    bands = np.log10(bands + 1e-9)
    return np.concatenate([ch * 4, bands])


def find_loop(data: np.ndarray, sr: int, bpm: float, bars: int) -> tuple[float, float, dict]:
    mono = data.mean(axis=1)
    tempo, fit = tempo_near(onset_env(mono, sr), bpm)
    bar = 240.0 / tempo
    first = downbeat_phase(data, sr, tempo)
    total = len(data) / sr
    starts = [first + k * bar for k in range(2, 64) if first + k * bar + bars * bar < total - 4.0]
    if not starts:
        raise SystemExit(f"take too short for {bars} bars at {tempo:.2f} bpm")
    cands = []
    for s in starts:
        e = s + bars * bar
        d = float(np.linalg.norm(bar_features(data, sr, s - bar, s) - bar_features(data, sr, e - bar, e)))
        d += float(np.linalg.norm(bar_features(data, sr, s, s + bar) - bar_features(data, sr, e, e + bar)))
        cands.append((d, s, e))
    cands.sort()
    # the eight most alike windows are cut for real and the one whose seam is most like an ordinary bar line wins
    best = None
    for d, s, e in cands[:8]:
        body = make_body(data, sr, s, e)
        seam = seam_metric(body, sr, 0.0, len(body) / sr, bar)
        cost = seam["seam_vs_bars"] + 0.1 * d
        if best is None or cost < best[0]:
            best = (cost, s, e, d, seam["seam_vs_bars"])
    _, s, e, d, ratio = best
    return s, e, {"tempo": round(tempo, 4), "grid_fit": round(fit, 3), "bar_s": round(bar, 5),
                  "first_downbeat": round(first, 4), "loop_distance": round(d, 3), "seam_vs_bars_pre": ratio}


def make_body(data: np.ndarray, sr: int, s: float, e: float) -> np.ndarray:
    a, b = int(round(s * sr)), int(round(e * sr))
    x = int(CROSSFADE * sr)
    body = data[a:b].copy()
    t = np.linspace(0, math.pi / 2, x)
    fade_out, fade_in = np.cos(t)[:, None], np.sin(t)[:, None]
    body[-x:] = body[-x:] * fade_out + data[a - x:a] * fade_in
    return body


def normalize_cyclic(body: np.ndarray, sr: int) -> np.ndarray:
    n = len(body)
    triple = np.concatenate([body, body, body])
    gain = 10 ** ((TARGET - lufs(body, sr)) / 20)
    for _ in range(6):
        y = limit((triple * gain).astype(np.float32), sr, CEILING - 0.3)
        mid = y[n:2 * n]
        now = lufs(mid, sr)
        if abs(now - TARGET) < 0.05:
            break
        gain *= 10 ** ((TARGET - now) / 20)
    return mid


def encode(wav: Path, out_base: Path, kbps_aac: int, kbps_opus: int) -> dict:
    m4a, webm = out_base.with_suffix(".m4a"), out_base.with_suffix(".webm")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "aac_at", "-aac_at_mode", "cvbr",
                    "-b:a", f"{kbps_aac}k", "-movflags", "+faststart", str(m4a)], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "libopus", "-b:a", f"{kbps_opus}k",
                    "-vbr", "on", "-application", "audio", str(webm)], check=True)
    return {"m4a": m4a.stat().st_size, "webm": webm.stat().st_size}


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--picks", required=True)
    ap.add_argument("--work", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--aac", type=int, default=80)
    ap.add_argument("--opus", type=int, default=64)
    args = ap.parse_args()
    picks = json.loads(Path(args.picks).read_text())
    work, out = Path(args.work), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    manifest = {"version": 1, "loudness_lufs": TARGET, "true_peak_dbtp": CEILING, "tracks": {}}
    report = {}
    for name, pick in picks.items():
        spec = TRACKS[name]
        data, sr = read(work / pick["take"])
        assert sr == SR, "ACE-Step writes 48 kHz"
        entry: dict = {"files": {"m4a": f"audio/music/{name}.m4a", "webm": f"audio/music/{name}.webm"},
                       "bpm": spec["bpm"], "loop": bool(spec["loop"]), "level": name in LEVEL}
        if spec["loop"]:
            s, e, info = find_loop(data, sr, spec["bpm"], pick.get("bars", spec["bars"]))
            body = normalize_cyclic(make_body(data, sr, s, e), sr)
            p = int(PAD * sr)
            full = np.concatenate([body[-p:], body, body[:p]])
            entry.update(loopStart=round(p / sr, 6), loopEnd=round((p + len(body)) / sr, 6), bpm=info["tempo"],
                         bars=pick.get("bars", spec["bars"]))
            info.update(cut_from=round(s, 3), cut_to=round(e, 3))
        else:
            # a one-shot: from the start to where its final chord has rung out (50 dB under the peak), a 0.3 s fade
            mono = np.abs(data).max(axis=1)
            h = sr // 20
            env = np.array([mono[i:i + h].max() for i in range(0, len(mono), h)])
            loud = np.flatnonzero(env > env.max() * 10 ** (-50 / 20))
            end = min(len(data), (int(loud[-1]) + 1) * h)
            full = data[:end].copy()
            f = int(0.3 * sr)
            full[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
            full = to_loudness(full, sr, TARGET, CEILING - 0.3)
            info = {"trimmed_to": round(end / sr, 3)}
        wav = work / f"master-{name}.wav"
        sf.write(str(wav), full, sr, subtype="PCM_16")
        sizes = encode(wav, out / name, args.aac, args.opus)
        dur = len(full) / sr
        entry["duration"] = round(dur, 6)
        entry["bytes"] = sizes
        manifest["tracks"][name] = entry
        r = {"take": pick["take"], "seconds": round(dur, 3), **info}
        for fmt in ("m4a", "webm"):
            dec = decode(out / f"{name}.{fmt}")
            r[fmt] = {"lufs": round(lufs(dec, SR), 2), "true_peak": round(true_peak_db(dec), 2),
                      "kB": round(sizes[fmt] / 1024, 1)}
            if spec["loop"]:
                r[fmt]["seam"] = seam_metric(dec, SR, entry["loopStart"], entry["loopEnd"], info["bar_s"])
        r["wav"] = {"lufs": round(lufs(full, SR), 2), "true_peak": round(true_peak_db(full), 2)}
        if spec["loop"]:
            r["wav"]["seam"] = seam_metric(full, SR, entry["loopStart"], entry["loopEnd"], info["bar_s"])
        report[name] = r
        print(json.dumps({name: r}), flush=True)
    Path(args.manifest).write_text(json.dumps(manifest, indent=2) + "\n")
    (HERE / "master-report.json").write_text(json.dumps(report, indent=1) + "\n")


LEVEL = {"laundry", "house", "office", "dad", "boss"}

if __name__ == "__main__":
    main()
