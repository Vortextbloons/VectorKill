import type { Graphics } from 'pixi.js';
import type { CharacterConfig, PlayerState } from '../data/types';
import type { WeaponId } from '../data/types/ids';
import { WEAPONS } from '../data/weapons';
import { drawMaul } from './ForgeRenderer';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';

export interface WeaponHandOut {
  lHandX: number;
  lHandY: number;
  rHandX: number;
  rHandY: number;
  aimAngle: number;
  pull: number;
}

export interface WeaponPoseContext {
  player: PlayerState;
  neckX: number;
  neckY: number;
  hipX: number;
  hipY: number;
  headX: number;
  headY: number;
  fDir: number;
  fallDir: number;
  facingX: number;
  adx: number;
  ady: number;
  swing: number;
  lift: number;
  reach: number;
  attackT: number;
  sweepProg: number;
  backhand: boolean;
  curAtkAngle: number;
  baseAtkAngle: number;
  isCharging: boolean;
  chargeP: number;
}

export interface WeaponDrawContext extends WeaponPoseContext {
  char: CharacterConfig;
  bodyCol: number;
  outCol: number;
  timeSec: number;
  blinkAlpha: number;
  rHandX: number;
  rHandY: number;
  lHandX: number;
  lHandY: number;
  aimAngle: number;
  pull: number;
  fall: number;
  /** Weapon-scoped mutation accent tint (0 = use character accent). */
  weaponTint: number;
}

export interface WeaponPresentation {
  readonly stanceWidth?: number;
  readonly supportsChargePose?: boolean;
  readonly drawsHeadband: boolean;
  readonly outlineWidth: number;
  readonly bodyWidth: number;
  computeHands(ctx: WeaponPoseContext, out: WeaponHandOut): void;
  drawBackAccessory(g: Graphics, ctx: WeaponDrawContext): void;
  /** Optional head/torso overlay (e.g. welding helmet, furnace grille). */
  drawBodyOverlay?(g: Graphics, ctx: WeaponDrawContext): void;
  drawWeapon(g: Graphics, ctx: WeaponDrawContext): void;
  drawDroppedWeapon(g: Graphics, ctx: WeaponDrawContext): void;
}

function drawDefaultDroppedWeapon(g: Graphics, ctx: WeaponDrawContext): void {
  const dropT = Math.min(1, ctx.fall * 1.4);
  const dropX = ctx.fallDir * (22 + dropT * 24);
  const dropY = -Math.sin(dropT * Math.PI) * 28 - 2;
  const dropAng = dropT * Math.PI * 2.2 * ctx.fallDir + 0.25;
  const bx = dropX + Math.cos(dropAng) * 26;
  const by = dropY + Math.sin(dropAng) * 26;
  g.moveTo(dropX, dropY)
    .lineTo(bx, by)
    .stroke({ width: 3.2, color: ctx.char.accentColor, alpha: 0.78, cap: 'round' })
    .moveTo(dropX, dropY)
    .lineTo(bx, by)
    .stroke({ width: 1.5, color: 0xffffff, alpha: 0.95, cap: 'round' });
}

const kineticSlashPresentation: WeaponPresentation = {
  drawsHeadband: true,
  outlineWidth: 7.4,
  bodyWidth: 4.3,
  computeHands(ctx, out) {
    const carryX = ctx.fDir * (12.5 - ctx.swing * 3);
    const carryY = 9.5 + ctx.lift * 1.5;
    const freeX = -ctx.fDir * (7 - ctx.swing * 6);
    out.lHandX = ctx.neckX + freeX * (1 - ctx.reach) - ctx.adx * 14 * ctx.reach;
    out.lHandY = ctx.neckY + (11.5 - ctx.lift * 1.5) * (1 - ctx.reach) + 9 * ctx.reach;
    out.rHandX = ctx.neckX + carryX * (1 - ctx.reach) + Math.cos(ctx.curAtkAngle) * 20 * ctx.reach;
    out.rHandY = ctx.neckY + carryY * (1 - ctx.reach) + (Math.sin(ctx.curAtkAngle) * 15 + 1) * ctx.reach;
    out.aimAngle = ctx.curAtkAngle;
    out.pull = 0;
  },
  drawBackAccessory(g, ctx) {
    const sx0 = ctx.neckX - ctx.fDir * 4;
    const sy0 = ctx.neckY + 5;
    const sx1 = ctx.hipX - ctx.fDir * 14;
    const sy1 = ctx.hipY + 9;
    g.moveTo(sx0, sy0)
      .lineTo(sx1, sy1)
      .stroke({ width: 3.4, color: 0x0f172a, alpha: ctx.blinkAlpha * 0.9, cap: 'round' })
      .moveTo(sx0, sy0)
      .lineTo(sx1, sy1)
      .stroke({ width: 1.3, color: ctx.char.headbandColor, alpha: ctx.blinkAlpha * 0.85, cap: 'round' });
  },
  drawWeapon(g, ctx) {
    const { char, player, fDir, swing, reach, attackT, backhand, curAtkAngle, rHandX, rHandY, blinkAlpha } = ctx;
    const carryAngle = (fDir > 0 ? 0 : Math.PI) + fDir * (-0.42 + swing * 0.08);
    const delta = curAtkAngle - carryAngle;
    const bladeAngle = carryAngle + Math.atan2(Math.sin(delta), Math.cos(delta)) * reach;
    const bladeLen = 26 + reach * 7;
    const bx = rHandX + Math.cos(bladeAngle) * bladeLen;
    const by = rHandY + Math.sin(bladeAngle) * bladeLen;
    const bladeCol = player.wrathBuffTimer > 0 ? 0xf97316 : ctx.weaponTint || char.accentColor;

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
        color: bladeCol,
        alpha: attackT * 0.55,
        cap: 'round',
        join: 'round',
      });
    }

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
        color: bladeCol,
        alpha: blinkAlpha * 0.92,
        cap: 'round',
      })
      .moveTo(guardX, guardY)
      .lineTo(bx, by)
      .stroke({ width: 1.5, color: 0xffffff, alpha: blinkAlpha, cap: 'round' });
  },
  drawDroppedWeapon: drawDefaultDroppedWeapon,
};

