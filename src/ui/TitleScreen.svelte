<script lang="ts">
  import { Settings as SettingsIcon, Users, Volume2, VolumeX } from '@lucide/svelte';
  import { CHARACTERS } from '../data/characters';
  import { ITEMS } from '../data/items';
  import { getWeaponConfig } from '../data/weapons';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import CharacterPortrait from './CharacterPortrait.svelte';

  const hud = $derived(hudStore.state);
  const selected = $derived(CHARACTERS.find((c) => c.id === hud.characterId) ?? CHARACTERS[0]!);
  const selectedWeapon = $derived(getWeaponConfig(selected.weaponId));
</script>

<div class="pointer-events-auto vk-safe-frame vk-scroll absolute inset-0 overflow-y-auto select-none">
  <div
    class="pointer-events-none absolute inset-0"
    style:background="linear-gradient(102deg, rgba(6,8,13,0.96) 0%, rgba(7,9,15,0.86) 40%, rgba(7,9,15,0.3) 70%, rgba(6,8,13,0.52) 100%)"
  ></div>

  <div
    class="pointer-events-none absolute inset-0"
    style:background="linear-gradient(180deg, rgba(5,7,11,0.72) 0%, transparent 20%, transparent 80%, rgba(5,7,11,0.82) 100%)"
  ></div>

  <div
    class="pointer-events-none absolute top-0 bottom-0 left-0 w-[3px]"
    style:background="linear-gradient(to bottom, {selected.accentHex}, {selected.accentHex}55, transparent)"
  ></div>

  <!-- Top-Right Utility Bar -->
  <div class="absolute top-4 right-4 z-20 flex items-center gap-3 sm:top-8 sm:right-10">
    {#if hud.bestKills > 0 || hud.bestTimeSeconds > 0}
      <div class="hidden items-center gap-3 border-r border-white/12 pr-4 font-mono text-[11px] tracking-[0.16em] text-zinc-400 uppercase sm:flex">
        <span>Best</span>
        <span class="font-bold text-amber-300 tabular-nums">{formatRunTime(hud.bestTimeSeconds)}</span>
        <span class="text-zinc-600">/</span>
        <span class="font-bold text-white tabular-nums">{hud.bestKills} KO</span>
      </div>
    {/if}

    <button
      type="button"
      class="flex h-10 cursor-pointer items-center gap-2 border border-white/15 bg-[#0b0e16]/75 px-3.5 text-[10px] font-bold tracking-[0.22em] text-zinc-200 uppercase backdrop-blur-sm transition hover:border-white/40 hover:bg-[#141a26]"
      onclick={() => hudStore.openSettings()}
      aria-label="Open settings"
    >
      <SettingsIcon size={14} class="text-sky-300" />
      <span class="font-mono text-zinc-200">Settings</span>
    </button>

    <button
      type="button"
      class="flex h-10 cursor-pointer items-center gap-2 border border-white/15 bg-[#0b0e16]/75 px-3.5 text-[10px] font-bold tracking-[0.22em] text-zinc-200 uppercase backdrop-blur-sm transition hover:border-white/40 hover:bg-[#141a26]"
      onclick={() => hudStore.toggleMute()}
      aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
    >
      {#if hud.muted}
        <VolumeX size={14} class="text-zinc-400" />
        <span class="font-mono text-zinc-400">Muted</span>
      {:else}
        <Volume2 size={14} class="text-emerald-400" />
        <span class="font-mono text-zinc-200">Sound on</span>
      {/if}
    </button>
  </div>

  <!-- Main Left-Docked Editorial Composition -->
  <div class="relative z-10 flex min-h-full w-full flex-col justify-between gap-8 p-5 sm:p-10 lg:p-16">
    <div class="flex items-center gap-3">
      <span class="h-[2px] w-8" style:background-color={selected.accentHex}></span>
      <span class="font-mono text-[11px] font-bold tracking-[0.34em] text-zinc-400 uppercase">
        Obsidian Dojo
      </span>
    </div>

    <div class="max-w-xl">
      <div class="relative inline-block">
        <svg
          class="pointer-events-none absolute -top-6 -left-8 h-32 w-[118%] opacity-90 sm:-top-8 sm:h-40"
          viewBox="0 0 560 140"
          fill="none"
          aria-hidden="true"
        >
          <path d="M22 126L524 14" stroke={selected.accentHex} stroke-width="2" opacity="0.55" />
          <path d="M6 132L490 22L506 28L12 136Z" fill={selected.accentHex} opacity="0.18" />
        </svg>

        <h1 class="title-h1 relative text-5xl leading-[0.88] font-black tracking-[-0.04em] text-white uppercase drop-shadow-[0_12px_40px_rgba(0,0,0,0.85)] min-[480px]:text-6xl sm:text-8xl lg:text-[6.8rem]">
          Vector<br />
          <span class="text-red-500">Kill</span>
        </h1>
      </div>

      <p class="mt-5 max-w-md text-sm leading-relaxed font-medium text-zinc-300/90">
        An isometric survival game with stickman fighters. Enemies drop chests. Leveling up lets you mutate your weapon and spend skill points.
      </p>

      <!-- Primary Actions: Jump straight in OR open dedicated Character Select -->
      <div class="mt-8 flex flex-col items-stretch gap-3 min-[480px]:items-center sm:flex-row sm:items-center sm:gap-4">
        <button
          type="button"
          class="vk-chamfer-btn vk-tap group flex w-full cursor-pointer items-center justify-between bg-red-500 px-8 py-4 text-sm font-black tracking-[0.26em] text-white uppercase shadow-[0_14px_40px_rgba(239,68,68,0.38)] transition duration-150 hover:bg-red-400 active:scale-[0.98] min-[480px]:w-auto min-[480px]:min-w-[225px]"
          onclick={() => hudStore.startGame(selected.id)}
        >
          <span>Play {selected.name}</span>
          <span class="font-mono text-base transition-transform duration-150 group-hover:translate-x-1.5">→</span>
        </button>

        <button
          type="button"
          onclick={() => hudStore.openCharacterSelect()}
          class="vk-chamfer-sm vk-tap flex cursor-pointer items-center justify-center gap-2.5 border border-white/22 bg-[#0b0f17]/80 px-6 py-4 text-xs font-black tracking-[0.22em] text-white uppercase backdrop-blur-sm transition hover:border-white/50 hover:bg-[#141c2a] min-[480px]:justify-start"
        >
          <Users size={15} style="color: {selected.accentHex}" />
          <span>Characters ({CHARACTERS.length})</span>
        </button>
      </div>

      <!-- Compact Selected Fighter Card (Click to open Character Select) -->
      <button
        type="button"
        onclick={() => hudStore.openCharacterSelect()}
        class="vk-chamfer-sm group mt-7 flex w-full max-w-md cursor-pointer items-center gap-4 border border-white/12 bg-[#0b0e16]/80 p-3 text-left backdrop-blur-sm transition hover:border-white/35 hover:bg-[#121826]/90"
        style:border-left-width="3px"
        style:border-left-color={selected.accentHex}
      >
        <div
          class="flex h-16 w-16 shrink-0 items-center justify-center border bg-black/45"
          style:border-color={`${selected.accentHex}55`}
        >
          <CharacterPortrait characterId={selected.id} size={56} />
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-black tracking-[0.14em] text-white uppercase">{selected.name}</span>
            <span class="font-mono text-[10px] font-bold tracking-wider uppercase" style:color={selected.accentHex}>
              {selectedWeapon.name}
            </span>
          </div>
          <div class="text-[11px] text-zinc-400">{selected.title} · {selected.passive.name}</div>
          <div class="mt-1.5 flex items-center gap-3 font-mono text-[10px] text-zinc-400 tabular-nums">
            <span>Health <strong class="text-white">{selected.maxHp}</strong></span>
            <span>Speed <strong class="text-white">{selected.moveSpeed}</strong></span>
            <span class="ml-auto hidden text-[9px] font-bold tracking-[0.18em] text-zinc-500 uppercase transition group-hover:text-white min-[400px]:inline">
              Change →
            </span>
          </div>
        </div>
      </button>
    </div>

    <!-- Bottom Minimal Keycaps / touch hints -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="vk-touch-only">
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] font-semibold tracking-[0.2em] text-zinc-400 uppercase">
          <span class="flex items-center gap-2">
            <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-sky-300">Thumb stick</span>
            Move
          </span>
          <span class="flex items-center gap-2">
            <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-amber-300">Buttons</span>
            Abilities
          </span>
          <span class="flex items-center gap-2">
            <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">II</span>
            Menu
          </span>
        </div>
      </div>
      <div class="vk-no-touch flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] font-semibold tracking-[0.2em] text-zinc-400 uppercase">
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">WASD</span>
          Move
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-sky-300">SPACE</span>
          Ability 1
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-amber-300">E</span>
          Ability 2
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-emerald-300">T</span>
          Skills
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">C</span>
          Sheet
        </span>
      </div>

      <div class="vk-no-touch hidden font-mono text-[10px] tracking-[0.22em] text-zinc-500 uppercase sm:block">
        {CHARACTERS.length} fighters · {ITEMS.length} items · skill trees
      </div>
    </div>
  </div>
</div>

<style>
  /* Short landscape phones: shrink the hero type so the title fits without scrolling */
  @media (max-height: 560px) {
    .title-h1 {
      font-size: 2.6rem !important;
    }
  }
</style>
