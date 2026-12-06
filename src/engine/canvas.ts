import { VIEW_H, VIEW_W } from '../contracts';

/**
 * One canvas, letterboxed to the window, backing store at devicePixelRatio so vector art stays crisp.
 * All drawing happens in design pixels (VIEW_W x VIEW_H); `toDesign` maps pointer events back.
 */
export class Screen {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  scale = 1;
  offX = 0;
  offY = 0;
  private dpr = 1;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'game';
    this.canvas.setAttribute('aria-label', 'Easy, Normal, Dad — game');
    this.canvas.tabIndex = 0;
    parent.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.resize();
    addEventListener('resize', () => this.resize());
    matchMedia?.(`(resolution: ${devicePixelRatio}dppx)`).addEventListener?.('change', () => this.resize());
  }

  resize(): void {
    const w = innerWidth, h = innerHeight;
    this.dpr = Math.min(3, devicePixelRatio || 1);
    this.scale = Math.min(w / VIEW_W, h / VIEW_H);
    const cssW = Math.floor(VIEW_W * this.scale), cssH = Math.floor(VIEW_H * this.scale);
    this.offX = Math.floor((w - cssW) / 2);
    this.offY = Math.floor((h - cssH) / 2);
    Object.assign(this.canvas.style, {
      width: `${cssW}px`, height: `${cssH}px`, left: `${this.offX}px`, top: `${this.offY}px`,
    });
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
  }

  /** Reset the transform so that 1 unit = 1 design pixel. */
  begin(): CanvasRenderingContext2D {
    const k = this.scale * this.dpr;
    this.ctx.setTransform(k, 0, 0, k, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    return this.ctx;
  }

  toDesign(clientX: number, clientY: number): { x: number; y: number } {
    return { x: (clientX - this.offX) / this.scale, y: (clientY - this.offY) / this.scale };
  }
}
