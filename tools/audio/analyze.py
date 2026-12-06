"""Listening by measurement (numpy + scipy + soundfile): loudness (ITU-R BS.1770-4), true peak (4x oversampled),
clipping, silence gaps, tempo and beat grid, key and tonal clarity, a loop-seam check.

  python3 tools/audio/analyze.py FILE.wav [--bpm 116] [--key "F major"]   # one JSON line per file

The loudness, onset and tempo-grid functions are adapted from the author's film studio (music.py).
"""

from __future__ import annotations

import argparse
import json
import math

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
KK_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KK_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
ONSET_RATE = 100


def read(path) -> tuple[np.ndarray, int]:
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    return data[:, :2], sr


# ------------------------------------------------------------------ loudness

def _k_weight(freqs: np.ndarray, sr: int) -> np.ndarray:
    z = np.exp(-2j * np.pi * freqs / sr)
    shelf = (1.53512485958697 - 2.69169618940638 * z + 1.19839281085285 * z * z) / \
        (1 - 1.69065929318241 * z + 0.73248077421585 * z * z)
    high = (1 - 2 * z + z * z) / (1 - 1.99004745483398 * z + 0.99007225036621 * z * z)
    return np.abs(shelf * high) ** 2


def block_loudness(data: np.ndarray, sr: int, block_s: float = 0.4, hop_s: float = 0.1) -> np.ndarray:
    block, hop = int(block_s * sr), int(hop_s * sr)
    if len(data) < block:
        return np.full(1, -70.0)
    weight = _k_weight(np.fft.rfftfreq(block, 1 / sr), sr)
    weight[1:-1] *= 2.0
    count = 1 + (len(data) - block) // hop
    power = np.zeros(count)
    for ch in range(data.shape[1]):
        view = np.lib.stride_tricks.sliding_window_view(data[:, ch], block)[::hop][:count]
        for i0 in range(0, count, 256):
            spec = np.abs(np.fft.rfft(view[i0:i0 + 256], axis=1)) ** 2
            power[i0:i0 + 256] += (spec * weight).sum(axis=1) / (block * block)
    return power


def lufs(data: np.ndarray, sr: int) -> float:
    power = block_loudness(data, sr)
    loud = -0.691 + 10 * np.log10(np.maximum(power, 1e-12))
    keep = loud > -70.0
    if not keep.any():
        return -70.0
    rel = -0.691 + 10 * np.log10(power[keep].mean()) - 10.0
    keep &= loud > rel
    return float(-0.691 + 10 * np.log10(power[keep].mean()))


def true_peak_db(data: np.ndarray) -> float:
    up = resample_poly(data.astype(np.float64), 4, 1, axis=0)
    peak = float(np.abs(up).max()) if len(up) else 0.0
    return 20 * math.log10(peak) if peak > 0 else -120.0


def limit(data: np.ndarray, sr: int, ceiling_db: float, release: float = 0.08, look: float = 0.004) -> np.ndarray:
    """A look-ahead brick-wall limiter on the 4x-oversampled peak envelope (so the true peak stays under the
    ceiling): per-sample gain, attack over the look-ahead window, exponential release."""
    ceiling = 10 ** (ceiling_db / 20)
    up = np.abs(resample_poly(data.astype(np.float64), 4, 1, axis=0)).max(axis=1)
    env = up[: len(data) * 4].reshape(-1, 4).max(axis=1)
    if len(env) < len(data):
        env = np.pad(env, (0, len(data) - len(env)))
    need = np.minimum(1.0, ceiling / np.maximum(env, 1e-12))
    if need.min() >= 1.0:
        return data
    la = max(1, int(look * sr))
    from scipy.ndimage import minimum_filter1d
    need = minimum_filter1d(need, size=2 * la + 1, origin=0)
    rel = math.exp(-1.0 / (release * sr))
    from scipy.signal import lfilter
    # release smoothing: g[n] = min(need[n], rel*g[n-1] + (1-rel)*need[n]) approximated by a min of the raw need
    # and a one-pole smoothing of it (the smoothing only ever raises gain slowly back toward 1).
    smooth = lfilter([1 - rel], [1, -rel], need, zi=[need[0] * rel])[0]
    gain = np.minimum(need, smooth)
    kernel = np.hanning(2 * la + 1)
    kernel /= kernel.sum()
    gain = np.minimum(gain, np.convolve(gain, kernel, "same"))
    return (data * gain[:, None]).astype(np.float32)


