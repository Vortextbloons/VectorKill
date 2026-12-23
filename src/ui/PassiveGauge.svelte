<script lang="ts">
  import {
    getPassiveHudSpec,
    getPassivePercent,
    getPassiveStateLabel,
    getPassiveValueLabel,
  } from '../data/passiveHud';
  import { hudStore } from '../state/hudStore.svelte';
  import SkillNodeIcon from './SkillNodeIcon.svelte';

  const CHEVRON_SEGMENTS = [0, 1, 2, 3, 4, 5, 6, 7];
  const RETICLE_PIPS = [0, 1, 2, 3, 4];
  const FURNACE_CHAMBERS = [0, 1, 2, 3, 4, 5];
  const PRISM_PIPS = [0, 1, 2];
  const PRISM_FACET_META = [
    { name: 'Primer', color: '#22d3ee' },
    { name: 'Detonator', color: '#d946ef' },
    { name: 'Lance', color: '#818cf8' },
  ] as const;

  const hud = $derived(hudStore.state);
  const spec = $derived(getPassiveHudSpec(hud.passiveId));
  const isPrism = $derived(spec.gauge === 'prism');
  const isEcho = $derived(spec.gauge === 'echo');
  const isThermal = $derived(spec.gauge === 'thermal');
  const echoBeats = $derived(hud.shadowEchoCount ?? 0);
  const thermalHeat = $derived(Math.max(0, Math.min(100, hud.thermalHeat ?? 0)));
  const thermalBand = $derived(hud.thermalBand ?? 0);
  const thermalOverheated = $derived(Boolean(hud.thermalOverheated));
  const thermalLock = $derived(hud.thermalBandLockSeconds ?? 0);
  const THERMAL_META = [
    { name: 'Primer', color: '#22d3ee' },
    { name: 'Lance', color: '#818cf8' },
    { name: 'Detonator', color: '#d946ef' },
  ] as const;
  const thermalMeta = $derived(THERMAL_META[thermalBand] ?? THERMAL_META[0]);
  const prismFacetIdx = $derived(hud.prismFacet ?? 0);
  const prismMeta = $derived(PRISM_FACET_META[prismFacetIdx] ?? PRISM_FACET_META[0]);
  const prismReloading = $derived(Boolean(hud.prismReloading));
  const prismTriad = $derived((hud.prismTriadSeconds ?? 0) > 0);
  const prismAmmo = $derived(hud.prismAmmo ?? 0);
  const prismMaxAmmo = $derived(Math.max(1, hud.prismMaxAmmo ?? 30));
  const accent = $derived(
    isThermal
      ? (thermalOverheated ? '#f43f5e' : thermalMeta.color)
      : isPrism
        ? (prismTriad ? '#d946ef' : prismMeta.color)
        : hud.passiveAccentHex,
  );
  const overdrive = $derived(hud.passiveOverdrive || prismTriad || Boolean(hud.thermalSupercharged));
  const clamped = $derived(Math.max(0, Math.min(1, hud.momentum)));
  const pct = $derived(getPassivePercent(hud.momentum));

  const title = $derived(
    isEcho
      ? 'Shadow Echo'
      : isThermal
        ? (thermalOverheated ? 'Venting' : thermalMeta.name)
        : isPrism
          ? (prismTriad ? 'Triad Lock' : prismMeta.name)
          : overdrive ? hud.passiveActiveTitle : spec.title,
  );
  const valueLabel = $derived(
    isEcho
      ? `${echoBeats}/3`
      : isThermal
        ? `${Math.round(thermalHeat)}%`
        : isPrism
          ? (prismTriad
              ? `${(hud.prismTriadSeconds ?? 0).toFixed(1)}s`
              : prismReloading
                ? `${Math.round((hud.prismReloadProgress ?? 0) * 100)}%`
                : `${prismAmmo}/${prismMaxAmmo}`)
          : getPassiveValueLabel(overdrive, hud.passiveOverdriveSeconds, hud.momentum),
  );
  const stateLabel = $derived(
    isEcho
      ? (echoBeats === 2 ? 'Next: Echo!' : '3-Beat Ghost')
      : isThermal
        ? (thermalOverheated
            ? 'Overheated'
            : thermalLock > 0
              ? `Locked ${thermalLock.toFixed(1)}s`
              : hud.thermalSupercharged
                ? 'Supercharged!'
                : thermalBand === 2 ? 'High Band' : thermalBand === 1 ? 'Mid Band' : 'Low Band')
        : isPrism
          ? (prismTriad
              ? 'All facets'
              : prismReloading
                ? 'Reloading'
                : prismAmmo <= Math.ceil(prismMaxAmmo * 0.25)
                  ? 'Low clip'
                  : (hud.prismActiveLenses ?? 0) > 0
                    ? `${hud.prismActiveLenses} Lens`
                    : 'Loaded')
          : getPassiveStateLabel(
              spec,
              overdrive,
              hud.passiveOverdriveSeconds,
              hud.momentum,
              hud.passiveTrend,
            ),
  );
  const trendLit = $derived(overdrive || hud.passiveTrend > 0);
  const hintWarning = $derived(
    !overdrive && (hud.passiveTrend < 0 || clamped <= 0.001),
  );

  const shieldPct = $derived(
    Math.max(0, Math.min(1, hud.shieldHp / Math.max(1, hud.shieldMax))) * 100,
  );
  const shieldDelayed = $derived(hud.shieldDelaySeconds > 0);

  function segmentFill(index: number, count: number): number {
    return Math.max(0, Math.min(1, clamped * count - index));
  }
