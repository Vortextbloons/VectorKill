import type { Enemy, Projectile } from '../../types';

export const fire = 0xff791e;
export const gold = 0xffda72;
export const slagColor = 0xff5a1f;
export const steamColor = 0xe2eef5;
export const MELTDOWN_DISENGAGE_TIME = 2.6;

export type ForgeFieldKind =
  | 'blast'
  | 'flame'
  | 'slag'
  | 'slipstream'
  | 'slag_orb'
  | 'shrapnel'
  | 'ember'
  | 'anvil_wave'
  | 'siphon'
  | 'well'
  | 'scrap'
  | 'charge'
  | 'monolith'
  | 'thrown_maul'
  | 'harpoon'
  | 'conveyor';

/** Shared field-spawn surface for the split Thruster Maul modules. */
export interface ForgePlacer {
  place(
    kind: ForgeFieldKind,
    x: number,
    y: number,
    life: number,
    radius: number,
    damage: number,
    angle?: number,
    target?: Enemy | null,
    aux?: number,
  ): void;
}

/** Shared direct-hit surface for the split Thruster Maul modules. */
export interface ForgeHitter {
  hit(
    e: Enemy,
    amount: number,
    dx: number,
    dy: number,
    push: number,
    lift: number,
    q?: Projectile | null,
    guaranteedCrit?: boolean,
  ): boolean;
}

export interface ForgeField {
  kind: ForgeFieldKind;
  x: number;
  y: number;
  life: number;
  duration: number;
  radius: number;
  damage: number;
  angle: number;
  tick: number;
  aux: number;
  target: Enemy | null;
  id: number;
}

export function createField(): ForgeField {
  return {
    kind: 'blast',
    x: 0,
    y: 0,
    life: 0,
    duration: 0,
    radius: 0,
    damage: 0,
    angle: 0,
    tick: 0,
    aux: 0,
    target: null,
    id: -1,
  };
}

export function createFieldPool(size: number): ForgeField[] {
  return Array.from({ length: size }, createField);
}
