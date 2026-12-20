import type { Graphics } from 'pixi.js';
import type { CharacterConfig, Enemy, PlayerState } from '../data/types';
import { ELITE_MODIFIERS, getEnemyArchetype, getEnemyAttack, orbitAngle } from '../data/enemies';
import { getWeaponConfig } from '../data/weapons';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';

const HEADBAND_NODES = 6;
const HEADBAND_SPACING = 6.2;
const HEADBAND_DRAG = 0.87;

// Shared scratch object for zero-allocation two-bone joint solving
const jointOut = { x: 0, y: 0 };

/**
 * Analytic 2D two-bone IK solver (writes knee/elbow position into `out`).
 * `bendSign` (+1 or -1) picks which side of the line A->B the joint bends toward.
 */
function solveJoint2D(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  len1: number,
  len2: number,
  bendSign: number,
  out: { x: number; y: number },
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const rawDist = Math.hypot(dx, dy);
  const maxDist = len1 + len2 - 0.01;
  const minDist = Math.abs(len1 - len2) + 0.01;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist || 0.001));

  // Law of cosines: projection along AB and perpendicular offset
  const along = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const hSq = len1 * len1 - along * along;
  const perp = Math.sqrt(hSq > 0 ? hSq : 0) * bendSign;

  const inv = rawDist > 0.001 ? 1 / rawDist : 1;
  const ux = rawDist > 0.001 ? dx * inv : 1;
  const uy = rawDist > 0.001 ? dy * inv : 0;

  out.x = ax + ux * along - uy * perp;
  out.y = ay + uy * along + ux * perp;
}

export class VerletHeadband {
  private readonly nx = new Float32Array(HEADBAND_NODES);
  private readonly ny = new Float32Array(HEADBAND_NODES);
  private readonly ox = new Float32Array(HEADBAND_NODES);
  private readonly oy = new Float32Array(HEADBAND_NODES);
  // Secondary shorter split tail for a flowing twin-ribbon silhouette
  private readonly bx = new Float32Array(HEADBAND_NODES - 1);
  private readonly by = new Float32Array(HEADBAND_NODES - 1);
  private readonly box = new Float32Array(HEADBAND_NODES - 1);
  private readonly boy = new Float32Array(HEADBAND_NODES - 1);
  private initialized = false;
  private windTime = 0;

  reset(anchorX: number, anchorY: number): void {
    for (let i = 0; i < HEADBAND_NODES; i++) {
      this.nx[i] = anchorX - i * HEADBAND_SPACING;
      this.ny[i] = anchorY + i * 0.6;
      this.ox[i] = this.nx[i]!;
      this.oy[i] = this.ny[i]!;
    }
    for (let i = 0; i < HEADBAND_NODES - 1; i++) {
      this.bx[i] = anchorX - i * (HEADBAND_SPACING * 0.9);
      this.by[i] = anchorY + 2 + i * 1.4;
      this.box[i] = this.bx[i]!;
      this.boy[i] = this.by[i]!;
    }
    this.initialized = true;
  }

  private stepRibbon(
    rx: Float32Array,
    ry: Float32Array,
    rox: Float32Array,
    roy: Float32Array,
    count: number,
    spacing: number,
    anchorX: number,
    anchorY: number,
    windX: number,
    windY: number,
    dt: number,
  ): void {
    rx[0] = anchorX;
    ry[0] = anchorY;
    rox[0] = anchorX;
    roy[0] = anchorY;

    const dtSq16 = dt * dt * 16;
    for (let i = 1; i < count; i++) {
      const cx = rx[i]!;
      const cy = ry[i]!;
      const vx = (cx - rox[i]!) * HEADBAND_DRAG;
      const vy = (cy - roy[i]!) * HEADBAND_DRAG;
      rox[i] = cx;
      roy[i] = cy;
      const wave = Math.sin(this.windTime * 11 - i * 0.9) * 14;
      rx[i] = cx + vx + windX * dtSq16;
      ry[i] = cy + vy + (windY + wave) * dtSq16;
    }

    // Distance constraints (3 relaxation passes)
    for (let iter = 0; iter < 3; iter++) {
      rx[0] = anchorX;
      ry[0] = anchorY;
      for (let i = 1; i < count; i++) {
        const px = rx[i - 1]!;
        const py = ry[i - 1]!;
        const cx = rx[i]!;
        const cy = ry[i]!;
        const dx = cx - px;
        const dy = cy - py;
        const dist = Math.hypot(dx, dy) || 0.001;
        const diff = (dist - spacing) / dist;
        if (i === 1) {
          rx[i] = cx - dx * diff;
          ry[i] = cy - dy * diff;
        } else {
          rx[i - 1] = px + dx * diff * 0.3;
          ry[i - 1] = py + dy * diff * 0.3;
          rx[i] = cx - dx * diff * 0.7;
          ry[i] = cy - dy * diff * 0.7;
        }
      }
    }
  }

