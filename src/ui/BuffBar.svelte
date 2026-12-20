<script lang="ts">
  import { onMount } from 'svelte';
  import {
    Activity,
    Anchor,
    Ban,
    Crosshair,
    Flame,
    Shield,
    Snowflake,
    Sparkles,
    Swords,
    Timer,
    Wind,
    Zap,
  } from '@lucide/svelte';
  import type { HudBuffIcon } from '../data/types';
  import { hudStore } from '../state/hudStore.svelte';

  const BUFF_ICONS: Record<HudBuffIcon, typeof Flame> = {
    flame: Flame,
    wind: Wind,
    zap: Zap,
    swords: Swords,
    crosshair: Crosshair,
    timer: Timer,
    sparkles: Sparkles,
    shield: Shield,
    snowflake: Snowflake,
    anchor: Anchor,
    activity: Activity,
    ban: Ban,
  };

  const hud = $derived(hudStore.state);
  let compact = $state(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 479px)').matches,
  );

  onMount(() => {
    const mq = window.matchMedia('(max-width: 479px)');
    const sync = () => {
      compact = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

  const maxVisible = $derived(compact ? 3 : 5);
  const visible = $derived(hud.buffs.slice(0, maxVisible));
  const overflow = $derived(hud.buffs.slice(maxVisible));
  const overflowNames = $derived(overflow.map((b) => b.name).join(', '));
</script>

{#if hud.buffs.length > 0}
  <div class="flex max-w-full flex-wrap items-center gap-1.5" role="status" aria-label="Active effects">
    {#each visible as buff (buff.id)}
      {@const Icon = BUFF_ICONS[buff.icon]}
      {@const urgent = buff.secondsLeft !== null && buff.secondsLeft <= 2}
      <div
        class="vk-buff vk-chamfer-sm relative flex h-7 items-center gap-1.5 overflow-hidden border bg-[#090c12]/88 pr-2 pl-1.5 backdrop-blur-md {urgent
          ? 'vk-buff-urgent'
          : ''}"
        style:border-color={urgent ? buff.accentHex : `${buff.accentHex}66`}
        style:background-color={buff.kind === 'ready' ? `${buff.accentHex}14` : undefined}
        title={buff.secondsLeft !== null
          ? `${buff.name} · ${buff.secondsLeft.toFixed(1)}s`
          : `${buff.name} · Ready`}
      >
        <span class="flex shrink-0" style:color={buff.accentHex}>
          <Icon size={12} />
        </span>
        <span class="text-[9px] leading-none font-black tracking-[0.08em] text-zinc-100 uppercase sm:text-[10px]">
          {buff.name}
        </span>
        {#if buff.kind === 'ready'}
          <span class="vk-buff-ready h-1.5 w-1.5 shrink-0 rotate-45" style:background-color={buff.accentHex}></span>
        {:else}
          <span class="font-mono text-[10px] leading-none font-bold tabular-nums" style:color={buff.accentHex}>
            {buff.secondsLeft !== null ? `${buff.secondsLeft.toFixed(1)}s` : ''}
          </span>
          <span class="absolute inset-x-0 bottom-0 h-[2px] bg-white/5">
            <span
              class="block h-full transition-[width] duration-100 ease-linear"
              style:width={`${Math.round(buff.fraction * 100)}%`}
              style:background-color={buff.accentHex}
            ></span>
          </span>
        {/if}
      </div>
    {/each}
    {#if overflow.length > 0}
      <span
        class="vk-chamfer-sm flex h-7 items-center border border-white/15 bg-black/55 px-1.5 font-mono text-[9px] font-black text-zinc-200 tabular-nums"
        title={overflowNames}
        aria-label={`${overflow.length} more: ${overflowNames}`}
      >
        +{overflow.length}
      </span>
    {/if}
  </div>
{/if}

<style>
  @media (prefers-reduced-motion: no-preference) {
    .vk-buff {
      animation: vk-buff-in 180ms ease-out both;
    }
    .vk-buff-urgent {
      animation: vk-buff-urgent 800ms ease-in-out infinite;
    }
    .vk-buff-ready {
      animation: vk-buff-ready 1.1s ease-in-out infinite;
    }
    @keyframes vk-buff-in {
      from {
        opacity: 0;
        transform: translateX(-8px);
      }
      to {
        opacity: 1;
        transform: translateX(0);
      }
    }
    @keyframes vk-buff-urgent {
      0%,
      100% {
        filter: brightness(1);
      }
      50% {
        filter: brightness(1.28);
      }
    }
    @keyframes vk-buff-ready {
      0%,
      100% {
        opacity: 1;
        transform: rotate(45deg) scale(1);
      }
      50% {
        opacity: 0.55;
        transform: rotate(45deg) scale(0.8);
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .vk-buff-ready {
      opacity: 0.85;
    }
  }
</style>
