/**
 * The art module: everything drawn, as procedural Canvas 2D vector art (no image files).
 * Static layers (floors, furniture bodies) are rasterised once into cached sprites; per-frame work stays small.
 * Import-safe in Node: nothing touches `document` until a draw call runs.
 */
import type { ArtApi } from '../contracts';
import { drawClapperboard, drawFilmLook } from './film';
import { drawFloor } from './floor';
import { drawFurniture } from './furniture';
import { drawLighting } from './lighting';
import { drawMachine } from './machine';
import { createParticles } from './particles';
import { drawPickup } from './pickups';
import { drawSock } from './sock';

export const art: ArtApi = {
  drawFloor,
  drawFurniture,
  drawSock,
  drawMachine,
  drawPickup,
  drawLighting,
  drawFilmLook,
  drawClapperboard,
  createParticles,
};

// Extras for the UI and the finale (not part of ArtApi).
export { drawSockIcon } from './sock';
export { drawMachineIcon, type MachineIconMood } from './machine';
export { drawNose } from './icons';
export { drawHands, drawPizzaSlice } from './pickups';
export { drawRadiator, drawDoor, FURNITURE_KINDS } from './furniture';
export { drawPuddle } from './floor';
export { PARTICLE_CAP, PARTICLE_KINDS, ParticlePool } from './particles';
