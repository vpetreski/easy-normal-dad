"""The sock's four screams and the kids' cheer, by formant synthesis (numpy + scipy; no recordings, no voice
model). Each voice is additive harmonics on a gliding, vibrating pitch, shaped by moving vowel formants, plus
formant-filtered breath; then a light saturation and a tiny room.

  python3 tools/audio/voice.py --out public/audio/voice [--wav-dir WORKDIR]

Take 1: a surprised "eep! aah!". Take 2: a long wail whose voice cracks into a squeak. Take 3: "AAAH", a sniff,
then a bigger "AAAAH". Take 4 (the one the game plays from then on): a stuttered run-up, a swelling scream with
growing vibrato, a squeal to the top and a last little "eep" and a deflating sigh.
"""

import argparse
import math
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, lfilter

SR = 48000
CARTOON = 1.18  # formants of a small creature: a little above a child's
VOWELS = {  # (F1, F2, F3) of a child's voice, Hz
    "a": (1000, 1600, 3300), "e": (600, 2300, 3500), "i": (420, 3000, 3900), "o": (680, 1150, 3200),
    "u": (450, 950, 3100), "y": (320, 2700, 3700),
}
BW = (110, 160, 260)


def curve(points: list[tuple[float, float]], n: int, log: bool = False) -> np.ndarray:
    t = np.arange(n) / SR
    xs, ys = zip(*points)
    ys = np.log(ys) if log else np.array(ys)
    out = np.interp(t, xs, ys)
    return np.exp(out) if log else out


def vowel_track(points: list[tuple[float, str]], n: int) -> np.ndarray:
    t = np.arange(n) / SR
    xs = [p[0] for p in points]
    out = np.zeros((n, 3))
    for j in range(3):
        out[:, j] = np.interp(t, xs, [VOWELS[p[1]][j] * CARTOON for p in points])
    return out


def sing(seconds: float, f0: list, vowels: list, amp: list, vib: list | None = None, vib_hz: float = 6.5,
         breath: float = 0.08, seed: int = 1, tilt: float = 1.1) -> np.ndarray:
    """One voice. f0: [(t, Hz)], vowels: [(t, 'a')], amp: [(t, 0..1)], vib: [(t, cents)]."""
    n = int(seconds * SR)
    rng = np.random.default_rng(seed)
    pitch = curve(f0, n, log=True)
    cents = curve(vib or [(0, 25)], n)
    wobble = np.sin(2 * np.pi * vib_hz * np.arange(n) / SR + rng.uniform(0, 6.28))
    jitter = np.cumsum(rng.normal(0, 1, n)) / SR
    jitter = np.interp(np.arange(n), np.arange(0, n, 480), jitter[::480]) * 6.0  # slow random drift, in cents
    pitch = pitch * 2 ** ((cents * wobble + jitter) / 1200)
    phase = 2 * np.pi * np.cumsum(pitch) / SR
    form = vowel_track(vowels, n)
    env = curve(amp, n)
    out = np.zeros(n)
    block = 64
    idx = np.arange(0, n, block)
    kmax = int(15000 / pitch.min())
    for k in range(1, kmax + 1):
        fk = k * pitch[idx]
        g = np.zeros(len(idx))
        for j, gain in enumerate((1.0, 0.7, 0.35)):
            g += gain / (1 + ((fk - form[idx, j]) / (BW[j] / 2 + 0.06 * form[idx, j])) ** 2)
        g *= k ** -tilt * (fk < 16000)
        out += np.interp(np.arange(n), idx, g) * np.sin(k * phase)
    # breath: noise through the same formants
    noise = rng.normal(0, 1, n)
    air = np.zeros(n)
    for j in range(3):
        f = float(np.median(form[:, j]))
        b, a = butter(2, [max(50, f - 300) / (SR / 2), min(20000, f + 300) / (SR / 2)], "band")
        air += lfilter(b, a, noise) * (0.6 ** j)
    out = out / (np.abs(out).max() or 1) + breath * air / (np.abs(air).max() or 1)
    return out * env


