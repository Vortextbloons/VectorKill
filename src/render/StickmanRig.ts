import type { Graphics } from 'pixi.js';
import type { CharacterConfig, Enemy, PlayerState } from '../data/types';
import { getEnemyArchetype } from '../data/enemies';

const HEADBAND_NODES = 4;
const HEADBAND_SPACING = 8;
const HEADBAND_DRAG = 0.88;

export class VerletHeadband {
  private readonly nx = new Float32Array(HEADBAND_NODES);
  private readonly ny = new Float32Array(HEADBAND_NODES);
  private readonly ox = new Float32Array(HEADBAND_NODES);
  private readonly oy = new Float32Array(HEADBAND_NODES);
  private initialized = false;
  private windTime = 0;

  reset(anchorX: number, anchorY: number): void {
    for (let i = 0; i < HEADBAND_NODES; i++) {
      this.nx[i] = anchorX - i * HEADBAND_SPACING;
      this.ny[i] = anchorY;
      this.ox[i] = this.nx[i]!;
      this.oy[i] = this.ny[i]!;
    }
    this.initialized = true;
  }

  update(anchorX: number, anchorY: number, facingScreenX: number, dt: number): void {
    if (!this.initialized) {
      this.reset(anchorX, anchorY);
    }

    this.windTime += dt;
    const windDir = facingScreenX >= 0 ? -1 : 1;
    const windX = windDir * (22 + Math.sin(this.windTime * 7.2) * 14);
    const windY = Math.cos(this.windTime * 9.5) * 10 - 3;

    // Anchor node 0 to head joint
    this.nx[0] = anchorX;
    this.ny[0] = anchorY;
    this.ox[0] = anchorX;
    this.oy[0] = anchorY;

    // Verlet integration for trailing nodes
    for (let i = 1; i < HEADBAND_NODES; i++) {
      const cx = this.nx[i]!;
      const cy = this.ny[i]!;
      const vx = (cx - this.ox[i]!) * HEADBAND_DRAG;
      const vy = (cy - this.oy[i]!) * HEADBAND_DRAG;
      this.ox[i] = cx;
      this.oy[i] = cy;
      this.nx[i] = cx + vx + windX * dt * dt * 16;
      this.ny[i] = cy + vy + windY * dt * dt * 16;
    }

    // Distance constraints (3 relaxation passes)
    for (let iter = 0; iter < 3; iter++) {
      this.nx[0] = anchorX;
      this.ny[0] = anchorY;
      for (let i = 1; i < HEADBAND_NODES; i++) {
        const px = this.nx[i - 1]!;
        const py = this.ny[i - 1]!;
        const cx = this.nx[i]!;
        const cy = this.ny[i]!;
        const dx = cx - px;
        const dy = cy - py;
        const dist = Math.hypot(dx, dy) || 0.001;
        const diff = (dist - HEADBAND_SPACING) / dist;
        if (i === 1) {
          this.nx[i] = cx - dx * diff;
          this.ny[i] = cy - dy * diff;
        } else {
          this.nx[i - 1] = px + dx * diff * 0.35;
          this.ny[i - 1] = py + dy * diff * 0.35;
          this.nx[i] = cx - dx * diff * 0.65;
          this.ny[i] = cy - dy * diff * 0.65;
        }
      }
    }
  }

  draw(
    g: Graphics,
    headScreenX: number,
    headScreenY: number,
    baseColor: number,
    tipColor: number,
  ): void {
    // Draw tapered ribbon relative to anchor so parent container stays at (0,0)
    // Coordinates stored in screen-space matching player's container space
    for (let i = 0; i < HEADBAND_NODES - 1; i++) {
      const t = i / (HEADBAND_NODES - 1);
      const width = 5.4 * (1 - t * 0.62);
      const col = i === HEADBAND_NODES - 2 ? tipColor : baseColor;
      const ax = this.nx[i]! - headScreenX;
      const ay = this.ny[i]! - headScreenY;
      const bx = this.nx[i + 1]! - headScreenX;
      const by = this.ny[i + 1]! - headScreenY;

      g.moveTo(ax, ay)
        .lineTo(bx, by)
        .stroke({ width, color: col, alpha: 0.96, cap: 'round', join: 'round' });
    }
  }
}

