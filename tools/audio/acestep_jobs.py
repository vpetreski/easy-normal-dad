"""ACE-Step 1.5 job runner for the game's music (text2music and cover). Runs inside the ACE-Step checkout's own
virtualenv, never the system Python:

  $ACESTEP_ROOT/.venv/bin/python tools/audio/acestep_jobs.py --root "$ACESTEP_ROOT" --model acestep-v15-xl-turbo < jobs.json

stdin: a JSON list of jobs:
  {"out": "/abs/take.wav", "caption": "...", "duration": 90, "bpm": 116, "key": "F major", "meter": "4/4",
   "seed": 7, "form": "[Intro]\n[Main theme]...",            # structure tags only: every job is instrumental
   "task": "text2music" | "cover", "src": "/abs/source.wav", "cover_strength": 0.5,
   "cover_noise": 0.0}                                       # cover: 0 = start from noise, 1 = from the source
stdout: one JSON line with the load times, then one JSON line per finished job.

Adapted from the AI studio's local ACE-Step runner (same API calls); this copy adds the `cover` task, which keeps a
source take's melody and structure while the caption changes the style: that is how every track carries the theme.
Licence of ACE-Step 1.5: MIT (code and weights), https://github.com/ace-step/ACE-Step-1.5.
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path

METERS = {"2/4": "2", "3/4": "3", "4/4": "4", "6/8": "6"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True, help="the ACE-Step checkout (holds checkpoints/)")
    ap.add_argument("--model", required=True)
    ap.add_argument("--lm", default="none")
    ap.add_argument("--steps", type=int, default=8)
    ap.add_argument("--shift", type=float, default=3.0)
    ap.add_argument("--guidance", type=float, default=1.0)
    args = ap.parse_args()
    jobs = json.loads(sys.stdin.read())
    root = Path(args.root).expanduser().resolve()
    os.chdir(root)
    sys.path.insert(0, str(root))
    real_stdout = sys.stdout
    sys.stdout = sys.stderr

    from acestep.handler import AceStepHandler
    from acestep.inference import GenerationConfig, GenerationParams, generate_music
    from acestep.llm_inference import LLMHandler
    import soundfile as sf

    t0 = time.time()
    dit = AceStepHandler()
    status, ok = dit.initialize_service(project_root=str(root), config_path=args.model, device="auto")
    if not ok:
        raise SystemExit(f"ACE-Step DiT {args.model} did not load: {status}")
    t1 = time.time()
    llm = LLMHandler()
    if args.lm != "none":
        status, ok = llm.initialize(checkpoint_dir=str(root / "checkpoints"), lm_model_path=args.lm, backend="mlx",
                                    device="auto")
        if not ok:
            raise SystemExit(f"ACE-Step LM {args.lm} did not load: {status}")
    print(json.dumps({"load": {"dit_s": round(t1 - t0, 2), "lm_s": round(time.time() - t1, 2)}, "model": args.model,
                      "lm": args.lm}), file=real_stdout, flush=True)

    for job in jobs:
        out = Path(job["out"])
        if out.exists():
            print(json.dumps({"out": str(out), "cached": True}), file=real_stdout, flush=True)
            continue
        work = out.parent / (out.stem + ".acestep")
        work.mkdir(parents=True, exist_ok=True)
        task = job.get("task", "text2music")
        extra = {}
        if task == "cover":
            extra = {"src_audio": job["src"], "audio_cover_strength": float(job.get("cover_strength", 0.5)),
                     "cover_noise_strength": float(job.get("cover_noise", 0.0))}
        params = GenerationParams(
            task_type=task, caption=job["caption"], lyrics=job.get("form") or "[Instrumental]", instrumental=True,
            duration=float(job["duration"]), bpm=int(round(job["bpm"])) if job.get("bpm") else None,
            keyscale=job.get("key") or "", timesignature=METERS.get(job.get("meter") or "", ""),
            inference_steps=args.steps, shift=args.shift, guidance_scale=args.guidance, seed=int(job["seed"]),
            thinking=args.lm != "none" and task == "text2music",
            use_cot_caption=False, use_cot_language=False, use_cot_metas=False, **extra)
        config = GenerationConfig(batch_size=1, use_random_seed=False, seeds=[int(job["seed"])], audio_format="wav")
        t = time.time()
        res = generate_music(dit, llm, params, config, save_dir=str(work))
        took = time.time() - t
        if not res.success or not res.audios:
            print(json.dumps({"out": str(out), "error": str(res.error or res.status_message)}), file=real_stdout,
                  flush=True)
            continue
        audio, sr = sf.read(res.audios[0]["path"], dtype="float32", always_2d=True)
        sf.write(str(out), audio, sr, subtype="FLOAT")
        for leftover in work.iterdir():
            leftover.unlink()
        work.rmdir()
        print(json.dumps({"out": str(out), "seconds": round(len(audio) / sr, 3), "sr": sr,
                          "generate_s": round(took, 2)}), file=real_stdout, flush=True)


if __name__ == "__main__":
    main()