const spiritBowPresentation: WeaponPresentation = {
  supportsChargePose: true,
  drawsHeadband: true,
  outlineWidth: 7.4,
  bodyWidth: 4.3,
  computeHands(ctx, out) {
    const carry = (ctx.fDir > 0 ? 0 : Math.PI) + ctx.fDir * (0.14 + ctx.lift * 0.06);
    const aim = ctx.isCharging
      ? Math.atan2((ctx.player.facingX + ctx.player.facingY) * ISO_SCALE_Y, ctx.facingX * ISO_SCALE_X)
      : ctx.baseAtkAngle;
    const draw = ctx.isCharging ? 1 : ctx.reach;
    const bowAngle = carry + Math.atan2(Math.sin(aim - carry), Math.cos(aim - carry)) * draw;
    const pull = ctx.isCharging ? 4.5 + ctx.chargeP * 13.5 : 3.5 + 7.5 * ctx.attackT;
    const nx = Math.cos(bowAngle);
    const ny = Math.sin(bowAngle);
    const extension = 15.5 + draw * 3 - ctx.swing * (1 - draw);
    const offset = ctx.fDir * (8 - draw * 2);
    out.rHandX = ctx.neckX + nx * extension - ny * offset;
    out.rHandY = ctx.neckY + ny * extension + nx * offset;
    // The string hand stays on the nock as the bow rotates and releases.
    out.lHandX = out.rHandX - nx * (16.5 + pull);
    out.lHandY = out.rHandY - ny * (16.5 + pull);
    out.aimAngle = bowAngle;
    out.pull = pull;
  },
  drawBackAccessory(g, ctx) {
    const sx0 = ctx.neckX - ctx.fDir * 4;
    const sy0 = ctx.neckY + 5;
    const sx1 = ctx.hipX - ctx.fDir * 14;
    const sy1 = ctx.hipY + 9;
    g.moveTo(sx0 - ctx.fDir * 2, sy0 - 4)
      .lineTo(sx1, sy1)
      .stroke({ width: 5.5, color: 0x064e3b, alpha: ctx.blinkAlpha * 0.92, cap: 'round' })
      .moveTo(sx0 - ctx.fDir * 2, sy0 - 4)
      .lineTo(sx0 - ctx.fDir * 5, sy0 - 9)
      .moveTo(sx0, sy0 - 2)
      .lineTo(sx0 - ctx.fDir * 2, sy0 - 8)
      .stroke({ width: 1.8, color: 0x6ee7b7, alpha: ctx.blinkAlpha * 0.92, cap: 'round' });
  },
  drawWeapon(g, ctx) {
    const { char, player, aimAngle, pull, rHandX, rHandY, lHandX, lHandY, isCharging, chargeP, timeSec, blinkAlpha } =
      ctx;
    const accent = player.wrathBuffTimer > 0 ? 0xf97316 : ctx.weaponTint || char.accentColor;
    const nx = Math.cos(aimAngle);
    const ny = Math.sin(aimAngle);
    const px = -ny;
    const py = nx;
    const halfH = 19;
    const tipTopX = lHandX + nx * pull + px * halfH;
    const tipTopY = lHandY + ny * pull + py * halfH;
    const tipBotX = lHandX + nx * pull - px * halfH;
    const tipBotY = lHandY + ny * pull - py * halfH;

    g.moveTo(tipTopX, tipTopY)
      .lineTo(lHandX, lHandY)
      .lineTo(tipBotX, tipBotY)
      .stroke({
        width: isCharging ? 1.8 + chargeP * 1.2 : 1.6,
        color: isCharging && chargeP > 0.75 ? 0xfef08a : 0xecfdf5,
        alpha: blinkAlpha * 0.94,
      });

    g.moveTo(tipTopX, tipTopY)
      .quadraticCurveTo(rHandX + px * 8, rHandY + py * 8, rHandX, rHandY)
      .quadraticCurveTo(rHandX - px * 8, rHandY - py * 8, tipBotX, tipBotY)
      .stroke({ width: 5.2, color: 0x064e3b, alpha: blinkAlpha, cap: 'round' })
      .moveTo(tipTopX, tipTopY)
      .quadraticCurveTo(rHandX + px * 8, rHandY + py * 8, rHandX, rHandY)
      .quadraticCurveTo(rHandX - px * 8, rHandY - py * 8, tipBotX, tipBotY)
      .stroke({
        width: isCharging ? 2.8 + chargeP * 1.4 : 2.6,
        color: isCharging && chargeP > 0.72 ? 0xfef08a : accent,
        alpha: blinkAlpha,
        cap: 'round',
      });

    const arrowTipX = rHandX + nx * (14 + pull * 0.32);
    const arrowTipY = rHandY + ny * (14 + pull * 0.32);
    g.moveTo(lHandX, lHandY)
      .lineTo(arrowTipX, arrowTipY)
      .stroke({
        width: isCharging ? 2.4 + chargeP * 2.4 : 2.1,
        color: isCharging && chargeP > 0.72 ? 0xfef08a : 0xecfdf5,
        alpha: blinkAlpha * 0.96,
        cap: 'round',
      });
    if (isCharging) {
      const orbR = 3.5 + chargeP * 7.5 + Math.sin(timeSec * 28) * 1.2;
      const orbCol = chargeP > 0.75 ? 0xfef08a : accent;
      g.circle(arrowTipX, arrowTipY, orbR * 1.6).fill({ color: orbCol, alpha: 0.25 + chargeP * 0.2 });
      g.circle(arrowTipX, arrowTipY, orbR).fill({ color: orbCol, alpha: 0.85 });
      g.circle(arrowTipX, arrowTipY, orbR * 0.48).fill({ color: 0xffffff, alpha: 0.98 });
    } else {
      g.circle(arrowTipX, arrowTipY, 2.5).fill({
        color: player.momentum > 0.9 ? 0xfef08a : accent,
        alpha: blinkAlpha,
      });
    }
  },
  drawDroppedWeapon: drawDefaultDroppedWeapon,
};

