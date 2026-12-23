<script lang="ts">
  import { Settings as SettingsIcon } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in vk-gutter vk-scroll absolute inset-0 flex justify-center overflow-y-auto backdrop-blur-md">
  <div class="vk-modal-in m-auto w-full max-w-2xl">
    <!-- Asymmetric tactical pause layout -->
    <div class="grid grid-cols-1 gap-6 border-t border-b border-white/14 py-6 sm:py-9 md:grid-cols-[1.15fr_0.85fr] md:gap-10">
      <!-- Left Column: Title + Run Telemetry + Equipped Loadout -->
      <div class="flex flex-col justify-between">
        <div>
          <div class="flex items-center gap-3">
            <span class="h-px w-8 bg-red-500"></span>
          </div>
          <h2 class="mt-2.5 text-4xl font-black tracking-tight text-white uppercase min-[480px]:text-5xl sm:text-6xl">
            Paused
          </h2>
          <p class="mt-1.5 text-xs font-semibold tracking-[0.2em] text-zinc-400 uppercase">
            {hud.characterName} · Obsidian Dojo
          </p>
        </div>

        <!-- Clean hairline telemetry row -->
        <div class="mt-8 grid grid-cols-3 border-t border-white/10 pt-5">
          <div class="pr-3">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Time</div>
            <div class="mt-1 font-mono text-xl font-black min-[480px]:text-2xl text-white tabular-nums">
              {formatRunTime(hud.elapsedSeconds)}
            </div>
          </div>
          <div class="border-l border-white/10 px-3">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Level</div>
            <div class="mt-1 font-mono text-xl font-black min-[480px]:text-2xl text-sky-300 tabular-nums">
              {hud.level}
            </div>
          </div>
          <div class="border-l border-white/10 pl-3">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Kills</div>
            <div class="mt-1 font-mono text-xl font-black min-[480px]:text-2xl text-red-400 tabular-nums">
              {hud.kills}
            </div>
          </div>
        </div>

        {#if hud.activeMutations.length > 0 || hud.activeItems.length > 0}
          <div class="mt-6 border-t border-white/10 pt-4">
            <div class="mb-2.5 text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
              Active build ({hud.activeMutations.length + hud.activeItems.length})
            </div>
            <div class="flex flex-wrap gap-1.5">
              {#each hud.activeMutations as item (item.id)}
                <div
                  class="flex items-center gap-1.5 border border-red-400/25 bg-[#0d1017]/90 px-2 py-1"
                  title={`${item.name} (Mutation)`}
                >
                  <UpgradeIcon id={item.id} size={15} color={item.accentColor} />
                  <span class="text-[11px] font-semibold text-zinc-200">{item.name}</span>
                  {#if item.stacks > 1}
                    <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">×{item.stacks}</span>
                  {/if}
                </div>
              {/each}
              {#each hud.activeItems as item (item.id)}
                <div
                  class="flex items-center gap-1.5 border bg-[#0d1017]/90 px-2 py-1"
                  style:border-color={`${item.accentColor}44`}
                  title={`${item.name} (${item.rarity} Item)`}
                >
                  <UpgradeIcon id={item.id} size={15} color={item.accentColor} />
                  <span class="text-[11px] font-semibold text-zinc-200">{item.name}</span>
                  {#if item.stacks > 1}
                    <span class="font-mono text-[10px] font-bold tabular-nums" style:color={item.accentColor}>×{item.stacks}</span>
                  {/if}
                </div>
              {/each}
            </div>
            {#if hud.activeSynergies.length > 0}
              <div class="mt-3">
                <div class="mb-1.5 text-[10px] font-bold tracking-[0.22em] text-fuchsia-300 uppercase">
                  Resonances ({hud.activeSynergies.length})
                </div>
                <div class="flex flex-wrap gap-1.5">
                  {#each hud.activeSynergies as syn (syn.id)}
                    <div
                      class="flex items-center gap-1.5 border px-2 py-1"
                      style:border-color={`${syn.accentA}55`}
                      style:background={`linear-gradient(120deg, ${syn.accentA}1c, ${syn.accentB}12)`}
                      title={syn.description}
                    >
                      <span class="inline-block h-2 w-2 rotate-45" style:background={syn.accentA}></span>
                      <span class="text-[11px] font-semibold text-zinc-100">{syn.name}</span>
                      <span class="inline-block h-2 w-2 rotate-45" style:background={syn.accentB}></span>
                    </div>
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <!-- Right Column: Sharp Command Buttons -->
      <div class="flex flex-col justify-center gap-2.5 md:border-l md:border-white/10 md:pl-10">
        <button
          type="button"
          class="vk-chamfer-btn flex min-h-[54px] cursor-pointer items-center justify-between bg-red-500 px-5 py-3.5 text-sm font-black tracking-[0.2em] text-white uppercase transition hover:bg-red-400 active:scale-[0.99]"
          onclick={() => hudStore.togglePause()}
        >
          <span>Resume</span>
          <span class="vk-no-touch border border-white/30 bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">ESC</span>
        </button>

        <button
          type="button"
          class="vk-chamfer-sm flex min-h-[50px] cursor-pointer items-center justify-between border border-white/14 bg-[#10141e]/90 px-5 py-3 text-xs font-bold tracking-[0.2em] text-zinc-100 uppercase transition hover:border-white/35 hover:bg-[#19202f]"
          onclick={() => hudStore.toggleCharacterSheet()}
        >
          <span>Character sheet</span>
          <span class="vk-no-touch border border-white/20 bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">C</span>
        </button>

        <button
          type="button"
          class="vk-chamfer-sm flex min-h-[50px] cursor-pointer items-center justify-between border border-white/14 bg-[#10141e]/90 px-5 py-3 text-xs font-bold tracking-[0.2em] text-zinc-100 uppercase transition hover:border-white/35 hover:bg-[#19202f]"
          onclick={() => hudStore.toggleSkillTree()}
        >
          <span>Skill tree {hud.skillPoints > 0 ? `(${hud.skillPoints})` : ''}</span>
          <span class="vk-no-touch border border-white/20 bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">T</span>
        </button>

        <button
          type="button"
          class="vk-chamfer-sm flex min-h-[50px] cursor-pointer items-center justify-between border border-white/14 bg-[#10141e]/90 px-5 py-3 text-xs font-bold tracking-[0.2em] text-zinc-100 uppercase transition hover:border-white/35 hover:bg-[#19202f]"
          onclick={() => hudStore.restart()}
        >
          <span>Restart run</span>
          <span class="text-zinc-500">↺</span>
        </button>

        <button
          type="button"
          class="vk-chamfer-sm flex min-h-[50px] cursor-pointer items-center justify-between border border-white/14 bg-[#10141e]/90 px-5 py-3 text-xs font-bold tracking-[0.2em] text-zinc-100 uppercase transition hover:border-white/35 hover:bg-[#19202f]"
          onclick={() => hudStore.openSettings()}
        >
          <span>Settings</span>
          <SettingsIcon size={14} class="text-zinc-400" />
        </button>

        <button
          type="button"
          class="vk-chamfer-sm flex min-h-[50px] cursor-pointer items-center justify-between border border-white/12 bg-[#10141e]/75 px-5 py-3 text-xs font-bold tracking-[0.2em] text-zinc-200 uppercase transition hover:border-white/30 hover:bg-[#19202f]"
          onclick={() => hudStore.toggleMute()}
        >
          <span>Audio</span>
          <span class="font-mono text-[11px] {hud.muted ? 'text-zinc-500' : 'text-emerald-400'}">
            {hud.muted ? 'OFF' : 'ON'}
          </span>
        </button>

        <button
          type="button"
          class="flex min-h-[50px] cursor-pointer items-center justify-between border-b border-white/10 px-5 py-3 text-xs font-bold tracking-[0.2em] text-zinc-400 uppercase transition hover:border-white/30 hover:text-white"
          onclick={() => hudStore.returnToTitle()}
        >
          <span>Main menu</span>
          <span class="text-zinc-600">→</span>
        </button>

        <div class="mt-4 space-y-1.5 text-[10px] font-medium tracking-[0.18em] text-zinc-500 uppercase">
          <div class="vk-no-touch">
            <div class="flex justify-between">
              <span>Move</span>
              <span class="font-mono text-zinc-300">WASD / Arrows</span>
            </div>
            <div class="flex justify-between">
              <span>Attack</span>
              <span class="font-mono text-zinc-300">Auto-aim</span>
            </div>
          </div>
          <div class="vk-touch-only">
            <div class="flex justify-between">
              <span>Move</span>
              <span class="font-mono text-zinc-300">Left thumb stick</span>
            </div>
            <div class="flex justify-between">
              <span>Attack</span>
              <span class="font-mono text-zinc-300">Auto-Aim · Tap abilities</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
