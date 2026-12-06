// STUB — the art module (G2) turns this into a gallery of every drawable for visual review.
import { art } from './index';
const c = document.createElement('canvas');
c.width = 1280; c.height = 720; document.body.appendChild(c);
const ctx = c.getContext('2d')!;
art.drawSock(ctx, { x: 100, y: 100, angle: 0, vx: 0, vy: 0, t: 0, dashing: false, hidden: false, scared: 0, caught: false, variant: 'hero' });