  update(
    anchorX: number,
    anchorY: number,
    facingScreenX: number,
    velScreenX: number,
    velScreenY: number,
    dt: number,
  ): void {
    if (!this.initialized) {
      this.reset(anchorX, anchorY);
    }

    const safeDt = Math.min(0.04, Math.max(0.001, dt));
    this.windTime += safeDt;
    const windDir = facingScreenX >= 0 ? -1 : 1;
    const windX = windDir * (28 + Math.sin(this.windTime * 7.2) * 16) - velScreenX * 0.14;
    const windY = Math.cos(this.windTime * 9.5) * 10 - 2 - velScreenY * 0.1;

    this.stepRibbon(
      this.nx,
      this.ny,
      this.ox,
      this.oy,
      HEADBAND_NODES,
      HEADBAND_SPACING,
      anchorX,
      anchorY,
      windX,
      windY,
      safeDt,
    );
    this.stepRibbon(
      this.bx,
      this.by,
      this.box,
      this.boy,
      HEADBAND_NODES - 1,
      HEADBAND_SPACING * 0.88,
      anchorX,
      anchorY + 2,
      windX * 0.86,
      windY + 14,
      safeDt,
    );
  }

  private drawRibbon(
    g: Graphics,
    rx: Float32Array,
    ry: Float32Array,
    count: number,
    headScreenX: number,
    headScreenY: number,
    baseColor: number,
    tipColor: number,
    baseWidth: number,
    alpha: number,
  ): void {
    for (let i = 0; i < count - 1; i++) {
      const t = i / (count - 1);
      const width = baseWidth * (1 - t * 0.68);
      const col = i >= count - 2 ? tipColor : baseColor;
      const ax = rx[i]! - headScreenX;
      const ay = ry[i]! - headScreenY;
      const bx = rx[i + 1]! - headScreenX;
      const by = ry[i + 1]! - headScreenY;

      g.moveTo(ax, ay)
        .lineTo(bx, by)
        .stroke({ width, color: col, alpha, cap: 'round', join: 'round' });
    }
  }