const thrusterMaulPresentation: WeaponPresentation = {
  drawsHeadband: false,
  stanceWidth: 11,
  outlineWidth: 9.6,
  bodyWidth: 6,
  computeHands(ctx, out) {
    const slam =
      !!ctx.player.skillRanks.r_wpn_key && ctx.player.attackCounter > 0 && ctx.player.attackCounter % 4 === 0;
    const carry = -Math.PI / 2 - ctx.fDir * (0.73 + ctx.lift * 0.12);
    const sweep = Math.min(1, Math.max(0, (ctx.sweepProg - 0.1) / 0.45));
    const width = WEAPONS.thruster_maul.projectile.arcWidth;
    const arc = (ctx.backhand ? 1 : -1) * (sweep - 0.5) * width;
    const target = slam ? -Math.PI / 2 + ctx.fDir * sweep * 2.75 : ctx.baseAtkAngle + arc;
    const weight = Math.min(1, ctx.sweepProg * 7, ctx.attackT * 3.3);
    const maulAngle =
      ctx.player.dashTimer > 0
        ? Math.atan2(
            (ctx.player.dashDirX + ctx.player.dashDirY) * ISO_SCALE_Y,
            (ctx.player.dashDirX - ctx.player.dashDirY) * ISO_SCALE_X,
          ) -
          Math.PI / 2
        : carry + Math.atan2(Math.sin(target - carry), Math.cos(target - carry)) * weight;
    out.rHandX = ctx.neckX + ctx.fDir * 10 + Math.cos(maulAngle) * 8 * weight;
    out.rHandY = ctx.neckY + 6 + Math.sin(maulAngle) * 9 * weight;
    out.lHandX = out.rHandX - Math.cos(maulAngle) * 11;
    out.lHandY = out.rHandY - Math.sin(maulAngle) * 11;
    out.aimAngle = maulAngle;
    out.pull = 0;
  },
  drawBackAccessory(g, ctx) {
    const heat = ctx.player.passiveOverdriveTimer > 0 ? 1 : ctx.player.momentum;
    for (let i = 0; i < 3; i++) {
      const x = ctx.neckX - ctx.fDir * (8 + i * 4);
      const y = ctx.neckY - 11 + i * 4;
      g.moveTo(x, y)
        .lineTo(x + ctx.fDir * 3, ctx.neckY + 10)
        .stroke({ width: 5, color: 0x101925 });
      g.moveTo(x, y)
        .lineTo(x + ctx.fDir * 2, ctx.neckY + 6)
        .stroke({ width: 2.6, color: 0x7d8b9d });
      g.circle(x, y, 2.3).fill(heat > 0.75 ? 0xffefad : 0xff7516);
      if (heat > 0.45 || ctx.player.dashTimer > 0) {
        const length = (5 + 4 * Math.sin(ctx.timeSec * 26 + i)) * (heat + (ctx.player.dashTimer > 0 ? 2 : 0));
        g.moveTo(x, y)
          .lineTo(x - ctx.fDir * length, y - length)
          .stroke({ width: 3.5, color: 0xff7516, alpha: 0.68 });
      }
    }
  },
  drawBodyOverlay(g, ctx) {
    const heat = ctx.player.passiveOverdriveTimer > 0 ? 1 : ctx.player.momentum;
    const redline = ctx.player.redlineHeat > 0.25;
    const glow = redline ? 0xffffff : heat >= 1 ? 0xfff6ce : heat > 0.75 ? 0xffbe36 : 0xff7a18;
    const vx = ctx.headX + ctx.fDir * 2;
    g.moveTo(ctx.headX, ctx.headY - 10)
      .lineTo(ctx.headX + ctx.fDir * 10, ctx.headY - 5)
      .lineTo(ctx.headX + ctx.fDir * 8, ctx.headY + 6)
      .lineTo(ctx.headX, ctx.headY + 9)
      .lineTo(ctx.headX - ctx.fDir * 8, ctx.headY + 4)
      .lineTo(ctx.headX - ctx.fDir * 9, ctx.headY - 6)
      .closePath()
      .fill(ctx.bodyCol)
      .stroke({ width: 2, color: ctx.outCol });
    g.moveTo(vx - 7, ctx.headY - 1)
      .lineTo(vx + 7, ctx.headY - 1)
      .stroke({ color: ctx.outCol, width: 7 });
    g.moveTo(vx - 7, ctx.headY - 1)
      .lineTo(vx + 7, ctx.headY - 1)
      .stroke({ color: glow, width: 3.2 });
    g.moveTo(vx, ctx.headY - 1)
      .lineTo(vx + ctx.fDir * 6, ctx.headY - 1)
      .stroke({ color: 0xfff7c5, width: 1.6 });
    g.moveTo(ctx.neckX, ctx.neckY + 3)
      .lineTo(ctx.hipX, ctx.hipY - 4)
      .stroke({ width: 10, color: ctx.outCol });
    for (let j = 0; j < 3; j++) {
      const x = ctx.neckX + ((ctx.hipX - ctx.neckX) * j) / 4;
      const y = ctx.neckY + 4 + j * 3.6;
      g.moveTo(x - 3, y)
        .lineTo(x + 3, y)
        .stroke({ width: 2, color: glow });
    }
  },
  drawWeapon(g, ctx) {
    const heat = ctx.player.passiveOverdriveTimer > 0 ? 1 : ctx.player.momentum;
    const glow = heat >= 1 ? 0xfff6ce : heat > 0.75 ? 0xffbe36 : 0xff7a18;
    const thrust =
      ctx.player.dashTimer > 0
        ? Math.min(1, 0.22 + ctx.player.dashSpeed / 540)
        : Math.max(0, 1 - Math.abs(ctx.attackT - 0.68) * 4);
    drawMaul(
      g,
      ctx.rHandX,
      ctx.rHandY,
      ctx.aimAngle,
      ctx.player.dashTimer > 0 ? 1 : ctx.backhand ? 1 : -1,
      thrust,
      heat,
      ctx.timeSec,
      30 + ctx.reach * 7,
    );
    g.circle(ctx.lHandX, ctx.lHandY, 5.3)
      .circle(ctx.rHandX, ctx.rHandY, 5.6)
      .fill(ctx.bodyCol)
      .stroke({ width: 2, color: ctx.outCol });
    g.circle(ctx.rHandX, ctx.rHandY, 2.4).fill(glow);
  },
  drawDroppedWeapon(g, ctx) {
    drawMaul(g, ctx.fallDir * 24, -10, ctx.fallDir > 0 ? 0 : Math.PI, 1, 0, 0, ctx.timeSec);
  },
};

