<script lang="ts">
  import { Lock, Sparkles, User, X } from '@lucide/svelte';
  import { hudStore } from '../state/hudStore.svelte';
  import SkillTreeGraph from './SkillTreeGraph.svelte';

  const hud = $derived(hudStore.state);
  const allNodes = $derived(hud.skillBranches.flatMap((b) => b.nodes));

  // Holding a spendable point locks the exits until it's invested (engine enforces the same rule).
  const mustSpendSkillPoints = $derived(hud.skillPoints > 0 && allNodes.some((n) => n.canUnlock));
  let deniedAttempts = $state(0);

  function attemptExit(action: () => void): void {
    if (mustSpendSkillPoints) deniedAttempts++;
    action();
  }

</script>

<div class="pointer-events-auto vk-scrim vk-fade-in vk-gutter absolute inset-0 flex items-center justify-center backdrop-blur-md">
  <div class="vk-modal-in flex max-h-[94dvh] w-full max-w-[1220px] flex-col overflow-hidden border border-white/14 bg-[#070a11]/97 shadow-[0_28px_90px_rgba(0,0,0,0.92)]">
    <!-- Top Header -->
    <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/12 bg-[#0a0f18]/90 px-3.5 py-3 sm:gap-3 sm:px-6 sm:py-3.5">
      <div class="flex items-stretch gap-3.5">
        <div class="w-1.5" style:background-color={hud.passiveAccentHex}></div>
        <div>
          <div class="flex items-center gap-2 text-[10px] font-bold tracking-[0.26em] text-zinc-400 uppercase">
            <span>{hud.characterName}</span>
            <span class="text-zinc-600">·</span>
            <span>Mastery Graph</span>
            <span class="text-zinc-600">·</span>
            <span class="font-mono text-zinc-300">{hud.totalSkillPointsInvested}/{hud.totalSkillPointsMax} invested</span>
          </div>
          <h2 class="mt-0.5 text-xl font-black tracking-tight text-white uppercase min-[480px]:text-2xl sm:text-3xl">
            {hud.skillTreeName}
          </h2>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <!-- Branch investment badges -->
        <div class="hidden items-center gap-1.5 xl:flex">
          {#each hud.skillBranches as branch (branch.id)}
            <div class="vk-chamfer-sm flex items-center gap-1.5 border border-white/10 bg-black/40 px-2.5 py-1.5 text-[10px] font-bold tracking-wider uppercase">
              <span class="h-2 w-2 rounded-full" style:background-color={branch.accentHex}></span>
              <span class="text-zinc-400">{branch.slotLabel}</span>
              <span class="font-mono text-white">{branch.investedPoints}/{branch.maxPoints}</span>
            </div>
          {/each}
        </div>

        <button
          type="button"
          onclick={() => attemptExit(() => hudStore.toggleCharacterSheet())}
          aria-disabled={mustSpendSkillPoints}
          title={mustSpendSkillPoints ? 'Spend your skill points first' : 'Character sheet'}
          class="vk-chamfer-sm flex cursor-pointer items-center gap-1.5 border px-3 py-2 text-[11px] font-black tracking-[0.16em] uppercase transition {mustSpendSkillPoints
            ? 'border-amber-400/40 bg-black/40 text-zinc-500'
            : 'border-white/14 bg-black/40 text-zinc-300 hover:border-white/35 hover:text-white'}"
        >
          <User size={13} />
          <span>Sheet</span>
          <span class="vk-no-touch border border-white/20 bg-black/40 px-1 font-mono text-[9px] text-zinc-300">C</span>
        </button>

        {#key deniedAttempts}
          <div
            class="vk-chamfer-sm flex items-center gap-2 border border-amber-400/50 bg-amber-950/55 px-3.5 py-1.5 {deniedAttempts > 0
              ? 'vk-shake'
              : ''}"
          >
            <Sparkles size={15} class="text-amber-300" />
            <span class="font-mono text-lg font-black text-amber-200 tabular-nums">{hud.skillPoints}</span>
            <span class="text-[10px] font-bold tracking-[0.18em] text-amber-300/90 uppercase"> Skill points </span>
          </div>
        {/key}

        <button
          type="button"
          class="vk-chamfer-sm flex h-9 w-9 cursor-pointer items-center justify-center border transition {mustSpendSkillPoints
            ? 'border-amber-400/50 bg-amber-950/55 text-amber-200'
            : 'border-white/15 bg-white/5 text-zinc-300 hover:border-white/40 hover:text-white'}"
          onclick={() => attemptExit(() => hudStore.toggleSkillTree())}
          aria-disabled={mustSpendSkillPoints}
          aria-label={mustSpendSkillPoints ? 'Spend your skill points first' : 'Close skill tree'}
          title={mustSpendSkillPoints ? 'Spend your skill points first' : 'Close skill tree'}
        >
          {#if mustSpendSkillPoints}
            <Lock size={16} />
          {:else}
            <X size={18} />
          {/if}
        </button>
      </div>
    </div>

    {#if mustSpendSkillPoints}
      <div class="flex flex-wrap items-center justify-center gap-2 border-b border-amber-400/40 bg-amber-950/70 px-5 py-2.5 text-center">
        <Sparkles size={14} class="animate-pulse text-amber-300" />
        <span class="text-[11px] font-black tracking-[0.18em] text-amber-100 uppercase">
          Spend your skill point{hud.skillPoints === 1 ? '' : 's'} to continue
        </span>
        <span class="font-mono text-[11px] font-bold text-amber-300/90 tabular-nums">
          {hud.skillPoints} unspent
        </span>
        <span class="text-[11px] font-semibold text-amber-200/70">— click a glowing node to invest</span>
      </div>
    {/if}

    <SkillTreeGraph
      branches={hud.skillBranches}
      originX={hud.skillTreeOriginX}
      originY={hud.skillTreeOriginY}
      originName={hud.skillTreeOriginName}
      accentHex={hud.passiveAccentHex}
      skillPoints={hud.skillPoints}
      interactive={true}
    />

    <!-- Footer -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0a0f18]/90 px-5 py-2.5 text-[10px] font-semibold tracking-[0.22em] text-zinc-400 uppercase sm:px-6">
      <span>+1 Skill Point every 2 levels (Lv 2, 4, 6…) — investing your last point closes the tree</span>
      <span class="flex items-center gap-2">
        {#if mustSpendSkillPoints}
          <Lock size={11} class="text-amber-300" />
          <span class="text-amber-200">Spend SP to resume</span>
        {:else}
          <span class="vk-no-touch border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">T</span>
          <span class="vk-no-touch border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">ESC</span>
          <span class="vk-touch-only text-amber-200/80">Tap a lit node to invest</span>
          <span class="vk-no-touch">Resume</span>
        {/if}
      </span>
    </div>
  </div>
</div>