  draw(
    g: Graphics,
    headScreenX: number,
    headScreenY: number,
    baseColor: number,
    tipColor: number,
    alpha = 0.96,
  ): void {
    this.drawRibbon(
      g,
      this.bx,
      this.by,
      HEADBAND_NODES - 1,
      headScreenX,
      headScreenY,
      baseColor,
      tipColor,
      4.1,
      alpha * 0.82,
    );
    this.drawRibbon(
      g,
      this.nx,
      this.ny,
      HEADBAND_NODES,
      headScreenX,
      headScreenY,
      baseColor,
      tipColor,
      5.5,
      alpha,
    );
  }
}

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
): void {
  g.clear();
  g.rotation = 0;

  const isDead = deathProgress > 0;
  const bow = char.weaponId === 'spirit_bow';
  const isCharging = bow && player.chargeTimer > 0 && player.chargeDuration > 0;
  const chargeP = isCharging ? Math.min(1, 1 - player.chargeTimer / player.chargeDuration) : 0;
  const duration = getWeaponConfig(char.weaponId).animation.attackDuration;
  const liveAtkT = player.attackPoseTimer > 0 ? Math.min(1, player.attackPoseTimer / duration) : 0;
  const attackT = isDead ? 0 : Math.max(liveAtkT, overrideAttackT);
  const attackAng = overrideAttackT > 0 ? overrideAttackAngle : player.attackPoseAngle;
  const backhand = (player.attackCounter & 1) === 1;

  // Keep the stride on the velocity axis even when auto-fire turns the upper body.
  const speed = Math.hypot(player.vx, player.vy);
  const gait = !isDead && speed > 0 ? player.speedRatio : 0;
  const travelX = speed > 0 ? (player.vx - player.vy) * ISO_SCALE_X / speed : 0;
  const travelY = speed > 0 ? (player.vx + player.vy) * ISO_SCALE_Y / speed : 0;
  const facingX = player.facingX - player.facingY;
  const walkDir = (gait > 0.08 ? travelX : facingX) >= 0 ? 1 : -1;
  const fScreenX = attackT > 0 && !isCharging
    ? Math.cos(attackAng) - Math.sin(attackAng)
    : facingX;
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
  const neckX = isDead
    ? hipX + fallDir * easeFall * 22
    : leanX + recoilShift + atkLeanX;
  const neckY = isDead
    ? hipY - 18 * (1 - easeFall * 0.88)
    : -37 * bodyHeightScale - bob * bodyHeightScale;
  const headX = isDead
    ? neckX + fallDir * easeFall * 8
    : neckX + leanX * 0.25 + recoilShift * 0.3;
  const headY = isDead
    ? neckY - 8 * (1 - easeFall * 0.86)
    : neckY - 9.2;

  // Foot contact coincides with the step events at multiples of pi.
  const spread = walkDir * (8 - gait * 5);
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
  let lHandX: number, lHandY: number, rHandX: number, rHandY: number;
  let bowAngle = 0;
  let pull = 0;
  if (isDead) {
    lHandX = neckX - fallDir * 10;
    lHandY = neckY + 8 * easeFall + 4;
    rHandX = neckX + fallDir * (14 + easeFall * 6);
    rHandY = neckY + 4 + easeFall * 4;
  } else if (bow) {
    const carry = (fDir > 0 ? 0 : Math.PI) + fDir * (0.14 + lift * 0.06);
    const aim = isCharging
      ? Math.atan2((player.facingX + player.facingY) * ISO_SCALE_Y, facingX * ISO_SCALE_X)
      : baseAtkAngle;
    const draw = isCharging ? 1 : reach;
    bowAngle = carry + Math.atan2(Math.sin(aim - carry), Math.cos(aim - carry)) * draw;
    pull = isCharging ? 4.5 + chargeP * 13.5 : 3.5 + 7.5 * attackT;
    const nx = Math.cos(bowAngle);
    const ny = Math.sin(bowAngle);
    const extension = 15.5 + draw * 3 - swing * (1 - draw);
    const offset = fDir * (8 - draw * 2);
    rHandX = neckX + nx * extension - ny * offset;
    rHandY = neckY + ny * extension + nx * offset;
    // The string hand stays on the nock as the bow rotates and releases.
    lHandX = rHandX - nx * (16.5 + pull);
    lHandY = rHandY - ny * (16.5 + pull);
  } else {
    const carryX = fDir * (12.5 - swing * 3);
    const carryY = 9.5 + lift * 1.5;
    const freeX = -fDir * (7 - swing * 6);
    lHandX = neckX + freeX * (1 - reach) - adx * 14 * reach;
    lHandY = neckY + (11.5 - lift * 1.5) * (1 - reach) + 9 * reach;
    rHandX = neckX + carryX * (1 - reach) + Math.cos(curAtkAngle) * 20 * reach;
    rHandY = neckY + carryY * (1 - reach) + (Math.sin(curAtkAngle) * 15 + 1) * reach;
  }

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
  const blinkAlpha =
    !isDead && player.invulnTimer > 0 && Math.floor(player.invulnTimer * 18) % 2 === 0 ? 0.55 : 1;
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
      const wp = 0.65 + Math.sin(timeSec * 14) * 0.35;
      g.ellipse(0, 0, 26, 13).stroke({
        width: 2.2,
        color: 0xf97316,
        alpha: 0.55 * wp,
      });
    }
    if (player.shieldHp > 0) {
      const sr = 24;
      const sa = 0.3 + Math.min(0.45, (player.shieldHp / Math.max(1, player.shieldMax)) * 0.45);
      g.ellipse(0, -18, sr, sr * 1.1).stroke({
        width: 1.8,
        color: 0x5eead4,
        alpha: sa * (0.85 + Math.sin(timeSec * 6) * 0.15),
      });
    }
    if (player.staticCharge >= 1) {
      const sp = 0.72 + Math.sin(timeSec * 24) * 0.28;
      g.ellipse(0, 0, 22, 11).stroke({
        width: 2.0,
        color: 0x7dd3fc,
        alpha: 0.78 * sp,
      });
    }
    if (player.adrenalineTimer > 0) {
      const ap = 0.72 + Math.sin(timeSec * 20) * 0.28;
      g.ellipse(0, 0, 30, 15).stroke({
        width: 2.2,
        color: 0xfbbf24,
        alpha: 0.65 * ap,
      });
    }
    if (player.metronomeTimer > 0) {
      const mp = 0.68 + Math.sin(timeSec * 28) * 0.32;
      g.ellipse(0, 0, 21, 10.5).stroke({ width: 1.8, color: 0xfef08a, alpha: 0.55 * mp });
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
  }

  // Update Verlet twin headband anchored at back of head with velocity coupling
  const velSX = (player.vx - player.vy) * 0.85;
  const velSY = (player.vx + player.vy) * 0.42;
  const hbAnchorX = screenX + headX - (isDead ? fallDir * 4 : fDir * 5);
  const hbAnchorY = screenY + headY - 1.5;
  headband.update(hbAnchorX, hbAnchorY, fScreenX, velSX, velSY, dt);

  // Draw headband trailing behind body
  headband.draw(g, screenX, screenY, char.headbandColor, char.headbandTipColor, blinkAlpha * 0.96);

  // Back accessory silhouette: katana scabbard for melee, spirit quiver for archer
  if (!isDead) {
    const sx0 = neckX - fDir * 4;
    const sy0 = neckY + 5;
    const sx1 = hipX - fDir * 14;
    const sy1 = hipY + 9;
    if (bow) {
      g.moveTo(sx0 - fDir * 2, sy0 - 4)
        .lineTo(sx1, sy1)
        .stroke({ width: 5.5, color: 0x064e3b, alpha: blinkAlpha * 0.92, cap: 'round' })
        .moveTo(sx0 - fDir * 2, sy0 - 4)
        .lineTo(sx0 - fDir * 5, sy0 - 9)
        .moveTo(sx0, sy0 - 2)
        .lineTo(sx0 - fDir * 2, sy0 - 8)
        .stroke({ width: 1.8, color: 0x6ee7b7, alpha: blinkAlpha * 0.92, cap: 'round' });
    } else {
      g.moveTo(sx0, sy0)
        .lineTo(sx1, sy1)
        .stroke({ width: 3.4, color: 0x0f172a, alpha: blinkAlpha * 0.9, cap: 'round' })
        .moveTo(sx0, sy0)
        .lineTo(sx1, sy1)
        .stroke({ width: 1.3, color: char.headbandColor, alpha: blinkAlpha * 0.85, cap: 'round' });
    }
  }

  // Outline pass (thick crisp silhouette)
  const outW = 7.4;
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
  const bodyW = 4.3;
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

  // Signature weapon held in hand — katana for Kensei, recurve Spirit Bow for Yumi!
  if (isDead) {
    const dropT = Math.min(1, fall * 1.4);
    const dropX = fallDir * (22 + dropT * 24);
    const dropY = -Math.sin(dropT * Math.PI) * 28 - 2;
    const dropAng = dropT * Math.PI * 2.2 * fallDir + 0.25;
    const bx = dropX + Math.cos(dropAng) * 26;
    const by = dropY + Math.sin(dropAng) * 26;
    g.moveTo(dropX, dropY)
      .lineTo(bx, by)
      .stroke({ width: 3.2, color: char.accentColor, alpha: 0.78, cap: 'round' })
      .moveTo(dropX, dropY)
      .lineTo(bx, by)
      .stroke({ width: 1.5, color: 0xffffff, alpha: 0.95, cap: 'round' });
  } else if (bow) {
    const nx = Math.cos(bowAngle);
    const ny = Math.sin(bowAngle);
    const px = -ny;
    const py = nx;
    const halfH = 19;
    const midX = rHandX;
    const midY = rHandY;
    const tipTopX = lHandX + nx * pull + px * halfH;
    const tipTopY = lHandY + ny * pull + py * halfH;
    const tipBotX = lHandX + nx * pull - px * halfH;
    const tipBotY = lHandY + ny * pull - py * halfH;
    const stringMidX = lHandX;
    const stringMidY = lHandY;

    // Glowing bowstring
    g.moveTo(tipTopX, tipTopY)
      .lineTo(stringMidX, stringMidY)
      .lineTo(tipBotX, tipBotY)
      .stroke({
        width: isCharging ? 1.8 + chargeP * 1.2 : 1.6,
        color: isCharging && chargeP > 0.75 ? 0xfef08a : 0xecfdf5,
        alpha: blinkAlpha * 0.94,
      });

    // Recurve spirit bow limbs
    g.moveTo(tipTopX, tipTopY)
      .quadraticCurveTo(midX + px * 8, midY + py * 8, midX, midY)
      .quadraticCurveTo(midX - px * 8, midY - py * 8, tipBotX, tipBotY)
      .stroke({ width: 5.2, color: 0x064e3b, alpha: blinkAlpha, cap: 'round' })
      .moveTo(tipTopX, tipTopY)
      .quadraticCurveTo(midX + px * 8, midY + py * 8, midX, midY)
      .quadraticCurveTo(midX - px * 8, midY - py * 8, tipBotX, tipBotY)
      .stroke({
        width: isCharging ? 2.8 + chargeP * 1.4 : 2.6,
        color: isCharging && chargeP > 0.72 ? 0xfef08a : player.wrathBuffTimer > 0 ? 0xf97316 : char.accentColor,
        alpha: blinkAlpha,
        cap: 'round',
      });

    // Nocked glowing spirit arrow (+ swelling energy orb while charging!)
    const arrowTipX = midX + nx * (14 + pull * 0.32);
    const arrowTipY = midY + ny * (14 + pull * 0.32);
    g.moveTo(stringMidX, stringMidY)
      .lineTo(arrowTipX, arrowTipY)
      .stroke({
        width: isCharging ? 2.4 + chargeP * 2.4 : 2.1,
        color: isCharging && chargeP > 0.72 ? 0xfef08a : 0xecfdf5,
        alpha: blinkAlpha * 0.96,
        cap: 'round',
      });
    if (isCharging) {
      const orbR = 3.5 + chargeP * 7.5 + Math.sin(timeSec * 28) * 1.2;
      const orbCol = chargeP > 0.75 ? 0xfef08a : char.accentColor;
      g.circle(arrowTipX, arrowTipY, orbR * 1.6).fill({ color: orbCol, alpha: 0.25 + chargeP * 0.2 });
      g.circle(arrowTipX, arrowTipY, orbR).fill({ color: orbCol, alpha: 0.85 });
      g.circle(arrowTipX, arrowTipY, orbR * 0.48).fill({ color: 0xffffff, alpha: 0.98 });
    } else {
      g.circle(arrowTipX, arrowTipY, 2.5).fill({
        color: player.momentum > 0.9 ? 0xfef08a : char.accentColor,
        alpha: blinkAlpha,
      });
    }
  } else {
    const carryAngle = (fDir > 0 ? 0 : Math.PI) + fDir * (-0.42 + swing * 0.08);
    const delta = curAtkAngle - carryAngle;
    const bladeAngle = carryAngle + Math.atan2(Math.sin(delta), Math.cos(delta)) * reach;
    const bladeLen = 26 + reach * 7;
    const bx = rHandX + Math.cos(bladeAngle) * bladeLen;
    const by = rHandY + Math.sin(bladeAngle) * bladeLen;

    // Blade motion-blur trail crescent during active swing!
    if (attackT > 0.08) {
      const trailSpan = (backhand ? -1 : 1) * 1.25 * attackT;
      const startAng = bladeAngle - trailSpan;
      const segs = 7;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const a = startAng + u * trailSpan;
        const px = rHandX + Math.cos(a) * (bladeLen + 4);
        const py = rHandY + Math.sin(a) * (bladeLen + 4);
        if (s === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke({
        width: 8 * attackT,
        color: player.wrathBuffTimer > 0 ? 0xf97316 : char.accentColor,
        alpha: attackT * 0.55,
        cap: 'round',
        join: 'round',
      });
    }

    // Hilt + tsuba guard
    const guardX = rHandX + Math.cos(bladeAngle) * 3;
    const guardY = rHandY + Math.sin(bladeAngle) * 3;
    const gx = -Math.sin(bladeAngle) * 4.2;
    const gy = Math.cos(bladeAngle) * 4.2;
    g.moveTo(guardX - gx, guardY - gy)
      .lineTo(guardX + gx, guardY + gy)
      .stroke({ width: 2.2, color: 0xfbbf24, alpha: blinkAlpha, cap: 'round' });

    g.moveTo(guardX, guardY)
      .lineTo(bx, by)
      .stroke({
        width: attackT > 0 ? 4.2 : 3.0,
        color: player.wrathBuffTimer > 0 ? 0xf97316 : char.accentColor,
        alpha: blinkAlpha * 0.92,
        cap: 'round',
      })
      .moveTo(guardX, guardY)
      .lineTo(bx, by)
      .stroke({ width: 1.5, color: 0xffffff, alpha: blinkAlpha, cap: 'round' });
  }
}

