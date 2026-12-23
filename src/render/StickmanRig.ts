import type { Graphics } from 'pixi.js';
import type { CharacterConfig, EliteModifierId, Enemy, PlayerState } from '../data/types';
import { ELITE_MODIFIERS, SUMMON_SPAWN_PAD, getEnemyArchetype, getEnemyAttack, orbitAngle, summonSpawnOffset } from '../data/enemies';
import { getWeaponConfig } from '../data/weapons';
import { isAirborne } from '../data/procScaling';
import { HANG_TIME_DURATION } from '../data/mutations';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';
import { getWeaponPresentation, type WeaponDrawContext, type WeaponHandOut } from './weaponPresentations';

const HEADBAND_NODES = 6;
const HEADBAND_SPACING = 6.2;
const HEADBAND_DRAG = 0.87;

// Shared scratch objects for zero-allocation two-bone joint and weapon pose solving
const jointOut = { x: 0, y: 0 };
const summonOffsetOut = { dx: 0, dy: 0 };
const weaponHandOut: WeaponHandOut = { lHandX: 0, lHandY: 0, rHandX: 0, rHandY: 0, aimAngle: 0, pull: 0 };
const weaponDrawCtx: WeaponDrawContext = {
  player: null!,
  char: null!,
  neckX: 0,
  neckY: 0,
  hipX: 0,
  hipY: 0,
  headX: 0,
  headY: 0,
  fDir: 1,
  fallDir: 1,
  facingX: 1,
  adx: 1,
  ady: 0,
  swing: 0,
  lift: 0,
  reach: 0,
  attackT: 0,
  sweepProg: 0,
  backhand: false,
  curAtkAngle: 0,
  baseAtkAngle: 0,
  isCharging: false,
  chargeP: 0,
  timeSec: 0,
  blinkAlpha: 1,
  rHandX: 0,
  rHandY: 0,
  lHandX: 0,
  lHandY: 0,
  aimAngle: 0,
  pull: 0,
  bodyCol: 0,
  outCol: 0,
  fall: 0,
  weaponTint: 0,
};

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
        g.moveTo(ax, ay).lineTo(mx, my).lineTo(bx, by)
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
      g.moveTo(ox, oy).lineTo(tx, ty)
        .stroke({ width: 2.0, color: 0xfef08a, alpha: 0.9, cap: 'round' });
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
        g.moveTo(ox, oy - 6).lineTo(ox + 4.5, oy).lineTo(ox, oy + 6).lineTo(ox - 4.5, oy).closePath()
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
          g.moveTo(sx, sy).quadraticCurveTo(sx + side * 7, sy - 6, ex, ey)
            .stroke({ width: 3.8 - k * 0.5, color: 0x064e3b, alpha: 0.88, cap: 'round' })
            .moveTo(sx, sy).quadraticCurveTo(sx + side * 7, sy - 6, ex, ey)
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
        g.moveTo(px, py).lineTo(px + side * 3, py + 13)
          .stroke({ width: 8.5, color: 0x111827, cap: 'round' })
          .moveTo(px, py).lineTo(px + side * 3, py + 12)
          .stroke({ width: 5.0, color: 0x64748b, cap: 'round' });
        // Pilot flame exhaust pointing straight downward
        const flameLen = (9 + Math.sin(timeSec * 36 + side) * 3) * flare;
        g.moveTo(px + side * 3, py + 13).lineTo(px + side * 4, py + 13 + flameLen)
          .stroke({ width: 5.5, color: 0xff7a18, alpha: 0.78, cap: 'round' })
          .moveTo(px + side * 3, py + 13).lineTo(px + side * 4, py + 13 + flameLen * 0.58)
          .stroke({ width: 2.6, color: 0xfef08a, alpha: 0.96, cap: 'round' });
      }
      g.circle(lFootX, lFootY - 2, 3.6).fill({ color: 0xff7a18, alpha: 0.82 });
      g.circle(rFootX, rFootY - 2, 3.6).fill({ color: 0xff7a18, alpha: 0.82 });
    }
    if (char.passive.id === 'refractive_overheat') {
      // Kyoka Refractive Overheat: dorsal thermal cooling radiator fins shifting color with heat band
      const band = player.thermalBand ?? 0;
      const heat = player.thermalHeat ?? 0;
      const finCol = player.thermalOverheated
        ? 0xf43f5e
        : band === 2 ? 0xd946ef : band === 1 ? 0x818cf8 : 0x22d3ee;
      const glowPulse = 0.75 + Math.sin(timeSec * (8 + heat * 0.16)) * 0.25;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const bx = neckX + side * (8 + k * 4);
          const by = neckY + 1 + k * 5;
          const tx = bx + side * (9 + k * 3);
          const ty = by - (10 - k * 3);
          g.moveTo(bx, by).lineTo(tx, ty)
            .stroke({ width: 4.8, color: 0x1e1b4b, cap: 'round' })
            .moveTo(bx, by).lineTo(tx, ty)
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
      g.moveTo(fx, fy + 10).lineTo(fx, fy + 3)
        .moveTo(fx - 4, fy + 3).lineTo(fx + 4, fy + 3)
        .moveTo(fx - 4, fy + 3).lineTo(fx - 4.5, fy - 7)
        .moveTo(fx + 4, fy + 3).lineTo(fx + 4.5, fy - 7)
        .stroke({ width: 3.4, color: 0x1e1b4b, cap: 'round' })
        .moveTo(fx, fy + 10).lineTo(fx, fy + 3)
        .moveTo(fx - 4, fy + 3).lineTo(fx - 4.5, fy - 7)
        .moveTo(fx + 4, fy + 3).lineTo(fx + 4.5, fy - 7)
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
          .quadraticCurveTo(rHandX + Math.cos(a + 0.8) * 15, rHandY + Math.sin(a + 0.8) * 8 - 4,
            rHandX + Math.cos(a) * 11, rHandY + Math.sin(a) * 7)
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
        g.moveTo(x, -12 + k * 5).lineTo(x - fDir * 7, -12 + k * 5)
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
        g.moveTo(ex, ey - 4).lineTo(ex + 2.6, ey).lineTo(ex, ey + 3).lineTo(ex - 2.6, ey)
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
          const ang = a0 + (a1 - a0) * s / 6;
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
        g.ellipse(0, 0, radius, radius * 0.5)
          .stroke({ width: 1.7, color: ringCol, alpha: pulse * 0.54 });
      }
    }
    const guard = elite?.guard ? elite : elite2?.guard ? elite2 : undefined;
    const guardTimer = elite?.guard ? enemy.modifierTimer : enemy.modifierTimer2;
    if (guard?.guard && guardTimer > guard.guard.opening) {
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
      g.stroke({ width: 5, color: guard.ringColor, alpha: 0.86 * pulse, cap: 'round' });
    }
    // Warbanner aura radius indicator on the ground.
    const banner = elite?.banner ? elite : elite2?.banner ? elite2 : undefined;
    if (banner?.banner) {
      const brx = banner.banner.radius * Math.SQRT2 * ISO_SCALE_X / scaleX;
      const bry = banner.banner.radius * Math.SQRT2 * ISO_SCALE_Y / scaleY;
      const brPulse = 0.2 + Math.sin(timeSec * 3.2 + enemy.id) * 0.06;
      g.ellipse(0, 0, brx, bry).stroke({ width: 1.7, color: banner.ringColor, alpha: brPulse });
      for (let k = 0; k < 3; k++) {
        const a0 = timeSec * 0.7 + k * (Math.PI * 2 / 3);
        const a1 = a0 + 0.8;
        for (let s = 0; s <= 5; s++) {
          const ang = a0 + (a1 - a0) * s / 5;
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
      g.ellipse(0, 0, enemy.radius * 1.42 * ragePulse, enemy.radius * 0.72 * ragePulse)
        .stroke({ width: 2.6, color: 0xff3b5c, alpha: 0.82 });
      for (let k = 0; k < 5; k++) {
        const phase = (timeSec * 2.9 + k * 0.23 + enemy.id * 0.17) % 1;
        const fx = Math.sin(k * 2.1 + enemy.id) * enemy.radius * 0.72;
        const fy = -8 - phase * enemy.radius * 2.3;
        const fr = Math.max(1.5, 5 - phase * 2.8);
        g.moveTo(fx, fy - fr * 1.4)
          .lineTo(fx + fr * 0.8, fy).lineTo(fx, fy + fr).lineTo(fx - fr * 0.8, fy)
          .closePath().fill({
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
    const tx = (enemy.aimX - enemy.aimY) * ISO_SCALE_X * length / scaleX;
    const ty = (enemy.aimX + enemy.aimY) * ISO_SCALE_Y * length / scaleY;
    const h = (enemy.z - 22) / scaleY;
    g.moveTo(0, h).lineTo(tx, ty + h).stroke({ color: ap.accentColor, width: winding ? 5 : 12, alpha: opacity * 0.32 });
    g.moveTo(0, h).lineTo(tx, ty + h).stroke({ color: winding && !locked ? ap.accentColor : 0xfff1e6, width: winding ? 1.6 : 4, alpha: opacity });
  }
  if (enemy.state === 'alive' && ((attack.kind === 'leap' && (winding || acting)) ||
      ((attack.kind === 'vortex' || attack.kind === 'rally' || attack.kind === 'summon' ||
        attack.kind === 'null_field') && winding))) {
    const beat = attack.kind === 'rally';
    const selfCentered = beat || attack.kind === 'summon';
    const dx = selfCentered ? 0 : enemy.aimX - enemy.x;
    const dy = selfCentered ? 0 : enemy.aimY - enemy.y;
    const cx = (dx - dy) * ISO_SCALE_X / scaleX;
    const cy = ((dx + dy) * ISO_SCALE_Y + enemy.z) / scaleY;
    // A world-space circle projects to an ellipse with axes scaled by sqrt(2).
    const rx = attack.radius! * Math.SQRT2 * ISO_SCALE_X / scaleX;
    const ry = attack.radius! * Math.SQRT2 * ISO_SCALE_Y / scaleY;
    const remaining = Math.max(0, enemy.aiTimer / (acting ? attack.duration! : attack.windup!));
    const t = attack.kind === 'leap' && winding ? 1 : remaining;
    const tint = beat && enemy.attackIndex % 4 === 3
      ? 0xff4628
      : attack.kind === 'null_field'
        ? 0x8b5cf6
        : attack.kind === 'summon'
          ? 0xc084fc
          : ap.accentColor;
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
        const px = cx + (relDx - relDy) * ISO_SCALE_X / scaleX;
        const py = cy + (relDx + relDy) * ISO_SCALE_Y / scaleY;
        const pulse = 1 + Math.sin(timeSec * 10 + i * 2.1) * 0.12;
        g.ellipse(px, py, 16 * pulse, 8 * pulse).fill({ color: 0x1c1233, alpha: 0.72 })
          .stroke({ color: 0xe9d5ff, width: 1.8, alpha: 0.9 });
        g.ellipse(px, py, 8 * pulse, 4 * pulse).stroke({ color: tint, width: 1.4, alpha: 0.85 });
        g.moveTo(px, py - 4).lineTo(px + 3.4, py).lineTo(px, py + 4).lineTo(px - 3.4, py)
          .closePath().fill({ color: 0xf5d0fe, alpha: 0.9 });
      }
      g.ellipse(cx, cy, rx * 0.3, ry * 0.3).stroke({ color: tint, width: 1.6, alpha: 0.6 });
    } else if (attack.kind === 'null_field') {
      // Target lock rune circle where the null field will erupt.
      const rot = timeSec * 2.1;
      for (let k = 0; k < 8; k++) {
        const a0 = rot + k * Math.PI * 0.25;
        const a1 = a0 + 0.36;
        for (let s = 0; s <= 3; s++) {
          const ang = a0 + (a1 - a0) * s / 3;
          const px = cx + Math.cos(ang) * rx * 0.72;
          const py = cy + Math.sin(ang) * ry * 0.72;
          if (s === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke({ color: 0xd8b4fe, width: 2.0, alpha: 0.72, cap: 'round' });
      }
      g.ellipse(cx, cy, rx * 0.34, ry * 0.34).stroke({ color: tint, width: 1.8, alpha: 0.8 });
      g.moveTo(cx - 10, cy).lineTo(cx + 10, cy).moveTo(cx, cy - 5).lineTo(cx, cy + 5)
        .stroke({ color: 0xffffff, width: 1.6, alpha: 0.7, cap: 'round' });
    }
  }

  // Dash / Juggernaut charge ground telegraph lane pointing along locked vector
  if (enemy.state === 'alive' && (attack.kind === 'dash' || attack.kind === 'charge') && enemy.aiPhase === 'windup') {
    const isCharge = attack.kind === 'charge';
    const length = enemy.speed * (attack.speedMult ?? (isCharge ? 4 : 3)) * (attack.duration ?? (isCharge ? 0.8 : 0.3));
    const tx = (enemy.facingX - enemy.facingY) * ISO_SCALE_X * length / scaleX;
    const ty = (enemy.facingX + enemy.facingY) * ISO_SCALE_Y * length / scaleY;
    const laneCol = isCharge ? 0xff7a45 : accentCol;
    const laneAlpha = 0.54 + Math.sin(timeSec * 36) * 0.22;
    g.moveTo(0, 0)
      .lineTo(tx, ty)
      .stroke({ width: isCharge ? 7 : (arch.boss ? 5 : 3.5), color: laneCol, alpha: laneAlpha * (isCharge ? 0.5 : 1), cap: 'round' });
    if (isCharge) {
      g.moveTo(0, 0).lineTo(tx, ty).stroke({ width: 2.4, color: 0xffe4c4, alpha: laneAlpha * 0.9, cap: 'round' });
      // Forward chevrons along the charge lane
      const len = Math.hypot(tx, ty) || 1;
      const ux = tx / len;
      const uy = ty / len;
      for (let k = 1; k <= 4; k++) {
        const d = len * (k / 4.6) * ((timeSec * 1.9) % 1 + 0.15);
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

  // Crouch low on dash/charge windup & slam recovery
  const crouch =
    ((attack.kind === 'dash' || attack.kind === 'charge' || attack.kind === 'leap' || attack.kind === 'snipe') && winding) ||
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
  const lFootX = isDying ? (-14 * ws + flail) : (-swing * 11 - 3.5) * ws;
  const lFootY = isDying ? (2 + Math.cos(deathProgress * 14) * 5) : -Math.max(0, -swing * 5.5) * hs;
  const rFootX = isDying ? (14 * ws - flail) : (swing * 11 + 3.5) * ws;
  const rFootY = isDying ? (-2 - Math.cos(deathProgress * 14) * 5) : -Math.max(0, swing * 5.5) * hs;

  const raiseArms = (attack.kind === 'slam' || attack.kind === 'hazard' ||
    attack.kind === 'rally' || attack.kind === 'vortex' ||
    attack.kind === 'summon' || attack.kind === 'null_field' ||
    (attack.kind !== 'burst' && attack.kind !== 'ranged' && (attack.projectileCount ?? 1) > 1)) && winding;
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
  } else if (!isDying && attack.kind === 'summon') {
    // Floating grimoire sigil hovering between raised hands
    const sx = (lHandX + rHandX) * 0.5;
    const sy = Math.min(lHandY, rHandY) - 8 + Math.sin(timeSec * 6 + enemy.id) * 2;
    g.ellipse(sx, sy, 11, 6).stroke({ color: accentCol, width: 2.0, alpha: 0.9 });
    g.ellipse(sx, sy, 6, 3).fill({ color: 0x2a1745, alpha: 0.9 }).stroke({ color: outlineCol, width: 1.4 });
    for (let k = 0; k < 3; k++) {
      const a = timeSec * (winding ? 5 : 2) + k * (Math.PI * 2 / 3);
      const ox = sx + Math.cos(a) * 14;
      const oy = sy + Math.sin(a) * 8;
      g.moveTo(ox, oy - 3).lineTo(ox + 3, oy).lineTo(ox, oy + 3).lineTo(ox - 3, oy)
        .closePath().fill({ color: k === 0 ? 0xf5d0fe : accentCol, alpha: 0.95 });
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
      g.moveTo(sx, sy).lineTo(sx + Math.cos(a) * (orbR + 6), sy + Math.sin(a) * (orbR + 4))
        .stroke({ color: 0xc4b5fd, width: 1.4, alpha: 0.65 });
    }
  } else if (!isDying && attack.kind === 'charge') {
    // Afterimage speed streaks trailing behind the charging bulk
    if (acting) {
      for (let k = 0; k < 4; k++) {
        const y = neckY + 6 + k * 8;
        g.moveTo(-fDir * (18 + k * 4), y).lineTo(-fDir * (54 + k * 10), y)
          .stroke({ color: k % 2 === 0 ? 0xffe4c4 : accentCol, width: 2.4, alpha: 0.55 });
      }
    }
    // Reinforced ram plating across the chest
    g.moveTo(neckX - 10 * ws, neckY + 7).lineTo(neckX + 10 * ws, neckY + 7)
      .stroke({ color: accentCol, width: 4.2, alpha: 0.85, cap: 'round' });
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
    } else if (ap.headAccessory === 'crown') {
      // Void Summoner: three orbiting rune shards above a jagged hood crown.
      const charging = enemy.aiPhase === 'windup' && !isDying;
      g.moveTo(headX - headR * 0.95, headY - headR * 0.55)
        .lineTo(headX - headR * 0.45, headY - headR * 1.35)
        .lineTo(headX, headY - headR * 0.7)
        .lineTo(headX + headR * 0.45, headY - headR * 1.35)
        .lineTo(headX + headR * 0.95, headY - headR * 0.55)
        .closePath()
        .fill({ color: bodyCol, alpha }).stroke({ color: accentCol, width: 1.9, alpha: 0.95 });
      const rot = timeSec * (charging ? 4.6 : 1.8) + enemy.id;
      const orbitR = headR * (charging ? 1.85 : 1.5);
      for (let k = 0; k < 3; k++) {
        const a = rot + k * (Math.PI * 2 / 3);
        const px = headX + Math.cos(a) * orbitR;
        const py = headY - headR - 4 + Math.sin(a) * orbitR * 0.42;
        const sz = charging ? 4.2 : 3;
        g.moveTo(px, py - sz * 1.3)
          .lineTo(px + sz * 0.8, py).lineTo(px, py + sz * 1.3).lineTo(px - sz * 0.8, py)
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
        g.moveTo(headX - gl, headY - headR - 2).lineTo(headX + gl, headY - headR - 2)
          .moveTo(headX, headY - headR - 2 - gl * 0.6).lineTo(headX, headY - headR - 2 + gl * 0.6)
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
          const a = a0 + (a1 - a0) * s / 6;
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
        .lineTo(sx + ss * 0.7, sy).lineTo(sx, sy + ss * 1.4).lineTo(sx - ss * 0.7, sy)
        .closePath()
        .fill({ color: 0x0b0820, alpha: 0.95 }).stroke({ color: 0xd8b4fe, width: 1.2, alpha: 0.9 });
      // Hollow eye socket
      g.circle(headX + fDir * 2.2, headY - 0.5, 2.6).fill({ color: 0x0b0820, alpha }).stroke({ color: accentCol, width: 1.2, alpha });
    }
    // Glowing eye dot
    g.circle(headX + fDir * 2.5, headY - 0.5, 2.0).fill({ color: accentCol, alpha });
  }

  drawEnemyStatus(g, enemy, timeSec, showWildfireAura, showAirborneVuln,
    headX, headY, headR, hipX, hipY, neckX, neckY, hs, ws, markStyle, frostfall);
}

export function drawEnemyStatus(
  g: Graphics, enemy: Enemy, timeSec: number, showWildfireAura: boolean, showAirborneVuln: boolean,
  headX: number, headY: number, headR: number, hipX: number, hipY: number,
  neckX: number, neckY: number, hs: number, ws: number,
  markStyle = 1, frostfall = false,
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
    g.ellipse(0, midY, 16 * ws, 8 * hs)
      .stroke({ width: 1.6, color: 0xa855f7, alpha: 0.62 * shimmer });
    g.moveTo(headX - 8 * ws, neckY + 4 * hs)
      .lineTo(headX + 8 * ws, hipY - 2 * hs)
      .stroke({ width: 1.4, color: 0x67e8f9, alpha: 0.55 * shimmer });
  }
  if (enemy.rallyTimer > 0 && enemy.state === 'alive') {
    const rAlpha = Math.min(1, enemy.rallyTimer * 4);
    const y = headY - headR - 7 - (timeSec * 18 % 6);
    g.moveTo(headX - 5, y).lineTo(headX, y - 5).lineTo(headX + 5, y)
      .stroke({ color: 0xff9a32, width: 2.5, alpha: rAlpha });
    g.moveTo(headX - 6, y - 5).lineTo(headX, y - 10).lineTo(headX + 6, y - 5)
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
        .lineTo(fx + fr * 0.7, fy).lineTo(fx, fy + fr).lineTo(fx - fr * 0.7, fy)
        .closePath().fill({ color: k % 2 === 0 ? 0xff3b5c : 0xffb4be, alpha: (1 - phase) * 0.85 });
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
        g.moveTo(headX - ms * 0.9, my - ms * 0.4).lineTo(headX + ms * 0.9, my + ms * 0.4)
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
      g.moveTo(0, hipY + 6).lineTo(0, drop)
        .stroke({ width: 1.6, color: 0x818cf8, alpha: 0.45, cap: 'round' });
      g.ellipse(0, drop, 15, 7).stroke({ width: 1.8, color: 0xa5b4fc, alpha: 0.62 * pulse });
      g.moveTo(0, drop - 8).lineTo(4, drop - 3).lineTo(0, drop + 2).lineTo(-4, drop - 3).closePath()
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
    g.moveTo(headX, cy).lineTo(headX + Math.cos(hand) * 5, cy + Math.sin(hand) * 5)
      .stroke({ width: 1.6, color: 0xe0e7ff, alpha: 0.92, cap: 'round' });
  } else if (enemy.state === 'alive' && enemy.hangTimeArmed && enemy.z > 8) {
    const ay = headY - headR - 12 + Math.sin(timeSec * 10 + enemy.id) * 1.5;
    g.moveTo(headX, ay - 4).lineTo(headX + 3.4, ay).lineTo(headX, ay + 4).lineTo(headX - 3.4, ay)
      .closePath().stroke({ width: 1.4, color: 0x818cf8, alpha: 0.75 });
  }
  // Hangfire: enemies frozen at the apex of a launch tremble inside a gold-orange ember ring.
  if (enemy.state === 'alive' && (enemy.maulHang ?? 0) > 0 && enemy.z > 5) {
    const up = 0.7 + Math.sin(timeSec * 20 + enemy.id) * 0.3;
    const ringY = neckY + 14 * hs;
    g.ellipse(0, ringY, 23 * ws, 8.5).stroke({ width: 2.2, color: 0xffd166, alpha: 0.8 * up });
    g.ellipse(0, ringY, 14 * ws, 5.2).stroke({ width: 1.3, color: 0xff7a18, alpha: 0.62 });
    if (enemy.z > 4) {
      const drop = enemy.z;
      g.moveTo(0, hipY + 5).lineTo(0, drop)
        .stroke({ width: 1.4, color: 0xff7a18, alpha: 0.4, cap: 'round' });
      g.ellipse(0, drop, 16, 8).stroke({ width: 1.8, color: 0xffd166, alpha: 0.55 * up });
    }
    for (let k = 0; k < 3; k++) {
      const a = timeSec * 4 + (k * Math.PI * 2) / 3;
      const ex = Math.cos(a) * 15 * ws;
      const ey = neckY + 10 * hs + Math.sin(a) * 5;
      g.moveTo(ex, ey - 3).lineTo(ex + 2, ey).lineTo(ex, ey + 3).lineTo(ex - 2, ey)
        .closePath().fill({ color: 0xfef08a, alpha: 0.85 * up });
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
      g.moveTo(nx - dx, ny - dy).lineTo(nx + dx * 0.55, ny + dy * 0.55)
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
          g.moveTo(fx - r, fy).lineTo(fx + r, fy)
            .moveTo(fx, fy - r).lineTo(fx, fy + r)
            .moveTo(fx - r * 0.7, fy - r * 0.7).lineTo(fx + r * 0.7, fy + r * 0.7)
            .moveTo(fx + r * 0.7, fy - r * 0.7).lineTo(fx - r * 0.7, fy + r * 0.7)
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
        g.moveTo(x - 3, y - 2).lineTo(x, y + 1).lineTo(x + 3, y - 2)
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
        g.moveTo(px - 3, py - 2).lineTo(px + 3, py + 2)
          .moveTo(px + 3, py - 2).lineTo(px - 3, py + 2)
          .stroke({ width: 1.4, color: 0xc4b5fd, alpha: 0.78 * wPulse, cap: 'round' });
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
  }

  // Small crisp HP bar above damaged Elites or configured heavy archetypes
  const arch = getEnemyArchetype(enemy.archetypeId);
  const ap = arch.appearance;
  if (
    enemy.state === 'alive' &&
    !arch.boss && (enemy.isElite || (ap.showHpBarWhenDamaged && enemy.hp < enemy.maxHp))
  ) {
    const elite = enemy.eliteModifier !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier] : undefined;
    const elite2 = enemy.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier2] : undefined;
    const bw = enemy.isElite ? (elite2 ? 54 : 44) : 32;
    const bh = 4.2;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const by = headY - headR - 14;
    g.rect(-bw * 0.5, by, bw, bh).fill({ color: 0x090b10, alpha: 0.82 });
    g.rect(-bw * 0.5, by, bw * ratio, bh).fill({
      color: enemy.hitFlashTimer > 0 ? 0xffffff : elite?.ringColor ?? ap.accentColor,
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
        drawEliteAffixIcon(g, -count * 4.5 + 4.5, iconY, primaryId, enemy.hitFlashTimer > 0 ? 0xffffff : ELITE_MODIFIERS[primaryId].ringColor, timeSec);
      }
      if (secondaryId !== 'none' && elite2) {
        drawEliteAffixIcon(g, count * 4.5 - 4.5, iconY, secondaryId, enemy.hitFlashTimer > 0 ? 0xffffff : elite2.ringColor, timeSec);
      }
    }
  }
}

function drawEliteAffixIcon(
  g: Graphics, x: number, y: number, id: Exclude<EliteModifierId, 'none'>, color: number, timeSec: number,
): void {
  const s = 4.2 + Math.sin(timeSec * 4 + x) * 0.4;
  switch (id) {
    case 'armored':
      g.moveTo(x - s, y - s * 0.9)
        .lineTo(x + s, y - s * 0.9).lineTo(x + s * 0.75, y + s * 0.5)
        .lineTo(x, y + s * 1.1).lineTo(x - s * 0.75, y + s * 0.5)
        .closePath()
        .fill({ color: 0x1f1a10, alpha: 0.9 }).stroke({ color, width: 1.4 });
      break;
    case 'explosive':
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.25 + Math.PI * 0.25;
        g.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s).lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s)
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
      g.moveTo(x - s * 0.85, y - s * 0.7).lineTo(x - s * 0.3, y + s * 0.8)
        .moveTo(x + s * 0.85, y - s * 0.7).lineTo(x + s * 0.3, y + s * 0.8)
        .stroke({ color, width: 1.7, cap: 'round' });
      break;
    case 'warbanner':
      g.moveTo(x - s * 0.55, y + s * 1.05).lineTo(x - s * 0.55, y - s * 1.05)
        .stroke({ color, width: 1.6, cap: 'round' });
      g.moveTo(x - s * 0.55, y - s * 1.0)
        .lineTo(x + s * 0.9, y - s * 0.45).lineTo(x - s * 0.55, y + s * 0.1)
        .closePath().fill({ color, alpha: 0.92 });
      break;
    case 'mitotic':
      g.circle(x - s * 0.55, y, s * 0.62).stroke({ color, width: 1.4 });
      g.circle(x + s * 0.55, y, s * 0.62).stroke({ color, width: 1.4 });
      g.circle(x, y, 1.1).fill({ color, alpha: 0.9 });
      break;
    case 'volatile':
      g.moveTo(x, y - s * 1.15)
        .lineTo(x + s * 0.34, y - s * 0.34).lineTo(x + s * 1.1, y)
        .lineTo(x + s * 0.34, y + s * 0.34).lineTo(x, y + s * 1.15)
        .lineTo(x - s * 0.34, y + s * 0.34).lineTo(x - s * 1.1, y)
        .lineTo(x - s * 0.34, y - s * 0.34)
        .closePath().fill({ color, alpha: 0.9 });
      break;
    case 'chilling':
      g.moveTo(x - s, y).lineTo(x + s, y).moveTo(x, y - s).lineTo(x, y + s)
        .moveTo(x - s * 0.72, y - s * 0.72).lineTo(x + s * 0.72, y + s * 0.72)
        .moveTo(x + s * 0.72, y - s * 0.72).lineTo(x - s * 0.72, y + s * 0.72)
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
