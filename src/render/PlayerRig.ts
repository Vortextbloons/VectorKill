import type { Graphics } from 'pixi.js';
import type { CharacterConfig, PlayerState } from '../data/types';
import { getWeaponConfig } from '../data/weapons';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';
import { getWeaponPresentation, type WeaponDrawContext, type WeaponHandOut } from './weaponPresentations';
import type { VerletHeadband } from './HeadbandRig';
import { jointOut, solveJoint2D, weaponDrawCtx, weaponHandOut } from './RigShared';

export interface PlayerPoseSnapshot {
  sx: number;
  sy: number;
  hipX: number;
  hipY: number;
  neckX: number;
  neckY: number;
  headX: number;
  headY: number;
  lKneeX: number;
  lKneeY: number;
  lFootX: number;
  lFootY: number;
  rKneeX: number;
  rKneeY: number;
  rFootX: number;
  rFootY: number;
  lElbowX: number;
  lElbowY: number;
  lHandX: number;
  lHandY: number;
  rElbowX: number;
  rElbowY: number;
  rHandX: number;
  rHandY: number;
}

export function drawPlayerAfterimage(
  g: Graphics,
  pose: PlayerPoseSnapshot,
  camOffsetX: number,
  camOffsetY: number,
  color: number,
  alpha: number,
): void {
  const ox = pose.sx - camOffsetX;
  const oy = pose.sy - camOffsetY;
  g.moveTo(ox + pose.hipX, oy + pose.hipY)
    .lineTo(ox + pose.lKneeX, oy + pose.lKneeY)
    .lineTo(ox + pose.lFootX, oy + pose.lFootY)
    .moveTo(ox + pose.hipX, oy + pose.hipY)
    .lineTo(ox + pose.rKneeX, oy + pose.rKneeY)
    .lineTo(ox + pose.rFootX, oy + pose.rFootY)
    .moveTo(ox + pose.hipX, oy + pose.hipY)
    .lineTo(ox + pose.neckX, oy + pose.neckY)
    .moveTo(ox + pose.neckX, oy + pose.neckY)
    .lineTo(ox + pose.lElbowX, oy + pose.lElbowY)
    .lineTo(ox + pose.lHandX, oy + pose.lHandY)
    .moveTo(ox + pose.neckX, oy + pose.neckY)
    .lineTo(ox + pose.rElbowX, oy + pose.rElbowY)
    .lineTo(ox + pose.rHandX, oy + pose.rHandY)
    .stroke({ width: 4.4, color, alpha: alpha * 0.72, cap: 'round', join: 'round' });

  g.circle(ox + pose.headX, oy + pose.headY, 7.6).fill({ color, alpha: alpha * 0.65 });
}