export function drawEnemyStickman(
  g: Graphics,
  enemy: Enemy,
  timeSec: number,
  showWildfireAura = false,
  showAirborneVuln = false,
): void {
  g.clear();
  const arch = getEnemyArchetype(enemy.archetypeId);
  const attack = getEnemyAttack(arch, enemy.bossPhase, enemy.attackIndex);
  const elite = enemy.eliteModifier !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier] : undefined;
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
  let popScaleX = 1;
  let popScaleY = 1;
  if (enemy.spawnPopTimer > 0 && enemy.state === 'alive') {
    const p = 1 - enemy.spawnPopTimer / 0.26;
    const overshoot = p < 0.65 ? (p / 0.65) * 1.15 : 1.15 - ((p - 0.65) / 0.35) * 0.15;
    popScaleX = Math.max(0.05, overshoot);
    popScaleY = popScaleX;
  }

  // Squash & stretch impulse (volume-preserving)
  const sq = enemy.squash;
  const scaleX = popScaleX * (1 + sq * 0.34);
  const scaleY = popScaleY * (1 - sq * 0.28);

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
    g.moveTo(uX, uY).lineTo(nX, nY)
      .moveTo(nX, nY).lineTo(armLX, armLY)
      .moveTo(nX, nY).lineTo(armRX, armRY)
      .stroke({ width: baseW + 2.2, color: outlineCol, alpha: alpha * 0.85, cap: 'round', join: 'round' })
      .moveTo(uX, uY).lineTo(nX, nY)
      .moveTo(nX, nY).lineTo(armLX, armLY)
      .moveTo(nX, nY).lineTo(armRX, armRY)
      .stroke({ width: baseW, color: bodyCol, alpha, cap: 'round', join: 'round' });

    g.circle(hX, hY, headR)
      .fill({ color: bodyCol, alpha })
      .stroke({ width: 2.1, color: accentCol, alpha });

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
    g.moveTo(lX, lY).lineTo(f1X, f1Y)
      .moveTo(lX, lY).lineTo(f2X, f2Y)
      .stroke({ width: baseW + 2.2, color: outlineCol, alpha: alpha * 0.85, cap: 'round', join: 'round' })
      .moveTo(lX, lY).lineTo(f1X, f1Y)
      .moveTo(lX, lY).lineTo(f2X, f2Y)
      .stroke({ width: baseW, color: bodyCol, alpha, cap: 'round', join: 'round' });
    return;
  }

  g.scale.set(scaleX, scaleY);

  // Elite modifier floor aura ring
  if ((elite || arch.boss) && enemy.state === 'alive') {
    const pulse = 0.72 + Math.sin(timeSec * 8) * 0.28;
    const ringCol = elite?.ringColor ?? accentCol;
    g.ellipse(0, 0, enemy.radius * 1.15, enemy.radius * 0.58).stroke({
      width: 2.5,
      color: ringCol,
      alpha: 0.78 * pulse,
    });
    if (arch.boss) {
      for (let i = 0; i <= enemy.bossPhase; i++) {
        const radius = enemy.radius * (1.24 + i * 0.2);
        g.ellipse(0, 0, radius, radius * 0.5)
          .stroke({ width: 1.7, color: ringCol, alpha: pulse * 0.54 });
      }
    }
    if (elite?.guard && enemy.modifierTimer > elite.guard.opening) {
      const radius = enemy.radius + 9;
      const start = enemy.guardAngle - 1.1;
      for (let i = 0; i <= 8; i++) {
        const angle = start + i * 2.2 / 8;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        const sx = (x - y) * ISO_SCALE_X;
        const sy = (x + y) * ISO_SCALE_Y - 13;
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      }
      g.stroke({ width: 5, color: ringCol, alpha: 0.86 * pulse, cap: 'round' });
    }
  }

  const winding = enemy.aiPhase === 'windup';
  const acting = enemy.aiPhase === 'action';
  const recovering = enemy.aiPhase === 'recover';
  if (enemy.state === 'alive' && attack.kind === 'snipe' && (winding || recovering)) {
    const length = attack.shotRange!;
    const locked = enemy.aiTimer <= attack.lockTime!;
    const opacity = winding ? (locked ? 1 : 0.55) : Math.max(0, 1 - (attack.recover! - enemy.aiTimer) * 5);
    const tx = (enemy.aimX - enemy.aimY) * ISO_SCALE_X * length / scaleX;
    const ty = (enemy.aimX + enemy.aimY) * ISO_SCALE_Y * length / scaleY;
    const h = (enemy.z - 22) / scaleY;
    g.moveTo(0, h).lineTo(tx, ty + h).stroke({ color: ap.accentColor, width: winding ? 5 : 12, alpha: opacity * 0.32 });
    g.moveTo(0, h).lineTo(tx, ty + h).stroke({ color: winding && !locked ? ap.accentColor : 0xfff1e6, width: winding ? 1.6 : 4, alpha: opacity });
  }
  if (enemy.state === 'alive' && ((attack.kind === 'leap' && (winding || acting)) ||
      ((attack.kind === 'vortex' || attack.kind === 'rally') && winding))) {
    const beat = attack.kind === 'rally';
    const dx = beat ? 0 : enemy.aimX - enemy.x;
    const dy = beat ? 0 : enemy.aimY - enemy.y;
    const cx = (dx - dy) * ISO_SCALE_X / scaleX;
    const cy = ((dx + dy) * ISO_SCALE_Y + enemy.z) / scaleY;
    // A world-space circle projects to an ellipse with axes scaled by sqrt(2).
    const rx = attack.radius! * Math.SQRT2 * ISO_SCALE_X / scaleX;
    const ry = attack.radius! * Math.SQRT2 * ISO_SCALE_Y / scaleY;
    const remaining = Math.max(0, enemy.aiTimer / (acting ? attack.duration! : attack.windup!));
    const t = attack.kind === 'leap' && winding ? 1 : remaining;
    const tint = beat && enemy.attackIndex % 4 === 3 ? 0xff4628 : ap.accentColor;
    g.ellipse(cx, cy, rx, ry).fill({ color: tint, alpha: beat ? 0.035 : 0.14 })
      .stroke({ color: tint, width: 2.5, alpha: 0.86 });
    g.ellipse(cx, cy, rx * t, ry * t).stroke({ color: 0xffffff, width: 1.6, alpha: 0.72 });
    if (attack.kind === 'vortex') {
      const field = attack.fieldRadius! / attack.radius!;
      g.ellipse(cx, cy, rx * field, ry * field).stroke({ color: tint, width: 1.6, alpha: 0.48 });
      g.ellipse(cx, cy, 16, 8).fill(0x100823).stroke({ color: outlineCol, width: 2 });
      for (let i = 0; i < 18; i++) {
        const radius = ((timeSec * 0.84 + i / 18) % 1) * 2.2;
        const a = i * 2.094 + timeSec * 4 + radius;
        g.circle(cx + Math.cos(a) * rx * radius, cy + Math.sin(a) * ry * radius, 3.5 - radius)
          .fill({ color: outlineCol, alpha: 0.88 });
      }
    }
  }

  // Dash attack ground telegraph line pointing along locked lunge vector
  if (enemy.state === 'alive' && attack.kind === 'dash' && enemy.aiPhase === 'windup') {
    const length = enemy.speed * (attack.speedMult ?? 3) * (attack.duration ?? 0.3);
    const tx = (enemy.facingX - enemy.facingY) * ISO_SCALE_X * length / scaleX;
    const ty = (enemy.facingX + enemy.facingY) * ISO_SCALE_Y * length / scaleY;
    g.moveTo(0, 0)
      .lineTo(tx, ty)
      .stroke({ width: arch.boss ? 5 : 3.5, color: accentCol, alpha: 0.54 + Math.sin(timeSec * 36) * 0.22, cap: 'round' });
  }

  const isDying = enemy.state === 'dying';
  const isShatter = isDying && enemy.deathKind === 'shatter';
  const deathProgress = isDying
    ? 1 - Math.max(0, enemy.deathTimer / Math.max(0.01, enemy.deathMaxTime))
    : 0;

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

  // Crouch low on dash windup & slam recovery
  const crouch =
    ((attack.kind === 'dash' || attack.kind === 'leap' || attack.kind === 'snipe') && winding) || (attack.kind === 'leap' && recovering)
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
  const lFootX = isDying ? (-14 * ws + flail) : (-swing * 11 - 3.5) * ws;
  const lFootY = isDying ? (2 + Math.cos(deathProgress * 14) * 5) : -Math.max(0, -swing * 5.5) * hs;
  const rFootX = isDying ? (14 * ws - flail) : (swing * 11 + 3.5) * ws;
  const rFootY = isDying ? (-2 - Math.cos(deathProgress * 14) * 5) : -Math.max(0, swing * 5.5) * hs;

  const raiseArms = (attack.kind === 'slam' || attack.kind === 'hazard' ||
    attack.kind === 'rally' || attack.kind === 'vortex' ||
    (attack.kind !== 'burst' && (attack.projectileCount ?? 1) > 1)) && winding;
  const lHandX = isDying
    ? (neckX - 15 * ws - flail * 0.5)
    : (neckX - fDir * 9.5 + (raiseArms ? -6 : swing * 10)) * ws;
  const lHandY = isDying
    ? (neckY - 8 * hs + flail * 0.4)
    : raiseArms
      ? headY - 13
      : neckY + 11 * hs;
  const rHandX = isDying
    ? (neckX + 15 * ws + flail * 0.5)
    : (neckX + fDir * 10.5 + (raiseArms ? 6 : -swing * 10)) * ws;
  const rHandY = isDying
    ? (neckY - 9 * hs - flail * 0.4)
    : raiseArms
      ? headY - 13
      : neckY + 9 * hs;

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
  g.circle(headX, headY, headR)
    .fill({ color: bodyCol, alpha })
    .stroke({ width: 2.2, color: accentCol, alpha });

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
    g.moveTo(neckX - fDir * 5, y).lineTo(neckX + fDir * 30, y).stroke({ color: outlineCol, width: 5 });
    g.moveTo(neckX, y).lineTo(neckX + fDir * 36, y).stroke({ color: bodyCol, width: 3 });
    g.circle(neckX + fDir * 13, y - 4, 4).fill(bodyCol).stroke({ color: accentCol, width: 2 });
    g.circle(headX + fDir * 5, headY, winding ? 4 : 2.6).fill(accentCol);
  } else if (!isDying && attack.kind === 'burst') {
    g.moveTo(headX - 10, headY - 3).lineTo(headX + 10, headY - 3).stroke({ color: accentCol, width: 3 });
    for (let side = 0; side < 2; side++) {
      const x = side ? rHandX : lHandX;
      const y = side ? rHandY : lHandY;
      const kick = winding && enemy.shotsLeft < attack.projectileCount! && enemy.shotsLeft % 2 === side && enemy.aiTimer > 0.07;
      const tip = y + (recovering ? 10 : kick ? -6 : -2);
      g.moveTo(x, y + 3).lineTo(x, y - 2).lineTo(x + fDir * 12, tip).stroke({ color: accentCol, width: 4 });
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
      g.moveTo(lHandX + i * 3, lHandY).lineTo(lHandX + i * 4 - 4, lHandY + 10)
        .moveTo(rHandX + i * 3, rHandY).lineTo(rHandX + i * 4 + 4, rHandY + 10)
        .stroke({ color: accentCol, width: 1.9 });
    }
  } else if (!isDying && attack.kind === 'rally') {
    const x = hipX + fDir * 6;
    const y = hipY - 4;
    g.circle(x, y, 13).fill(bodyCol).stroke({ color: accentCol, width: 3 });
    g.circle(x, y, recovering ? 10 : 6).stroke({ color: outlineCol, width: 2 });
    g.moveTo(lHandX, lHandY).lineTo(winding ? lHandX - 5 : x - 4, winding ? lHandY - 10 : y)
      .moveTo(rHandX, rHandY).lineTo(winding ? rHandX + 5 : x + 4, winding ? rHandY - 10 : y)
      .stroke({ color: outlineCol, width: 2.6 });
  } else if (!isDying && attack.kind === 'vortex') {
    for (let i = 0; i < 3; i++) {
      g.ellipse(headX, headY - 11 - i * 5, 13 - i * 3, 3).stroke({ color: accentCol, width: 2 });
    }
    g.circle(hipX, hipY - 8, 6).fill(0x0a0718).stroke({ color: outlineCol, width: 2 });
  } else if (!isDying && attack.kind === 'orbit' && winding) {
    for (let i = 0; i < enemy.shotsLeft; i++) {
      const theta = orbitAngle(i, attack.projectileCount!, enemy.attackIndex);
      const x = Math.cos(theta) * attack.orbitRadius!;
      const y = Math.sin(theta) * attack.orbitRadius!;
      const sx = (x - y) * ISO_SCALE_X / scaleX;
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
      g.circle(tipX, tipY, enemy.aiPhase === 'windup' ? 3.4 : 1.8)
        .fill({ color: outlineCol, alpha });
    } else if (ap.headAccessory === 'halo') {
      const charging = enemy.aiPhase === 'windup';
      const orbit = timeSec * (charging ? 7 : 1.9) + enemy.id;
      const radius = headR * (charging ? 2.2 : 1.55);
      g.ellipse(headX, headY - headR, radius, radius * 0.48)
        .stroke({ width: 1.6, color: accentCol, alpha: alpha * 0.82 });
      for (let i = 0; i < 3; i++) {
        const theta = orbit + i * Math.PI * 2 / 3;
        g.circle(headX + Math.cos(theta) * radius, headY - headR + Math.sin(theta) * radius * 0.48, charging ? 3.4 : 2.1)
          .fill({ color: i === 0 ? outlineCol : accentCol, alpha });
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
          g.moveTo(sx * 23, sy * 23).lineTo(sx * range, sy * range)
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
        g.moveTo(ex - 9, ey).lineTo(ex + 9, ey)
          .moveTo(ex, ey - 6).lineTo(ex, ey + 6)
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
    }
    // Glowing eye dot
    g.circle(headX + fDir * 2.5, headY - 0.5, 2.0).fill({ color: accentCol, alpha });
  }

  drawEnemyStatus(g, enemy, timeSec, showWildfireAura, showAirborneVuln,
    headX, headY, headR, hipX, hipY, neckX, neckY, hs, ws);
}

