import type { Graphics } from 'pixi.js';
import type { EliteModifierId, Enemy } from '../data/types';
import {
  ELITE_MODIFIERS,
  SUMMON_SPAWN_PAD,
  getEnemyArchetype,
  getEnemyAttack,
  orbitAngle,
  summonSpawnOffset,
} from '../data/enemies';
import { getWeaponConfig } from '../data/weapons';
import { isAirborne } from '../data/procScaling';
import { HANG_TIME_DURATION } from '../data/mutations';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';
import { VerletHeadband } from './HeadbandRig';
import { jointOut, summonOffsetOut, solveJoint2D, weaponDrawCtx, weaponHandOut } from './RigShared';

export function spawnScale(timer: number): number {
  if (timer <= 0) return 1;
  const p = 1 - timer / 0.26;
  return Math.max(0.05, p < 0.65 ? (p / 0.65) * 1.15 : 1.15 - ((p - 0.65) / 0.35) * 0.15);
}

export function drawEnemyStickman(
  g: Graphics,
  enemy: Enemy,
  timeSec: number,
  showWildfireAura = false,
  showAirborneVuln = false,
  // Renderer-supplied Summoner preview state: how many portals will actually open
  // this cast, and the arena bounds used to clamp spawn points to the walls.
  summonPortalCount?: number,
  mapHalfWidth?: number,
  mapHalfHeight?: number,
  /** Bit 1 = Mark of Ruin owned, bit 2 = Hunter's Sight owned (different mark glyphs). */
  markStyle = 1,
  frostfall = false,
): void {
  g.clear();
  const arch = getEnemyArchetype(enemy.archetypeId);
  const attack = getEnemyAttack(arch, enemy.bossPhase, enemy.attackIndex);
  const elite = enemy.eliteModifier !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier] : undefined;
  const elite2 = enemy.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier2] : undefined;
  const flash = enemy.hitFlashTimer > 0;
  const alpha = enemy.alpha;

  // Hide body during initial spawn telegraph (brief anticipation)
  if (enemy.spawnDelay > 0) {
    g.scale.set(1, 1);
    g.rotation = 0;
    return;
  }

  const ap = arch.appearance;
  const hs = ap.heightScale * (enemy.isElite ? 1.28 : 1);
  const ws = ap.widthScale * (enemy.isElite ? 1.24 : 1);

  const fScreenX = enemy.facingX - enemy.facingY;
  const fDir = fScreenX >= 0 ? 1 : -1;

  // Spawn pop-in overshoot (0 -> 1.16 -> 1)
  const popScale = enemy.state === 'alive' ? spawnScale(enemy.spawnPopTimer) : 1;

  // Squash & stretch impulse (volume-preserving)
  const sq = enemy.squash;
  const scaleX = popScale * (1 + sq * 0.34);
  const scaleY = popScale * (1 - sq * 0.28);

  const bodyCol = flash ? 0xffffff : ap.bodyColor;
  const accentCol = flash ? 0xffffff : ap.accentColor;
  const outlineCol = flash ? 0xffffff : ap.outlineColor;
  const baseW = ap.strokeWidth * (enemy.isElite ? 1.15 : 1);
  const headR = ap.headRadius * (enemy.isElite ? 1.15 : 1);

  // ---- SPECIAL DEATH: BISECT (Clean split into two independently tumbling halves!) ----
  if (enemy.state === 'dying' && enemy.deathKind === 'bisect') {
    g.rotation = 0;
    g.scale.set(scaleX, scaleY);

    const progress = 1 - Math.max(0, enemy.deathTimer / Math.max(0.01, enemy.deathMaxTime));
    const sepDist = Math.pow(progress, 0.72) * 34 * hs;
    const sa = enemy.deathSplitAngle;
    const px = -Math.sin(sa) * sepDist * 0.85;
    const py = Math.cos(sa) * sepDist * 0.55;

    // Upper half (torso + head + flailing arms) drifts up/sideways and tumbles
    const uX = px;
    const uY = -24 * hs - progress * 22 + py * 0.35;
    const uAng = enemy.spinAngle * 0.82;
    const uc = Math.cos(uAng);
    const us = Math.sin(uAng);

    // Lower half (hips + legs) slides opposite and tumbles slower
    const lX = -px * 0.85;
    const lY = -12 * hs + progress * 10 - py * 0.25;
    const lAng = -enemy.spinAngle * 0.45;
    const lc = Math.cos(lAng);
    const ls = Math.sin(lAng);

    // Helper transform inline (zero alloc)
    const nX = uX + -us * -12 * hs;
    const nY = uY + uc * -12 * hs;
    const hX = uX + -us * -21 * hs;
    const hY = uY + uc * -21 * hs;
    const armLX = nX + (uc * -14 * ws - us * 6 * hs);
    const armLY = nY + (us * -14 * ws + uc * 6 * hs);
    const armRX = nX + (uc * 14 * ws - us * -5 * hs);
    const armRY = nY + (us * 14 * ws + uc * -5 * hs);

    // Upper half stroke
    g.moveTo(uX, uY)
      .lineTo(nX, nY)
      .moveTo(nX, nY)
      .lineTo(armLX, armLY)
      .moveTo(nX, nY)
      .lineTo(armRX, armRY)
      .stroke({ width: baseW + 2.2, color: outlineCol, alpha: alpha * 0.85, cap: 'round', join: 'round' })
      .moveTo(uX, uY)
      .lineTo(nX, nY)
      .moveTo(nX, nY)
      .lineTo(armLX, armLY)
      .moveTo(nX, nY)
      .lineTo(armRX, armRY)
      .stroke({ width: baseW, color: bodyCol, alpha, cap: 'round', join: 'round' });

    g.circle(hX, hY, headR).fill({ color: bodyCol, alpha }).stroke({ width: 2.1, color: accentCol, alpha });

    // Glowing cut-seam sparks on both severed ends
    if (progress < 0.65) {
      const seamAlpha = (1 - progress / 0.65) * alpha;
      g.circle(uX, uY, 3.6 + (1 - progress) * 2.5).fill({ color: 0xffffff, alpha: seamAlpha });
      g.circle(lX, lY, 3.2 + (1 - progress) * 2).fill({ color: accentCol, alpha: seamAlpha });
    }

    // Lower half stroke (hips + splayed legs)
    const f1X = lX + (lc * -11 * ws - ls * 13 * hs);
    const f1Y = lY + (ls * -11 * ws + lc * 13 * hs);
    const f2X = lX + (lc * 11 * ws - ls * 11 * hs);
    const f2Y = lY + (ls * 11 * ws + lc * 11 * hs);
    g.moveTo(lX, lY)
      .lineTo(f1X, f1Y)
      .moveTo(lX, lY)
      .lineTo(f2X, f2Y)
      .stroke({ width: baseW + 2.2, color: outlineCol, alpha: alpha * 0.85, cap: 'round', join: 'round' })
      .moveTo(lX, lY)
      .lineTo(f1X, f1Y)
      .moveTo(lX, lY)
      .lineTo(f2X, f2Y)
      .stroke({ width: baseW, color: bodyCol, alpha, cap: 'round', join: 'round' });
    return;
  }

  g.scale.set(scaleX, scaleY);

  // Elite / Greater Elite floor aura rings, affix telegraphs and enrage flames
  if ((elite || arch.boss) && enemy.state === 'alive') {
    const pulse = 0.72 + Math.sin(timeSec * 8) * 0.28;
    const ringCol = elite?.ringColor ?? accentCol;
    g.ellipse(0, 0, enemy.radius * 1.15, enemy.radius * 0.58).stroke({
      width: 2.5,
      color: ringCol,
      alpha: 0.78 * pulse,
    });
    // Greater Elite: counter-rotating dashed outer ring in the secondary affix color.
    if (elite2) {
      const rr = enemy.radius * 1.36;
      for (let k = 0; k < 4; k++) {
        const a0 = -timeSec * 1.3 + k * Math.PI * 0.5;
        const a1 = a0 + 0.92;
        for (let s = 0; s <= 6; s++) {
          const ang = a0 + ((a1 - a0) * s) / 6;
          const sx = Math.cos(ang) * rr;
          const sy = Math.sin(ang) * rr * 0.5;
          if (s === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke({ width: 2.1, color: elite2.ringColor, alpha: 0.82 * pulse, cap: 'round' });
      }
    }
    if (arch.boss) {
      for (let i = 0; i <= enemy.bossPhase; i++) {
        const radius = enemy.radius * (1.24 + i * 0.2);
        g.ellipse(0, 0, radius, radius * 0.5).stroke({ width: 1.7, color: ringCol, alpha: pulse * 0.54 });
      }
    }
    const guard = elite?.guard ? elite : elite2?.guard ? elite2 : undefined;
    const guardTimer = elite?.guard ? enemy.modifierTimer : enemy.modifierTimer2;
    if (guard?.guard && guardTimer > guard.guard.opening) {
      const radius = enemy.radius + 9;
      const start = enemy.guardAngle - 1.1;
      for (let i = 0; i <= 8; i++) {
        const angle = start + (i * 2.2) / 8;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        const sx = (x - y) * ISO_SCALE_X;
        const sy = (x + y) * ISO_SCALE_Y - 13;
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      }
      g.stroke({ width: 5, color: guard.ringColor, alpha: 0.86 * pulse, cap: 'round' });
    }
    // Warbanner aura radius indicator on the ground.
    const banner = elite?.banner ? elite : elite2?.banner ? elite2 : undefined;
    if (banner?.banner) {
      const brx = (banner.banner.radius * Math.SQRT2 * ISO_SCALE_X) / scaleX;
      const bry = (banner.banner.radius * Math.SQRT2 * ISO_SCALE_Y) / scaleY;
      const brPulse = 0.2 + Math.sin(timeSec * 3.2 + enemy.id) * 0.06;
      g.ellipse(0, 0, brx, bry).stroke({ width: 1.7, color: banner.ringColor, alpha: brPulse });
      for (let k = 0; k < 3; k++) {
        const a0 = timeSec * 0.7 + k * ((Math.PI * 2) / 3);
        const a1 = a0 + 0.8;
        for (let s = 0; s <= 5; s++) {
          const ang = a0 + ((a1 - a0) * s) / 5;
          const sx = Math.cos(ang) * brx;
          const sy = Math.sin(ang) * bry;
          if (s === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke({ width: 2.2, color: banner.ringColor, alpha: 0.42, cap: 'round' });
      }
    }
    // Frenzied enrage aura: flickering crimson ring + rising embers.
    if (enemy.enraged) {
      const ragePulse = 0.74 + Math.sin(timeSec * 15 + enemy.id) * 0.26;
      g.ellipse(0, 0, enemy.radius * 1.42 * ragePulse, enemy.radius * 0.72 * ragePulse).stroke({
        width: 2.6,
        color: 0xff3b5c,
        alpha: 0.82,
      });
      for (let k = 0; k < 5; k++) {
        const phase = (timeSec * 2.9 + k * 0.23 + enemy.id * 0.17) % 1;
        const fx = Math.sin(k * 2.1 + enemy.id) * enemy.radius * 0.72;
        const fy = -8 - phase * enemy.radius * 2.3;
        const fr = Math.max(1.5, 5 - phase * 2.8);
        g.moveTo(fx, fy - fr * 1.4)
          .lineTo(fx + fr * 0.8, fy)
          .lineTo(fx, fy + fr)
          .lineTo(fx - fr * 0.8, fy)
          .closePath()
          .fill({
            color: k % 2 === 0 ? 0xff3b5c : 0xff8fa3,
            alpha: (1 - phase) * 0.85,
          });
      }
    }
  }

  const winding = enemy.aiPhase === 'windup';
  const acting = enemy.aiPhase === 'action';
  const recovering = enemy.aiPhase === 'recover';
  if (enemy.state === 'alive' && attack.kind === 'snipe' && (winding || recovering)) {
    const length = attack.shotRange!;
    const locked = enemy.aiTimer <= attack.lockTime!;
    const opacity = winding ? (locked ? 1 : 0.55) : Math.max(0, 1 - (attack.recover! - enemy.aiTimer) * 5);
    const tx = ((enemy.aimX - enemy.aimY) * ISO_SCALE_X * length) / scaleX;
    const ty = ((enemy.aimX + enemy.aimY) * ISO_SCALE_Y * length) / scaleY;
    const h = (enemy.z - 22) / scaleY;
    g.moveTo(0, h)
      .lineTo(tx, ty + h)
      .stroke({ color: ap.accentColor, width: winding ? 5 : 12, alpha: opacity * 0.32 });
    g.moveTo(0, h)
      .lineTo(tx, ty + h)
      .stroke({ color: winding && !locked ? ap.accentColor : 0xfff1e6, width: winding ? 1.6 : 4, alpha: opacity });
  }
  if (
    enemy.state === 'alive' &&
    ((attack.kind === 'leap' && (winding || acting)) ||
      ((attack.kind === 'vortex' ||
        attack.kind === 'rally' ||
        attack.kind === 'summon' ||
        attack.kind === 'null_field') &&
        winding))
  ) {
    const beat = attack.kind === 'rally';
    const selfCentered = beat || attack.kind === 'summon';
    const dx = selfCentered ? 0 : enemy.aimX - enemy.x;
    const dy = selfCentered ? 0 : enemy.aimY - enemy.y;
    const cx = ((dx - dy) * ISO_SCALE_X) / scaleX;
    const cy = ((dx + dy) * ISO_SCALE_Y + enemy.z) / scaleY;
    // A world-space circle projects to an ellipse with axes scaled by sqrt(2).
    const rx = (attack.radius! * Math.SQRT2 * ISO_SCALE_X) / scaleX;
    const ry = (attack.radius! * Math.SQRT2 * ISO_SCALE_Y) / scaleY;
    const remaining = Math.max(0, enemy.aiTimer / (acting ? attack.duration! : attack.windup!));
    const t = attack.kind === 'leap' && winding ? 1 : remaining;
    const tint =
      beat && enemy.attackIndex % 4 === 3
        ? 0xff4628
        : attack.kind === 'null_field'
          ? 0x8b5cf6
          : attack.kind === 'summon'
            ? 0xc084fc
            : ap.accentColor;
    g.ellipse(cx, cy, rx, ry)
      .fill({ color: tint, alpha: beat ? 0.035 : 0.14 })
      .stroke({ color: tint, width: 2.5, alpha: 0.86 });
    g.ellipse(cx, cy, rx * t, ry * t).stroke({ color: 0xffffff, width: 1.6, alpha: 0.72 });
    if (attack.kind === 'vortex') {
      const field = attack.fieldRadius! / attack.radius!;
      g.ellipse(cx, cy, rx * field, ry * field).stroke({ color: tint, width: 1.6, alpha: 0.48 });
      g.ellipse(cx, cy, 16, 8).fill(0x100823).stroke({ color: outlineCol, width: 2 });
      for (let i = 0; i < 18; i++) {
        const radius = ((timeSec * 0.84 + i / 18) % 1) * 2.2;
        const a = i * 2.094 + timeSec * 4 + radius;
        g.circle(cx + Math.cos(a) * rx * radius, cy + Math.sin(a) * ry * radius, 3.5 - radius).fill({
          color: outlineCol,
          alpha: 0.88,
        });
      }
    } else if (attack.kind === 'summon') {
      // Portal glyphs pinned to the exact minion spawn points (shared
      // summonSpawnOffset formula + the same arena clamp EnemyAttackSystem
      // applies at cast time), pulsing in place instead of orbiting away
      // from where minions actually materialize.
      const count = attack.summonCount ?? 2;
      const portals = Math.max(0, Math.min(count, summonPortalCount ?? count));
      const boundX = mapHalfWidth ? mapHalfWidth - SUMMON_SPAWN_PAD : Number.POSITIVE_INFINITY;
      const boundY = mapHalfHeight ? mapHalfHeight - SUMMON_SPAWN_PAD : Number.POSITIVE_INFINITY;
      for (let i = 0; i < portals; i++) {
        summonSpawnOffset(attack, enemy.id, enemy.attackIndex, i, count, summonOffsetOut);
        const relDx = Math.max(-boundX, Math.min(boundX, enemy.x + summonOffsetOut.dx)) - enemy.x;
        const relDy = Math.max(-boundY, Math.min(boundY, enemy.y + summonOffsetOut.dy)) - enemy.y;
        const px = cx + ((relDx - relDy) * ISO_SCALE_X) / scaleX;
        const py = cy + ((relDx + relDy) * ISO_SCALE_Y) / scaleY;
        const pulse = 1 + Math.sin(timeSec * 10 + i * 2.1) * 0.12;
        g.ellipse(px, py, 16 * pulse, 8 * pulse)
          .fill({ color: 0x1c1233, alpha: 0.72 })
          .stroke({ color: 0xe9d5ff, width: 1.8, alpha: 0.9 });
        g.ellipse(px, py, 8 * pulse, 4 * pulse).stroke({ color: tint, width: 1.4, alpha: 0.85 });
        g.moveTo(px, py - 4)
          .lineTo(px + 3.4, py)
          .lineTo(px, py + 4)
          .lineTo(px - 3.4, py)
          .closePath()
          .fill({ color: 0xf5d0fe, alpha: 0.9 });
      }
      g.ellipse(cx, cy, rx * 0.3, ry * 0.3).stroke({ color: tint, width: 1.6, alpha: 0.6 });
    } else if (attack.kind === 'null_field') {
      // Target lock rune circle where the null field will erupt.
      const rot = timeSec * 2.1;
      for (let k = 0; k < 8; k++) {
        const a0 = rot + k * Math.PI * 0.25;
        const a1 = a0 + 0.36;
        for (let s = 0; s <= 3; s++) {
          const ang = a0 + ((a1 - a0) * s) / 3;
          const px = cx + Math.cos(ang) * rx * 0.72;
          const py = cy + Math.sin(ang) * ry * 0.72;
          if (s === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke({ color: 0xd8b4fe, width: 2.0, alpha: 0.72, cap: 'round' });
      }
      g.ellipse(cx, cy, rx * 0.34, ry * 0.34).stroke({ color: tint, width: 1.8, alpha: 0.8 });
      g.moveTo(cx - 10, cy)
        .lineTo(cx + 10, cy)
        .moveTo(cx, cy - 5)
        .lineTo(cx, cy + 5)
        .stroke({ color: 0xffffff, width: 1.6, alpha: 0.7, cap: 'round' });
    }
  }

  // Dash / Juggernaut charge ground telegraph lane pointing along locked vector
  if (enemy.state === 'alive' && (attack.kind === 'dash' || attack.kind === 'charge') && enemy.aiPhase === 'windup') {
    const isCharge = attack.kind === 'charge';
    const length = enemy.speed * (attack.speedMult ?? (isCharge ? 4 : 3)) * (attack.duration ?? (isCharge ? 0.8 : 0.3));
    const tx = ((enemy.facingX - enemy.facingY) * ISO_SCALE_X * length) / scaleX;
    const ty = ((enemy.facingX + enemy.facingY) * ISO_SCALE_Y * length) / scaleY;
    const laneCol = isCharge ? 0xff7a45 : accentCol;
    const laneAlpha = 0.54 + Math.sin(timeSec * 36) * 0.22;
    g.moveTo(0, 0)
      .lineTo(tx, ty)
      .stroke({
        width: isCharge ? 7 : arch.boss ? 5 : 3.5,
        color: laneCol,
        alpha: laneAlpha * (isCharge ? 0.5 : 1),
        cap: 'round',
      });
    if (isCharge) {
      g.moveTo(0, 0)
        .lineTo(tx, ty)
        .stroke({ width: 2.4, color: 0xffe4c4, alpha: laneAlpha * 0.9, cap: 'round' });
      // Forward chevrons along the charge lane
      const len = Math.hypot(tx, ty) || 1;
      const ux = tx / len;
      const uy = ty / len;
      for (let k = 1; k <= 4; k++) {
        const d = len * (k / 4.6) * (((timeSec * 1.9) % 1) + 0.15);
        const px = ux * Math.min(d, len * 0.92);
        const py = uy * Math.min(d, len * 0.92);
        g.moveTo(px - ux * 10 - uy * 8, py - uy * 10 + ux * 8)
          .lineTo(px, py)
          .lineTo(px - ux * 10 + uy * 8, py - uy * 10 - ux * 8)
          .stroke({ width: 2.6, color: 0xffe4c4, alpha: laneAlpha, cap: 'round' });
      }
    }
  }

  const isDying = enemy.state === 'dying';
  const isShatter = isDying && enemy.deathKind === 'shatter';
  const deathProgress = isDying ? 1 - Math.max(0, enemy.deathTimer / Math.max(0.01, enemy.deathMaxTime)) : 0;

  if (isDying) {
    g.rotation = isShatter ? enemy.spinAngle * 0.35 : enemy.spinAngle;
  } else {
    g.rotation = 0;
  }

  const swing = !isDying && enemy.aiPhase !== 'windup' ? Math.sin(enemy.stridePhase) : 0;
  const bob = !isDying ? Math.abs(swing) * 2.8 * hs : 0;

  // Directional hit stagger recoil bend
  const recT = enemy.hitRecoilTimer > 0 ? enemy.hitRecoilTimer / 0.2 : 0;
  const recSX = enemy.hitRecoilDirX - enemy.hitRecoilDirY;
  const recPush = recT > 0 ? Math.sign(recSX || fDir) * recT * 8.5 : 0;

  // Crouch low on dash/charge windup & slam recovery
  const crouch =
    ((attack.kind === 'dash' || attack.kind === 'charge' || attack.kind === 'leap' || attack.kind === 'snipe') &&
      winding) ||
    (attack.kind === 'leap' && recovering)
      ? 9
      : attack.kind === 'slam' && enemy.aiPhase === 'recover'
        ? 8
        : 0;

  const hipX = recPush * 0.3;
  const hipY = (-15 - bob + crouch * 0.45) * hs;
  const leanX =
    enemy.aiPhase === 'windup'
      ? -fDir * 7 * ws
      : enemy.aiPhase === 'action'
        ? fDir * 11 * ws
        : isDying
          ? -fDir * 6
          : (enemy.vx - enemy.vy) * 0.016 + recPush;
  const neckX = leanX;
  const neckY = (-32 - bob + crouch) * hs;
  const headX = leanX * 1.22 + (isDying ? -fDir * 3 : 0);
  const headY = (-41 - bob + crouch) * hs;

  // Ragdoll flail limb targets on 'launch' death vs grounded articulated stride
  const flail = isDying && !isShatter ? Math.sin(deathProgress * 18) * 10 : 0;
  const lFootX = isDying ? -14 * ws + flail : (-swing * 11 - 3.5) * ws;
  const lFootY = isDying ? 2 + Math.cos(deathProgress * 14) * 5 : -Math.max(0, -swing * 5.5) * hs;
  const rFootX = isDying ? 14 * ws - flail : (swing * 11 + 3.5) * ws;
  const rFootY = isDying ? -2 - Math.cos(deathProgress * 14) * 5 : -Math.max(0, swing * 5.5) * hs;

  const raiseArms =
    (attack.kind === 'slam' ||
      attack.kind === 'hazard' ||
      attack.kind === 'rally' ||
      attack.kind === 'vortex' ||
      attack.kind === 'summon' ||
      attack.kind === 'null_field' ||
      (attack.kind !== 'burst' && attack.kind !== 'ranged' && (attack.projectileCount ?? 1) > 1)) &&
    winding;
  const lHandX = isDying ? neckX - 15 * ws - flail * 0.5 : (neckX - fDir * 9.5 + (raiseArms ? -6 : swing * 10)) * ws;
  const lHandY = isDying ? neckY - 8 * hs + flail * 0.4 : raiseArms ? headY - 13 : neckY + 11 * hs;
  const rHandX = isDying ? neckX + 15 * ws + flail * 0.5 : (neckX + fDir * 10.5 + (raiseArms ? 6 : -swing * 10)) * ws;
  const rHandY = isDying ? neckY - 9 * hs - flail * 0.4 : raiseArms ? headY - 13 : neckY + 9 * hs;

  // Two-bone knee & elbow IK
  solveJoint2D(hipX, hipY, lFootX, lFootY, 9.5 * hs, 9.5 * hs, fDir, jointOut);
  const lKneeX = jointOut.x;
  const lKneeY = jointOut.y;
  solveJoint2D(hipX, hipY, rFootX, rFootY, 9.5 * hs, 9.5 * hs, fDir, jointOut);
  const rKneeX = jointOut.x;
  const rKneeY = jointOut.y;

  solveJoint2D(neckX, neckY, lHandX, lHandY, 8.5 * hs, 8.5 * ws, -fDir, jointOut);
  const lElbowX = jointOut.x;
  const lElbowY = jointOut.y;
  solveJoint2D(neckX, neckY, rHandX, rHandY, 8.5 * hs, 8.5 * ws, fDir, jointOut);
  const rElbowX = jointOut.x;
  const rElbowY = jointOut.y;

  // Outer rim stroke so dark enemies pop crisply against dark dojo floor
  g.moveTo(hipX, hipY)
    .lineTo(lKneeX, lKneeY)
    .lineTo(lFootX, lFootY)
    .moveTo(hipX, hipY)
    .lineTo(rKneeX, rKneeY)
    .lineTo(rFootX, rFootY)
    .moveTo(hipX, hipY)
    .lineTo(neckX, neckY)
    .moveTo(neckX, neckY)
    .lineTo(lElbowX, lElbowY)
    .lineTo(lHandX, lHandY)
    .moveTo(neckX, neckY)
    .lineTo(rElbowX, rElbowY)
    .lineTo(rHandX, rHandY)
    .stroke({
      width: baseW + 2.4,
      color: outlineCol,
      alpha: alpha * 0.85,
      cap: 'round',
      join: 'round',
    });

  // Inner dark silhouette
  g.moveTo(hipX, hipY)
    .lineTo(lKneeX, lKneeY)
    .lineTo(lFootX, lFootY)
    .moveTo(hipX, hipY)
    .lineTo(rKneeX, rKneeY)
    .lineTo(rFootX, rFootY)
    .moveTo(hipX, hipY)
    .lineTo(neckX, neckY)
    .moveTo(neckX, neckY)
    .lineTo(lElbowX, lElbowY)
    .lineTo(lHandX, lHandY)
    .moveTo(neckX, neckY)
    .lineTo(rElbowX, rElbowY)
    .lineTo(rHandX, rHandY)
    .stroke({ width: baseW, color: bodyCol, alpha, cap: 'round', join: 'round' });

  // Heavy shoulder bulk bar driven by appearance profile
  if (ap.shoulderBar) {
    g.moveTo(neckX - 11.5 * ws, neckY + 2)
      .lineTo(neckX + 11.5 * ws, neckY + 2)
      .stroke({ width: 7.5, color: flash ? 0xffffff : accentCol, alpha: alpha * 0.92, cap: 'round' });
  }

  // Head
  g.circle(headX, headY, headR).fill({ color: bodyCol, alpha }).stroke({ width: 2.2, color: accentCol, alpha });

  // Shatter death glowing fracture lines across chest & head
  if (isShatter) {
    const crackCol = enemy.isElite ? 0xfef08a : accentCol;
    const spread = deathProgress * 7;
    g.moveTo(neckX - 7 - spread, neckY - 3)
      .lineTo(neckX + 2, neckY + 7)
      .lineTo(neckX + 9 + spread, neckY - 2)
      .moveTo(headX - 4, headY - headR)
      .lineTo(headX + 2, headY)
      .lineTo(headX - 3, headY + headR)
      .stroke({ width: 2.4, color: crackCol, alpha: Math.min(1, alpha * 1.4), cap: 'round' });
  }

  if (!isDying && attack.kind === 'snipe') {
    const y = neckY + 5;
    g.moveTo(neckX - fDir * 5, y)
      .lineTo(neckX + fDir * 30, y)
      .stroke({ color: outlineCol, width: 5 });
    g.moveTo(neckX, y)
      .lineTo(neckX + fDir * 36, y)
      .stroke({ color: bodyCol, width: 3 });
    g.circle(neckX + fDir * 13, y - 4, 4)
      .fill(bodyCol)
      .stroke({ color: accentCol, width: 2 });
    g.circle(headX + fDir * 5, headY, winding ? 4 : 2.6).fill(accentCol);
  } else if (!isDying && attack.kind === 'burst') {
    g.moveTo(headX - 10, headY - 3)
      .lineTo(headX + 10, headY - 3)
      .stroke({ color: accentCol, width: 3 });
    for (let side = 0; side < 2; side++) {
      const x = side ? rHandX : lHandX;
      const y = side ? rHandY : lHandY;
      const kick =
        winding && enemy.shotsLeft < attack.projectileCount! && enemy.shotsLeft % 2 === side && enemy.aiTimer > 0.07;
      const tip = y + (recovering ? 10 : kick ? -6 : -2);
      g.moveTo(x, y + 3)
        .lineTo(x, y - 2)
        .lineTo(x + fDir * 12, tip)
        .stroke({ color: accentCol, width: 4 });
      if (kick) g.circle(x + fDir * 13, tip, 4).fill(0xffffff);
    }
    if (acting) {
      // Keep the torso centered during the roll instead of rotating around the feet.
      const angle = fDir * Math.PI * 2 * (1 - enemy.aiTimer / attack.duration!);
      g.rotation = angle;
      g.x -= 21 * scaleY * Math.sin(angle);
      g.y += 21 * scaleY * (Math.cos(angle) - 1);
    }
  } else if (!isDying && attack.kind === 'leap') {
    for (let i = -1; i <= 1; i++) {
      g.moveTo(lHandX + i * 3, lHandY)
        .lineTo(lHandX + i * 4 - 4, lHandY + 10)
        .moveTo(rHandX + i * 3, rHandY)
        .lineTo(rHandX + i * 4 + 4, rHandY + 10)
        .stroke({ color: accentCol, width: 1.9 });
    }
  } else if (!isDying && attack.kind === 'rally') {
    const x = hipX + fDir * 6;
    const y = hipY - 4;
    g.circle(x, y, 13).fill(bodyCol).stroke({ color: accentCol, width: 3 });
    g.circle(x, y, recovering ? 10 : 6).stroke({ color: outlineCol, width: 2 });
    g.moveTo(lHandX, lHandY)
      .lineTo(winding ? lHandX - 5 : x - 4, winding ? lHandY - 10 : y)
      .moveTo(rHandX, rHandY)
      .lineTo(winding ? rHandX + 5 : x + 4, winding ? rHandY - 10 : y)
      .stroke({ color: outlineCol, width: 2.6 });
  } else if (!isDying && attack.kind === 'summon') {
    // Floating grimoire sigil hovering between raised hands
    const sx = (lHandX + rHandX) * 0.5;
    const sy = Math.min(lHandY, rHandY) - 8 + Math.sin(timeSec * 6 + enemy.id) * 2;
    g.ellipse(sx, sy, 11, 6).stroke({ color: accentCol, width: 2.0, alpha: 0.9 });
    g.ellipse(sx, sy, 6, 3).fill({ color: 0x2a1745, alpha: 0.9 }).stroke({ color: outlineCol, width: 1.4 });
    for (let k = 0; k < 3; k++) {
      const a = timeSec * (winding ? 5 : 2) + k * ((Math.PI * 2) / 3);
      const ox = sx + Math.cos(a) * 14;
      const oy = sy + Math.sin(a) * 8;
      g.moveTo(ox, oy - 3)
        .lineTo(ox + 3, oy)
        .lineTo(ox, oy + 3)
        .lineTo(ox - 3, oy)
        .closePath()
        .fill({ color: k === 0 ? 0xf5d0fe : accentCol, alpha: 0.95 });
    }
  } else if (!isDying && attack.kind === 'null_field') {
    // Compression void orb crackling between the hands
    const sx = (lHandX + rHandX) * 0.5;
    const sy = Math.min(lHandY, rHandY) - 6;
    const orbR = winding ? 9 + Math.sin(timeSec * 14) * 1.5 : 6;
    g.circle(sx, sy, orbR * 1.5).fill({ color: 0x8b5cf6, alpha: 0.22 });
    g.circle(sx, sy, orbR).fill({ color: 0x0b0820, alpha: 0.95 }).stroke({ color: 0xd8b4fe, width: 2 });
    g.circle(sx, sy, orbR * 0.4).fill({ color: 0xffffff, alpha: 0.85 });
    for (let k = 0; k < 3; k++) {
      const a = timeSec * 4 + k * 2.094;
      g.moveTo(sx, sy)
        .lineTo(sx + Math.cos(a) * (orbR + 6), sy + Math.sin(a) * (orbR + 4))
        .stroke({ color: 0xc4b5fd, width: 1.4, alpha: 0.65 });
    }
  } else if (!isDying && attack.kind === 'charge') {
    // Afterimage speed streaks trailing behind the charging bulk
    if (acting) {
      for (let k = 0; k < 4; k++) {
        const y = neckY + 6 + k * 8;
        g.moveTo(-fDir * (18 + k * 4), y)
          .lineTo(-fDir * (54 + k * 10), y)
          .stroke({ color: k % 2 === 0 ? 0xffe4c4 : accentCol, width: 2.4, alpha: 0.55 });
      }
    }
    // Reinforced ram plating across the chest
    g.moveTo(neckX - 10 * ws, neckY + 7)
      .lineTo(neckX + 10 * ws, neckY + 7)
      .stroke({ color: accentCol, width: 4.2, alpha: 0.85, cap: 'round' });
  } else if (!isDying && attack.kind === 'vortex') {
    for (let i = 0; i < 3; i++) {
      g.ellipse(headX, headY - 11 - i * 5, 13 - i * 3, 3).stroke({ color: accentCol, width: 2 });
    }
    g.circle(hipX, hipY - 8, 6)
      .fill(0x0a0718)
      .stroke({ color: outlineCol, width: 2 });
  } else if (!isDying && attack.kind === 'orbit' && winding) {
    for (let i = 0; i < enemy.shotsLeft; i++) {
      const theta = orbitAngle(i, attack.projectileCount!, enemy.attackIndex);
      const x = Math.cos(theta) * attack.orbitRadius!;
      const y = Math.sin(theta) * attack.orbitRadius!;
      const sx = ((x - y) * ISO_SCALE_X) / scaleX;
      const sy = ((x + y) * ISO_SCALE_Y - 22) / scaleY;
      g.moveTo(neckX, neckY).lineTo(sx, sy).stroke({ color: accentCol, width: 1.5, alpha: 0.62 });
      g.circle(sx, sy, i === enemy.shotsLeft - 1 ? 9 : 6).fill(accentCol);
      g.circle(sx, sy, 3).fill(0xffffff);
    }
  }

  // Distinct head accessory & windup flare driven by appearance profile
  if (!flash) {
    if (ap.headAccessory === 'visor') {
      g.moveTo(headX - headR * 0.7, headY - 2)
        .lineTo(headX + fDir * headR * 0.3, headY + 1)
        .lineTo(headX + headR * 0.7, headY - 2)
        .stroke({ width: 3.1, color: accentCol, alpha, cap: 'round' });
      const lance = (arch.boss ? 29 : 23) * ws;
      const tipX = rHandX + fDir * lance;
      const tipY = rHandY + (enemy.aiPhase === 'action' ? 1 : -12);
      g.moveTo(rHandX - fDir * 9, rHandY + 4)
        .lineTo(tipX, tipY)
        .stroke({ width: arch.boss ? 5 : 2.7, color: accentCol, alpha, cap: 'round' });
      g.circle(tipX, tipY, enemy.aiPhase === 'windup' ? 3.4 : 1.8).fill({ color: outlineCol, alpha });
    } else if (ap.headAccessory === 'halo') {
      const charging = enemy.aiPhase === 'windup';
      const orbit = timeSec * (charging ? 7 : 1.9) + enemy.id;
      const radius = headR * (charging ? 2.2 : 1.55);
      g.ellipse(headX, headY - headR, radius, radius * 0.48).stroke({
        width: 1.6,
        color: accentCol,
        alpha: alpha * 0.82,
      });
      for (let i = 0; i < 3; i++) {
        const theta = orbit + (i * Math.PI * 2) / 3;
        g.circle(
          headX + Math.cos(theta) * radius,
          headY - headR + Math.sin(theta) * radius * 0.48,
          charging ? 3.4 : 2.1,
        ).fill({ color: i === 0 ? outlineCol : accentCol, alpha });
      }
      if (charging && !isDying && attack.kind === 'ranged') {
        const count = attack.projectileCount ?? 1;
        const aim = Math.atan2(enemy.aimY, enemy.aimX);
        const range = count > 8 ? 110 : 190;
        for (let i = 0; i < count; i++) {
          const theta = aim + (i - (count - 1) * 0.5) * (attack.spread ?? 0);
          const x = Math.cos(theta);
          const y = Math.sin(theta);
          const sx = (x - y) * ISO_SCALE_X;
          const sy = (x + y) * ISO_SCALE_Y;
          g.moveTo(sx * 23, sy * 23)
            .lineTo(sx * range, sy * range)
            .stroke({ width: 1.25, color: accentCol, alpha: 0.32 });
        }
      }
    } else if (ap.headAccessory === 'horns_side') {
      g.moveTo(headX + fDir * 2, headY - headR)
        .lineTo(headX + fDir * 11, headY - headR - 5.5)
        .stroke({ width: 2.5, color: accentCol, alpha, cap: 'round' });
      if (enemy.aiPhase === 'windup') {
        const ex = headX + fDir * 3;
        const ey = headY - 0.5;
        g.moveTo(ex - 9, ey)
          .lineTo(ex + 9, ey)
          .moveTo(ex, ey - 6)
          .lineTo(ex, ey + 6)
          .stroke({ width: 2.0, color: 0xfef08a, alpha: 0.95, cap: 'round' });
      }
    } else if (ap.headAccessory === 'horns_up') {
      g.moveTo(headX - 5, headY - headR * 0.7)
        .lineTo(headX - 10, headY - headR - 6.5)
        .moveTo(headX + 5, headY - headR * 0.7)
        .lineTo(headX + 10, headY - headR - 6.5)
        .stroke({ width: 2.7, color: accentCol, alpha, cap: 'round' });
    } else if (ap.headAccessory === 'hood_orb') {
      g.poly([headX - headR * 1.15, headY, headX, headY - headR * 2.2, headX + headR * 1.15, headY])
        .fill({ color: bodyCol, alpha })
        .stroke({ width: 1.8, color: accentCol, alpha: alpha * 0.95 });
      const orbX = headX + fDir * 14;
      const orbY = neckY + 2 + Math.sin(timeSec * 8 + enemy.id) * 3;
      const windupBoost = enemy.aiPhase === 'windup' ? 1.65 : 1;
      g.circle(orbX, orbY, 4.2 * windupBoost).fill({ color: accentCol, alpha: 0.95 });
      g.circle(orbX, orbY, 2.0 * windupBoost).fill({ color: 0xffffff, alpha: 0.95 });
      if (enemy.aiPhase === 'windup' && enemy.state === 'alive') {
        const ax = (enemy.aimX - enemy.aimY) * 140;
        const ay = (enemy.aimX + enemy.aimY) * 70;
        g.moveTo(orbX, orbY)
          .lineTo(orbX + ax, orbY + ay)
          .stroke({ width: 1.5, color: accentCol, alpha: 0.65 });
      }
    } else if (ap.headAccessory === 'crown') {
      // Void Summoner: three orbiting rune shards above a jagged hood crown.
      const charging = enemy.aiPhase === 'windup' && !isDying;
      g.moveTo(headX - headR * 0.95, headY - headR * 0.55)
        .lineTo(headX - headR * 0.45, headY - headR * 1.35)
        .lineTo(headX, headY - headR * 0.7)
        .lineTo(headX + headR * 0.45, headY - headR * 1.35)
        .lineTo(headX + headR * 0.95, headY - headR * 0.55)
        .closePath()
        .fill({ color: bodyCol, alpha })
        .stroke({ color: accentCol, width: 1.9, alpha: 0.95 });
      const rot = timeSec * (charging ? 4.6 : 1.8) + enemy.id;
      const orbitR = headR * (charging ? 1.85 : 1.5);
      for (let k = 0; k < 3; k++) {
        const a = rot + k * ((Math.PI * 2) / 3);
        const px = headX + Math.cos(a) * orbitR;
        const py = headY - headR - 4 + Math.sin(a) * orbitR * 0.42;
        const sz = charging ? 4.2 : 3;
        g.moveTo(px, py - sz * 1.3)
          .lineTo(px + sz * 0.8, py)
          .lineTo(px, py + sz * 1.3)
          .lineTo(px - sz * 0.8, py)
          .closePath()
          .fill({ color: k === 0 ? 0xf5d0fe : accentCol, alpha: 0.94 })
          .stroke({ color: 0xffffff, width: 0.9, alpha: 0.65 });
      }
    } else if (ap.headAccessory === 'ram_horns') {
      // Juggernaut: forward-swept reinforced ram horns + glowing brow slit.
      const sweep = enemy.aiPhase === 'action' ? 1 : 0;
      g.moveTo(headX - headR * 0.8, headY - headR * 0.35)
        .lineTo(headX - headR * 1.9 - fDir * 2, headY - headR * 0.9 - sweep * 2)
        .lineTo(headX - headR * 1.35, headY - headR * 1.55)
        .stroke({ width: 4.4, color: outlineCol, alpha, cap: 'round', join: 'round' })
        .moveTo(headX + fDir * headR * 0.7, headY - headR * 0.35)
        .lineTo(headX + fDir * (headR * 2.1 + sweep * 4), headY - headR * 0.8 - sweep * 2)
        .lineTo(headX + fDir * headR * 1.4, headY - headR * 1.45)
        .stroke({ width: 4.4, color: accentCol, alpha, cap: 'round', join: 'round' });
      g.moveTo(headX + fDir * headR * 0.15, headY - headR * 0.95)
        .lineTo(headX + fDir * headR * 0.62, headY - headR * 0.75)
        .stroke({ width: 2.4, color: 0xffe4c4, alpha: winding ? 1 : alpha * 0.8, cap: 'round' });
      if (winding) {
        // Fury glint between the horns during the charge telegraph
        const gl = 5 + Math.sin(timeSec * 26) * 2;
        g.moveTo(headX - gl, headY - headR - 2)
          .lineTo(headX + gl, headY - headR - 2)
          .moveTo(headX, headY - headR - 2 - gl * 0.6)
          .lineTo(headX, headY - headR - 2 + gl * 0.6)
          .stroke({ width: 2, color: 0xffe4c4, alpha: 0.92, cap: 'round' });
      }
    } else if (ap.headAccessory === 'null_ring') {
      // Nullifier: fractured inverted halo with an orbiting shard.
      const charging = enemy.aiPhase === 'windup' && !isDying;
      const radius = headR * (charging ? 1.95 : 1.62);
      const rot = timeSec * (charging ? 4.2 : 1.2) + enemy.id;
      const gap = 0.72;
      for (let seg = 0; seg < 2; seg++) {
        const a0 = rot + seg * Math.PI + gap * 0.5;
        const a1 = a0 + Math.PI - gap;
        for (let s = 0; s <= 6; s++) {
          const a = a0 + ((a1 - a0) * s) / 6;
          const px = headX + Math.cos(a) * radius;
          const py = headY - headR * 0.6 + Math.sin(a) * radius * 0.46;
          if (s === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke({ width: 2.3, color: accentCol, alpha: 0.9 * alpha, cap: 'round' });
      }
      const sa = -rot * 1.7;
      const sx = headX + Math.cos(sa) * radius * 1.16;
      const sy = headY - headR * 0.6 + Math.sin(sa) * radius * 0.52;
      const ss = charging ? 4.4 : 3.2;
      g.moveTo(sx, sy - ss * 1.4)
        .lineTo(sx + ss * 0.7, sy)
        .lineTo(sx, sy + ss * 1.4)
        .lineTo(sx - ss * 0.7, sy)
        .closePath()
        .fill({ color: 0x0b0820, alpha: 0.95 })
        .stroke({ color: 0xd8b4fe, width: 1.2, alpha: 0.9 });
      // Hollow eye socket
      g.circle(headX + fDir * 2.2, headY - 0.5, 2.6)
        .fill({ color: 0x0b0820, alpha })
        .stroke({ color: accentCol, width: 1.2, alpha });
    }
    // Glowing eye dot
    g.circle(headX + fDir * 2.5, headY - 0.5, 2.0).fill({ color: accentCol, alpha });
  }

  drawEnemyStatus(
    g,
    enemy,
    timeSec,
    showWildfireAura,
    showAirborneVuln,
    headX,
    headY,
    headR,
    hipX,
    hipY,
    neckX,
    neckY,
    hs,
    ws,
    markStyle,
    frostfall,
  );
}

export function drawEnemyStatus(
  g: Graphics,
  enemy: Enemy,
  timeSec: number,
  showWildfireAura: boolean,
  showAirborneVuln: boolean,
  headX: number,
  headY: number,
  headR: number,
  hipX: number,
  hipY: number,
  neckX: number,
  neckY: number,
  hs: number,
  ws: number,
  markStyle = 1,
  frostfall = false,
): void {
  if (enemy.state === 'alive' && (enemy.fractureMarks ?? 0) > 0) {
    const marks = enemy.fractureMarks ?? 0;
    const my = headY - headR - 14 + Math.sin(timeSec * 8 + enemy.id) * 1.4;
    const hot = marks >= 10;
    const col = hot ? 0xd946ef : 0x22d3ee;
    const pips = Math.min(5, Math.ceil(marks / 2));
    const span = (pips - 1) * 7.2;
    for (let k = 0; k < pips; k++) {
      const px = headX - span * 0.5 + k * 7.2;
      const s = hot ? 3.8 : 3.0;
      g.moveTo(px, my - s)
        .lineTo(px + s * 0.72, my)
        .lineTo(px, my + s)
        .lineTo(px - s * 0.72, my)
        .closePath()
        .fill({ color: col, alpha: 0.94 })
        .stroke({ width: 0.9, color: 0xffffff, alpha: 0.92 });
    }
  }
  if (enemy.state === 'alive' && (enemy.refractTimer ?? 0) > 0) {
    const midY = (neckY + hipY) * 0.5;
    const shimmer = 0.55 + 0.35 * Math.sin(timeSec * 14 + enemy.id);
    g.ellipse(0, midY, 16 * ws, 8 * hs).stroke({ width: 1.6, color: 0xa855f7, alpha: 0.62 * shimmer });
    g.moveTo(headX - 8 * ws, neckY + 4 * hs)
      .lineTo(headX + 8 * ws, hipY - 2 * hs)
      .stroke({ width: 1.4, color: 0x67e8f9, alpha: 0.55 * shimmer });
  }
  if (enemy.rallyTimer > 0 && enemy.state === 'alive') {
    const rAlpha = Math.min(1, enemy.rallyTimer * 4);
    const y = headY - headR - 7 - ((timeSec * 18) % 6);
    g.moveTo(headX - 5, y)
      .lineTo(headX, y - 5)
      .lineTo(headX + 5, y)
      .stroke({ color: 0xff9a32, width: 2.5, alpha: rAlpha });
    g.moveTo(headX - 6, y - 5)
      .lineTo(headX, y - 10)
      .lineTo(headX + 6, y - 5)
      .stroke({ color: 0xffdc92, width: 1.8, alpha: rAlpha * 0.8 });
    const ringPulse = 0.66 + Math.sin(timeSec * 10 + enemy.id) * 0.2;
    g.ellipse(0, 0, enemy.radius * 1.08, enemy.radius * 0.54).stroke({
      width: 1.8,
      color: 0xff9a32,
      alpha: 0.34 * rAlpha * ringPulse,
    });
  }
  if (enemy.enraged && enemy.state === 'alive') {
    // Rising crimson embers above an enraged Frenzied elite.
    for (let k = 0; k < 3; k++) {
      const phase = (timeSec * 3.2 + k * 0.31 + enemy.id * 0.2) % 1;
      const fx = headX + (k - 1) * 7 + Math.sin(timeSec * 8 + k) * 2;
      const fy = headY - headR - 6 - phase * 22;
      const fr = Math.max(1.2, 3.4 - phase * 2.2);
      g.moveTo(fx, fy - fr * 1.2)
        .lineTo(fx + fr * 0.7, fy)
        .lineTo(fx, fy + fr)
        .lineTo(fx - fr * 0.7, fy)
        .closePath()
        .fill({ color: k % 2 === 0 ? 0xff3b5c : 0xffb4be, alpha: (1 - phase) * 0.85 });
    }
  }
  // Status indicators (Ruin Mark diamond / Hunter's Sight crosshair above head)
  if (enemy.state === 'alive' && enemy.markedTimer > 0) {
    const jumps = Math.min(6, enemy.markedJumps);
    const showRuin = (markStyle & 1) !== 0;
    const showHunter = (markStyle & 2) !== 0;
    if (showRuin) {
      const my = headY - headR - 12 + Math.sin(timeSec * (10 + jumps * 2)) * 1.8 - (showHunter ? 8 : 0);
      const ms = 6 + jumps * 0.7;
      g.poly([headX, my - ms, headX + ms * 0.75, my, headX, my + ms, headX - ms * 0.75, my])
        .fill({ color: jumps >= 3 ? 0xff2b5c : 0xf43f5e, alpha: 0.94 })
        .stroke({ width: jumps > 0 ? 1.6 : 1, color: jumps >= 4 ? 0xfef08a : 0xffffff, alpha: 0.9 });
      if (jumps > 0) {
        g.moveTo(headX - ms * 0.9, my - ms * 0.4)
          .lineTo(headX + ms * 0.9, my + ms * 0.4)
          .stroke({ width: 1.4, color: 0xfef08a, alpha: 0.8 });
      }
    }
    if (showHunter) {
      // Hunter's Sight: violet crosshair reticle (tightens while the mark is fresh).
      const hy = headY - headR - (showRuin ? 34 : 12) + Math.sin(timeSec * 8 + enemy.id) * 1.4;
      const hr = 8.5 + Math.sin(timeSec * 12 + enemy.id) * 1.2;
      g.circle(headX, hy, hr).stroke({ width: 1.8, color: 0xc084fc, alpha: 0.92 });
      g.circle(headX, hy, 1.9).fill({ color: 0xf5d0fe, alpha: 0.96 });
      for (let k = 0; k < 4; k++) {
        const a = timeSec * 1.4 + k * Math.PI * 0.5;
        const c = Math.cos(a);
        const s = Math.sin(a);
        g.moveTo(headX + c * (hr + 1.5), hy + s * (hr + 1.5) * 0.8)
          .lineTo(headX + c * (hr + 6), hy + s * (hr + 6) * 0.8)
          .stroke({ width: 2.0, color: 0xe9d5ff, alpha: 0.92, cap: 'round' });
      }
      if (jumps > 0) {
        // Mark of Ruin + Hunter's Sight: orbiting gold-violet brand ring.
        g.ellipse(headX, hy, hr + 5, (hr + 5) * 0.46).stroke({ width: 1.3, color: 0xfef08a, alpha: 0.7 });
      }
    }
  }
  // Hang-Time Anchor: suspended enemies hang inside an indigo stasis ring tethered to their shadow.
  if (enemy.state === 'alive' && enemy.hangTimeTimer > 0) {
    const pulse = 0.72 + Math.sin(timeSec * 15 + enemy.id) * 0.28;
    const midY = neckY + 14 * hs;
    g.ellipse(0, midY, 24 * ws, 8.5).stroke({ width: 2.2, color: 0x818cf8, alpha: 0.78 * pulse });
    g.ellipse(0, midY, 15 * ws, 5.2).stroke({ width: 1.2, color: 0xc7d2fe, alpha: 0.55 });
    if (enemy.z > 4) {
      const drop = enemy.z;
      g.moveTo(0, hipY + 6)
        .lineTo(0, drop)
        .stroke({ width: 1.6, color: 0x818cf8, alpha: 0.45, cap: 'round' });
      g.ellipse(0, drop, 15, 7).stroke({ width: 1.8, color: 0xa5b4fc, alpha: 0.62 * pulse });
      g.moveTo(0, drop - 8)
        .lineTo(4, drop - 3)
        .lineTo(0, drop + 2)
        .lineTo(-4, drop - 3)
        .closePath()
        .fill({ color: 0xc7d2fe, alpha: 0.82 });
    }
    const cy = headY - headR - 15;
    g.circle(headX, cy, 7).stroke({ width: 1.5, color: 0x818cf8, alpha: 0.65 });
    // Sweep exactly one revolution over this suspension's rank-scaled duration
    // (stored at trigger time), falling back to the base duration for any
    // enemy suspended before that field existed.
    const hangDuration = enemy.hangTimeDuration > 0 ? enemy.hangTimeDuration : HANG_TIME_DURATION;
    const hangProgress = Math.max(0, Math.min(1, 1 - enemy.hangTimeTimer / hangDuration));
    const hand = -Math.PI * 0.5 + hangProgress * Math.PI * 2;
    g.moveTo(headX, cy)
      .lineTo(headX + Math.cos(hand) * 5, cy + Math.sin(hand) * 5)
      .stroke({ width: 1.6, color: 0xe0e7ff, alpha: 0.92, cap: 'round' });
  } else if (enemy.state === 'alive' && enemy.hangTimeArmed && enemy.z > 8) {
    const ay = headY - headR - 12 + Math.sin(timeSec * 10 + enemy.id) * 1.5;
    g.moveTo(headX, ay - 4)
      .lineTo(headX + 3.4, ay)
      .lineTo(headX, ay + 4)
      .lineTo(headX - 3.4, ay)
      .closePath()
      .stroke({ width: 1.4, color: 0x818cf8, alpha: 0.75 });
  }
  // Hangfire: enemies frozen at the apex of a launch tremble inside a gold-orange ember ring.
  if (enemy.state === 'alive' && (enemy.maulHang ?? 0) > 0 && enemy.z > 5) {
    const up = 0.7 + Math.sin(timeSec * 20 + enemy.id) * 0.3;
    const ringY = neckY + 14 * hs;
    g.ellipse(0, ringY, 23 * ws, 8.5).stroke({ width: 2.2, color: 0xffd166, alpha: 0.8 * up });
    g.ellipse(0, ringY, 14 * ws, 5.2).stroke({ width: 1.3, color: 0xff7a18, alpha: 0.62 });
    if (enemy.z > 4) {
      const drop = enemy.z;
      g.moveTo(0, hipY + 5)
        .lineTo(0, drop)
        .stroke({ width: 1.4, color: 0xff7a18, alpha: 0.4, cap: 'round' });
      g.ellipse(0, drop, 16, 8).stroke({ width: 1.8, color: 0xffd166, alpha: 0.55 * up });
    }
    for (let k = 0; k < 3; k++) {
      const a = timeSec * 4 + (k * Math.PI * 2) / 3;
      const ex = Math.cos(a) * 15 * ws;
      const ey = neckY + 10 * hs + Math.sin(a) * 5;
      g.moveTo(ex, ey - 3)
        .lineTo(ex + 2, ey)
        .lineTo(ex, ey + 3)
        .lineTo(ex - 2, ey)
        .closePath()
        .fill({ color: 0xfef08a, alpha: 0.85 * up });
    }
  }
  // Zero-G Biwa floating musical wave rings on levitated enemies.
  if (enemy.state === 'alive' && enemy.floatTime > 0) {
    const wv = Math.sin(timeSec * 12 + enemy.id) * 2.5;
    g.ellipse(0, -6 + wv, 22, 9).stroke({ width: 1.8, color: 0xc4b5fd, alpha: 0.78 });
    g.ellipse(0, -16 - wv, 15, 6).stroke({ width: 1.3, color: 0xe9d5ff, alpha: 0.58 });
  }
  // Crimson Needle persistent bleed skewers & dripping droplets (1..5 visible).
  if (enemy.state === 'alive' && enemy.bleedStacks > 0) {
    const needles = Math.min(5, enemy.bleedStacks);
    for (let i = 0; i < needles; i++) {
      const a = -0.85 + (i - (needles - 1) * 0.5) * 0.48;
      const nx = neckX + Math.sin(a) * 10 * ws;
      const ny = neckY + 7 + (i % 2) * 5;
      const dx = Math.cos(a + 0.4) * 10;
      const dy = Math.sin(a + 0.4) * 6;
      g.moveTo(nx - dx, ny - dy)
        .lineTo(nx + dx * 0.55, ny + dy * 0.55)
        .stroke({ width: 2.0, color: 0xef4444, alpha: 0.94, cap: 'round' });
      g.circle(nx - dx, ny - dy, 1.8).fill({ color: 0xfca5a5, alpha: 0.92 });
    }
    const dropPhase = (timeSec * 2.8 + enemy.id * 0.31) % 1;
    g.circle(neckX + Math.sin(enemy.id) * 5, neckY + 12 + dropPhase * 16, 2.2 * (1 - dropPhase * 0.4)).fill({
      color: 0xdc2626,
      alpha: (1 - dropPhase) * 0.88,
    });
  }
  if (enemy.state === 'alive') {
    const slowPct = Math.max(
      enemy.slowTimer > 0 ? Math.max(0.3, enemy.slowStrength) : 0,
      Math.min(5, enemy.pinStacks) * 0.08,
    );
    if (slowPct > 0) {
      const ringPulse = 0.62 + Math.sin(timeSec * 9 + enemy.id) * 0.14;
      g.ellipse(0, 0, 18 + slowPct * 14, 9 + slowPct * 7).stroke({
        width: 1.8 + slowPct * 2.2,
        color: enemy.slowTimer > 0 ? 0x67e8f9 : 0x2dd4bf,
        alpha: Math.min(0.95, ringPulse + slowPct * 0.35),
      });
      if (enemy.slowTimer > 0) {
        g.ellipse(0, 0, 12, 6).stroke({ width: 1.2, color: 0xbae6fd, alpha: 0.46 * ringPulse });
      }
      // Frostfall Ring: ice crystals orbit slowed enemies while the mutation is owned.
      if (frostfall && enemy.slowTimer > 0) {
        const fPulse = 0.7 + Math.sin(timeSec * 11 + enemy.id) * 0.25;
        for (let k = 0; k < 3; k++) {
          const a = timeSec * 1.7 + (k * Math.PI * 2) / 3 + enemy.id;
          const fx = neckX + Math.cos(a) * 15 * ws;
          const fy = neckY + 2 + Math.sin(a) * 9 * hs;
          const r = 3.2 + Math.sin(timeSec * 9 + k) * 0.6;
          g.moveTo(fx - r, fy)
            .lineTo(fx + r, fy)
            .moveTo(fx, fy - r)
            .lineTo(fx, fy + r)
            .moveTo(fx - r * 0.7, fy - r * 0.7)
            .lineTo(fx + r * 0.7, fy + r * 0.7)
            .moveTo(fx + r * 0.7, fy - r * 0.7)
            .lineTo(fx - r * 0.7, fy + r * 0.7)
            .stroke({ width: 1.1, color: 0xbae6fd, alpha: 0.62 * fPulse, cap: 'round' });
        }
      }
    }
    // Burning flame wisps & Wildfire Talisman heat-contagion aura (single merged pass).
    if (enemy.burnTimer > 0) {
      const fl = 0.72 + Math.sin(timeSec * 22 + enemy.id) * 0.28;
      if (showWildfireAura) {
        const auraR = enemy.radius + 22;
        g.ellipse(0, 0, auraR, auraR * 0.5).stroke({ width: 1.8, color: 0xf97316, alpha: 0.48 * fl });
      }
      for (let f = 0; f < 4; f++) {
        const phase = (timeSec * 3.8 + f * 0.25 + enemy.id * 0.13) % 1;
        const fx = Math.sin(timeSec * 9 + f * 1.9 + enemy.id) * (8 + (f % 2) * 3) * ws;
        const fy = -8 - phase * 34 * hs;
        const fr = Math.max(1.4, (4.6 - phase * 2.8) * (f === 0 ? 1.15 : 0.9));
        g.poly([fx, fy - fr * 1.2, fx + fr * 0.75, fy, fx, fy + fr * 0.9, fx - fr * 0.75, fy]).fill({
          color: f === 0 ? 0xfef08a : f % 2 === 0 ? 0xfbbf24 : 0xf97316,
          alpha: (1 - phase) * 0.9,
        });
      }
    }
    // Seismic Anvil airborne vulnerability marker (+40% damage from all sources)
    if (showAirborneVuln && isAirborne(enemy)) {
      const vy = headY - headR - 10 + Math.sin(timeSec * 18) * 2;
      g.moveTo(headX - 6, vy - 3)
        .lineTo(headX, vy + 3)
        .lineTo(headX + 6, vy - 3)
        .stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.92, cap: 'round' });
    }
    // Enfeebling Edge hit cadence chevrons
    if (enemy.weakenStacks > 0) {
      const y = headY - headR - 6;
      for (let i = 0; i < enemy.weakenStacks; i++) {
        const x = headX + (i - (enemy.weakenStacks - 1) / 2) * 8;
        g.moveTo(x - 3, y - 2)
          .lineTo(x, y + 1)
          .lineTo(x + 3, y - 2)
          .stroke({ width: 2.4, color: 0xb794ff });
      }
    }
    // Enfeebling Edge magnitude: violet fracture aura + orbiting broken-chain links.
    if (enemy.weakenTimer > 0 && enemy.weakenPower > 0) {
      const wp = Math.min(3, Math.max(1, enemy.weakenPower));
      const wPulse = 0.7 + Math.sin(timeSec * 10 + enemy.id) * 0.25;
      g.ellipse(0, 0, enemy.radius * (0.95 + wp * 0.08), enemy.radius * (0.46 + wp * 0.04)).stroke({
        width: 1.3 + wp * 0.35,
        color: 0xa78bfa,
        alpha: (0.24 + wp * 0.15) * wPulse,
      });
      for (let k = 0; k < wp; k++) {
        const a = timeSec * 1.3 + (k * Math.PI * 2) / wp + enemy.id * 0.5;
        const px = neckX + Math.cos(a) * 12 * ws;
        const py = neckY + 7 + Math.sin(a) * 5 * hs;
        g.moveTo(px - 3, py - 2)
          .lineTo(px + 3, py + 2)
          .moveTo(px + 3, py - 2)
          .lineTo(px - 3, py + 2)
          .stroke({ width: 1.4, color: 0xc4b5fd, alpha: 0.78 * wPulse, cap: 'round' });
      }
    }
    if (enemy.vitalityTimer > 0) {
      const x = headX + headR + 7;
      const y = headY - headR - 5 + Math.sin(timeSec * 7) * 1.5;
      const alpha = Math.min(1, enemy.vitalityTimer * 3);
      g.circle(x, y, 7).fill({ color: 0x064e3b, alpha }).stroke({ width: 1.5, color: 0x34d399, alpha });
      g.moveTo(x - 4, y)
        .lineTo(x + 4, y)
        .moveTo(x, y - 4)
        .lineTo(x, y + 4)
        .stroke({ width: 2.5, color: 0xa7f3d0, alpha });
    }
    if (enemy.stunTimer > 0) {
      const sy = headY - headR - 7;
      for (let s = 0; s < 3; s++) {
        const a = timeSec * 10 + s * ((Math.PI * 2) / 3);
        const sx = headX + Math.cos(a) * 11;
        const oy = sy + Math.sin(a) * 4;
        g.circle(sx, oy, 2.3).fill({ color: 0xfef08a, alpha: 0.96 });
      }
    }
    // Bounty Seal spinning target reticle above highest-HP marked enemy
    if (enemy.bountyTimer > 0) {
      const cy = headY - headR - 14 + Math.sin(timeSec * 6) * 2;
      const r = 10 + Math.sin(timeSec * 10) * 1.4;
      g.circle(headX, cy, r).stroke({ width: 2.0, color: 0xfbbf24, alpha: 0.95 });
      g.circle(headX, cy, r * 0.45).fill({ color: 0xf43f5e, alpha: 0.9 });
      for (let k = 0; k < 4; k++) {
        const a = timeSec * 2.4 + k * (Math.PI * 0.5);
        g.moveTo(headX + Math.cos(a) * (r * 0.65), cy + Math.sin(a) * (r * 0.65))
          .lineTo(headX + Math.cos(a) * (r + 5), cy + Math.sin(a) * (r + 5))
          .stroke({ width: 2.0, color: 0xfef08a, alpha: 0.95, cap: 'round' });
      }
      g.ellipse(0, 0, enemy.radius * 1.25, enemy.radius * 0.62).stroke({
        width: 2.4,
        color: 0xfbbf24,
        alpha: 0.72 + Math.sin(timeSec * 12) * 0.25,
      });
    }
    // Tether Pin: glowing teal pins stuck into the body + stored-damage core orb.
    if (enemy.pinStacks > 0) {
      const pins = Math.min(5, enemy.pinStacks);
      g.ellipse(hipX, hipY - 2, enemy.radius * 0.72, enemy.radius * 0.34).stroke({
        width: 1.4,
        color: 0x5eead4,
        alpha: 0.5 + pins * 0.07,
      });
      for (let i = 0; i < pins; i++) {
        const a = timeSec * 0.8 + (i / 5) * Math.PI * 2 + enemy.id * 0.7;
        const px = neckX + Math.cos(a) * (11 + i * 1.4) * ws;
        const py = neckY + 6 + Math.sin(a) * 6 * hs;
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        g.moveTo(px - nx * 8, py - ny * 4)
          .lineTo(px + nx * 5, py + ny * 2.5)
          .stroke({ width: 1.7, color: 0xccfbf1, alpha: 0.92, cap: 'round' });
        g.poly([
          px + nx * 7,
          py + ny * 3.5,
          px + nx * 3 - ny * 2.4,
          py + ny * 1.5 + nx * 1.3,
          px + nx * 3 + ny * 2.4,
          py + ny * 1.5 - nx * 1.3,
        ]).fill({ color: 0x5eead4, alpha: 0.95 });
      }
      if (enemy.pinDamage >= 1) {
        const coreR = (3.2 + Math.min(5, pins) * 0.8) * (0.82 + Math.sin(timeSec * 18 + enemy.id) * 0.18);
        g.circle(neckX, neckY + 5, coreR * 1.8).fill({ color: 0x5eead4, alpha: 0.2 });
        g.circle(neckX, neckY + 5, coreR).fill({ color: 0xfef08a, alpha: 0.75 });
        g.circle(neckX, neckY + 5, coreR * 0.45).fill({ color: 0xffffff, alpha: 0.95 });
      }
    }
  }

  // Small crisp HP bar above damaged Elites or configured heavy archetypes
  const arch = getEnemyArchetype(enemy.archetypeId);
  const ap = arch.appearance;
  if (enemy.state === 'alive' && !arch.boss && (enemy.isElite || (ap.showHpBarWhenDamaged && enemy.hp < enemy.maxHp))) {
    const elite = enemy.eliteModifier !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier] : undefined;
    const elite2 = enemy.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier2] : undefined;
    const bw = enemy.isElite ? (elite2 ? 54 : 44) : 32;
    const bh = 4.2;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const by = headY - headR - 14;
    g.rect(-bw * 0.5, by, bw, bh).fill({ color: 0x090b10, alpha: 0.82 });
    g.rect(-bw * 0.5, by, bw * ratio, bh).fill({
      color: enemy.hitFlashTimer > 0 ? 0xffffff : (elite?.ringColor ?? ap.accentColor),
      alpha: 0.96,
    });
    if (elite2) {
      // Greater Elite: secondary color strip under the health bar.
      g.rect(-bw * 0.5, by + bh, bw * ratio, 1.8).fill({
        color: enemy.hitFlashTimer > 0 ? 0xffffff : elite2.ringColor,
        alpha: 0.94,
      });
    }
    // Affix glyphs above the bar so players can read elite mechanics at a glance.
    if (enemy.isElite) {
      const iconY = by - 7;
      const count = elite2 ? 2 : 1;
      const primaryId = enemy.eliteModifier;
      const secondaryId = enemy.eliteModifier2;
      if (primaryId !== 'none') {
        drawEliteAffixIcon(
          g,
          -count * 4.5 + 4.5,
          iconY,
          primaryId,
          enemy.hitFlashTimer > 0 ? 0xffffff : ELITE_MODIFIERS[primaryId].ringColor,
          timeSec,
        );
      }
      if (secondaryId !== 'none' && elite2) {
        drawEliteAffixIcon(
          g,
          count * 4.5 - 4.5,
          iconY,
          secondaryId,
          enemy.hitFlashTimer > 0 ? 0xffffff : elite2.ringColor,
          timeSec,
        );
      }
    }
  }
}

function drawEliteAffixIcon(
  g: Graphics,
  x: number,
  y: number,
  id: Exclude<EliteModifierId, 'none'>,
  color: number,
  timeSec: number,
): void {
  const s = 4.2 + Math.sin(timeSec * 4 + x) * 0.4;
  switch (id) {
    case 'armored':
      g.moveTo(x - s, y - s * 0.9)
        .lineTo(x + s, y - s * 0.9)
        .lineTo(x + s * 0.75, y + s * 0.5)
        .lineTo(x, y + s * 1.1)
        .lineTo(x - s * 0.75, y + s * 0.5)
        .closePath()
        .fill({ color: 0x1f1a10, alpha: 0.9 })
        .stroke({ color, width: 1.4 });
      break;
    case 'explosive':
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.25 + Math.PI * 0.25;
        g.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s)
          .lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s)
          .stroke({ color, width: 1.5, cap: 'round' });
      }
      g.circle(x, y, 1.8).fill({ color: 0xfef08a, alpha: 0.95 });
      break;
    case 'warded':
      g.moveTo(x - s * 0.8, y + s * 0.7)
        .lineTo(x - s * 0.8, y - s * 0.3)
        .lineTo(x, y - s)
        .lineTo(x + s * 0.8, y - s * 0.3)
        .lineTo(x + s * 0.8, y + s * 0.7)
        .stroke({ color, width: 1.6, cap: 'round', join: 'round' });
      break;
    case 'stormbound':
      g.moveTo(x + s * 0.3, y - s * 1.1)
        .lineTo(x - s * 0.5, y)
        .lineTo(x + s * 0.35, y)
        .lineTo(x - s * 0.3, y + s * 1.1)
        .stroke({ color, width: 1.6, cap: 'round', join: 'round' });
      break;
    case 'frenzied':
      g.moveTo(x - s * 0.85, y - s * 0.7)
        .lineTo(x - s * 0.3, y + s * 0.8)
        .moveTo(x + s * 0.85, y - s * 0.7)
        .lineTo(x + s * 0.3, y + s * 0.8)
        .stroke({ color, width: 1.7, cap: 'round' });
      break;
    case 'warbanner':
      g.moveTo(x - s * 0.55, y + s * 1.05)
        .lineTo(x - s * 0.55, y - s * 1.05)
        .stroke({ color, width: 1.6, cap: 'round' });
      g.moveTo(x - s * 0.55, y - s * 1.0)
        .lineTo(x + s * 0.9, y - s * 0.45)
        .lineTo(x - s * 0.55, y + s * 0.1)
        .closePath()
        .fill({ color, alpha: 0.92 });
      break;
    case 'mitotic':
      g.circle(x - s * 0.55, y, s * 0.62).stroke({ color, width: 1.4 });
      g.circle(x + s * 0.55, y, s * 0.62).stroke({ color, width: 1.4 });
      g.circle(x, y, 1.1).fill({ color, alpha: 0.9 });
      break;
    case 'volatile':
      g.moveTo(x, y - s * 1.15)
        .lineTo(x + s * 0.34, y - s * 0.34)
        .lineTo(x + s * 1.1, y)
        .lineTo(x + s * 0.34, y + s * 0.34)
        .lineTo(x, y + s * 1.15)
        .lineTo(x - s * 0.34, y + s * 0.34)
        .lineTo(x - s * 1.1, y)
        .lineTo(x - s * 0.34, y - s * 0.34)
        .closePath()
        .fill({ color, alpha: 0.9 });
      break;
    case 'chilling':
      g.moveTo(x - s, y)
        .lineTo(x + s, y)
        .moveTo(x, y - s)
        .lineTo(x, y + s)
        .moveTo(x - s * 0.72, y - s * 0.72)
        .lineTo(x + s * 0.72, y + s * 0.72)
        .moveTo(x + s * 0.72, y - s * 0.72)
        .lineTo(x - s * 0.72, y + s * 0.72)
        .stroke({ color, width: 1.35, cap: 'round' });
      g.circle(x, y, 1.3).fill({ color: 0xf0fdff, alpha: 0.95 });
      break;
    default: {
      const exhaustive: never = id;
      void exhaustive;
      break;
    }
  }
}
