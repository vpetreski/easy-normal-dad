// The five rooms, in order. Data only (map legend and LevelDef in src/contracts.ts).
import type { LevelDef } from '../contracts';
import { laundry } from './laundry';
import { hallway } from './hallway';
import { kids } from './kids';
import { office } from './office';
import { spin } from './spin';

export const LEVELS: LevelDef[] = [laundry, hallway, kids, office, spin];
