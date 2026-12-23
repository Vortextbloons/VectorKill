import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import {
  PRISM_BASE_MAG,
  PRISM_BASE_RELOAD,
  PRISM_OVERCLOCKED_SPOOL_AMMO_PER_EXTRA_STACK,
  PRISM_OVERCLOCKED_SPOOL_BASE_AMMO,
} from './config';

/** Owns Prism-Lock magazine size, reload timer, and reload-progress state. */
export class PrismMagazine {
  ammo = PRISM_BASE_MAG;
  maxAmmo = PRISM_BASE_MAG;
  reloading = false;
  reloadTimer = 0;
  reloadDuration = PRISM_BASE_RELOAD;

  reset(): void {
    this.maxAmmo = PRISM_BASE_MAG;
    this.ammo = PRISM_BASE_MAG;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = PRISM_BASE_RELOAD;
  }

  getReloadProgress(): number {
    if (!this.reloading) return 1;
    return Math.max(0, Math.min(1, 1 - this.reloadTimer / Math.max(0.05, this.reloadDuration)));
  }

  computeMaxAmmo(world: WeaponWorld): number {
    // Overclocked Spool: +20 base shards, +10 per extra stack (Single-Bore halves the total below)
    const spoolStacks = world.getMutationStacks('overclocked_spool');
    const spoolAmmo =
      spoolStacks > 0
        ? PRISM_OVERCLOCKED_SPOOL_BASE_AMMO + PRISM_OVERCLOCKED_SPOOL_AMMO_PER_EXTRA_STACK * (spoolStacks - 1)
        : 0;
    const base = PRISM_BASE_MAG + 5 * world.getSkillRank('ky_mag_1') + spoolAmmo;
    return world.getMutationStacks('single_bore_prism') > 0 ? Math.max(6, Math.ceil(base * 0.5)) : base;
  }

  computeReloadDuration(world: WeaponWorld, hasArmedMine: boolean): number {
    const mag1 = world.getSkillRank('ky_mag_1');
    const mag3 = world.getSkillRank('ky_mag_3');
    const key = world.getSkillRank('ky_mag_key');
    const mult = (1 - 0.1 * mag1) * (1 - 0.1 * mag3) * (key > 0 && hasArmedMine ? 0.75 : 1);
    return Math.max(0.45, PRISM_BASE_RELOAD * mult);
  }

  beginReload(world: WeaponWorld, hasArmedMine: boolean): boolean {
    if (this.reloading) return false;
    this.reloading = true;
    this.ammo = 0;
    this.reloadDuration = this.computeReloadDuration(world, hasArmedMine);
    this.reloadTimer = this.reloadDuration;
    return true;
  }

  completeReload(world: WeaponWorld): void {
    this.reloading = false;
    this.reloadTimer = 0;
    this.maxAmmo = this.computeMaxAmmo(world);
    this.ammo = this.maxAmmo;
  }

  /** Keeps the magazine cap in sync when Faceted Magazine / Spool / Single-Bore ranks change mid-run. */
  syncMaxAmmo(world: WeaponWorld): void {
    const targetMax = this.computeMaxAmmo(world);
    if (targetMax > this.maxAmmo) {
      const gained = targetMax - this.maxAmmo;
      this.maxAmmo = targetMax;
      if (!this.reloading) this.ammo += gained;
    } else if (targetMax < this.maxAmmo) {
      this.maxAmmo = targetMax;
      this.ammo = Math.min(this.ammo, this.maxAmmo);
    }
  }
}