export function drawPlayerStickman(
  g: Graphics,
  player: PlayerState,
  char: CharacterConfig,
  headband: VerletHeadband,
  screenX: number,
  screenY: number,
  dt: number,
): void {
  g.clear();

  // Compute screen-space horizontal facing direction from iso projection (x - y)
  const fScreenX = player.facingX - player.facingY;
  const fDir = fScreenX >= 0 ? 1 : -1;

  const isMoving = player.speedRatio > 0.08;
  const swing = isMoving ? Math.sin(player.stridePhase) * player.speedRatio : 0;
  const bob = isMoving ? Math.abs(Math.sin(player.stridePhase * 2)) * 3.2 * player.speedRatio : Math.sin(performance.now() * 0.004) * 1.2;
  const leanX = isMoving ? (player.vx - player.vy) * 0.014 : 0;

  const hipX = 0;
  const hipY = -17 - bob;
  const neckX = leanX;
  const neckY = -36 - bob;
  const headX = leanX * 1.25;
  const headY = -45 - bob;

  // 120ms attack twist & arm snap
  const attackT = player.attackPoseTimer > 0 ? player.attackPoseTimer / 0.13 : 0;
  const atkDirX = Math.cos(player.attackPoseAngle) - Math.sin(player.attackPoseAngle);
  const atkDirY = (Math.cos(player.attackPoseAngle) + Math.sin(player.attackPoseAngle)) * 0.5;
  const atkLen = Math.hypot(atkDirX, atkDirY) || 1;
  const adx = atkDirX / atkLen;
  const ady = atkDirY / atkLen;

  // Feet
  const lFootX = -swing * 12 - 3;
  const lFootY = -Math.max(0, -swing * 5);
  const rFootX = swing * 12 + 3;
  const rFootY = -Math.max(0, swing * 5);

  // Hands (back hand + katana hand)
  const lHandX = neckX - fDir * 8 + swing * 11;
  const lHandY = neckY + 12;

  const rHandX =
    attackT > 0
      ? neckX + adx * (22 + attackT * 6)
      : neckX + fDir * 12 - swing * 9;
  const rHandY =
    attackT > 0
      ? neckY + ady * 16 + 2
      : neckY + 10 + Math.cos(player.stridePhase) * 2;

  const flash = player.hitFlashTimer > 0;
  const blinkAlpha = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 18) % 2 === 0 ? 0.55 : 1;
  const bodyCol = flash ? 0xffffff : char.bodyColor;
  const outCol = flash ? 0xffffff : char.outlineColor;

  // Subtle Momentum aura ring at Kensei's feet when ramping speed
  if (player.momentum > 0.25) {
    g.ellipse(0, 0, 16 + player.momentum * 10, 8 + player.momentum * 5).stroke({
      width: 1.8,
      color: char.accentColor,
      alpha: 0.2 + player.momentum * 0.4,
    });
  }

  // Update Verlet headband anchored at back of head
  const hbAnchorX = screenX + headX - fDir * 5;
  const hbAnchorY = screenY + headY - 1;
  headband.update(hbAnchorX, hbAnchorY, fScreenX, dt);

  // Draw headband behind head if facing right/down
  headband.draw(g, screenX, screenY, char.headbandColor, char.headbandTipColor);

  // Outline pass (thick crisp silhouette)
  const outW = 7.2;
  g.moveTo(hipX, hipY).lineTo(lFootX, lFootY)
    .moveTo(hipX, hipY).lineTo(rFootX, rFootY)
    .moveTo(hipX, hipY).lineTo(neckX, neckY)
    .moveTo(neckX, neckY).lineTo(lHandX, lHandY)
    .moveTo(neckX, neckY).lineTo(rHandX, rHandY)
    .stroke({ width: outW, color: outCol, alpha: blinkAlpha, cap: 'round', join: 'round' });

  // Inner ivory stickman body pass
  const bodyW = 4.2;
  g.moveTo(hipX, hipY).lineTo(lFootX, lFootY)
    .moveTo(hipX, hipY).lineTo(rFootX, rFootY)
    .moveTo(hipX, hipY).lineTo(neckX, neckY)
    .moveTo(neckX, neckY).lineTo(lHandX, lHandY)
    .moveTo(neckX, neckY).lineTo(rHandX, rHandY)
    .stroke({ width: bodyW, color: bodyCol, alpha: blinkAlpha, cap: 'round', join: 'round' });

  // Head
  g.circle(headX, headY, 8.2)
    .fill({ color: bodyCol, alpha: blinkAlpha })
    .stroke({ width: 2.2, color: outCol, alpha: blinkAlpha });

  // Red headband brow knot
  g.moveTo(headX - 7.5, headY - 1.5)
    .lineTo(headX + 7.5, headY - 1.5)
    .stroke({ width: 3.4, color: flash ? 0xffffff : char.headbandColor, alpha: blinkAlpha, cap: 'round' });

  // Katana blade glint held by Kensei's right hand
  const bladeAngle = attackT > 0 ? Math.atan2(ady, adx) : (fDir > 0 ? -0.35 : Math.PI + 0.35);
  const bladeLen = attackT > 0 ? 30 : 24;
  const bx = rHandX + Math.cos(bladeAngle) * bladeLen;
  const by = rHandY + Math.sin(bladeAngle) * bladeLen;
  g.moveTo(rHandX, rHandY)
    .lineTo(bx, by)
    .stroke({ width: attackT > 0 ? 3.8 : 2.8, color: char.accentColor, alpha: blinkAlpha * 0.9, cap: 'round' })
    .moveTo(rHandX, rHandY)
    .lineTo(bx, by)
    .stroke({ width: 1.5, color: 0xffffff, alpha: blinkAlpha, cap: 'round' });
}

