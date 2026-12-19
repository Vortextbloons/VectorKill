<script lang="ts">
  import { Home, RotateCcw, Skull, Trophy } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);
</script>

<div class="pointer-events-auto absolute inset-0 flex items-center justify-center bg-zinc-950/80 p-4 backdrop-blur-sm">
  <div class="w-full max-w-md rounded-2xl border border-red-500/35 bg-zinc-900/95 p-7 shadow-[0_0_50px_rgba(239,68,68,0.2)]">
    <div class="text-center">
      <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-400 ring-1 ring-red-500/40">
        <Skull size={24} />
      </div>
      <h2 class="mt-3 text-4xl font-black tracking-tight text-white">FALLEN</h2>
      <p class="mt-1 text-xs font-semibold tracking-[0.2em] text-zinc-400 uppercase">
        {hud.characterName} · Level {hud.level}
      </p>
    </div>

    <!-- Run Stats Grid -->
    <div class="mt-6 grid grid-cols-2 gap-3">
      <div class="rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-center">
        <div class="text-[10px] font-bold tracking-widest text-zinc-400 uppercase">Survived</div>
        <div class="mt-1 text-2xl font-black text-white tabular-nums">{formatRunTime(hud.elapsedSeconds)}</div>
      </div>
      <div class="rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-center">
        <div class="text-[10px] font-bold tracking-widest text-zinc-400 uppercase">Kills</div>
        <div class="mt-1 text-2xl font-black text-rose-400 tabular-nums">{hud.kills}</div>
      </div>
      <div class="rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-center">
        <div class="text-[10px] font-bold tracking-widest text-zinc-400 uppercase">Damage Dealt</div>
        <div class="mt-1 text-xl font-black text-sky-300 tabular-nums">{hud.damageDealt.toLocaleString()}</div>
      </div>
      <div class="rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-center">
        <div class="text-[10px] font-bold tracking-widest text-zinc-400 uppercase">Elites / Pillars</div>
        <div class="mt-1 text-xl font-black text-amber-300 tabular-nums">{hud.eliteKills} / {hud.pillarsBroken}</div>
      </div>
    </div>

    {#if hud.activeMutations.length > 0}
      <div class="mt-4 flex flex-wrap justify-center gap-1.5">
        {#each hud.activeMutations as item (item.id)}
          <span
            class="rounded-md border bg-zinc-950/80 px-2 py-0.5 text-[10px] font-bold"
            style:border-color={`${item.accentColor}55`}
            style:color={item.isMutation ? item.accentColor : '#cbd5e1'}
          >
            {item.name}{item.stacks > 1 ? ` ×${item.stacks}` : ''}
          </span>
        {/each}
      </div>
    {/if}

    <div class="mt-4 flex items-center justify-center gap-2 text-xs text-amber-300/90 tabular-nums">
      <Trophy size={13} />
      <span>Best {formatRunTime(hud.bestTimeSeconds)} · {hud.bestKills} KO</span>
    </div>

    <div class="mt-6 flex flex-col gap-2.5 sm:flex-row">
      <button
        type="button"
        class="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-3 text-sm font-black tracking-wider text-white uppercase shadow-[0_6px_24px_rgba(239,68,68,0.35)] transition hover:bg-red-400"
        onclick={() => hudStore.restart()}
      >
        <RotateCcw size={16} />
        Restart
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-zinc-800/80 px-5 py-3 text-sm font-bold text-zinc-200 transition hover:bg-zinc-700"
        onclick={() => hudStore.returnToTitle()}
      >
        <Home size={16} />
        Title
      </button>
    </div>
  </div>
</div>
