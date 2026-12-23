import type { EnemyArchetype } from '../data/types';

export const ATLAS_FRAMES = 12;
export const ATLAS_VARIANTS = 5;
export const LAUNCH_VARIANT = 4;
export const POSES_PER_ARCHETYPE = ATLAS_FRAMES * ATLAS_VARIANTS;

/**
 * One unique tile drawn into an archetype sheet. Duplicate stride frames
 * share it via `destPoseIndices` (indices into the 60-pose array the
 * renderer addresses as variant * 12 + frame).
 */
export interface AtlasTile {
  readonly variant: number;
  readonly sourceFrame: number;
  readonly destPoseIndices: number[];
}

/**
 * Whether every stride frame of a walk variant is a function of
 * sin(stridePhase) alone, so frames with equal sine draw identical pixels.
 * A variant is static only when nothing in the rig reads the time argument:
 * time-driven head accessories (halo / hood orb / crown / null ring) orbit
 * or bob with it, but flash variants suppress the whole accessory block;
 * summoner grimoires bob and null-field spokes rotate with time regardless
 * of flash, so those attacks stay dynamic. Launch frames encode death
 * progress (flail, spin easing), never static.
 */
export function isStaticWalkVariant(archetype: EnemyArchetype, variant: number): boolean {
  if (variant === LAUNCH_VARIANT) return false;
  const attackKind = archetype.attack.kind;
  if (attackKind === 'summon' || attackKind === 'null_field') return false;
  if (variant >= 2) return true; // flash variants draw no head accessory
  const accessory = archetype.appearance.headAccessory;
  return accessory !== 'halo' && accessory !== 'hood_orb' && accessory !== 'crown' && accessory !== 'null_ring';
}

/** Earliest frame whose sine matches `frame` (stride geometry depends on sine only). */
export function strideFrameRepresentative(frame: number): number {
  const step = (Math.PI * 2) / ATLAS_FRAMES;
  const sine = Math.sin(frame * step);
  for (let earlier = 0; earlier < frame; earlier++) {
    if (Math.abs(Math.sin(earlier * step) - sine) < 1e-9) return earlier;
  }
  return frame;
}

/** Unique tiles for one archetype, in draw order (variant-major, as before). */
export function buildArchetypeTilePlan(archetype: EnemyArchetype): AtlasTile[] {
  const tiles: AtlasTile[] = [];
  for (let variant = 0; variant < ATLAS_VARIANTS; variant++) {
    if (!isStaticWalkVariant(archetype, variant)) {
      for (let frame = 0; frame < ATLAS_FRAMES; frame++) {
        tiles.push({ variant, sourceFrame: frame, destPoseIndices: [variant * ATLAS_FRAMES + frame] });
      }
      continue;
    }
    const byRepresentative = new Map<number, AtlasTile>();
    for (let frame = 0; frame < ATLAS_FRAMES; frame++) {
      const representative = strideFrameRepresentative(frame);
      let tile = byRepresentative.get(representative);
      if (!tile) {
        tile = { variant, sourceFrame: representative, destPoseIndices: [] };
        byRepresentative.set(representative, tile);
        tiles.push(tile);
      }
      tile.destPoseIndices.push(variant * ATLAS_FRAMES + frame);
    }
  }
  return tiles;
}