const prismFacetColor = (f: number): number => (f === 1 ? 0xd946ef : f === 2 ? 0x818cf8 : 0x22d3ee);

const prismLockPresentation: WeaponPresentation = {
  drawsHeadband: true,
  outlineWidth: 7.0,
  bodyWidth: 4.1,
  computeHands(ctx, out) {
    const aim = ctx.baseAtkAngle;
    const recoil = ctx.attackT * 4.5;
    const nx = Math.cos(aim);
    const ny = Math.sin(aim);
    const px = -ny;
    const py = nx;
    // Two-handed carbine hold with crisp recoil kick back into the shoulder
    out.rHandX = ctx.neckX + nx * (8 - recoil) - px * ctx.fDir * 4;
    out.rHandY = ctx.neckY + 7 + ny * (8 - recoil) - py * ctx.fDir * 4;
    out.lHandX = ctx.neckX + nx * (20 - recoil * 0.7) + px * ctx.fDir * 2;
    out.lHandY = ctx.neckY + 8 + ny * (20 - recoil * 0.7) + py * ctx.fDir * 2;
    out.aimAngle = aim;
    out.pull = recoil;
  },
  drawBackAccessory(g, ctx) {
    // Floating iridescent 3-crystal prism halo behind Kyoka's shoulders
    const activeFacet = ctx.player.prismFacet ?? 0;
    const cx = ctx.neckX - ctx.fDir * 3;
    const cy = ctx.neckY + 1;
    const rot = ctx.timeSec * 1.45 + (ctx.player.prismShiftFlash ?? 0) * 14;
    const rx = ctx.player.prismTriadActive ? 22 : 17;
    const ry = ctx.player.prismTriadActive ? 10 : 8;
    g.ellipse(cx, cy, rx, ry).stroke({
      width: 1.4,
      color: ctx.player.prismTriadActive ? 0xd946ef : 0x38bdf8,
      alpha: ctx.blinkAlpha * 0.55,
    });
    for (let k = 0; k < 3; k++) {
      const a = rot + (k / 3) * Math.PI * 2;
      const sx = cx + Math.cos(a) * rx;
      const sy = cy + Math.sin(a) * ry - 2;
      const isActive = k === activeFacet || !!ctx.player.prismTriadActive;
      const sz = isActive ? 5.6 : 3.6;
      const col = prismFacetColor(k);
      g.moveTo(sx, sy - sz * 1.25)
        .lineTo(sx + sz * 0.72, sy)
        .lineTo(sx, sy + sz * 1.25)
        .lineTo(sx - sz * 0.72, sy)
        .closePath()
        .fill({ color: col, alpha: ctx.blinkAlpha * (isActive ? 0.96 : 0.52) })
        .stroke({ width: isActive ? 1.4 : 0.9, color: 0xffffff, alpha: ctx.blinkAlpha * (isActive ? 0.95 : 0.45) });
    }
  },
  drawWeapon(g, ctx) {
    const { rHandX, rHandY, aimAngle, timeSec, blinkAlpha, player, attackT } = ctx;
    const facet = player.prismFacet ?? 0;
    const fCol = player.prismTriadActive ? prismFacetColor(Math.floor(timeSec * 8) % 3) : prismFacetColor(facet);
    const nx = Math.cos(aimAngle);
    const ny = Math.sin(aimAngle);
    const px = -ny;
    const py = nx;

    // Rifle silhouette: stock, pistol grip, receiver, holo scope, crystal mag, twin-rail barrel, muzzle brake
    const buttX = rHandX - nx * 12;
    const buttY = rHandY - ny * 12;
    const chX = rHandX + nx * 8;
    const chY = rHandY + ny * 8;
    const barrelStartX = rHandX + nx * 13;
    const barrelStartY = rHandY + ny * 13;
    const muzzleX = rHandX + nx * 35;
    const muzzleY = rHandY + ny * 35;
    const sideSign = ctx.fDir >= 0 ? -1 : 1; // keep scope "up" on screen regardless of facing

    // Buttstock + angled pad
    g.moveTo(buttX, buttY)
      .lineTo(rHandX + nx * 2, rHandY + ny * 2)
      .stroke({ width: 6.2, color: 0x1e1b4b, alpha: blinkAlpha, cap: 'round' })
      .moveTo(buttX - px * 3, buttY - py * 3)
      .lineTo(buttX + px * 3, buttY + py * 3)
      .stroke({ width: 2.2, color: 0x22d3ee, alpha: blinkAlpha, cap: 'round' });
    // Pistol grip & angled crystal magazine
    g.moveTo(rHandX + nx * 1, rHandY + ny * 1)
      .lineTo(rHandX - nx * 1 - px * sideSign * 6, rHandY - ny * 1 - py * sideSign * 6)
      .stroke({ width: 3.4, color: 0x1e1b4b, alpha: blinkAlpha, cap: 'round' });
    g.moveTo(chX, chY)
      .lineTo(chX - nx * 1.5 - px * sideSign * 7, chY - ny * 1.5 - py * sideSign * 7)
      .stroke({ width: 3.4, color: fCol, alpha: blinkAlpha * 0.92, cap: 'round' });
    // Main receiver + raised holo scope
    g.moveTo(rHandX - nx * 1, rHandY - ny * 1)
      .lineTo(barrelStartX, barrelStartY)
      .stroke({ width: 5.8, color: 0x2e2a66, alpha: blinkAlpha, cap: 'round' });
    g.moveTo(rHandX + nx * 2 + px * sideSign * 5.2, rHandY + ny * 2 + py * sideSign * 5.2)
      .lineTo(rHandX + nx * 11 + px * sideSign * 5.2, rHandY + ny * 11 + py * sideSign * 5.2)
      .stroke({ width: 3.2, color: 0x1e1b4b, alpha: blinkAlpha, cap: 'round' });
    g.circle(rHandX + nx * 11.5 + px * sideSign * 5.2, rHandY + ny * 11.5 + py * sideSign * 5.2, 1.3).fill({
      color: 0x22d3ee,
      alpha: blinkAlpha,
    });
    // Twin-rail hard-light barrel & muzzle brake
    g.moveTo(barrelStartX + px * 1.6, barrelStartY + py * 1.6)
      .lineTo(muzzleX + px * 1.1, muzzleY + py * 1.1)
      .moveTo(barrelStartX - px * 1.6, barrelStartY - py * 1.6)
      .lineTo(muzzleX - px * 1.1, muzzleY - py * 1.1)
      .stroke({ width: 1.7, color: 0xe0f2fe, alpha: blinkAlpha * 0.95, cap: 'round' });
    g.moveTo(barrelStartX, barrelStartY)
      .lineTo(muzzleX - nx * 2, muzzleY - ny * 2)
      .stroke({ width: 2.6, color: 0x1e1b4b, alpha: blinkAlpha, cap: 'round' });
    g.moveTo(muzzleX - nx * 1 - px * 2.5, muzzleY - ny * 1 - py * 2.5)
      .lineTo(muzzleX - nx * 1 + px * 2.5, muzzleY - ny * 1 + py * 2.5)
      .stroke({ width: 2.6, color: 0x1e1b4b, alpha: blinkAlpha, cap: 'round' });

    // Rotating crystal chamber (splits wide open during natural crystal reload!)
    const reloadOpen = player.prismReloading ? Math.sin((player.prismReloadProgress ?? 0) * Math.PI) * 9 : 0;
    const shiftPop = (player.prismShiftFlash ?? 0) > 0 ? 1.45 : 1;
    const spin = timeSec * (player.prismReloading ? 12 : 4.2) + (player.prismShiftFlash ?? 0) * 18;
    for (let k = 0; k < 3; k++) {
      const a = spin + (k / 3) * Math.PI * 2;
      const dist = (2.6 + reloadOpen) * shiftPop;
      const sx = chX + px * Math.cos(a) * dist + nx * Math.sin(a) * dist * 0.55;
      const sy = chY + py * Math.cos(a) * dist + ny * Math.sin(a) * dist * 0.55;
      g.moveTo(sx, sy - 3.6)
        .lineTo(sx + 2.4, sy)
        .lineTo(sx, sy + 3.6)
        .lineTo(sx - 2.4, sy)
        .closePath()
        .fill({ color: player.prismReloading ? prismFacetColor(k) : fCol, alpha: blinkAlpha * 0.95 })
        .stroke({ width: 0.9, color: 0xffffff, alpha: blinkAlpha });
    }
    // Core glow + muzzle flash
    const lowClip = !player.prismReloading && (player.prismAmmoRatio ?? 1) <= 0.25;
    g.circle(chX, chY, 3.2 + (lowClip ? 1.2 * Math.sin(timeSec * 22) : 0)).fill({
      color: lowClip ? 0xfef08a : 0xffffff,
      alpha: blinkAlpha * 0.92,
    });
    if (attackT > 0.2) {
      g.circle(muzzleX + nx * 3, muzzleY + ny * 3, 5.5 * attackT).fill({ color: fCol, alpha: attackT * 0.72 });
      g.circle(muzzleX + nx * 3, muzzleY + ny * 3, 2.5 * attackT).fill({ color: 0xffffff, alpha: attackT });
    }
  },
  drawDroppedWeapon(g, ctx) {
    drawDefaultDroppedWeapon(g, ctx);
  },
};

