import { STEP } from '../contracts';

/**
 * Fixed-timestep loop: update() runs at exactly 60 Hz of simulated time regardless of display rate;
 * render() runs once per animation frame with the interpolation factor. Long stalls (tab switch) are
 * clamped so the simulation never spirals.
 */
export class Loop {
  private acc = 0;
  private last = 0;
  private raf = 0;
  private running = false;
  /** When true the loop does not advance on its own (film mode drives step()). */
  manual = false;
  private frames = 0;
  private fpsT = 0;
  fps = 60;

  constructor(
    private readonly update: (dt: number) => void,
    private readonly render: (alpha: number) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(tick);
      const elapsed = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      this.frames++;
      this.fpsT += elapsed;
      if (this.fpsT >= 0.5) {
        this.fps = this.frames / this.fpsT;
        this.frames = 0;
        this.fpsT = 0;
      }
      if (!this.manual) {
        this.acc += elapsed;
        let steps = 0;
        while (this.acc >= STEP && steps < 8) {
          this.update(STEP);
          this.acc -= STEP;
          steps++;
        }
        if (steps === 8) this.acc = 0;
      }
      this.render(this.manual ? 1 : this.acc / STEP);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Advance n fixed steps synchronously and render once (film and test automation). */
  step(n: number): void {
    for (let i = 0; i < n; i++) this.update(STEP);
    this.render(1);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
