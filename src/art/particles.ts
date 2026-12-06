import type { ParticleKind, Particles } from '../contracts';
import { type Ctx, TAU, glowSprite, heartPath, sparklePath } from './util';

export const PARTICLE_CAP = 600;

export const PARTICLE_KINDS: readonly ParticleKind[] = ['dust', 'suds', 'sparkle', 'lint', 'zzz', 'heart', 'water', 'steam', 'confetti', 'pepperoni'];

interface KindSpec {
  life: [number, number];
  speed: number;
  size: [number, number];
  gravity: number; // px/s², positive = down the screen
  drag: number; // 1/s
  spin: number; // rad/s max
  colors: string[];
}

const SPECS: Record<ParticleKind, KindSpec> = {
  dust: { life: [0.45, 0.9], speed: 50, size: [1.6, 3.6], gravity: -12, drag: 4, spin: 0, colors: ['#e8dcc6', '#d6c7ab', '#f4ede0'] },
  suds: { life: [0.8, 1.6], speed: 45, size: [2.5, 6.5], gravity: -18, drag: 2.2, spin: 0, colors: ['#ffffff', '#e6f6ff'] },
  sparkle: { life: [0.35, 0.8], speed: 90, size: [3, 6.5], gravity: 0, drag: 4, spin: 6, colors: ['#fff6b0', '#ffffff', '#ffd1e6'] },
  lint: { life: [1.2, 2.2], speed: 40, size: [2.5, 4.5], gravity: -10, drag: 1.4, spin: 1, colors: ['#e9e4dd', '#d8d1c8', '#f2efe9'] },
  zzz: { life: [1.4, 2], speed: 26, size: [5, 8], gravity: -24, drag: 0.6, spin: 0.6, colors: ['#2f4a6a'] },
  heart: { life: [0.9, 1.5], speed: 70, size: [6, 11], gravity: -45, drag: 1.6, spin: 1.2, colors: ['#ff5fa2', '#ff86b9', '#ff3d7f'] },
  water: { life: [0.4, 0.75], speed: 150, size: [1.8, 3.2], gravity: 420, drag: 0.8, spin: 0, colors: ['#7fd0ff', '#b8e6ff', '#4aa8f0'] },
  steam: { life: [0.9, 1.6], speed: 30, size: [6, 11], gravity: -38, drag: 1.2, spin: 0, colors: ['#ffffff'] },
  confetti: { life: [1.5, 2.4], speed: 260, size: [3, 5.5], gravity: 240, drag: 1.8, spin: 12, colors: ['#ff5fa2', '#ffd166', '#6ec6ff', '#7bd88f', '#b39cf0', '#ff8a5b'] },
  pepperoni: { life: [1.1, 1.8], speed: 180, size: [3.5, 5.5], gravity: 300, drag: 1, spin: 8, colors: ['#d6392f', '#c22f26'] },
};

const KIND_INDEX: Record<ParticleKind, number> = Object.fromEntries(PARTICLE_KINDS.map((k, i) => [k, i])) as Record<ParticleKind, number>;

/**
 * A pooled particle system: structure-of-arrays storage, no allocation per frame or per emit.
 * When the pool is full, new particles recycle existing slots round-robin.
 */
export class ParticlePool implements Particles {
  readonly cap: number;
  private x: Float32Array;
  private y: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private age: Float32Array;
  private life: Float32Array;
  private size: Float32Array;
  private rot: Float32Array;
  private vr: Float32Array;
  private kind: Uint8Array;
  private col: Uint8Array;
  private n = 0;
  private cursor = 0;
  private seed: number;

  constructor(cap = PARTICLE_CAP, seed = 0x1234567) {
    this.cap = cap;
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.rot = new Float32Array(cap);
    this.vr = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.col = new Uint8Array(cap);
    this.seed = seed >>> 0 || 1;
  }

  get count(): number {
    return this.n;
  }

  private rand(): number {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0;
    return this.seed / 4294967296;
  }