const galeShurikenPresentation: WeaponPresentation = {
  drawsHeadband: true,
  outlineWidth: 7.2,
  bodyWidth: 4.2,
  computeHands(ctx, out) {
    const aim = ctx.baseAtkAngle;
    const nx = Math.cos(aim);
    const ny = Math.sin(aim);
    const throwExt = ctx.attackT * 10;
    out.rHandX = ctx.neckX + nx * (11 + throwExt) + ctx.fDir * 4;
    out.rHandY = ctx.neckY + 7 + ny * (11 + throwExt);
    out.lHandX = ctx.neckX - ctx.fDir * 10;
    out.lHandY = ctx.neckY + 10 + ctx.lift * 1.5;
    out.aimAngle = aim;
    out.pull = throwExt;
  },
  drawBackAccessory(g, ctx) {
    // Ninja kunai bandolier across Kensei's back
    const sx0 = ctx.neckX - ctx.fDir * 5;
    const sy0 = ctx.neckY + 4;
    const sx1 = ctx.hipX + ctx.fDir * 6;
    const sy1 = ctx.hipY - 2;
    g.moveTo(sx0, sy0)
      .lineTo(sx1, sy1)
      .stroke({ width: 3.4, color: 0x0f172a, alpha: ctx.blinkAlpha * 0.9, cap: 'round' });
    for (let k = 0; k < 3; k++) {
      const u = 0.25 + k * 0.25;
      const kx = sx0 + (sx1 - sx0) * u;
      const ky = sy0 + (sy1 - sy0) * u;
      g.moveTo(kx - 2, ky - 5)
        .lineTo(kx + 2, ky + 5)
        .stroke({ width: 2, color: 0x06b6d4, alpha: ctx.blinkAlpha * 0.95, cap: 'round' });
    }
  },
  drawWeapon(g, ctx) {
    const { rHandX, rHandY, timeSec, blinkAlpha, player } = ctx;
    const spin = timeSec * 14;
    const col = player.wrathBuffTimer > 0 ? 0xf97316 : ctx.weaponTint || 0x06b6d4;
    const r = 11 + ctx.attackT * 4;
    for (let k = 0; k < 4; k++) {
      const a = spin + k * Math.PI * 0.5;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const pa = -sa;
      const pb = ca;
      g.moveTo(rHandX, rHandY)
        .lineTo(rHandX + ca * r * 0.35 + pa * 3.5, rHandY + sa * r * 0.35 + pb * 3.5)
        .lineTo(rHandX + ca * r, rHandY + sa * r)
        .lineTo(rHandX + ca * r * 0.35 - pa * 3.5, rHandY + sa * r * 0.35 - pb * 3.5)
        .closePath()
        .fill({ color: col, alpha: blinkAlpha * 0.95 })
        .stroke({ width: 1.0, color: 0xecfeff, alpha: blinkAlpha });
    }
    g.circle(rHandX, rHandY, 2.8).fill({ color: 0x0f172a, alpha: blinkAlpha });
    g.circle(rHandX, rHandY, 1.3).fill({ color: 0xffffff, alpha: blinkAlpha });
  },
  drawDroppedWeapon: drawDefaultDroppedWeapon,
};