</script>

<section
  class="vk-passive vk-chamfer-sm pointer-events-none relative w-full overflow-hidden border bg-[#090c12]/88 backdrop-blur-md sm:max-w-[330px] {overdrive
    ? 'vk-passive-overdrive'
    : ''}"
  style:border-color={overdrive ? `${accent}aa` : 'rgba(255,255,255,0.12)'}
  aria-label="{hud.passiveName} passive"
>
  <div class="absolute inset-y-0 left-0 w-[3px]" style:background-color={accent}></div>
  <div
    class="pointer-events-none absolute inset-0 opacity-[0.07]"
    style:background="linear-gradient(100deg, transparent 35%, {accent} 100%)"
  ></div>

  <div class="relative flex items-center gap-2.5 py-2 pr-2.5 pl-3">
    <div
      class="vk-passive-signet vk-chamfer-sm flex h-9 w-9 shrink-0 items-center justify-center border sm:h-10 sm:w-10"
      style:border-color={`${accent}66`}
      style:background-color={`${accent}14`}
    >
      <SkillNodeIcon id={spec.icon} size={25} color={accent} />
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline justify-between gap-2">
        <div class="flex min-w-0 items-baseline gap-1.5">
          {#key overdrive}
            <span
              class="vk-pop truncate text-[11px] leading-none font-black tracking-[0.14em] uppercase sm:text-xs"
              style:color={overdrive ? '#ffffff' : accent}
            >
              {title}
            </span>
          {/key}
          <span
            class="truncate text-[9px] leading-none font-bold tracking-[0.12em] uppercase"
            style:color={hintWarning ? '#fbbf24' : overdrive ? accent : '#d4d4d8'}
          >
            {stateLabel}
          </span>
        </div>
        <span
          class="flex shrink-0 items-center gap-1.5 font-mono text-[11px] leading-none font-black tabular-nums sm:text-xs"
          style:color={overdrive ? accent : '#f4f4f5'}
        >
          <span
            class="inline-block h-1.5 w-1.5 rotate-45 {trendLit && overdrive ? 'animate-pulse' : ''}"
            style:background-color={trendLit
              ? accent
              : hud.passiveTrend < 0
                ? '#a1a1aa'
                : '#3f3f46'}
          ></span>
          {valueLabel}
        </span>
      </div>

      <div class="relative mt-2 h-[10px]" role="progressbar" aria-label="{spec.title} meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        {#if spec.gauge === 'chevrons'}
          <div class="absolute inset-x-0 top-1/2 flex h-[7px] -translate-y-1/2 items-stretch gap-[2px] px-[2px] sm:h-2">
            {#each CHEVRON_SEGMENTS as i (i)}
              {@const fill = segmentFill(i, CHEVRON_SEGMENTS.length)}
              <span
                class="min-w-0 flex-1 -skew-x-[22deg] transition-[opacity,background-color] duration-100 ease-linear"
                style:background-color={fill > 0 ? accent : 'rgba(39,39,42,0.9)'}
                style:opacity={fill > 0 ? 0.35 + fill * 0.65 : 1}
                style:box-shadow={overdrive && fill >= 1 ? `0 0 7px ${accent}` : undefined}
              ></span>
            {/each}
          </div>
        {:else if spec.gauge === 'reticle'}
          <div class="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 bg-zinc-900/90">
            <div
              class="h-full transition-[width] duration-150 ease-out"
              style:width={`${clamped * 100}%`}
              style:background-color={accent}
              style:opacity={overdrive ? 1 : 0.82}
            ></div>
          </div>
          {#each RETICLE_PIPS as i (i)}
            {@const threshold = (i + 1) / (RETICLE_PIPS.length + 1)}
            <span
              class="absolute top-1/2 h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-colors duration-150"
              style:left={`${threshold * 100}%`}
              style:border-color={clamped >= threshold ? accent : 'rgba(255,255,255,0.18)'}
              style:background-color={clamped >= threshold ? accent : '#090c12'}
            ></span>
          {/each}
          <span
            class="pointer-events-none absolute inset-y-0 left-0 w-[5px] border-t-2 border-b-2 border-l-2"
            style:border-color={`${accent}99`}
          ></span>
          <span
            class="pointer-events-none absolute inset-y-0 right-0 w-[5px] border-t-2 border-b-2 border-r-2"
            style:border-color={`${accent}99`}
          ></span>
        {:else if spec.gauge === 'echo'}
          <div class="absolute inset-x-0 top-1/2 flex h-[9px] -translate-y-1/2 items-center gap-2">
            {#each PRISM_PIPS as b (b)}
              {@const lit = b < echoBeats}
              <span
                class="relative h-[8px] flex-1 -skew-x-[20deg] border transition-all duration-150"
                style:border-color={lit ? '#e0e7ff' : 'rgba(255,255,255,0.18)'}
                style:background-color={lit ? (echoBeats === 2 ? '#c084fc' : '#818cf8') : 'rgba(24,24,27,0.85)'}
                style:box-shadow={lit ? `0 0 8px ${echoBeats === 2 ? '#c084fc' : '#818cf8'}` : undefined}
              ></span>
            {/each}
          </div>
        {:else if spec.gauge === 'thermal'}
          <div class="absolute inset-x-0 top-1/2 h-[8px] -translate-y-1/2 overflow-hidden bg-zinc-900/95">
            <!-- 3 colored heat bands: Primer 0-40 | Lance 40-75 | Detonator 75-100 -->
            <div class="absolute inset-y-0 left-0 w-[40%] bg-cyan-500/20 border-r border-white/25"></div>
            <div class="absolute inset-y-0 left-[40%] w-[35%] bg-indigo-500/20 border-r border-white/25"></div>
            <div class="absolute inset-y-0 left-[75%] w-[25%] bg-fuchsia-500/25"></div>
            <div
              class="relative h-full transition-[width] duration-75 ease-linear"
              style:width={`${thermalHeat}%`}
              style:background={thermalOverheated
                ? 'linear-gradient(90deg, #f43f5e, #fef08a)'
                : 'linear-gradient(90deg, #22d3ee 0%, #818cf8 55%, #d946ef 100%)'}
              style:box-shadow={`0 0 8px ${accent}`}
            ></div>
            <span
              class="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_6px_#ffffff]"
              style:left={`calc(${thermalHeat}% - 1px)`}
            ></span>
          </div>
        {:else if spec.gauge === 'prism'}
          <div class="absolute inset-x-0 top-1/2 flex h-[8px] -translate-y-1/2 items-center gap-1.5">
            <div class="flex shrink-0 items-center gap-[3px]" aria-hidden="true">
              {#each PRISM_PIPS as f (f)}
                {@const active = prismTriad || f === prismFacetIdx}
                <span
                  class="inline-block h-[7px] w-[7px] rotate-45 border transition-all duration-150"
                  style:border-color={active ? '#ffffff' : 'rgba(255,255,255,0.2)'}
                  style:background-color={active ? PRISM_FACET_META[f]!.color : 'rgba(24,24,27,0.8)'}
                  style:box-shadow={active ? `0 0 6px ${PRISM_FACET_META[f]!.color}` : undefined}
                ></span>
              {/each}
            </div>
            <div class="relative h-[6px] min-w-0 flex-1 overflow-hidden bg-zinc-900/90">
              <div
                class="h-full transition-[width,background-color] duration-75 ease-linear"
                style:width={`${(prismTriad ? 1 : prismReloading ? (hud.prismReloadProgress ?? 0) : prismAmmo / prismMaxAmmo) * 100}%`}
                style:background={prismTriad
                  ? 'linear-gradient(90deg, #22d3ee, #d946ef, #818cf8)'
                  : prismReloading
                    ? `linear-gradient(90deg, ${accent}66, #ffffff)`
                    : !prismReloading && prismAmmo <= Math.ceil(prismMaxAmmo * 0.25)
                      ? `linear-gradient(90deg, ${accent}, #fef08a)`
                      : accent}
                style:box-shadow={`0 0 6px ${accent}99`}
              ></div>
            </div>
          </div>
        {:else}
          <div class="absolute inset-x-0 top-1/2 flex h-[7px] -translate-y-1/2 items-stretch gap-[2px] sm:h-2">
            {#each FURNACE_CHAMBERS as i (i)}
              {@const fill = segmentFill(i, FURNACE_CHAMBERS.length)}
              <span class="relative h-full min-w-0 flex-1 overflow-hidden bg-zinc-900/90">
                <span
                  class="absolute inset-y-0 left-0 transition-[width] duration-100 ease-linear"
                  style:width={`${fill * 100}%`}
                  style:background="linear-gradient(90deg, #d94811, {accent})"
                  style:box-shadow={overdrive ? `0 0 8px ${accent}` : undefined}
                ></span>
              </span>
            {/each}
          </div>
        {/if}

        {#if overdrive}
          <span class="vk-passive-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3"></span>
        {/if}
      </div>

      {#if hud.shieldMax > 0}
        <div class="mt-1.5 flex items-center gap-1.5">
          <span
            class="w-10 shrink-0 text-[8px] leading-none font-bold tracking-[0.14em] uppercase"
            style:color={shieldDelayed ? '#fbbf24' : '#99f6e4'}
          >
            {shieldDelayed ? 'Delay' : 'Shield'}
          </span>
          <div class="relative h-[4px] min-w-0 flex-1 overflow-hidden bg-teal-950">
            <div
              class="h-full bg-teal-300 transition-[width,opacity] duration-150"
              style:width={`${shieldPct}%`}
              style:opacity={shieldDelayed ? 0.5 : hud.shieldRecharging ? 0.8 : 1}
            ></div>
          </div>
          <span class="shrink-0 font-mono text-[9px] leading-none font-bold text-teal-100 tabular-nums">
            {Math.ceil(hud.shieldHp)}/{hud.shieldMax}
          </span>
        </div>
      {/if}
    </div>
  </div>
</section>

<style>
  .vk-passive-sweep {
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent);
    opacity: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .vk-passive-overdrive .vk-passive-signet {
      animation: vk-passive-pulse 1.4s ease-in-out infinite;
    }
    .vk-passive-overdrive .vk-passive-sweep {
      animation: vk-passive-sweep 1.8s ease-in-out infinite;
    }
    @keyframes vk-passive-pulse {
      0%,
      100% {
        filter: brightness(1);
        box-shadow: none;
      }
      50% {
        filter: brightness(1.25);
        box-shadow: 0 0 12px rgba(255, 255, 255, 0.16);
      }
    }
    @keyframes vk-passive-sweep {
      0% {
        transform: translateX(-120%) skewX(-20deg);
        opacity: 0;
      }
      30% {
        opacity: 0.8;
      }
      100% {
        transform: translateX(320%) skewX(-20deg);
        opacity: 0;
      }
    }
  }
</style>
