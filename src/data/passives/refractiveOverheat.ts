import type { PassiveBehavior } from './types';

export const refractiveOverheatPassive: PassiveBehavior = {
  id: 'refractive_overheat',
  onUpdate({ player }, _moveMag, dt) {
    if ((player.thermalBandLockTimer ?? 0) > 0) {
      player.thermalBandLockTimer = Math.max(0, (player.thermalBandLockTimer ?? 0) - dt);
    }
    if ((player.thermalSuperchargeTimer ?? 0) > 0) {
      player.thermalSuperchargeTimer = Math.max(0, (player.thermalSuperchargeTimer ?? 0) - dt);
    }
    const heat = player.thermalHeat ?? 0;
    player.momentum = Math.max(0, Math.min(1, heat / 100));
    player.passiveOverdriveTimer = player.thermalOverheated ? 0 : (heat >= 75 ? 0.1 : 0);
  },
  getAbilityCooldownRate() {
    return 1;
  },
  getStatBonuses({ player }, out) {
    const isSuper = (player.thermalSuperchargeTimer ?? 0) > 0;
    const isHigh = (player.thermalHeat ?? 0) >= 90 && (player.skillRanks.ro_pas_key ?? 0) > 0;
    const isDoppler = (player.thermalDopplerTimer ?? 0) > 0;
    out.attackRateBonus = (isSuper ? 0.45 : isHigh ? 0.35 : 0) + (isDoppler ? 0.35 : 0);
    out.moveSpeedBonus = isSuper ? 0.12 : isDoppler ? 0.08 : 0;
    out.critBonus = (player.thermalBand ?? 0) === 1 ? 0.15 * (player.skillRanks.ro_pas_2a ?? 0) : 0;
  },
};
