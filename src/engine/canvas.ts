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
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    window.visualViewport?.addEventListener('resize', () => this.resize());
    matchMedia?.(`(resolution: ${devicePixelRatio}dppx)`).addEventListener?.('change', () => this.resize());
  }

  /** Safe-area insets (iPhone notch / Dynamic Island / home indicator), read from CSS env() via a probe. */
  private insets(): { t: number; r: number; b: number; l: number } {
    let probe = document.getElementById('safe-probe');
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'safe-probe';
      probe.style.cssText =
        'position:fixed;inset:0;pointer-events:none;visibility:hidden;' +
        'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(probe);
    }
    const cs = getComputedStyle(probe);
    const px = (v: string) => parseFloat(v) || 0;
    return { t: px(cs.paddingTop), r: px(cs.paddingRight), b: px(cs.paddingBottom), l: px(cs.paddingLeft) };
  }

  resize(): void {
    const vv = window.visualViewport;
    const vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
    const ins = this.insets();
    // Landscape phones: keep the picture clear of the Dynamic Island and the home indicator.
    const w = Math.max(1, vw - ins.l - ins.r), h = Math.max(1, vh - ins.t - ins.b);
    this.dpr = Math.min(3, devicePixelRatio || 1);
    this.scale = Math.min(w / VIEW_W, h / VIEW_H);
    const cssW = Math.floor(VIEW_W * this.scale), cssH = Math.floor(VIEW_H * this.scale);
    this.offX = Math.floor(ins.l + (w - cssW) / 2);
    this.offY = Math.floor(ins.t + (h - cssH) / 2);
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
