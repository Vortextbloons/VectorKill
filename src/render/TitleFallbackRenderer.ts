// Lightweight Canvas2D title showcase for the cold shell before the lazy Pixi
// runtime is ready. This module owns the animation loop/resize handling; Svelte
// components only mount and destroy it.

const TAU = Math.PI * 2;
const EMBER_COUNT = 28;
const SLASH_CYCLE = 3.2;

function drawTitleSlash(ctx: CanvasRenderingContext2D, px: number, py: number, time: number, zoom: number): void {
  const cycle = time % SLASH_CYCLE;
  if (cycle >= 0.52) return;
  const t = cycle / 0.52;
  const alpha = Math.sin(t * Math.PI) * 0.85;
  const travel = t * 210;
  const baseAngle = -0.32;
  const cx = px + Math.cos(baseAngle) * (24 + travel) * zoom;
  const cy = py - 24 * zoom + Math.sin(baseAngle) * (24 + travel) * zoom * 0.5;
  const segs = 12;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    const arc = pass === 0 ? 1.48 : 1.48 * 0.92;
    const radius = 64 * zoom * (pass === 0 ? 0.72 : 0.76);
    const radiusY = radius * 0.61;
    ctx.beginPath();
    for (let s = 0; s <= segs; s++) {
      const ang = baseAngle - arc / 2 + (s / segs) * arc;
      const sx = cx + Math.cos(ang) * radius;
      const sy = cy + Math.sin(ang) * radiusY;
      if (s === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.lineWidth = (pass === 0 ? 12 : 4.5) * zoom;
    ctx.globalAlpha = pass === 0 ? alpha * 0.55 : alpha;
    ctx.strokeStyle = pass === 0 ? '#38bdf8' : '#e0f2fe';
    ctx.stroke();
  }
  ctx.restore();
}

function drawTitleStickman(ctx: CanvasRenderingContext2D, px: number, py: number, time: number, scale: number): void {
  const bob = Math.sin(time * 3.6) * 1.3;
  const cycle = time % SLASH_CYCLE;
  const attackT = cycle < 0.24 ? Math.max(0, 1 - cycle / 0.24) : 0;
  const baseAngle = -0.32;
  const adxRaw = Math.cos(baseAngle) - Math.sin(baseAngle);
  const adyRaw = (Math.cos(baseAngle) + Math.sin(baseAngle)) * 0.5;
  const atkLen = Math.hypot(adxRaw, adyRaw) || 1;
  const adx = adxRaw / atkLen;
  const ady = adyRaw / atkLen;
  const reach = Math.min(1, attackT * 3);
  const sweepArc = -((1 - attackT) * 1.9 - 0.95);
  const curAtkAngle = baseAngle + sweepArc * 0.65;
  const atkLeanX = attackT > 0 ? adx * (1 - Math.abs(attackT - 0.5) * 2) * 8 : 0;
  const bodyH = 1 - (attackT > 0.4 ? (attackT - 0.4) * 0.25 : 0);

  const hipX = 0;
  const hipY = -18 - bob * bodyH;
  const neckX = atkLeanX;
  const neckY = -37 * bodyH - bob * bodyH;
  const headX = neckX;
  const headY = neckY - 9.2;

  const lKneeX = -5;
  const lKneeY = -9;
  const rKneeX = 5;
  const rKneeY = -9;
  const lHandX = neckX - 7 * (1 - reach) - adx * 14 * reach;
  const lHandY = neckY + 11.5 * (1 - reach) + 9 * reach;
  const rHandX = neckX + 12.5 * (1 - reach) + Math.cos(curAtkAngle) * 20 * reach;
  const rHandY = neckY + 9.5 * (1 - reach) + (Math.sin(curAtkAngle) * 15 + 1) * reach;
  const lElbowX = (neckX + lHandX) * 0.5 - 2;
  const lElbowY = (neckY + lHandY) * 0.5 + 1;
  const rElbowX = (neckX + rHandX) * 0.5 + 2;
  const rElbowY = (neckY + rHandY) * 0.5 + 1;

  const carryAngle = -0.42;
  const delta = curAtkAngle - carryAngle;
  const bladeAngle = carryAngle + Math.atan2(Math.sin(delta), Math.cos(delta)) * reach;
  const bladeLen = 26 + reach * 7;
  const guardX = rHandX + Math.cos(bladeAngle) * 3;
  const guardY = rHandY + Math.sin(bladeAngle) * 3;
  const bladeX = guardX + Math.cos(bladeAngle) * (bladeLen - 3);
  const bladeY = guardY + Math.sin(bladeAngle) * (bladeLen - 3);

  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Grounded shadow at z = 0
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 27, 10.5, 0, 0, TAU);
  ctx.fill();

  // Trailing headband ribbon
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const u = i / 5;
    const x = headX - 5 - u * 34;
    const y = headY - 1.5 + Math.sin(time * 5 - u * 4) * (2.5 + u * 5) + u * 4;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#ef4444';
  ctx.globalAlpha = 0.94;
  ctx.lineWidth = 4.6;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Skeleton outline + ivory body passes
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(lKneeX, lKneeY);
  ctx.lineTo(-8, 0);
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(rKneeX, rKneeY);
  ctx.lineTo(8, 0);
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(neckX, neckY);
  ctx.moveTo(neckX, neckY);
  ctx.lineTo(lElbowX, lElbowY);
  ctx.lineTo(lHandX, lHandY);
  ctx.moveTo(neckX, neckY);
  ctx.lineTo(rElbowX, rElbowY);
  ctx.lineTo(rHandX, rHandY);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7.4;
  ctx.stroke();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4.3;
  ctx.stroke();

  // Crimson sash waist accent
  ctx.beginPath();
  ctx.moveTo(hipX - 4.5, hipY + 0.5);
  ctx.lineTo(hipX + 4.5, hipY + 0.5);
  ctx.strokeStyle = '#ef4444';
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Head + red brow band + focus eye
  ctx.beginPath();
  ctx.arc(headX, headY, 8.3, 0, TAU);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(headX - 7.5, headY - 1.5);
  ctx.lineTo(headX + 7.5, headY - 1.5);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(headX + 3.2, headY + 1.2, 1.5, 0, TAU);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();

  // Katana: gold guard, cyan blade, white core
  const gx = -Math.sin(bladeAngle) * 4.2;
  const gy = Math.cos(bladeAngle) * 4.2;
  ctx.beginPath();
  ctx.moveTo(guardX - gx, guardY - gy);
  ctx.lineTo(guardX + gx, guardY + gy);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(guardX, guardY);
  ctx.lineTo(bladeX, bladeY);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = attackT > 0 ? 4.2 : 3;
  ctx.globalAlpha = 0.92;
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 1;
  ctx.stroke();
  ctx.restore();
}

