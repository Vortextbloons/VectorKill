<script lang="ts">
  import { hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);

  const W = 164;
  const H = 104;
  const CX = W * 0.5;
  const CY = H * 0.5;

  // Map full diamond [-half, +half] x [-half, +half] into SVG viewport with breathing room
  const sxScale = $derived((W * 0.45) / (Math.max(1, hud.mapHalfWidth + hud.mapHalfHeight)));
  const syScale = $derived((H * 0.43) / (Math.max(1, hud.mapHalfWidth + hud.mapHalfHeight)));

  function projX(x: number, y: number): number {
    return CX + (x - y) * sxScale;
  }
  function projY(x: number, y: number): number {
    return CY + (x + y) * syScale;
  }
  function polyPoints(minX: number, minY: number, maxX: number, maxY: number): string {
    return [
      `${projX(minX, minY).toFixed(1)},${projY(minX, minY).toFixed(1)}`,
      `${projX(maxX, minY).toFixed(1)},${projY(maxX, minY).toFixed(1)}`,
      `${projX(maxX, maxY).toFixed(1)},${projY(maxX, maxY).toFixed(1)}`,
      `${projX(minX, maxY).toFixed(1)},${projY(minX, maxY).toFixed(1)}`,
    ].join(' ');
  }

  const hw = $derived(hud.mapHalfWidth);
  const hh = $derived(hud.mapHalfHeight);
  const px = $derived(projX(hud.playerX, hud.playerY));
  const py = $derived(projY(hud.playerX, hud.playerY));

  const dirDeg = $derived.by(() => {
    const fx = Math.cos(hud.playerFacingAngle);
    const fy = Math.sin(hud.playerFacingAngle);
    const sdx = (fx - fy) * 0.85;
    const sdy = (fx + fy) * 0.425;
    return (Math.atan2(sdy, sdx) * 180) / Math.PI;
  });
</script>

<div class="vk-chamfer-sm w-[112px] border border-white/14 bg-[#080b11]/82 px-2 pt-2 pb-1.5 backdrop-blur-md lg:w-[164px]">
  <svg width={W} height={H} viewBox="0 0 {W} {H}" class="block h-auto w-full overflow-visible">
    <!-- Base compound diamond -->
    <polygon
      points={polyPoints(-hw, -hh, hw, hh)}
      fill="#111622"
      stroke="rgba(239,68,68,0.45)"
      stroke-width="1.2"
    />

    <!-- District tint regions -->
    <polygon points={polyPoints(-1120, -hh, 1120, -1050)} fill="#f97316" fill-opacity="0.16" />
    <polygon points={polyPoints(-1120, 1050, 1120, hh)} fill="#10b981" fill-opacity="0.16" />
    <polygon points={polyPoints(1050, -1120, hw, 1120)} fill="#38bdf8" fill-opacity="0.16" />
    <polygon points={polyPoints(-hw, -1120, -1050, 1120)} fill="#eab308" fill-opacity="0.15" />

    <!-- Corner Sanctums -->
    <polygon points={polyPoints(-hw, -hh, -1120, -1120)} fill="#c084fc" fill-opacity="0.12" />
    <polygon points={polyPoints(1120, -hh, hw, -1120)} fill="#c084fc" fill-opacity="0.12" />
    <polygon points={polyPoints(-hw, 1120, -1120, hh)} fill="#c084fc" fill-opacity="0.12" />
    <polygon points={polyPoints(1120, 1120, hw, hh)} fill="#c084fc" fill-opacity="0.12" />

    <!-- Cardinal causeways -->
    <line
      x1={projX(0, -hh + 120)}
      y1={projY(0, -hh + 120)}
      x2={projX(0, hh - 120)}
      y2={projY(0, hh - 120)}
      stroke="rgba(255,255,255,0.22)"
      stroke-width="1.6"
    />
    <line
      x1={projX(-hw + 120, 0)}
      y1={projY(-hw + 120, 0)}
      x2={projX(hw - 120, 0)}
      y2={projY(hw - 120, 0)}
      stroke="rgba(255,255,255,0.22)"
      stroke-width="1.6"
    />

    <!-- Center sparring ring outline -->
    <polygon
      points={polyPoints(-1050, -1050, 1050, 1050)}
      fill="none"
      stroke="rgba(255,255,255,0.16)"
      stroke-width="1"
    />

    <!-- Active explosive braziers -->
    {#each hud.brazierDots as b, i (i)}
      <circle cx={projX(b.x, b.y)} cy={projY(b.x, b.y)} r="1.4" fill="#fb923c" fill-opacity="0.72" />
    {/each}

    <!-- Interactive District Shrines -->
    {#each hud.shrineDots as s (s.id)}
      {@const sx = projX(s.x, s.y)}
      {@const sy = projY(s.x, s.y)}
      <polygon
        points="{sx},{sy - 4} {sx + 4},{sy} {sx},{sy + 4} {sx - 4},{sy}"
        fill={s.ready ? s.accentHex : 'none'}
        stroke={s.accentHex}
        stroke-width="1.2"
        opacity={s.ready ? 1 : 0.45}
      />
    {/each}

    <!-- Rarity-colored World Chests -->
    {#each hud.chestDots as c, i (i)}
      <rect
        x={projX(c.x, c.y) - 3}
        y={projY(c.x, c.y) - 3}
        width="6"
        height="6"
        fill={c.rarity === 'legendary' ? '#fbbf24' : c.rarity === 'rare' ? '#38bdf8' : '#cbd5e1'}
        stroke="#fefce8"
        stroke-width="0.9"
        class={c.opening ? 'animate-pulse' : undefined}
      />
      {#if c.opening}
        <circle
          cx={projX(c.x, c.y)}
          cy={projY(c.x, c.y)}
          r="6"
          fill="none"
          stroke={c.rarity === 'legendary' ? '#fbbf24' : c.rarity === 'rare' ? '#38bdf8' : '#cbd5e1'}
          stroke-width="1.2"
          class="animate-ping"
          style="transform-origin: center; transform-box: fill-box"
        />
      {/if}
    {/each}

    <!-- Living Elites -->
    {#each hud.eliteDots as e, i (i)}
      <circle cx={projX(e.x, e.y)} cy={projY(e.x, e.y)} r="2.8" fill="#ef4444" stroke="#fecaca" stroke-width="0.8" />
    {/each}

    <!-- Player marker + facing arrow -->
    <g transform="translate({px},{py}) rotate({dirDeg})">
      <polygon points="5.2,0 -3.2,-3.2 -1.6,0 -3.2,3.2" fill="#ffffff" />
    </g>
  </svg>

  <div class="mt-0.5 flex items-center justify-center gap-1.5 px-1">
    <span
      class="inline-block h-1.5 w-1.5 shrink-0 rotate-45"
      style:background-color={hud.zoneAccentHex}
    ></span>
    <span
      class="hidden truncate text-[9px] font-bold tracking-[0.08em] uppercase lg:inline"
      style:color={hud.zoneAccentHex}
      title={hud.zoneName}
    >
      {hud.zoneName}
    </span>
  </div>
</div>