export function drawEnemyStickman(g: Graphics, enemy: Enemy, timeSec: number): void {
  g.clear();
  const arch = getEnemyArchetype(enemy.archetypeId);
  const flash = enemy.hitFlashTimer > 0;
  const alpha = enemy.alpha;

  // Hide body during initial spawn telegraph (brief 0.4s anticipation)
  if (enemy.spawnDelay > 0) {
    return;
  }

  const hs = arch.heightScale * (enemy.isElite ? 1.28 : 1);
  const ws = arch.widthScale * (enemy.isElite ? 1.24 : 1);

  const fScreenX = enemy.facingX - enemy.facingY;
  const fDir = fScreenX >= 0 ? 1 : -1;

  // Elite modifier floor aura ring
  if (enemy.isElite && enemy.state === 'alive') {
    const pulse = 0.72 + Math.sin(timeSec * 8) * 0.28;
    const ringCol = enemy.eliteModifier === 'armored' ? 0xfbbf24 : 0xf97316;
    g.ellipse(0, 0, enemy.radius * 1.15, enemy.radius * 0.58).stroke({
      width: 2.5,
      color: ringCol,
      alpha: 0.75 * pulse,
    });
  }

  const swing = enemy.state === 'alive' && enemy.aiPhase !== 'windup' ? Math.sin(enemy.stridePhase) : 0;
  const bob = enemy.state === 'alive' ? Math.abs(swing) * 2.5 * hs : 0;

  // Rotation during launch/bounce death
  if (enemy.state === 'dying') {
    g.rotation = enemy.spinAngle;
  } else {
    g.rotation = 0;
  }

  const hipX = 0;
  const hipY = (-15 - bob) * hs;
  const leanX =
    enemy.aiPhase === 'windup'
      ? -fDir * 6 * ws
      : (enemy.vx - enemy.vy) * 0.014;
  const neckX = leanX;
  const neckY = (-32 - bob) * hs;
  const headX = leanX * 1.2;
  const headY = (-41 - bob) * hs;

  const lFootX = (-swing * 10 - 3) * ws;
  const lFootY = -Math.max(0, -swing * 4.5) * hs;
  const rFootX = (swing * 10 + 3) * ws;
  const rFootY = -Math.max(0, swing * 4.5) * hs;

  const raiseArms = enemy.archetypeId === 'brute' && enemy.aiPhase === 'windup';
  const lHandX = (neckX - fDir * 9 + (raiseArms ? -5 : swing * 9)) * ws;
  const lHandY = raiseArms ? headY - 12 : neckY + 11 * hs;
  const rHandX = (neckX + fDir * 10 + (raiseArms ? 5 : -swing * 9)) * ws;
  const rHandY = raiseArms ? headY - 12 : neckY + 9 * hs;

  const bodyCol = flash ? 0xffffff : arch.bodyColor;
  const accentCol = flash ? 0xffffff : arch.accentColor;
  const outlineCol = flash ? 0xffffff : arch.outlineColor;

  const baseW = (enemy.archetypeId === 'brute' ? 7.2 : 4.2) * (enemy.isElite ? 1.15 : 1);

  // Outer rim stroke so dark enemies pop crisply against dark dojo floor
  g.moveTo(hipX, hipY).lineTo(lFootX, lFootY)
    .moveTo(hipX, hipY).lineTo(rFootX, rFootY)
    .moveTo(hipX, hipY).lineTo(neckX, neckY)
    .moveTo(neckX, neckY).lineTo(lHandX, lHandY)
    .moveTo(neckX, neckY).lineTo(rHandX, rHandY)
    .stroke({ width: baseW + 2.4, color: outlineCol, alpha: alpha * 0.85, cap: 'round', join: 'round' });

  // Inner dark silhouette
  g.moveTo(hipX, hipY).lineTo(lFootX, lFootY)
    .moveTo(hipX, hipY).lineTo(rFootX, rFootY)
    .moveTo(hipX, hipY).lineTo(neckX, neckY)
    .moveTo(neckX, neckY).lineTo(lHandX, lHandY)
    .moveTo(neckX, neckY).lineTo(rHandX, rHandY)
    .stroke({ width: baseW, color: bodyCol, alpha, cap: 'round', join: 'round' });

  // Brute shoulder bulk bar
  if (enemy.archetypeId === 'brute') {
    g.moveTo(neckX - 11 * ws, neckY + 2)
      .lineTo(neckX + 11 * ws, neckY + 2)
      .stroke({ width: 7.5, color: flash ? 0xffffff : accentCol, alpha: alpha * 0.9, cap: 'round' });
  }

  // Head
  const headR = (enemy.archetypeId === 'brute' ? 9.5 : 7) * (enemy.isElite ? 1.15 : 1);
  g.circle(headX, headY, headR)
    .fill({ color: bodyCol, alpha })
    .stroke({ width: 2.2, color: accentCol, alpha });

  // Distinct glowing visor/eye accent per archetype
  if (!flash) {
    if (enemy.archetypeId === 'striker') {
      // Sharp angled crest
      g.moveTo(headX + fDir * 2, headY - headR)
        .lineTo(headX + fDir * 10, headY - headR - 5)
        .stroke({ width: 2.4, color: accentCol, alpha, cap: 'round' });
    } else if (enemy.archetypeId === 'brute') {
      // Twin horns
      g.moveTo(headX - 5, headY - headR * 0.7)
        .lineTo(headX - 9, headY - headR - 6)
        .moveTo(headX + 5, headY - headR * 0.7)
        .lineTo(headX + 9, headY - headR - 6)
        .stroke({ width: 2.6, color: accentCol, alpha, cap: 'round' });
    }
    // Glowing eye dot
    g.circle(headX + fDir * 2.5, headY - 0.5, 2.0).fill({ color: accentCol, alpha });
  }

  // Small crisp HP bar above damaged Elites or Brutes
  if (enemy.state === 'alive' && (enemy.isElite || (enemy.archetypeId === 'brute' && enemy.hp < enemy.maxHp))) {
    const bw = enemy.isElite ? 42 : 30;
    const bh = 4;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const by = headY - headR - 14;
    g.rect(-bw * 0.5, by, bw, bh).fill({ color: 0x090b10, alpha: 0.78 });
    g.rect(-bw * 0.5, by, bw * ratio, bh).fill({
      color: enemy.eliteModifier === 'armored' ? 0xfbbf24 : enemy.eliteModifier === 'explosive' ? 0xf97316 : 0xf43f5e,
      alpha: 0.95,
    });
  }
}
