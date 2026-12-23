import type { MirrorLensState } from '../../weaponBehavior';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import type { PrismLockRifle } from './PrismLockRifle';
import {
  MAX_MIRROR_LENSES,
  PRISM_LENS_BASE_DURATION,
  PRISM_LENS_BASE_HALF_WIDTH,
  PRISM_LENS_BASE_MAX,
  PRISM_LENS_PLACE_DIST,
  distToSegmentSq,
} from './config';

export function createLensSlot(index: number): MirrorLensState {
  return {
    active: false,
    id: index,
    x: 0,
    y: 0,
    nx: 1,
    ny: 0,
    tx: 0,
    ty: 1,
    halfWidth: PRISM_LENS_BASE_HALF_WIDTH,
    life: 0,
    maxLife: PRISM_LENS_BASE_DURATION,
    flashTimer: 0,
    playerCooldown: 0,
    speedBoost: 0.35,
    isDome: false,
    isOrbit: false,
    orbitAngle: 0,
    orbitRadius: 74,
  };
}

export function lensCrossed(
  lens: MirrorLensState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pad = 0,
  _thick = 0,
): boolean {
  const r = lens.halfWidth + pad;
  return distToSegmentSq(lens.x, lens.y, x0, y0, x1, y1) <= r * r;
}

export function findWarpPartner(host: PrismLockRifle, excludeIdx: number): MirrorLensState | null {
  let pick: MirrorLensState | null = null;
  let oldest = Number.POSITIVE_INFINITY;
  for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
    if (i === excludeIdx) continue;
    const l = host.lenses[i]!;
    if (!l.active || l.isOrbit) continue;
    if (host.lensOrder[i]! < oldest) {
      oldest = host.lensOrder[i]!;
      pick = l;
    }
  }
  return pick;
}
export function plantMirrorLens(host: PrismLockRifle, world: WeaponWorld, angle: number): void {
  const p = world.player;
  const ab1Params = p.abilities[1].params;
  const domeStacks = world.getMutationStacks('prism_dome');
  const orbitStacks = world.getMutationStacks('mirror_orbit');

  // Mirror Orbit: spawn 2..4 compact floating gems orbiting Kyoka!
  if (orbitStacks > 0) {
    const dur = 7.0 + (orbitStacks - 1) * 1.2;
    const gemCount = Math.min(4, 2 + (orbitStacks - 1));
    const orbitR = 82 + Math.min(24, (orbitStacks - 1) * 6);
    const fieldR = 74 + (orbitStacks - 1) * 8;
    for (let k = 0; k < gemCount; k++) {
      const lens = host.lenses[k]!;
      lens.active = true;
      lens.isOrbit = true;
      lens.isDome = false;
      lens.orbitAngle = angle + (k / gemCount) * Math.PI * 2;
      lens.orbitRadius = orbitR;
      lens.x = p.x + Math.cos(lens.orbitAngle) * orbitR;
      lens.y = p.y + Math.sin(lens.orbitAngle) * orbitR;
      lens.nx = Math.cos(lens.orbitAngle);
      lens.ny = Math.sin(lens.orbitAngle);
      lens.tx = -lens.ny;
      lens.ty = lens.nx;
      lens.halfWidth = fieldR;
      lens.life = dur;
      lens.maxLife = dur;
      lens.flashTimer = 0.3;
      lens.playerCooldown = 999;
      lens.speedBoost = ab1Params.lensSpeedBoost ?? 0.35;
      host.lensOrder[k] = host.nextLensOrder++;
    }
    world.events.push('mirror_lens_plant', p.x, p.y, 26, Math.cos(angle), Math.sin(angle), orbitR, 0x67e8f9);
    host.syncPlayerFields(world);
    return;
  }

  const maxLenses = Math.min(MAX_MIRROR_LENSES, ab1Params.lensMaxCount ?? PRISM_LENS_BASE_MAX);
  const halfWidth = domeStacks > 0 ? 200 + 20 * (domeStacks - 1) : (ab1Params.lensWidth ?? PRISM_LENS_BASE_HALF_WIDTH);
  const duration = domeStacks > 0 ? 5.0 + (domeStacks - 1) * 0.7 : (ab1Params.lensDuration ?? PRISM_LENS_BASE_DURATION);
  const speedBoost = ab1Params.lensSpeedBoost ?? 0.35;

  // Pick free slot or evict oldest lens if at capacity
  let activeCount = 0;
  let pickIdx = -1;
  let oldestIdx = 0;
  let oldestOrder = Number.POSITIVE_INFINITY;
  for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
    if (host.lenses[i]!.active) {
      activeCount++;
      if (host.lensOrder[i]! < oldestOrder) {
        oldestOrder = host.lensOrder[i]!;
        oldestIdx = i;
      }
    } else if (pickIdx < 0) {
      pickIdx = i;
    }
  }
  if (pickIdx < 0 || activeCount >= maxLenses) {
    pickIdx = oldestIdx;
  }

  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  const hx = world.map.halfWidth - 60;
  const hy = world.map.halfHeight - 60;
  const lx = Math.max(-hx, Math.min(hx, p.x + nx * PRISM_LENS_PLACE_DIST));
  const ly = Math.max(-hy, Math.min(hy, p.y + ny * PRISM_LENS_PLACE_DIST));

  const lens = host.lenses[pickIdx]!;
  lens.active = true;
  lens.isDome = domeStacks > 0;
  lens.isOrbit = false;
  lens.x = lx;
  lens.y = ly;
  lens.nx = nx;
  lens.ny = ny;
  lens.tx = -ny;
  lens.ty = nx;
  lens.halfWidth = halfWidth;
  lens.life = duration;
  lens.maxLife = duration;
  lens.flashTimer = 0.35;
  lens.playerCooldown = 0.2;
  lens.speedBoost = speedBoost;
  host.lensOrder[pickIdx] = host.nextLensOrder++;

  world.events.push('mirror_lens_plant', lx, ly, 26, nx, ny, halfWidth, 0x38bdf8);
  world.spawnRingParticle(lx, ly, 16, 10, halfWidth * 1.15, 0x38bdf8, 0.32, true);
  world.spawnRingParticle(lx, ly, 20, 6, halfWidth * 0.68, 0xf472b6, 0.24, true);
  world.spawnParticleBurst(lx, ly, 28, 12, 0xc084fc, 50, 180, 1.8, 4.0, 0.14, 0.34, 40, 'shard', true);
  host.syncPlayerFields(world);
}