const spiritRepeaterPresentation: WeaponPresentation = {
  drawsHeadband: true,
  outlineWidth: 7.2,
  bodyWidth: 4.2,
  computeHands(ctx, out) {
    const aim = ctx.baseAtkAngle;
    const nx = Math.cos(aim);
    const ny = Math.sin(aim);
    const kick = ctx.attackT * 4;
    out.rHandX = ctx.neckX + nx * (10 - kick);
    out.rHandY = ctx.neckY + 7 + ny * (10 - kick);
    out.lHandX = ctx.neckX + nx * (20 - kick * 0.5);
    out.lHandY = ctx.neckY + 8 + ny * (20 - kick * 0.5);
    out.aimAngle = aim;
    out.pull = kick;
  },
  drawBackAccessory: spiritBowPresentation.drawBackAccessory,
  drawWeapon(g, ctx) {
    const { rHandX, rHandY, aimAngle, blinkAlpha, player, attackT } = ctx;
    const col = player.wrathBuffTimer > 0 ? 0xf97316 : ctx.weaponTint || 0x10b981;
    const nx = Math.cos(aimAngle);
    const ny = Math.sin(aimAngle);
    const px = -ny;
    const py = nx;
    const tipX = rHandX + nx * 24;
    const tipY = rHandY + ny * 24;
    // Crossbow stock & rail
    g.moveTo(rHandX - nx * 8, rHandY - ny * 8)
      .lineTo(tipX, tipY)
      .stroke({ width: 5.5, color: 0x064e3b, alpha: blinkAlpha, cap: 'round' })
      .moveTo(rHandX - nx * 4, rHandY - ny * 4)
      .lineTo(tipX, tipY)
      .stroke({ width: 2.2, color: 0xecfdf5, alpha: blinkAlpha, cap: 'round' });
    // Horizontal spirit limbs (bow arms perpendicular to rail)
    const lx1 = rHandX + nx * 16 + px * 14;
    const ly1 = rHandY + ny * 16 + py * 14;
    const lx2 = rHandX + nx * 16 - px * 14;
    const ly2 = rHandY + ny * 16 - py * 14;
    g.moveTo(lx1, ly1)
      .quadraticCurveTo(tipX, tipY, lx2, ly2)
      .stroke({ width: 4.2, color: 0x064e3b, alpha: blinkAlpha, cap: 'round' })
      .moveTo(lx1, ly1)
      .quadraticCurveTo(tipX, tipY, lx2, ly2)
      .stroke({ width: 2.1, color: col, alpha: blinkAlpha, cap: 'round' });
    // Glowing 3-bolt rail magazine pips
    for (let k = 0; k < 3; k++) {
      const mx = rHandX + nx * (4 + k * 5) + px * 3.5;
      const my = rHandY + ny * (4 + k * 5) + py * 3.5;
      g.circle(mx, my, 1.8).fill({ color: attackT > 0.2 ? 0xfef08a : 0x6ee7b7, alpha: blinkAlpha });
    }
  },
  drawDroppedWeapon: drawDefaultDroppedWeapon,
};