def to_loudness(data: np.ndarray, sr: int, target: float = -16.0, ceiling_db: float = -1.0) -> np.ndarray:
    out = data.astype(np.float32)
    for _ in range(6):
        now = lufs(out, sr)
        out = (out * 10 ** ((target - now) / 20)).astype(np.float32)
        out = limit(out, sr, ceiling_db - 0.2)
        if abs(lufs(out, sr) - target) < 0.05 and true_peak_db(out) <= ceiling_db:
            break
    return out


# ------------------------------------------------------------------ onsets, tempo

def stft_mag(mono: np.ndarray, n_fft: int, hop: int) -> np.ndarray:
    pad = np.concatenate([np.zeros(n_fft // 2, np.float32), mono.astype(np.float32), np.zeros(n_fft, np.float32)])
    total = 1 + len(mono) // hop
    view = np.lib.stride_tricks.sliding_window_view(pad, n_fft)[::hop][:total]
    win = np.hanning(n_fft).astype(np.float32)
    return np.abs(np.fft.rfft(view * win, axis=1)).astype(np.float32)


def onset_env(mono: np.ndarray, sr: int, band: tuple[float, float] | None = None) -> np.ndarray:
    n_fft, hop = 2048, sr // ONSET_RATE
    mag = stft_mag(mono, n_fft, hop)
    if band:
        f = np.fft.rfftfreq(n_fft, 1 / sr)
        mag = mag[:, (f >= band[0]) & (f < band[1])]
    logm = np.log1p(100.0 * mag)
    flux = np.concatenate([[0.0], np.maximum(0.0, np.diff(logm, axis=0)).sum(axis=1)])
    return flux / (flux.std() or 1.0)


def comb(env: np.ndarray, bpm: float, rate: int = ONSET_RATE, bins: int = 48) -> tuple[float, float]:
    period = 60.0 / bpm
    t = np.arange(len(env)) / rate
    idx = np.minimum(bins - 1, ((t % period) / period * bins).astype(int))
    fold = np.bincount(idx, weights=env, minlength=bins) / np.maximum(1, np.bincount(idx, minlength=bins))
    raw = fold
    fold = fold + np.roll(fold, 1) + np.roll(fold, -1)
    k = int(np.argmax(fold))
    near = np.arange(k - 2, k + 3)
    weight = raw[near % bins] - raw.min()
    centre = float((near * weight).sum() / weight.sum()) if weight.sum() > 0 else float(k)
    return float(((centre + 0.5) / bins * period) % period), float(fold[k] / (fold.mean() or 1.0))


def tempo_near(env: np.ndarray, bpm: float, span: float = 0.03) -> tuple[float, float]:
    cands = bpm * (1.0 + np.arange(-span, span + 1e-9, 0.0002))
    scores = [comb(env, float(c))[1] for c in cands]
    k = int(np.argmax(scores))
    return float(cands[k]), float(scores[k])


def downbeat_phase(data: np.ndarray, sr: int, bpm: float, beats_per_bar: int = 4) -> float:
    """Seconds of the first downbeat: the beat phase from the grid fold, then which of the bar's beats carries the
    most low-band (kick, bass) onset energy plus harmonic change."""
    mono = data.mean(axis=1)
    env = onset_env(mono, sr)
    phase, _ = comb(env, bpm)
    low = onset_env(mono, sr, (20.0, 200.0))
    period = 60.0 / bpm
    bar = period * beats_per_bar
    scores = []
    for b in range(beats_per_bar):
        start = phase + b * period
        ts = np.arange(start, len(mono) / sr - 0.1, bar)
        idx = np.clip((ts * ONSET_RATE).round().astype(int), 0, len(low) - 1)
        win = [low[max(0, i - 3):i + 4].max() + 0.5 * env[max(0, i - 3):i + 4].max() for i in idx]
        scores.append(float(np.mean(win)) if win else 0.0)
    return phase + int(np.argmax(scores)) * period


# ------------------------------------------------------------------ harmony

def chroma(mono: np.ndarray, sr: int, hop_s: float = 0.1) -> np.ndarray:
    n_fft, hop = 8192, int(sr * hop_s)
    mag = stft_mag(mono, n_fft, hop)
    f = np.fft.rfftfreq(n_fft, 1 / sr)
    sel = (f >= 80) & (f <= 4000)
    pc = (np.round(12 * np.log2(f[sel] / 440.0)) + 9) % 12
    out = np.zeros((mag.shape[0], 12), np.float32)
    for c in range(12):
        out[:, c] = (mag[:, sel][:, pc == c] ** 2).sum(axis=1)
    return out


def key_of(ch: np.ndarray) -> tuple[str, float]:
    prof = ch.sum(axis=0)
    best, name = -2.0, ""
    for i in range(12):
        for mode, kk in (("major", KK_MAJOR), ("minor", KK_MINOR)):
            r = float(np.corrcoef(np.roll(kk, i), prof)[0, 1])
            if r > best:
                best, name = r, f"{NOTE_NAMES[i]} {mode}"
    return name, best


def tonal_clarity(ch: np.ndarray) -> float:
    """How peaked each frame's pitch-class profile is (a clear melody and harmony vs noise): mean over loud frames
    of max/mean chroma."""
    tot = ch.sum(axis=1)
    loud = tot > np.percentile(tot, 30)
    c = ch[loud]
    return float(np.mean(c.max(axis=1) / np.maximum(c.mean(axis=1), 1e-12))) if len(c) else 0.0


# ------------------------------------------------------------------ gaps, seams

def silence_gaps(data: np.ndarray, sr: int, floor_db: float = -45.0, least: float = 0.4) -> list[list[float]]:
    hop = sr // 10
    count = len(data) // hop
    rms = np.sqrt((data[:count * hop].mean(axis=1).reshape(count, hop) ** 2).mean(axis=1))
    quiet = rms < (rms.max() or 1.0) * 10 ** (floor_db / 20)
    gaps, start = [], None
    for i, q in enumerate(list(quiet) + [False]):
        if q and start is None:
            start = i
        elif not q and start is not None:
            if (i - start) / 10 >= least and start > 0 and i < count:
                gaps.append([round(start / 10, 1), round(i / 10, 1)])
            start = None
    return gaps


def seam_metric(data: np.ndarray, sr: int, loop_start: float, loop_end: float, bar_s: float | None = None) -> dict:
    """The loop played across its seam (the last 2 s before loop_end, then on from loop_start), compared with the
    music's own bar lines. At the seam and at every bar boundary inside the loop body, within +-25 ms: the largest
    frame-to-frame spectral flux (RMS of the log-magnitude change) and level step (dB). seam_vs_bars = seam over
    the median of the bar boundaries: 1.0 = the seam is a change like any other downbeat in the piece; much more
    = an audible splice. Also the raw waveform jump at the splice against the 99.9th percentile sample step."""
    a, b = int(round(loop_start * sr)), int(round(loop_end * sr))
    body = data[a:b]
    win = 2 * sr
    joined = np.concatenate([body[-win:], body[:win]])
    n_fft, hop = 1024, 128

    def frame_stats(x):
        mag = stft_mag(x.mean(axis=1), n_fft, hop)
        logm = np.log1p(100 * mag)
        flux = np.concatenate([[0.0], np.sqrt((np.diff(logm, axis=0) ** 2).mean(axis=1))])
        level = 10 * np.log10(np.maximum(1e-10, (mag ** 2).mean(axis=1)))
        step = np.concatenate([[0.0], np.abs(np.diff(level))])
        return flux, step

    def at(flux, step, t):
        c = int(round(t * sr / hop))
        w = max(1, int(0.025 * sr / hop))
        return float(flux[max(0, c - w):c + w + 1].max()), float(step[max(0, c - w):c + w + 1].max())

    fj, sj = frame_stats(joined)
    seam_flux, seam_step = at(fj, sj, win / sr)
    out = {"seam_flux": round(seam_flux, 3), "seam_step_db": round(seam_step, 2)}
    if bar_s:
        fb, sb = frame_stats(body)
        ts = np.arange(bar_s, len(body) / sr - 0.05, bar_s)
        vals = np.array([at(fb, sb, t) for t in ts])
        out.update(bar_flux_median=round(float(np.median(vals[:, 0])), 3),
                   bar_step_median_db=round(float(np.median(vals[:, 1])), 2),
                   seam_vs_bars=round(seam_flux / float(np.median(vals[:, 0])), 2),
                   seam_flux_percentile=round(float((vals[:, 0] < seam_flux).mean() * 100), 1))
    out["sample_jump"] = round(float(np.abs(body[0] - body[-1]).max()), 4)
    out["sample_jump_p999"] = round(float(np.percentile(np.abs(np.diff(body, axis=0)).max(axis=1), 99.9)), 4)
    return out


def measure(path, bpm: float | None = None, key: str | None = None) -> dict:
    data, sr = read(path)
    mono = data.mean(axis=1)
    flat = np.abs(data).max(axis=1) >= 0.999
    runs = int((flat[1:] & flat[:-1] & np.concatenate([flat[2:], [False]])).sum())
    ch = chroma(mono, sr)
    kname, kstrength = key_of(ch)
    st = -0.691 + 10 * np.log10(np.maximum(block_loudness(data, sr, 3.0, 1.0), 1e-12))
    mid = st[2:-2] if len(st) > 6 else st
    out = {"file": str(path), "seconds": round(len(data) / sr, 3), "lufs": round(lufs(data, sr), 2),
           "true_peak": round(true_peak_db(data), 2), "clipped_runs": runs, "gaps": silence_gaps(data, sr),
           "key": kname, "key_strength": round(kstrength, 3), "tonal_clarity": round(tonal_clarity(ch), 3),
           "short_term_spread_lu": round(float(np.percentile(mid, 95) - np.percentile(mid, 10)), 2)}
    if bpm:
        env = onset_env(mono, sr)
        near, fit = tempo_near(env, bpm)
        out.update(tempo=round(near, 3), tempo_err_pct=round(100 * (near / bpm - 1), 3), grid_fit=round(fit, 3))
    if key:
        tonic, mode = key.split()
        rel = {"major": (NOTE_NAMES[(NOTE_NAMES.index(tonic) + 9) % 12], "minor"),
               "minor": (NOTE_NAMES[(NOTE_NAMES.index(tonic) + 3) % 12], "major")}[mode]
        out["key_ok"] = kname in (key, f"{rel[0]} {rel[1]}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--bpm", type=float)
    ap.add_argument("--key")
    args = ap.parse_args()
    for f in args.files:
        print(json.dumps(measure(f, args.bpm, args.key)))


if __name__ == "__main__":
    main()


# ------------------------------------------------------------------ theme: repetition and cross-track similarity

def beat_chroma(data: np.ndarray, sr: int, bpm: float) -> np.ndarray:
    """Chroma averaged per beat (beat grid from the measured tempo and phase), each beat L2-normalized."""
    mono = data.mean(axis=1)
    ch = chroma(mono, sr, hop_s=0.05)
    env = onset_env(mono, sr)
    tempo, _ = tempo_near(env, bpm)
    phase, _ = comb(env, tempo)
    period = 60.0 / tempo
    edges = np.arange(phase, len(mono) / sr, period)
    rows = []
    for a, b in zip(edges[:-1], edges[1:]):
        seg = ch[int(a / 0.05):int(b / 0.05)]
        v = seg.mean(axis=0) if len(seg) else np.zeros(12)
        v = np.sqrt(v)
        rows.append(v / (np.linalg.norm(v) or 1.0))
    return np.array(rows)


def _windows(bc: np.ndarray, size: int, step: int) -> np.ndarray:
    idx = range(0, max(0, len(bc) - size) + 1, step)
    w = np.array([bc[i:i + size].ravel() for i in idx])
    w = w - w.mean(axis=1, keepdims=True)
    return w / np.maximum(np.linalg.norm(w, axis=1, keepdims=True), 1e-9)


def repetition(data: np.ndarray, sr: int, bpm: float, bars: int = 4) -> float:
    """Does a theme come back? For every 4-bar window (one-bar steps), its best match among windows at least
    8 bars away; the mean of those. Near 1 = a phrase that recurs; low = through-composed wandering."""
    bc = beat_chroma(data, sr, bpm)
    size = bars * 4
    w = _windows(bc, size, 4)
    if len(w) < 4:
        return 0.0
    sim = w @ w.T
    n = len(w)
    best = [max((sim[i, j] for j in range(n) if abs(i - j) >= 8), default=0.0) for i in range(n)]
    return float(np.mean(best))


def theme_similarity(a: np.ndarray, sr_a: int, bpm_a: float, b: np.ndarray, sr_b: int, bpm_b: float,
                     bars: int = 4) -> float:
    """How much of track b's phrase material matches track a's (4-bar windows of beat chroma, best match per
    window of b over every window of a and every transposition), averaged over b's top half of windows."""
    wa = _windows(beat_chroma(a, sr_a, bpm_a), bars * 4, 4)
    bcb = beat_chroma(b, sr_b, bpm_b)
    best = None
    for k in range(12):
        wb = _windows(np.roll(bcb, k, axis=1), bars * 4, 4)
        s = (wb @ wa.T).max(axis=1)
        best = s if best is None else np.maximum(best, s)
    if best is None or not len(best):
        return 0.0
    top = np.sort(best)[len(best) // 2:]
    return float(top.mean())