def sniff(seconds: float, at: float, length: float = 0.22, seed: int = 3) -> np.ndarray:
    """Two quick nasal inhales: band-passed noise sweeping up."""
    n = int(seconds * SR)
    out = np.zeros(n)
    rng = np.random.default_rng(seed)
    for k, (start, dur) in enumerate(((at, length * 0.4), (at + length * 0.5, length * 0.5))):
        a, m = int(start * SR), int(dur * SR)
        x = rng.normal(0, 1, m)
        y = np.zeros(m)
        for s0 in range(0, m, 256):  # a moving band-pass, in short blocks
            f = 1800 + 2600 * (s0 / m) + 400 * k
            b, aa = butter(2, [f / (SR / 2), min(0.95, (f * 1.6) / (SR / 2))], "band")
            y[s0:s0 + 256] = lfilter(b, aa, x[s0:s0 + 256])
        e = np.sin(np.linspace(0, np.pi, m)) ** 1.5
        out[a:a + m] += y * e / (np.abs(y).max() or 1) * 0.55
    return out


def finish(x: np.ndarray, drive: float = 1.6, gain_db: float = -3.0) -> np.ndarray:
    x = x / (np.abs(x).max() or 1)
    x = np.tanh(drive * x) / math.tanh(drive)
    b, a = butter(2, 180 / (SR / 2), "high")
    x = lfilter(b, a, x)
    b, a = butter(2, 11000 / (SR / 2), "low")
    x = lfilter(b, a, x)
    room = x.copy()
    for d, g in ((0.011, 0.22), (0.019, 0.16), (0.031, 0.1), (0.047, 0.06)):
        k = int(d * SR)
        room[k:] += g * x[:-k]
    room = room / (np.abs(room).max() or 1) * 10 ** (gain_db / 20)
    fade = int(0.01 * SR)
    room[:fade] *= np.linspace(0, 1, fade)
    room[-fade:] *= np.linspace(1, 0, fade)
    return room


def take1() -> np.ndarray:
    s = 1.25
    eep = sing(s, [(0, 1150), (0.12, 1650), (0.2, 1500)], [(0, "i"), (0.2, "i")],
               [(0, 0), (0.02, 1), (0.14, 0.9), (0.2, 0)], vib=[(0, 10)], seed=11)
    aah = sing(s, [(0, 900), (0.3, 950), (0.4, 1250), (0.8, 1150), (1.15, 760)], [(0, "e"), (0.36, "a"), (1.2, "o")],
               [(0, 0), (0.3, 0), (0.36, 1), (0.9, 0.9), (1.2, 0)], vib=[(0, 20), (0.6, 45), (1.2, 70)], seed=12)
    return finish(eep + aah)


def take2() -> np.ndarray:
    s = 1.75
    wail = sing(s, [(0, 820), (0.6, 1000), (0.78, 1050), (0.8, 1700), (1.2, 1650), (1.65, 900)],
                [(0, "a"), (0.75, "a"), (0.82, "i"), (1.7, "u")],
                [(0, 0), (0.06, 0.9), (0.76, 1), (0.79, 0.4), (0.83, 1), (1.4, 0.85), (1.72, 0)],
                vib=[(0, 30), (0.7, 70), (1.0, 40), (1.7, 90)], vib_hz=7.2, seed=21)
    return finish(wail, drive=1.8)


def take3() -> np.ndarray:
    s = 2.35
    first = sing(s, [(0, 900), (0.5, 1150), (0.68, 1050)], [(0, "a"), (0.7, "a")],
                 [(0, 0), (0.04, 1), (0.6, 0.9), (0.7, 0)], vib=[(0, 25), (0.7, 50)], seed=31)
    second = sing(s, [(0, 1200), (1.2, 1200), (1.6, 1550), (2.05, 1450), (2.3, 1000)],
                  [(0, "a"), (1.2, "a"), (1.9, "a"), (2.3, "o")],
                  [(0, 0), (1.18, 0), (1.24, 1), (2.0, 1), (2.33, 0)], vib=[(0, 30), (1.3, 30), (2.2, 90)],
                  vib_hz=6.8, seed=32)
    sn = sniff(s, 0.82)
    return finish(first + second, drive=1.7) + finish(sn, drive=1.0, gain_db=-8.0)