  emit(kind: ParticleKind, x: number, y: number, count: number, opts?: { speed?: number; spread?: number; angle?: number }): void {
    const spec = SPECS[kind];
    if (!spec) return;
    const ki = KIND_INDEX[kind];
    const speed = opts?.speed ?? spec.speed;
    const spread = opts?.spread ?? TAU;
    const base = opts?.angle ?? -Math.PI / 2;
    const n = Math.max(0, Math.min(Math.floor(count), this.cap));
    for (let k = 0; k < n; k++) {
      let i: number;
      if (this.n < this.cap) i = this.n++;
      else {
        i = this.cursor;
        this.cursor = (this.cursor + 1) % this.cap;
      }
      const a = base + (this.rand() - 0.5) * spread;
      const v = speed * (0.45 + this.rand() * 0.75);
      this.x[i] = x + (this.rand() - 0.5) * 6;
      this.y[i] = y + (this.rand() - 0.5) * 6;
      this.vx[i] = Math.cos(a) * v;
      this.vy[i] = Math.sin(a) * v;
      this.age[i] = 0;
      this.life[i] = spec.life[0] + this.rand() * (spec.life[1] - spec.life[0]);
      this.size[i] = spec.size[0] + this.rand() * (spec.size[1] - spec.size[0]);
      this.rot[i] = this.rand() * TAU;
      this.vr[i] = (this.rand() - 0.5) * 2 * spec.spin;
      this.kind[i] = ki;
      this.col[i] = Math.floor(this.rand() * spec.colors.length);
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    let i = 0;
    while (i < this.n) {
      const age = (this.age[i] ?? 0) + dt;
      if (age >= (this.life[i] ?? 0)) {
        this.kill(i);
        continue;
      }
      this.age[i] = age;
      const spec = SPECS[PARTICLE_KINDS[this.kind[i] ?? 0] ?? 'dust'];
      const damp = Math.max(0, 1 - spec.drag * dt);
      let vx = (this.vx[i] ?? 0) * damp;
      const vy = ((this.vy[i] ?? 0) + spec.gravity * dt) * damp;
      const ki = this.kind[i];
      if (ki === KIND_INDEX.lint || ki === KIND_INDEX.suds || ki === KIND_INDEX.zzz) vx += Math.sin(age * 5 + i) * 20 * dt;
      if (ki === KIND_INDEX.confetti) vx += Math.sin(age * 7 + i) * 60 * dt;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.x[i] = (this.x[i] ?? 0) + vx * dt;
      this.y[i] = (this.y[i] ?? 0) + vy * dt;
      this.rot[i] = (this.rot[i] ?? 0) + (this.vr[i] ?? 0) * dt;
      i++;
    }
  }

  /** Swap-remove slot i with the last live particle. */
  private kill(i: number): void {
    const j = --this.n;
    if (this.cursor > this.n) this.cursor = 0;
    if (i === j) return;
    this.x[i] = this.x[j] ?? 0;
    this.y[i] = this.y[j] ?? 0;
    this.vx[i] = this.vx[j] ?? 0;
    this.vy[i] = this.vy[j] ?? 0;
    this.age[i] = this.age[j] ?? 0;
    this.life[i] = this.life[j] ?? 0;
    this.size[i] = this.size[j] ?? 0;
    this.rot[i] = this.rot[j] ?? 0;
    this.vr[i] = this.vr[j] ?? 0;
    this.kind[i] = this.kind[j] ?? 0;
    this.col[i] = this.col[j] ?? 0;
  }

  clear(): void {
    this.n = 0;
    this.cursor = 0;
  }

  /** Read-only view of one live particle (tests and debugging). */
  peek(i: number): { kind: ParticleKind; x: number; y: number; age: number; life: number } | null {
    if (i < 0 || i >= this.n) return null;
    return { kind: PARTICLE_KINDS[this.kind[i] ?? 0] ?? 'dust', x: this.x[i] ?? 0, y: this.y[i] ?? 0, age: this.age[i] ?? 0, life: this.life[i] ?? 0 };
  }

  draw(c: Ctx): void {
    if (this.n === 0) return;
    const prevAlpha = c.globalAlpha;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const glow = glowSprite();
    for (let i = 0; i < this.n; i++) {
      const kind = PARTICLE_KINDS[this.kind[i] ?? 0] ?? 'dust';
      const spec = SPECS[kind];
      const l = (this.age[i] ?? 0) / (this.life[i] ?? 1);
      const x = this.x[i] ?? 0, y = this.y[i] ?? 0, s = this.size[i] ?? 2, r = this.rot[i] ?? 0;
      const col = spec.colors[this.col[i] ?? 0] ?? '#fff';
      const fade = 1 - l;
      switch (kind) {
        case 'dust':
          c.globalAlpha = prevAlpha * fade * 0.7;
          c.fillStyle = col;
          c.beginPath();
          c.arc(x, y, s * (0.6 + l * 0.8), 0, TAU);
          c.fill();
          break;
        case 'suds': {
          if (l > 0.85) {
            const k = (l - 0.85) / 0.15;
            c.globalAlpha = prevAlpha * (1 - k);
            c.strokeStyle = '#ffffff';
            c.lineWidth = 1.2;
            c.beginPath();
            c.arc(x, y, s * (1 + k * 0.9), 0, TAU);
            c.stroke();
            break;
          }
          c.globalAlpha = prevAlpha * 0.95;
          c.fillStyle = 'rgba(255,255,255,0.45)';
          c.strokeStyle = 'rgba(110,180,225,0.95)';
          c.lineWidth = 1.1;
          c.beginPath();
          c.arc(x, y, s, 0, TAU);
          c.fill();
          c.stroke();
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(x - s * 0.35, y - s * 0.35, s * 0.28, 0, TAU);
          c.fill();
          break;
        }
        case 'sparkle': {
          c.globalAlpha = prevAlpha * Math.sin(Math.min(1, l * 1.2) * Math.PI);
          c.save();
          c.translate(x, y);
          c.rotate(r);
          c.fillStyle = col;
          c.beginPath();
          sparklePath(c, 0, 0, s * (0.5 + Math.sin(l * Math.PI) * 0.6));
          c.fill();
          c.restore();
          break;
        }
        case 'lint':
          c.globalAlpha = prevAlpha * fade * 0.85;
          c.fillStyle = col;
          c.beginPath();
          c.arc(x, y, s, 0, TAU);
          c.arc(x + s * 0.8, y + s * 0.3, s * 0.75, 0, TAU);
          c.arc(x - s * 0.7, y + s * 0.4, s * 0.65, 0, TAU);
          c.fill();
          break;
        case 'zzz': {
          const zs = s * (0.7 + l * 0.7);
          c.globalAlpha = prevAlpha * Math.sin(l * Math.PI);
          c.strokeStyle = col;
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(x - zs / 2, y - zs / 2);
          c.lineTo(x + zs / 2, y - zs / 2);
          c.lineTo(x - zs / 2, y + zs / 2);
          c.lineTo(x + zs / 2, y + zs / 2);
          c.stroke();
          break;
        }
        case 'heart': {
          const pop = l < 0.15 ? l / 0.15 : 1;
          c.globalAlpha = prevAlpha * Math.min(1, fade * 1.6);
          c.save();
          c.translate(x, y);
          c.rotate(Math.sin(r) * 0.3);
          c.fillStyle = col;
          c.strokeStyle = '#a3164f';
          c.lineWidth = 1.3;
          c.beginPath();
          heartPath(c, 0, 0, s * pop);
          c.fill();
          c.stroke();
          c.restore();
          break;
        }
        case 'water': {
          const vx = this.vx[i] ?? 0, vy = this.vy[i] ?? 0;
          const a = Math.atan2(vy, vx);
          c.globalAlpha = prevAlpha * Math.min(1, fade * 1.5);
          c.fillStyle = col;
          c.beginPath();
          c.ellipse(x, y, s * 1.7, s * 0.85, a, 0, TAU);
          c.fill();
          break;
        }
        case 'steam': {
          const rad = s * (1 + l * 1.8);
          c.globalAlpha = prevAlpha * fade * 0.5;
          c.drawImage(glow, x - rad, y - rad, rad * 2, rad * 2);
          break;
        }
        case 'confetti': {
          c.globalAlpha = prevAlpha * Math.min(1, fade * 2);
          c.save();
          c.translate(x, y);
          c.rotate(r);
          c.scale(1, Math.cos(r * 1.7));
          c.fillStyle = col;
          c.fillRect(-s / 2, -s * 0.3, s, s * 0.6);
          c.restore();
          break;
        }
        case 'pepperoni': {
          c.globalAlpha = prevAlpha * Math.min(1, fade * 2);
          c.save();
          c.translate(x, y);
          c.rotate(r);
          c.scale(1, 0.55 + Math.abs(Math.cos(r)) * 0.45);
          c.fillStyle = col;
          c.strokeStyle = '#7a1610';
          c.lineWidth = 1;
          c.beginPath();
          c.arc(0, 0, s, 0, TAU);
          c.fill();
          c.stroke();
          c.fillStyle = 'rgba(120,20,15,0.6)';
          c.beginPath();
          c.arc(-s * 0.35, -s * 0.2, s * 0.22, 0, TAU);
          c.arc(s * 0.3, s * 0.3, s * 0.18, 0, TAU);
          c.fill();
          c.restore();
          break;
        }
      }
    }
    c.globalAlpha = prevAlpha;
  }
}

export function createParticles(): Particles {
  return new ParticlePool();
}
