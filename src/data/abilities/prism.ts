import { isPrismWeapon } from '../weaponBehavior';
import type { AbilityBehavior } from './types';

export const prismShiftBehavior: AbilityBehavior = {
  id: 'prism_shift',
  canCast: (world) => isPrismWeapon(world.weaponBehavior),
  onCast({ world, aimAngle, fireProjectile, applyDamage, dealRadialBurst }) {
    if (!isPrismWeapon(world.weaponBehavior)) return;
    world.weaponBehavior.triggerPrismShift(
      world,
      {
        fireProjectile: (x, y, z, angle, swingIndex, isEcho = false, isAbility = false, override) =>
          fireProjectile(x, y, z, angle, swingIndex, isEcho, isAbility, override),
        spawnVolleyArrow: () => {},
        applyDamage: (req, _proj, out) => {
          const r = applyDamage(req);
          const result = out ?? {
            applied: true,
            finalDamage: r.finalDamage,
            isCrit: r.isCrit,
            critTier: r.critTier,
            killed: r.killed,
            knockbackXY: req.knockbackXY ?? 0,
            knockbackZ: req.knockbackZ ?? 0,
            procCoeff: req.procCoeff ?? 1,
          };
          result.applied = true;
          result.finalDamage = r.finalDamage;
          result.isCrit = r.isCrit;
          result.critTier = r.critTier;
          result.killed = r.killed;
          result.knockbackXY = req.knockbackXY ?? 0;
          result.knockbackZ = req.knockbackZ ?? 0;
          result.procCoeff = req.procCoeff ?? 1;
          return result;
        },
        dealRadialBurst: (x, y, radius, damage, color, excludeId = -1, kbXY, kbZ, skipRing) =>
          dealRadialBurst(x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing),
        clearSwing: () => {},
        commitAttack: () => 0,
      },
      aimAngle,
    );
  },
};

export const mirrorLensBehavior: AbilityBehavior = {
  id: 'mirror_lens',
  canCast: (world) => isPrismWeapon(world.weaponBehavior),
  onCast({ world, aimAngle }) {
    if (!isPrismWeapon(world.weaponBehavior)) return;
    world.weaponBehavior.plantMirrorLens(world, aimAngle);
  },
};