def take4() -> np.ndarray:
    s = 3.2
    parts = []
    for i, (t0, f) in enumerate(((0.0, 760), (0.13, 880), (0.26, 1000))):
        parts.append(sing(s, [(0, f), (t0, f), (t0 + 0.09, f * 1.08)], [(0, "a")],
                          [(0, 0), (t0, 0), (t0 + 0.012, 0.8), (t0 + 0.08, 0.6), (t0 + 0.1, 0)],
                          vib=[(0, 5)], seed=40 + i))
    scream = sing(s, [(0, 1000), (0.4, 1000), (1.4, 1250), (2.0, 1420), (2.15, 1500), (2.45, 2350), (2.6, 2250)],
                  [(0, "a"), (1.9, "a"), (2.15, "e"), (2.4, "i")],
                  [(0, 0), (0.38, 0), (0.45, 0.85), (1.6, 1), (2.1, 1), (2.55, 0.9), (2.62, 0)],
                  vib=[(0, 15), (0.5, 20), (1.3, 60), (2.0, 95), (2.6, 40)], vib_hz=6.6, seed=44)
    eep = sing(s, [(0, 2000), (2.72, 2000), (2.8, 2500)], [(0, "i")],
               [(0, 0), (2.72, 0), (2.735, 0.7), (2.79, 0.6), (2.8, 0)], vib=[(0, 0)], seed=45)
    voice = finish(sum(parts) + scream + eep, drive=2.0)
    # the deflating sigh at the end
    n = len(voice)
    rng = np.random.default_rng(46)
    a, m = int(2.85 * SR), int(0.32 * SR)
    sigh = np.zeros(n)
    x = rng.normal(0, 1, m)
    b, aa = butter(2, [900 / (SR / 2), 2200 / (SR / 2)], "band")
    sigh[a:a + m] = lfilter(b, aa, x) * np.linspace(1, 0, m) ** 2
    return voice + 0.12 * sigh / (np.abs(sigh).max() or 1)


def cheer() -> np.ndarray:
    s = 1.6
    rng = np.random.default_rng(7)
    left, right = np.zeros(int(s * SR)), np.zeros(int(s * SR))
    for k in range(7):
        t0 = rng.uniform(0, 0.12)
        f = rng.uniform(300, 430)
        dur = rng.uniform(0.6, 0.85)
        v = sing(s, [(0, f), (t0, f), (t0 + 0.15, f * 1.18), (t0 + dur, f * 1.3)],
                 [(0, "y"), (t0, "y"), (t0 + 0.12, "e"), (t0 + dur * 0.7, "e"), (t0 + dur, "i")],
                 [(0, 0), (t0, 0), (t0 + 0.05, 1), (t0 + dur * 0.8, 0.9), (t0 + dur, 0)],
                 vib=[(0, 20), (t0 + dur, 40)], vib_hz=rng.uniform(5, 7), breath=0.15, seed=70 + k, tilt=1.3)
        p = (k + 0.5) / 7
        left += v * math.cos(p * math.pi / 2)
        right += v * math.sin(p * math.pi / 2)
    for i in range(10):  # claps
        t0 = 0.15 + i * 0.11 + rng.uniform(0, 0.04)
        a, m = int(t0 * SR), int(0.04 * SR)
        x = rng.normal(0, 1, m)
        b, aa = butter(2, [900 / (SR / 2), 2600 / (SR / 2)], "band")
        c = lfilter(b, aa, x) * np.exp(-np.linspace(0, 6, m))
        pan = rng.uniform(0.2, 0.8)
        left[a:a + m] += 0.6 * c * (1 - pan) / (np.abs(c).max() or 1)
        right[a:a + m] += 0.6 * c * pan / (np.abs(c).max() or 1)
    st = np.stack([finish(left, 1.2), finish(right, 1.2)], axis=1)
    return st


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--wav-dir", required=True)
    args = ap.parse_args()
    out, wd = Path(args.out), Path(args.wav_dir)
    out.mkdir(parents=True, exist_ok=True)
    wd.mkdir(parents=True, exist_ok=True)
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from analyze import lufs, to_loudness, true_peak_db
    for name, fn in (("scream-1", take1), ("scream-2", take2), ("scream-3", take3), ("scream-4", take4),
                     ("cheer", cheer)):
        x = fn()
        x = np.stack([x, x], axis=1) if x.ndim == 1 else x
        x = to_loudness(x.astype(np.float32), SR, -14.0, -1.0)  # a voice sits a little over the music bed
        wav = wd / f"{name}.wav"
        sf.write(str(wav), x, SR, subtype="PCM_16")
        mono = ["-ac", "1"] if name.startswith("scream") else []
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), *mono, "-c:a", "aac_at", "-b:a", "64k",
                        str(out / f"{name}.m4a")], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), *mono, "-c:a", "libopus", "-b:a", "48k",
                        str(out / f"{name}.webm")], check=True)
        print(f"{name}: {len(x) / SR:.2f}s lufs {lufs(x, SR):.1f} tp {true_peak_db(x):.1f} "
              f"m4a {(out / f'{name}.m4a').stat().st_size // 1024} kB webm {(out / f'{name}.webm').stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