export function mountTitleFallback(canvas: HTMLCanvasElement): { destroy(): void } | null {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const ctx: CanvasRenderingContext2D = context;

  const emberX = new Float32Array(EMBER_COUNT);
  const emberY = new Float32Array(EMBER_COUNT);
  const emberSpeed = new Float32Array(EMBER_COUNT);
  const emberSize = new Float32Array(EMBER_COUNT);
  const emberPhase = new Float32Array(EMBER_COUNT);
  let rngState = 0x9e3779b9;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let px = 0;
  let py = 0;
  let zoom = 1;
  let bgGrad: CanvasGradient | null = null;
  let glowGrad: CanvasGradient | null = null;
  let raf = 0;
  let last = 0;
  let time = 0;
  let destroyed = false;

  function random(): number {
    const next = (rngState = (rngState + 0x6d2b79f5) | 0);
    let t = next;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    px = width * 0.6;
    py = height * 0.56;
    const fit = Math.min(width / 1150, height / 680);
    zoom = Math.max(0.56, Math.min(1, fit)) * 1.32;

    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#090b10');
    bg.addColorStop(0.55, '#0b0e16');
    bg.addColorStop(1, '#0e131d');
    bgGrad = bg;

    const glow = ctx.createRadialGradient(px, py, 20, px, py, Math.max(260, width * 0.34));
    glow.addColorStop(0, 'rgba(239, 68, 68, 0.16)');
    glow.addColorStop(0.45, 'rgba(56, 189, 248, 0.07)');
    glow.addColorStop(1, 'rgba(9, 11, 16, 0)');
    glowGrad = glow;
  }

  function frame(now: number): void {
    if (destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
    if (bgGrad) {
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);
    }
    if (glowGrad) {
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, width, height);
    }

    const pulse = 0.65 + Math.sin(time * 2.1) * 0.25;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, 0.5);
    ctx.lineWidth = 2.2 * zoom;
    ctx.strokeStyle = '#ef4444';
    ctx.globalAlpha = 0.28 + pulse * 0.22;
    ctx.beginPath();
    ctx.arc(0, 0, 128 * zoom, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.4 * zoom;
    ctx.strokeStyle = '#38bdf8';
    ctx.globalAlpha = 0.18 + pulse * 0.18;
    ctx.beginPath();
    ctx.arc(0, 0, 74 * zoom, 0, TAU);
    ctx.stroke();
    ctx.restore();

    drawTitleStickman(ctx, px, py, time, zoom);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < EMBER_COUNT; i++) {
      let ey = emberY[i]! - emberSpeed[i]! * dt;
      if (ey < -260) {
        ey = 260;
        emberX[i] = (random() - 0.5) * 900;
      }
      emberY[i] = ey;
      const ex = emberX[i]! + Math.sin(time * 1.4 + emberPhase[i]!) * 16;
      const alpha = (0.35 + Math.sin(time * 3.1 + emberPhase[i]!) * 0.25) * Math.min(1, (ey + 260) / 140);
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.fillStyle = i % 3 === 0 ? '#fbbf24' : '#ef4444';
      ctx.beginPath();
      ctx.arc(px + ex * zoom, py + ey * zoom, emberSize[i]! * zoom, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    drawTitleSlash(ctx, px, py, time, zoom);
    raf = requestAnimationFrame(frame);
  }

  for (let i = 0; i < EMBER_COUNT; i++) {
    emberX[i] = (random() - 0.5) * 900;
    emberY[i] = (random() - 0.5) * 520;
    emberSpeed[i] = 14 + random() * 24;
    emberSize[i] = 1.4 + random() * 2.2;
    emberPhase[i] = random() * Math.PI * 2;
  }
  resize();
  window.addEventListener('resize', resize);
  last = performance.now();
  raf = requestAnimationFrame(frame);

  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      if (raf !== 0) cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener('resize', resize);
    },
  };
}
