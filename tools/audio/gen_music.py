"""Generate candidate takes for the game's music with ACE-Step 1.5 (local, MIT).

  ACESTEP_ROOT=/path/to/ACE-Step-1.5 python3 tools/audio/gen_music.py --work WORKDIR \
      --tracks title,laundry --seeds 11,12,13 [--model xl-turbo|xl-sft] [--lm 1.7B] \
      [--cover SRC.wav --strength 0.5]

Takes land in WORKDIR/<track>-<model>-<task>-s<seed>.wav (never committed). `master.py` picks and masters them.
"""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from tracks import FORM, TRACKS  # noqa: E402

MODELS = {
    "xl-turbo": {"model": "acestep-v15-xl-turbo", "steps": 8, "shift": 3.0, "guidance": 1.0},
    "xl-sft": {"model": "acestep-v15-xl-sft", "steps": 50, "shift": 3.0, "guidance": 7.0},
}
LMS = {"none": "none", "1.7B": "acestep-5Hz-lm-1.7B", "4B": "acestep-5Hz-lm-4B"}


def take_name(track: str, model: str, task: str, seed: int, strength: float | None = None) -> str:
    tag = task if strength is None else f"{task}{int(round(strength * 100))}"
    return f"{track}-{model}-{tag}-s{seed}.wav"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--tracks", required=True)
    ap.add_argument("--seeds", required=True)
    ap.add_argument("--model", default="xl-turbo", choices=sorted(MODELS))
    ap.add_argument("--lm", default="none", choices=sorted(LMS))
    ap.add_argument("--cover", help="source take for the cover task; {track} is replaced by the track name "
                                    "(a per-track source, e.g. the title time-stretched to that track's tempo)")
    ap.add_argument("--strength", type=float, default=0.5)
    ap.add_argument("--noise", type=float, default=0.0,
                    help="cover_noise_strength: 0 = start from pure noise, 1 = start from the source latents")
    ap.add_argument("--prefix", default="", help="tag added to take names (e.g. which title take was covered)")
    ap.add_argument("--key", help="override every track's key (covers: the source's key)")
    ap.add_argument("--timeout", type=float, default=580)
    args = ap.parse_args()
    root = Path(os.environ.get("ACESTEP_ROOT", "")).expanduser()
    python = root / ".venv/bin/python"
    if not python.exists():
        raise SystemExit("set ACESTEP_ROOT to an ACE-Step 1.5 checkout with its .venv and checkpoints")
    work = Path(args.work).expanduser().resolve()
    work.mkdir(parents=True, exist_ok=True)
    conf = MODELS[args.model]
    task = "cover" if args.cover else "text2music"
    jobs = []
    for name in args.tracks.split(","):
        t = TRACKS[name]
        for seed in [int(s) for s in args.seeds.split(",")]:
            tag = args.model + ("" if args.lm == "none" else "-lm") + args.prefix
            job = {"out": str(work / take_name(name, tag + (f"n{int(args.noise * 100)}" if args.noise else ""), task, seed,
                                             args.strength if args.cover else None)),
                   "caption": t["caption"], "duration": t["duration"], "bpm": t["bpm"], "key": args.key or t["key"],
                   "meter": "4/4", "seed": seed, "form": t.get("form", FORM), "task": task}
            if args.cover:
                import soundfile as sf
                src = Path(args.cover.replace("{track}", name)).expanduser().resolve()
                info = sf.info(str(src))
                job.update(src=str(src), cover_strength=args.strength, cover_noise=args.noise,
                           duration=min(t["duration"], round(info.frames / info.samplerate, 2)))
            jobs.append(job)
    cmd = [str(python), str(HERE / "acestep_jobs.py"), "--root", str(root), "--model", conf["model"], "--lm",
           LMS[args.lm], "--steps", str(conf["steps"]), "--shift", str(conf["shift"]), "--guidance",
           str(conf["guidance"])]
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME", "VIRTUAL_ENV")}
    env.setdefault("ACESTEP_GENERATION_TIMEOUT", str(int(args.timeout)))
    with (work / "generate.log").open("a") as log:
        res = subprocess.run(cmd, input=json.dumps(jobs), text=True, stdout=subprocess.PIPE, stderr=log,
                             timeout=args.timeout, env=env)
    print(res.stdout, end="")
    if res.returncode:
        raise SystemExit(f"ACE-Step exited {res.returncode}; see {work / 'generate.log'}")


if __name__ == "__main__":
    main()