export function drawEnemyStatus(
  g: Graphics, enemy: Enemy, timeSec: number, showWildfireAura: boolean, showAirborneVuln: boolean,
  headX: number, headY: number, headR: number, hipX: number, hipY: number,
  neckX: number, neckY: number, hs: number, ws: number,
): void {
  if (enemy.rallyTimer > 0 && enemy.state === 'alive') {
    const y = headY - headR - 7 - (timeSec * 18 % 6);
    g.moveTo(headX - 5, y).lineTo(headX, y - 5).lineTo(headX + 5, y)
      .stroke({ color: 0xff9a32, width: 2.5, alpha: Math.min(1, enemy.rallyTimer * 4) });
  }
  // Status indicators (Ruin Mark diamond above head, Snare frost ring under feet)
  if (enemy.state === 'alive' && enemy.markedTimer > 0) {
    const my = headY - headR - 12 + Math.sin(timeSec * 10) * 1.8;
    g.poly([headX, my - 6, headX + 4.5, my, headX, my + 6, headX - 4.5, my])
      .fill({ color: 0xf43f5e, alpha: 0.92 })
      .stroke({ width: 1, color: 0xffffff, alpha: 0.85 });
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
    }
    // Burning flame wisps & Wildfire Talisman heat-contagion aura
    if (enemy.burnTimer > 0) {
      const fl = 0.72 + Math.sin(timeSec * 22 + enemy.id) * 0.28;
      if (showWildfireAura) {
        const auraR = enemy.radius + 22;
        g.ellipse(0, 0, auraR, auraR * 0.5).stroke({ width: 1.8, color: 0xf97316, alpha: 0.48 * fl });
      }
      for (let f = 0; f < 3; f++) {
        const phase = (timeSec * 4.5 + f * 0.37 + enemy.id * 0.13) % 1;
        const fx = Math.sin(timeSec * 9 + f * 2.1 + enemy.id) * (7 + f * 2);
        const fy = -8 - phase * 32 * hs;
        const r = (4.2 - phase * 2.6) * (f === 0 ? 1.15 : 0.9);
        g.circle(fx, fy, Math.max(1.2, r)).fill({
          color: f === 0 ? 0xfef08a : 0xf97316,
          alpha: (1 - phase) * 0.86,
        });
      }
    }
    // Seismic Anvil airborne vulnerability marker (+40% damage from all sources)
    if (showAirborneVuln && enemy.z > 8) {
      const vy = headY - headR - 10 + Math.sin(timeSec * 18) * 2;
      g.moveTo(headX - 6, vy - 3)
        .lineTo(headX, vy + 3)
        .lineTo(headX + 6, vy - 3)
        .stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.92, cap: 'round' });
    }
    // Stunned orbiting spark stars (Ricochet Spurs shockwave)
    if (enemy.weakenStacks > 0) {
      const y = headY - headR - 6;
      for (let i = 0; i < enemy.weakenStacks; i++) {
        const x = headX + (i - (enemy.weakenStacks - 1) / 2) * 8;
        g.moveTo(x - 3, y - 2).lineTo(x, y + 1).lineTo(x + 3, y - 2)
          .stroke({ width: 2.4, color: 0xb794ff });
      }
    }
    if (enemy.vitalityTimer > 0) {
      const x = headX + headR + 7;
      const y = headY - headR - 5 + Math.sin(timeSec * 7) * 1.5;
      const alpha = Math.min(1, enemy.vitalityTimer * 3);
      g.circle(x, y, 7).fill({ color: 0x064e3b, alpha })
        .stroke({ width: 1.5, color: 0x34d399, alpha });
      g.moveTo(x - 4, y).lineTo(x + 4, y).moveTo(x, y - 4).lineTo(x, y + 4)
        .stroke({ width: 2.5, color: 0xa7f3d0, alpha });
    }
    if (enemy.stunTimer > 0) {
      const sy = headY - headR - 7;
      for (let s = 0; s < 3; s++) {
        const a = timeSec * 10 + s * (Math.PI * 2 / 3);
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
        const coreR =
          (3.2 + Math.min(5, pins) * 0.8) * (0.82 + Math.sin(timeSec * 18 + enemy.id) * 0.18);
        g.circle(neckX, neckY + 5, coreR * 1.8).fill({ color: 0x5eead4, alpha: 0.2 });
        g.circle(neckX, neckY + 5, coreR).fill({ color: 0xfef08a, alpha: 0.75 });
        g.circle(neckX, neckY + 5, coreR * 0.45).fill({ color: 0xffffff, alpha: 0.95 });
      }
    }
    // Burning ember flicker rising off the body.
    if (enemy.burnTimer > 0) {
      const flick = 0.65 + Math.sin(timeSec * 26 + enemy.id * 1.7) * 0.3;
      for (let i = 0; i < 3; i++) {
        const t = (timeSec * 1.7 + i * 0.33 + enemy.id * 0.17) % 1;
        const fx = neckX + Math.sin(i * 2.4 + enemy.id) * 8 * ws;
        const fy = neckY - 4 - t * 16 * hs;
        const fr = (3.4 - t * 2.2) * flick;
        g.poly([fx, fy - fr, fx + fr * 0.7, fy, fx, fy + fr, fx - fr * 0.7, fy]).fill({
          color: i % 2 === 0 ? 0xf97316 : 0xfbbf24,
          alpha: (1 - t) * 0.85,
        });
      }
    }
  }

  // Small crisp HP bar above damaged Elites or configured heavy archetypes
  const arch = getEnemyArchetype(enemy.archetypeId);
  const ap = arch.appearance;
  if (
    enemy.state === 'alive' &&
    !arch.boss && (enemy.isElite || (ap.showHpBarWhenDamaged && enemy.hp < enemy.maxHp))
  ) {
    const elite = enemy.eliteModifier !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier] : undefined;
    const bw = enemy.isElite ? 44 : 32;
    const bh = 4.2;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const by = headY - headR - 14;
    g.rect(-bw * 0.5, by, bw, bh).fill({ color: 0x090b10, alpha: 0.82 });
    g.rect(-bw * 0.5, by, bw * ratio, bh).fill({
      color: enemy.hitFlashTimer > 0 ? 0xffffff : elite?.ringColor ?? ap.accentColor,
      alpha: 0.96,
    });
  }
}