const furnacePilebunkerPresentation: WeaponPresentation = {
  drawsHeadband: false,
  stanceWidth: 12,
  outlineWidth: 9.4,
  bodyWidth: 5.9,
  computeHands(ctx, out) {
    const aim = ctx.baseAtkAngle;
    const nx = Math.cos(aim);
    const ny = Math.sin(aim);
    const thrust = ctx.attackT > 0 ? Math.sin(ctx.attackT * Math.PI) * 14 : 0;
    out.rHandX = ctx.neckX + nx * (12 + thrust) + ctx.fDir * 4;
    out.rHandY = ctx.neckY + 7 + ny * (12 + thrust);
    out.lHandX = ctx.neckX - ctx.fDir * 11;
    out.lHandY = ctx.neckY + 9;
    out.aimAngle = aim;
    out.pull = thrust;
  },
  drawBackAccessory: thrusterMaulPresentation.drawBackAccessory,
  drawBodyOverlay: thrusterMaulPresentation.drawBodyOverlay,
  drawWeapon(g, ctx) {
    const { rHandX, rHandY, aimAngle, blinkAlpha, pull, timeSec } = ctx;
    const nx = Math.cos(aimAngle);
    const ny = Math.sin(aimAngle);
    const px = -ny;
    const py = nx;
    const backX = rHandX - nx * 12;
    const backY = rHandY - ny * 12;
    const barrelX = rHandX + nx * 18;
    const barrelY = rHandY + ny * 18;
    const spikeLen = 14 + pull * 1.4;
    const spikeX = barrelX + nx * spikeLen;
    const spikeY = barrelY + ny * spikeLen;

    // Heavy armored hydraulic sleeve
    g.moveTo(backX, backY)
      .lineTo(barrelX, barrelY)
      .stroke({ width: 12, color: 0x111827, alpha: blinkAlpha, cap: 'round' })
      .moveTo(backX, backY)
      .lineTo(barrelX, barrelY)
      .stroke({ width: 8, color: 0x475569, alpha: blinkAlpha, cap: 'round' });
    // Glowing orange furnace vent stripes
    for (let k = 0; k < 2; k++) {
      const vx = rHandX + nx * (2 + k * 7);
      const vy = rHandY + ny * (2 + k * 7);
      g.moveTo(vx - px * 4.5, vy - py * 4.5)
        .lineTo(vx + px * 4.5, vy + py * 4.5)
        .stroke({ width: 2.3, color: 0xff7a18, alpha: blinkAlpha });
    }
    // Telescoping heated piston spike
    g.moveTo(barrelX, barrelY)
      .lineTo(spikeX, spikeY)
      .stroke({ width: 5.2, color: 0x111827, alpha: blinkAlpha, cap: 'round' })
      .moveTo(barrelX, barrelY)
      .lineTo(spikeX, spikeY)
      .stroke({ width: 2.8, color: pull > 4 ? 0xfef08a : 0xff7a18, alpha: blinkAlpha, cap: 'round' });
    // Muzzle blast ring on punch
    if (pull > 5) {
      g.circle(spikeX, spikeY, 6 + Math.sin(timeSec * 40) * 2).fill({ color: 0xffd166, alpha: 0.72 });
    }
  },
  drawDroppedWeapon: drawDefaultDroppedWeapon,
};

export const WEAPON_PRESENTATIONS = {
  kinetic_slash: kineticSlashPresentation,
  spirit_bow: spiritBowPresentation,
  thruster_maul: thrusterMaulPresentation,
  prism_lock_rifle: prismLockPresentation,
  gale_shuriken: galeShurikenPresentation,
  spirit_repeater: spiritRepeaterPresentation,
  furnace_pilebunker: furnacePilebunkerPresentation,
} as const satisfies Record<WeaponId, WeaponPresentation>;

export function getWeaponPresentation(weaponId: WeaponId): WeaponPresentation {
  return WEAPON_PRESENTATIONS[weaponId];
}