export function drawPlayerStickman(
  g: Graphics,
  player: PlayerState,
  char: CharacterConfig,
  headband: VerletHeadband,
  screenX: number,
  screenY: number,
  dt: number,
  timeSec: number,
  deathProgress: number,
  overrideAttackT = 0,
  overrideAttackAngle = 0,
  outPose?: PlayerPoseSnapshot,
  hasPhoenixAura = false,
  visualFlags = 0,
  weaponTint = 0,
): void {
  g.clear();
  g.rotation = 0;

  const isDead = deathProgress > 0;
  const presentation = getWeaponPresentation(char.weaponId);
  const isCharging = !!presentation.supportsChargePose && player.chargeTimer > 0 && player.chargeDuration > 0;
  const chargeP = isCharging ? Math.min(1, 1 - player.chargeTimer / player.chargeDuration) : 0;
  const duration = getWeaponConfig(char.weaponId).animation.attackDuration;
  const liveAtkT = player.attackPoseTimer > 0 ? Math.min(1, player.attackPoseTimer / duration) : 0;
  const attackT = isDead ? 0 : Math.max(liveAtkT, overrideAttackT);
  const attackAng = overrideAttackT > 0 ? overrideAttackAngle : player.attackPoseAngle;
  const backhand = (player.attackCounter & 1) === 1;

  // Keep the stride on the velocity axis even when auto-fire turns the upper body.
  const speed = Math.hypot(player.vx, player.vy);
  const gait = !isDead && speed > 0 ? player.speedRatio : 0;
  const travelX = speed > 0 ? ((player.vx - player.vy) * ISO_SCALE_X) / speed : 0;
  const travelY = speed > 0 ? ((player.vx + player.vy) * ISO_SCALE_Y) / speed : 0;
  const facingX = player.facingX - player.facingY;
  const walkDir = (gait > 0.08 ? travelX : facingX) >= 0 ? 1 : -1;
  const fScreenX = attackT > 0 && !isCharging ? Math.cos(attackAng) - Math.sin(attackAng) : facingX;
  const fDir = fScreenX >= 0 ? 1 : -1;
  const swing = Math.cos(player.stridePhase) * gait;
  const lift = Math.sin(player.stridePhase) * gait;
  const bob = Math.sin(timeSec * 3.6) * 1.3 * (1 - gait) + 2.4 * lift * lift - gait;
  const leanX = travelX * gait * 4;

  // Hit-recoil hunch when recently hurt
  const recoilT = !isDead && player.hitFlashTimer > 0 ? player.hitFlashTimer / 0.16 : 0;
  const recoilShift = recoilT > 0 ? -fDir * recoilT * 6.5 : 0;

  // Smooth collapse pose when defeated (0 -> kneel -> sprawl on ground)
  const fall = Math.min(1, deathProgress);
  const easeFall = fall < 0.35 ? (fall / 0.35) * 0.38 : 0.38 + ((fall - 0.35) / 0.65) * 0.62;
  const fallDir = -fDir;

  // Subtle squash-and-stretch on attack snap / stride
  const atkSquash = attackT > 0.4 ? (attackT - 0.4) * 0.25 : 0;
  const bodyHeightScale = isDead ? 1 - easeFall * 0.72 : 1 - atkSquash;

  const hipX = recoilShift * 0.5 + (isDead ? fallDir * easeFall * 8 : 0);
  const hipY = isDead ? -17 * (1 - easeFall * 0.8) - 2 : -18 - bob * bodyHeightScale;

  // Dynamic torso twist & lean into attack
  const atkDirX = Math.cos(attackAng) - Math.sin(attackAng);
  const atkDirY = (Math.cos(attackAng) + Math.sin(attackAng)) * 0.5;
  const atkLen = Math.hypot(atkDirX, atkDirY) || 1;
  const adx = atkDirX / atkLen;
  const ady = atkDirY / atkLen;

  const atkLeanX = attackT > 0 ? adx * (1 - Math.abs(attackT - 0.5) * 2) * 8 : 0;
  const neckX = isDead ? hipX + fallDir * easeFall * 22 : leanX + recoilShift + atkLeanX;
  const neckY = isDead ? hipY - 18 * (1 - easeFall * 0.88) : -37 * bodyHeightScale - bob * bodyHeightScale;
  const headX = isDead ? neckX + fallDir * easeFall * 8 : neckX + leanX * 0.25 + recoilShift * 0.3;
  const headY = isDead ? neckY - 8 * (1 - easeFall * 0.86) : neckY - 9.2;

  // Foot contact coincides with the step events at multiples of pi.
  const spread = walkDir * ((presentation.stanceWidth ?? 8) - gait * 5);
  const stepX = swing * travelX * 8;
  const stepY = swing * travelY * 7;
  const lFootX = isDead ? -11 * (0.6 + easeFall * 0.5) : -spread - stepX;
  const lFootY = -stepY - Math.max(0, lift) * 6;
  const rFootX = isDead ? 12 * (0.6 + easeFall * 0.45) : spread + stepX;
  const rFootY = stepY - Math.max(0, -lift) * 6;

  solveJoint2D(hipX, hipY, lFootX, lFootY, 10.5, 10.5, -walkDir, jointOut);
  const lKneeX = jointOut.x;
  const lKneeY = jointOut.y;

  solveJoint2D(hipX, hipY, rFootX, rFootY, 10.5, 10.5, -walkDir, jointOut);
  const rKneeX = jointOut.x;
  const rKneeY = jointOut.y;

  const sweepProg = 1 - attackT;
  const sweepArc = (backhand ? 1 : -1) * (sweepProg * 1.9 - 0.95);
  const baseAtkAngle = Math.atan2(ady, adx);
  const curAtkAngle = baseAtkAngle + sweepArc * 0.65;
  const reach = Math.min(1, attackT * 3);
  weaponDrawCtx.player = player;
  weaponDrawCtx.char = char;
  weaponDrawCtx.neckX = neckX;
  weaponDrawCtx.neckY = neckY;
  weaponDrawCtx.hipX = hipX;
  weaponDrawCtx.hipY = hipY;
  weaponDrawCtx.headX = headX;
  weaponDrawCtx.headY = headY;
  weaponDrawCtx.fDir = fDir;
  weaponDrawCtx.fallDir = fallDir;
  weaponDrawCtx.facingX = facingX;
  weaponDrawCtx.adx = adx;
  weaponDrawCtx.ady = ady;
  weaponDrawCtx.swing = swing;
  weaponDrawCtx.lift = lift;
  weaponDrawCtx.reach = reach;
  weaponDrawCtx.attackT = attackT;
  weaponDrawCtx.sweepProg = sweepProg;
  weaponDrawCtx.backhand = backhand;
  weaponDrawCtx.curAtkAngle = curAtkAngle;
  weaponDrawCtx.baseAtkAngle = baseAtkAngle;
  weaponDrawCtx.isCharging = isCharging;
  weaponDrawCtx.chargeP = chargeP;
  weaponDrawCtx.timeSec = timeSec;
  weaponDrawCtx.fall = fall;
  weaponDrawCtx.weaponTint = weaponTint;

  let lHandX: number, lHandY: number, rHandX: number, rHandY: number;
  if (isDead) {
    lHandX = neckX - fallDir * 10;
    lHandY = neckY + 8 * easeFall + 4;
    rHandX = neckX + fallDir * (14 + easeFall * 6);
    rHandY = neckY + 4 + easeFall * 4;
    weaponHandOut.aimAngle = 0;
    weaponHandOut.pull = 0;
  } else {
    presentation.computeHands(weaponDrawCtx, weaponHandOut);
    lHandX = weaponHandOut.lHandX;
    lHandY = weaponHandOut.lHandY;
    rHandX = weaponHandOut.rHandX;
    rHandY = weaponHandOut.rHandY;
  }
  weaponDrawCtx.lHandX = lHandX;
  weaponDrawCtx.lHandY = lHandY;
  weaponDrawCtx.rHandX = rHandX;
  weaponDrawCtx.rHandY = rHandY;
  weaponDrawCtx.aimAngle = weaponHandOut.aimAngle;
  weaponDrawCtx.pull = weaponHandOut.pull;

  solveJoint2D(neckX, neckY, lHandX, lHandY, 9.5, 9.5, fDir, jointOut);
  const lElbowX = jointOut.x;
  const lElbowY = jointOut.y;

  solveJoint2D(neckX, neckY, rHandX, rHandY, 10, 10.5, fDir, jointOut);
  const rElbowX = jointOut.x;
  const rElbowY = jointOut.y;

  if (outPose) {
    outPose.sx = screenX;
    outPose.sy = screenY;
    outPose.hipX = hipX;
    outPose.hipY = hipY;
    outPose.neckX = neckX;
    outPose.neckY = neckY;
    outPose.headX = headX;
    outPose.headY = headY;
    outPose.lKneeX = lKneeX;
    outPose.lKneeY = lKneeY;
    outPose.lFootX = lFootX;
    outPose.lFootY = lFootY;
    outPose.rKneeX = rKneeX;
    outPose.rKneeY = rKneeY;
    outPose.rFootX = rFootX;
    outPose.rFootY = rFootY;
    outPose.lElbowX = lElbowX;
    outPose.lElbowY = lElbowY;
    outPose.lHandX = lHandX;
    outPose.lHandY = lHandY;
    outPose.rElbowX = rElbowX;
    outPose.rElbowY = rElbowY;
    outPose.rHandX = rHandX;
    outPose.rHandY = rHandY;
  }

  const flash = player.hitFlashTimer > 0 && !isDead;
  const blinkAlpha = !isDead && player.invulnTimer > 0 && Math.floor(player.invulnTimer * 18) % 2 === 0 ? 0.55 : 1;
  const bodyCol = flash ? 0xffffff : isDead ? 0xd4d4d8 : char.bodyColor;
  const outCol = flash ? 0xffffff : char.outlineColor;

  // Diegetic ground aura rings (Momentum gauge + Slipstream / Wrath state)
  if (!isDead) {
    if (player.chargeTimer > 0 && player.chargeDuration > 0) {
      const cp = Math.min(1, 1 - player.chargeTimer / player.chargeDuration);
      const col = cp > 0.78 ? 0xfef08a : char.accentColor;
      const pulse = 0.8 + Math.sin(timeSec * 22) * 0.2;
      const shrinkR = 54 - cp * 28;
      g.ellipse(0, 0, shrinkR, shrinkR * 0.5).stroke({
        width: 2.2 + cp * 1.4,
        color: col,
        alpha: (0.42 + cp * 0.5) * pulse,
      });
      g.ellipse(0, 0, 22, 11).stroke({
        width: 1.8,
        color: 0xffffff,
        alpha: cp * 0.65,
      });
    }
    if (player.momentum > 0.12) {
      const m = player.momentum;
      const pulse = m >= 0.92 ? 0.8 + Math.sin(timeSec * 12) * 0.2 : 1;
      const rx = 18 + m * 10;
      const ry = 9 + m * 5;
      g.ellipse(0, 0, rx, ry).stroke({
        width: m >= 0.9 ? 2.4 : 1.7,
        color: player.slipstreamTimer > 0 ? 0x7dd3fc : char.accentColor,
        alpha: (0.16 + m * 0.42) * pulse,
      });
    }
    if (player.wrathBuffTimer > 0) {
      const wp = 0.72 + Math.sin(timeSec * 14) * 0.28;
      // Rising ember chevrons on flanks instead of a flat foot ellipse.
      for (let side = -1; side <= 1; side += 2) {
        const cy = -18 - ((timeSec * 22 + (side > 0 ? 8 : 0)) % 18);
        g.moveTo(side * 16 - 4, cy + 4)
          .lineTo(side * 16, cy - 2)
          .lineTo(side * 16 + 4, cy + 4)
          .stroke({ width: 2.2, color: 0xf97316, alpha: 0.72 * wp, cap: 'round', join: 'round' });
      }
    }
    if (player.slipstreamTimer > 0) {
      const sp = 0.76 + Math.sin(timeSec * 18) * 0.24;
      // Sweeping angled wind-streaks curving behind the player.
      for (let k = 0; k < 3; k++) {
        const off = -8 + k * 7;
        const len = 18 + (k % 2) * 8;
        g.moveTo(-fDir * 10, off - 6)
          .quadraticCurveTo(-fDir * (14 + len * 0.5), off - 10, -fDir * (12 + len), off - 4)
          .stroke({ width: 1.9, color: k === 1 ? 0xe0f2fe : 0x38bdf8, alpha: 0.65 * sp, cap: 'round' });
      }
    }
    if (player.shieldHp > 0) {
      const sa = 0.36 + Math.min(0.46, (player.shieldHp / Math.max(1, player.shieldMax)) * 0.46);
      if (visualFlags & 1) {
        // Jade Ward: orbiting octagonal emerald shield plates.
        for (let k = 0; k < 3; k++) {
          const a = timeSec * 2.1 + (k * Math.PI * 2) / 3;
          const px = Math.cos(a) * 24;
          const py = -18 + Math.sin(a) * 10;
          g.poly([px, py - 7, px + 5, py - 3, px + 5, py + 4, px, py + 7, px - 5, py + 4, px - 5, py - 3])
            .fill({ color: 0x10b981, alpha: 0.36 * sa })
            .stroke({ width: 1.8, color: 0x6ee7b7, alpha: 0.92 * sa });
        }
      } else {
        g.ellipse(0, -18, 24, 26.4).stroke({
          width: 1.8,
          color: 0x5eead4,
          alpha: sa * (0.85 + Math.sin(timeSec * 6) * 0.15),
        });
      }
    }
    if (player.staticCharge >= 1) {
      const sp = 0.72 + Math.sin(timeSec * 24) * 0.28;
      // Crackling jagged cyan lightning arcs dancing between the ankles.
      for (let k = 0; k < 3; k++) {
        const a = timeSec * 9 + k * 2.1;
        const ax = Math.cos(a) * 16;
        const ay = -4 + Math.sin(a) * 6;
        const bx = Math.cos(a + 1.4) * 18;
        const by = -14 + Math.sin(a + 1.4) * 8;
        const mx = (ax + bx) * 0.5 + Math.sin(timeSec * 45 + k * 3) * 6;
        const my = (ay + by) * 0.5 - 4;
        g.moveTo(ax, ay)
          .lineTo(mx, my)
          .lineTo(bx, by)
          .stroke({ width: 2.0, color: k === 0 ? 0xffffff : 0x7dd3fc, alpha: 0.85 * sp, cap: 'round', join: 'round' });
      }
    }
    if (player.adrenalineTimer > 0) {
      const ap = 0.75 + Math.sin(timeSec * 22) * 0.25;
      // Golden lightning veins crackling off shoulders.
      for (let side = -1; side <= 1; side += 2) {
        const j = Math.sin(timeSec * 38 + side) * 3;
        g.moveTo(side * 6, -34)
          .lineTo(side * 15, -26 + j)
          .lineTo(side * 22, -32 - j)
          .stroke({ width: 2.1, color: 0xfbbf24, alpha: 0.82 * ap, cap: 'round', join: 'round' });
      }
    }
    if (player.metronomeTimer > 0) {
      // Overhead ticking golden pendulum needle swinging in tempo.
      const swingA = Math.sin(timeSec * 14) * 0.7;
      const ox = 0;
      const oy = -64;
      const tx = ox + Math.sin(swingA) * 14;
      const ty = oy + Math.cos(swingA) * 11;
      g.moveTo(ox, oy).lineTo(tx, ty).stroke({ width: 2.0, color: 0xfef08a, alpha: 0.9, cap: 'round' });
      g.circle(tx, ty, 3.0).fill({ color: 0xfbbf24, alpha: 0.95 });
    }
    if (player.kineticCritReady) {
      // Stored Kinetic humming golden spark orbiting the weapon hand.
      const kp = 0.78 + Math.sin(timeSec * 26) * 0.22;
      g.circle(fDir * 14, -22, 6.5 * kp).fill({ color: 0xfef08a, alpha: 0.34 });
      g.circle(fDir * 14, -22, 3.0).fill({ color: 0xffffff, alpha: 0.98 });
    }
    if (visualFlags & 2) {
      // Endless Flow: 3 continuously orbiting violet wind-crescent blades during Flow State.
      for (let k = 0; k < 3; k++) {
        const a = timeSec * 5.2 + (k * Math.PI * 2) / 3;
        const bx = Math.cos(a) * 32;
        const by = -18 + Math.sin(a) * 14;
        const tx = -Math.sin(a) * 10;
        const ty = Math.cos(a) * 4.5;
        g.moveTo(bx - tx, by - ty)
          .quadraticCurveTo(bx * 1.16, by - 4, bx + tx, by + ty)
          .stroke({ width: 2.6, color: k % 2 === 0 ? 0xa78bfa : 0xe9d5ff, alpha: 0.85, cap: 'round' });
      }
    }
    if (visualFlags & 4) {
      // Overdraw active: shimmering emerald diamond glint at chest height.
      const op = 0.7 + Math.sin(timeSec * 14) * 0.3;
      g.ellipse(0, -24, 18, 8).stroke({ width: 1.4, color: 0x34d399, alpha: 0.45 * op });
    }
    // ---- Alternate Loadout Character Rig Visuals ----
    if (char.passive.id === 'shadow_echo') {
      // Kensei Shadow Echo: drifting violet-indigo spirit orbs + echo waist ring
      const beats = player.shadowEchoCount ?? 0;
      const eCol = beats === 2 ? 0xc084fc : 0x818cf8;
      const ep = 0.72 + Math.sin(timeSec * 7) * 0.22;
      g.ellipse(hipX, hipY + 4, 21, 9).stroke({ width: 1.6, color: eCol, alpha: 0.36 * ep });
      const orbCount = Math.max(2, beats + 1);
      for (let k = 0; k < orbCount; k++) {
        const a = timeSec * 2.8 + (k * Math.PI * 2) / orbCount;
        const ox = neckX - fDir * 8 + Math.cos(a) * 16;
        const oy = neckY + 2 + Math.sin(a * 1.4) * 7;
        g.moveTo(ox, oy - 6)
          .lineTo(ox + 4.5, oy)
          .lineTo(ox, oy + 6)
          .lineTo(ox - 4.5, oy)
          .closePath()
          .fill({ color: eCol, alpha: 0.85 })
          .stroke({ width: 1.0, color: 0xe0e7ff, alpha: 0.9 });
      }
    }
    if (char.abilities[0]?.id === 'backstep_fan') {
      // Yumi Backstep Fan: fanned teal spirit-feather shoulder wings + wind anklets
      const flap = Math.sin(timeSec * 5.5) * 2.2;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const sx = neckX + side * (5 + k * 2);
          const sy = neckY + 2 + k * 3;
          const ex = sx + side * (12 + k * 4.5);
          const ey = sy - (10 - k * 4) + flap * (k === 0 ? 1 : 0.6);
          g.moveTo(sx, sy)
            .quadraticCurveTo(sx + side * 7, sy - 6, ex, ey)
            .stroke({ width: 3.8 - k * 0.5, color: 0x064e3b, alpha: 0.88, cap: 'round' })
            .moveTo(sx, sy)
            .quadraticCurveTo(sx + side * 7, sy - 6, ex, ey)
            .stroke({ width: 2.0 - k * 0.3, color: k === 1 ? 0x6ee7b7 : 0x2dd4bf, alpha: 0.92, cap: 'round' });
        }
      }
      g.ellipse(lFootX, lFootY - 2, 5.5, 2.5).stroke({ width: 1.6, color: 0x2dd4bf, alpha: 0.85 });
      g.ellipse(rFootX, rFootY - 2, 5.5, 2.5).stroke({ width: 1.6, color: 0x2dd4bf, alpha: 0.85 });
    }
    if (char.abilities[0]?.id === 'afterburner_vault') {
      // Raigo Afterburner Vault: oversized twin downward jump-jet thruster pods + boot flames
      const flare = player.vaultActive ? 1.8 : 0.75 + Math.sin(timeSec * 28) * 0.25;
      for (const side of [-1, 1]) {
        const px = hipX + side * 14 - fDir * 4;
        const py = hipY - 8;
        g.moveTo(px, py)
          .lineTo(px + side * 3, py + 13)
          .stroke({ width: 8.5, color: 0x111827, cap: 'round' })
          .moveTo(px, py)
          .lineTo(px + side * 3, py + 12)
          .stroke({ width: 5.0, color: 0x64748b, cap: 'round' });
        // Pilot flame exhaust pointing straight downward
        const flameLen = (9 + Math.sin(timeSec * 36 + side) * 3) * flare;
        g.moveTo(px + side * 3, py + 13)
          .lineTo(px + side * 4, py + 13 + flameLen)
          .stroke({ width: 5.5, color: 0xff7a18, alpha: 0.78, cap: 'round' })
          .moveTo(px + side * 3, py + 13)
          .lineTo(px + side * 4, py + 13 + flameLen * 0.58)
          .stroke({ width: 2.6, color: 0xfef08a, alpha: 0.96, cap: 'round' });
      }
      g.circle(lFootX, lFootY - 2, 3.6).fill({ color: 0xff7a18, alpha: 0.82 });
      g.circle(rFootX, rFootY - 2, 3.6).fill({ color: 0xff7a18, alpha: 0.82 });
    }
    if (char.passive.id === 'refractive_overheat') {
      // Kyoka Refractive Overheat: dorsal thermal cooling radiator fins shifting color with heat band
      const band = player.thermalBand ?? 0;
      const heat = player.thermalHeat ?? 0;
      const finCol = player.thermalOverheated ? 0xf43f5e : band === 2 ? 0xd946ef : band === 1 ? 0x818cf8 : 0x22d3ee;
      const glowPulse = 0.75 + Math.sin(timeSec * (8 + heat * 0.16)) * 0.25;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const bx = neckX + side * (8 + k * 4);
          const by = neckY + 1 + k * 5;
          const tx = bx + side * (9 + k * 3);
          const ty = by - (10 - k * 3);
          g.moveTo(bx, by)
            .lineTo(tx, ty)
            .stroke({ width: 4.8, color: 0x1e1b4b, cap: 'round' })
            .moveTo(bx, by)
            .lineTo(tx, ty)
            .stroke({ width: 2.2, color: finCol, alpha: glowPulse, cap: 'round' });
        }
      }
    }
    if (char.abilities[1]?.id === 'prism_conduit') {
      // Kyoka Prism Conduit: floating miniature crystalline tuning-fork spire over off-hand shoulder
      const bobF = Math.sin(timeSec * 4.2) * 3;
      const fx = neckX - fDir * 17;
      const fy = neckY - 12 + bobF;
      const fCol = 0x22d3ee;
      g.moveTo(fx, fy + 10)
        .lineTo(fx, fy + 3)
        .moveTo(fx - 4, fy + 3)
        .lineTo(fx + 4, fy + 3)
        .moveTo(fx - 4, fy + 3)
        .lineTo(fx - 4.5, fy - 7)
        .moveTo(fx + 4, fy + 3)
        .lineTo(fx + 4.5, fy - 7)
        .stroke({ width: 3.4, color: 0x1e1b4b, cap: 'round' })
        .moveTo(fx, fy + 10)
        .lineTo(fx, fy + 3)
        .moveTo(fx - 4, fy + 3)
        .lineTo(fx - 4.5, fy - 7)
        .moveTo(fx + 4, fy + 3)
        .lineTo(fx + 4.5, fy - 7)
        .stroke({ width: 1.5, color: fCol, cap: 'round' });
      g.circle(fx, fy - 2, 2.2).fill({ color: 0xffffff, alpha: 0.95 });
    }
    // Phoenix Ember active aura while revive is ready
    if (hasPhoenixAura) {
      const fp = 0.72 + Math.sin(timeSec * 12) * 0.28;
      g.ellipse(0, 0, 29, 14.5).stroke({ width: 2.4, color: 0xf97316, alpha: 0.62 * fp });
      g.ellipse(0, -18, 22, 26).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.22 * fp });
      for (let w = 0; w < 2; w++) {
        const s = w === 0 ? -1 : 1;
        const flap = Math.sin(timeSec * 7 + w * 0.4) * 5;
        g.moveTo(s * 6, -28)
          .quadraticCurveTo(s * 22, -40 + flap, s * 28, -22 + flap)
          .stroke({ width: 3.0, color: 0xf97316, alpha: 0.42 * fp, cap: 'round' })
          .moveTo(s * 6, -28)
          .quadraticCurveTo(s * 18, -36 + flap, s * 22, -24 + flap)
          .stroke({ width: 1.6, color: 0xfef08a, alpha: 0.55 * fp, cap: 'round' });
      }
    }
    // Blood Tether overcharge orbs (1..3 orbiting crimson droplets showing ready stacks!)
    if (player.bloodOverchargeStacks > 0) {
      const n = player.bloodOverchargeStacks;
      const bp = 0.78 + Math.sin(timeSec * 16) * 0.22;
      g.ellipse(0, 0, 24 + n * 2.5, 12 + n * 1.2).stroke({
        width: 2.2,
        color: 0xf43f5e,
        alpha: 0.55 * bp,
      });
      for (let k = 0; k < n; k++) {
        const a = timeSec * 4.8 + (k * Math.PI * 2) / n;
        const ox = Math.cos(a) * 24;
        const oy = -20 + Math.sin(a) * 9;
        g.circle(ox, oy, 6.2).fill({ color: 0xf43f5e, alpha: 0.28 * bp });
        g.circle(ox, oy, 3.8).fill({ color: 0xf43f5e, alpha: 0.96 });
        g.circle(ox - 1, oy - 1, 1.6).fill({ color: 0xffe4e6, alpha: 0.95 });
      }
    }
    // Riposte Arc skill buff: twin silver-cyan parry crescents orbit the weapon hand.
    if (player.riposteBuffTimer > 0) {
      const rp = 0.7 + Math.sin(timeSec * 20) * 0.3;
      for (let k = 0; k < 2; k++) {
        const a = timeSec * 5 + k * Math.PI;
        g.moveTo(rHandX - Math.cos(a) * 11, rHandY - Math.sin(a) * 7)
          .quadraticCurveTo(
            rHandX + Math.cos(a + 0.8) * 15,
            rHandY + Math.sin(a + 0.8) * 8 - 4,
            rHandX + Math.cos(a) * 11,
            rHandY + Math.sin(a) * 7,
          )
          .stroke({ width: 2.2, color: k === 0 ? 0x7dd3fc : 0xe2e8f0, alpha: 0.75 * rp, cap: 'round' });
      }
    }
    // Skirmisher Eye skill buff: floating emerald hawk-eye mark + heel speed streaks.
    if (player.skirmisherBuffTimer > 0) {
      const sp = 0.72 + Math.sin(timeSec * 14) * 0.28;
      const ey = headY - 20;
      g.moveTo(headX - 7, ey)
        .quadraticCurveTo(headX, ey - 5, headX + 7, ey)
        .quadraticCurveTo(headX, ey + 5, headX - 7, ey)
        .closePath()
        .stroke({ width: 1.7, color: 0x34d399, alpha: 0.85 * sp });
      g.circle(headX, ey, 2.2).fill({ color: 0xa7f3d0, alpha: 0.95 });
      for (let k = 0; k < 2; k++) {
        const x = -fDir * (22 + k * 7);
        g.moveTo(x, -12 + k * 5)
          .lineTo(x - fDir * 7, -12 + k * 5)
          .stroke({ width: 1.8, color: 0x6ee7b7, alpha: 0.5 * sp, cap: 'round' });
      }
    }
    // Crimson Price skill buff: crimson ring + rising blood embers while the sacrifice empowers hits.
    if (player.crimsonPriceTimer > 0) {
      const cp = 0.7 + Math.sin(timeSec * 18) * 0.3;
      g.ellipse(0, 0, 26 + Math.sin(timeSec * 10) * 2, 13).stroke({
        width: 2.2,
        color: 0xf43f5e,
        alpha: 0.62 * cp,
      });
      for (let k = 0; k < 3; k++) {
        const ph = (timeSec * 1.5 + k * 0.33) % 1;
        const ex = (k - 1) * 9 + Math.sin(timeSec * 12 + k) * 2;
        const ey = -6 - ph * 32;
        g.moveTo(ex, ey - 4)
          .lineTo(ex + 2.6, ey)
          .lineTo(ex, ey + 3)
          .lineTo(ex - 2.6, ey)
          .closePath()
          .fill({ color: k === 1 ? 0xfecdd3 : 0xf43f5e, alpha: (1 - ph) * 0.8 * cp });
      }
    }
  }

  // Update Verlet twin headband anchored at back of head with velocity coupling
  const velSX = (player.vx - player.vy) * 0.85;
  const velSY = (player.vx + player.vy) * 0.42;
  const hbAnchorX = screenX + headX - (isDead ? fallDir * 4 : fDir * 5);
  const hbAnchorY = screenY + headY - 1.5;
  headband.update(hbAnchorX, hbAnchorY, fScreenX, velSX, velSY, dt);

  // Draw headband trailing behind body (when weapon presentation uses it)
  weaponDrawCtx.blinkAlpha = blinkAlpha;
  weaponDrawCtx.bodyCol = bodyCol;
  weaponDrawCtx.outCol = outCol;
  if (presentation.drawsHeadband) {
    headband.draw(g, screenX, screenY, char.headbandColor, char.headbandTipColor, blinkAlpha * 0.96);
  }

  // Back accessory silhouette delegated to the weapon presentation registry
  if (!isDead) {
    presentation.drawBackAccessory(g, weaponDrawCtx);
  }

  // Outline pass (thick crisp silhouette)
  const outW = presentation.outlineWidth;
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
    .stroke({ width: outW, color: outCol, alpha: blinkAlpha, cap: 'round', join: 'round' });

  // Inner ivory stickman body pass
  const bodyW = presentation.bodyWidth;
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
    .stroke({ width: bodyW, color: bodyCol, alpha: blinkAlpha, cap: 'round', join: 'round' });

  // Crisp crimson sash waist accent
  if (!flash) {
    g.moveTo(hipX - 4.5, hipY + 0.5)
      .lineTo(hipX + 4.5, hipY + 0.5)
      .stroke({ width: 3.4, color: char.headbandColor, alpha: blinkAlpha * 0.92, cap: 'round' });
  }

  // Head
  g.circle(headX, headY, 8.3)
    .fill({ color: bodyCol, alpha: blinkAlpha })
    .stroke({ width: 2.2, color: outCol, alpha: blinkAlpha });

  // Red headband brow band
  g.moveTo(headX - 7.5, headY - 1.5)
    .lineTo(headX + 7.5, headY - 1.5)
    .stroke({
      width: 3.4,
      color: flash ? 0xffffff : char.headbandColor,
      alpha: blinkAlpha,
      cap: 'round',
    });

  // Subtle glowing focus eye dot
  if (!flash && !isDead) {
    g.circle(headX + fDir * 3.2, headY + 1.2, 1.5).fill({
      color: player.wrathBuffTimer > 0 ? 0xf97316 : char.accentColor,
      alpha: blinkAlpha * 0.95,
    });
  }

  presentation.drawBodyOverlay?.(g, weaponDrawCtx);

  if (isDead) {
    presentation.drawDroppedWeapon(g, weaponDrawCtx);
  } else {
    presentation.drawWeapon(g, weaponDrawCtx);
  }
}
