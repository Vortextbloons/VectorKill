<script lang="ts">
  import { ArrowLeft, ChevronRight, Swords, Zap } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { CHARACTERS } from '../data/characters';
  import { MUTATIONS } from '../data/mutations';
  import { getSkillTreeForCharacter } from '../data/skillTrees';
  import type { HudSkillBranch } from '../data/types';
  import { getWeaponConfig } from '../data/weapons';
  import { hudStore } from '../state/hudStore.svelte';
  import CharacterPortrait from './CharacterPortrait.svelte';
  import SkillTreeGraph from './SkillTreeGraph.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  let selectedId = $state(hudStore.state.characterId || CHARACTERS[0]!.id);
  let activeTab = $state<'overview' | 'mutations' | 'tree'>('overview');

  const selected = $derived(CHARACTERS.find((c) => c.id === selectedId) ?? CHARACTERS[0]!);
  const weapon = $derived(getWeaponConfig(selected.weaponId));
  const tree = $derived(getSkillTreeForCharacter(selected.id));
  const charMutations = $derived(MUTATIONS.filter((m) => m.weaponId === selected.weaponId));

  // Static tree data normalized to the live-run HUD shape (all ranks 0) for the graph preview.
  const previewBranches = $derived<HudSkillBranch[]>(
    tree.branches.map((branch) => ({
      id: branch.id,
      name: branch.name,
      slotLabel: branch.slotLabel,
      accentHex: branch.accentHex,
      investedPoints: 0,
      maxPoints: branch.nodes.reduce((sum, n) => sum + n.maxRank, 0),
      nodes: branch.nodes.map((node) => ({
        id: node.id,
        branchId: node.branchId,
        tier: node.tier,
        name: node.name,
        description: node.description,
        shape: node.shape,
        isKeystone: node.isKeystone,
        rank: 0,
        maxRank: node.maxRank,
        currentEffect: '',
        nextEffect: node.formatRank?.(1) ?? '',
        unlocked: false,
        maxed: false,
        canUnlock: false,
        prereqIds: node.prereqIds,
        prereqMode: node.prereqMode,
        x: node.x,
        y: node.y,
        accentHex: node.accentHex,
      })),
    })),
  );

  // Normalize comparative stat bars across roster (0..100%)
  const statBars = $derived.by(() => {
    const s = weapon.stats;
    const rate = 1 / Math.max(0.05, s.cooldown);
    const dps = s.damage * s.projectileCount * rate * (1 + s.critChance * (s.critMultiplier - 1));
    return [
      { label: 'Damage', value: `${s.damage}`, pct: Math.min(100, (s.damage / 36) * 100) },
      { label: 'Fire Rate', value: `${rate.toFixed(2)}/s`, pct: Math.min(100, (rate / 2.6) * 100) },
      { label: 'Est. DPS', value: `${Math.round(dps)}`, pct: Math.min(100, (dps / 80) * 100) },
      { label: 'Range', value: `${s.range}`, pct: Math.min(100, (s.range / 760) * 100) },
      { label: 'Crit Chance', value: `${Math.round(s.critChance * 100)}%`, pct: Math.min(100, (s.critChance / 0.3) * 100) },
      { label: 'Health', value: `${selected.maxHp}`, pct: Math.min(100, (selected.maxHp / 140) * 100) },
      { label: 'Mobility', value: `${selected.moveSpeed}`, pct: Math.min(100, (selected.moveSpeed / 340) * 100) },
    ];
  });

  function choose(id: string): void {
    selectedId = id;
    hudStore.previewCharacter(id);
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hudStore.state.phase !== 'CHARACTER_SELECT') return;
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
        const idx = CHARACTERS.findIndex((c) => c.id === selectedId);
        choose(CHARACTERS[(idx + 1) % CHARACTERS.length]!.id);
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
        const idx = CHARACTERS.findIndex((c) => c.id === selectedId);
        choose(CHARACTERS[(idx - 1 + CHARACTERS.length) % CHARACTERS.length]!.id);
      } else if (e.code === 'Enter') {
        hudStore.startGame(selectedId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
</script>

<div class="pointer-events-auto vk-fade-in absolute inset-0 overflow-hidden select-none">
  <!-- Studio scrim keeping center-left open to glimpse the live dojo -->
  <div
    class="pointer-events-none absolute inset-0"
    style:background="linear-gradient(96deg, rgba(6,8,13,0.96) 0%, rgba(7,9,15,0.78) 38%, rgba(7,9,15,0.88) 100%)"
  ></div>

  <div
    class="pointer-events-none absolute top-0 right-0 left-0 h-[3px]"
    style:background="linear-gradient(to right, {selected.accentHex}, transparent 65%)"
  ></div>

  <div class="relative z-10 flex h-full w-full flex-col justify-between p-4 sm:p-6 lg:p-7">
    <!-- Top Header -->
    <div class="flex items-center justify-between border-b border-white/12 pb-3">
      <div class="flex items-center gap-4">
        <button
          type="button"
          onclick={() => hudStore.closeCharacterSelect()}
          class="vk-chamfer-sm flex cursor-pointer items-center gap-2 border border-white/15 bg-black/40 px-3.5 py-2 text-[11px] font-bold tracking-[0.2em] text-zinc-300 uppercase transition hover:border-white/40 hover:text-white"
        >
          <ArrowLeft size={14} />
          <span>Title</span>
        </button>

        <div class="border-l border-white/12 pl-4">
          <div class="font-mono text-[10px] font-bold tracking-[0.28em] text-zinc-500 uppercase">
            Fighter Roster · {CHARACTERS.length} Available
          </div>
          <h2 class="text-xl font-black tracking-tight text-white uppercase sm:text-2xl">
            Select Character
          </h2>
        </div>
      </div>

      <div class="hidden items-center gap-2 font-mono text-[10px] tracking-[0.2em] text-zinc-400 uppercase sm:flex">
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 text-zinc-200">← / →</span>
        <span>Switch</span>
        <span class="ml-2 border border-white/20 bg-white/5 px-1.5 py-0.5 text-zinc-200">ENTER</span>
        <span>Deploy</span>
      </div>
    </div>

    <!-- Main 3-Column Studio Grid (dossier always takes the majority of the screen) -->
    <div
      class="my-4 grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[250px_minmax(290px,0.5fr)_1.8fr] lg:gap-5"
    >
      <!-- Column 1: Roster List -->
      <div class="flex flex-col gap-3 overflow-y-auto pr-1">
        {#each CHARACTERS as char (char.id)}
          {@const active = char.id === selectedId}
          {@const cw = getWeaponConfig(char.weaponId)}
          <button
            type="button"
            onclick={() => choose(char.id)}
            class="vk-chamfer-sm group relative flex cursor-pointer items-center gap-3.5 border p-3.5 text-left transition duration-150 {active
              ? 'border-white/40 bg-[#131824]/95 shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
              : 'border-white/10 bg-[#0b0e16]/80 hover:border-white/25 hover:bg-[#111622]/90'}"
            style:border-left-width="3px"
            style:border-left-color={active ? char.accentHex : 'rgba(255,255,255,0.14)'}
          >
            <div
              class="vk-chamfer-sm relative flex h-16 w-16 shrink-0 items-center justify-center border bg-black/50"
              style:border-color={active ? `${char.accentHex}75` : 'rgba(255,255,255,0.12)'}
            >
              <CharacterPortrait characterId={char.id} size={56} />
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="truncate text-base font-black tracking-wide text-white uppercase">
                  {char.name}
                </span>
                <span class="font-mono text-[9px] font-bold tracking-wider uppercase" style:color={char.accentHex}>
                  {cw.kind}
                </span>
              </div>
              <div class="truncate text-[11px] font-medium text-zinc-400">
                {char.title}
              </div>
              <div class="mt-2 flex items-center gap-3 font-mono text-[10px] text-zinc-400 tabular-nums">
                <span>HP <strong class="text-white">{char.maxHp}</strong></span>
                <span>SPD <strong class="text-white">{char.moveSpeed}</strong></span>
              </div>
            </div>
          </button>
        {/each}
      </div>

      <!-- Column 2: Hero Spotlight -->
      <div class="relative flex flex-col items-center justify-between overflow-hidden border border-white/10 bg-[#0a0d14]/45 p-6 backdrop-blur-[2px]">
        <div
          class="pointer-events-none absolute inset-x-0 top-[26%] mx-auto h-72 w-72 rounded-full blur-3xl opacity-20"
          style:background-color={selected.accentHex}
        ></div>

        <div class="relative z-10 w-full">
          <div class="flex flex-wrap items-center gap-2">
            {#each weapon.tags as tag (tag)}
              <span
                class="border px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.2em] uppercase"
                style:border-color={`${selected.accentHex}55`}
                style:color={selected.accentHex}
              >
                {tag}
              </span>
            {/each}
          </div>

          <h1 class="mt-2.5 text-4xl leading-none font-black tracking-tight text-white uppercase sm:text-5xl">
            {selected.name}
          </h1>
          <div class="mt-1 text-xs font-bold tracking-[0.22em] uppercase" style:color={selected.accentHex}>
            {selected.title}
          </div>
          <p class="mt-3 max-w-md text-xs leading-relaxed text-zinc-300/95">
            {selected.description}
          </p>
        </div>

        <div class="relative z-10 flex flex-1 items-center justify-center py-4">
          <CharacterPortrait characterId={selected.id} size={170} />
        </div>

        <div class="relative z-10 flex w-full items-center justify-between gap-3 border-t border-white/12 pt-3.5 text-[11px]">
          <div class="flex items-center gap-2">
            <Swords size={14} style="color: {selected.accentHex}" />
            <span class="font-bold whitespace-nowrap tracking-wider text-white uppercase">{weapon.name}</span>
          </div>
          <span class="max-w-[60%] truncate text-right text-[11px] text-zinc-400">
            {weapon.description}
          </span>
        </div>
      </div>

      <!-- Column 3: Detailed Dossier Panel -->
      <div class="vk-chamfer vk-grid-surface flex min-h-0 flex-col border border-white/12 bg-[#0b0f17]/95">
        <!-- Tab Bar -->
        <div class="grid grid-cols-3 border-b border-white/12">
          <button
            type="button"
            onclick={() => (activeTab = 'overview')}
            class="cursor-pointer border-b-2 py-3 text-[10px] font-black tracking-[0.22em] uppercase transition {activeTab === 'overview'
              ? 'bg-white/6 text-white'
              : 'border-transparent text-zinc-500 hover:text-zinc-200'}"
            style:border-bottom-color={activeTab === 'overview' ? selected.accentHex : 'transparent'}
          >
            Overview
          </button>
          <button
            type="button"
            onclick={() => (activeTab = 'mutations')}
            class="cursor-pointer border-b-2 py-3 text-[10px] font-black tracking-[0.22em] uppercase transition {activeTab === 'mutations'
              ? 'bg-white/6 text-white'
              : 'border-transparent text-zinc-500 hover:text-zinc-200'}"
            style:border-bottom-color={activeTab === 'mutations' ? selected.accentHex : 'transparent'}
          >
            Mutations ({charMutations.length})
          </button>
          <button
            type="button"
            onclick={() => (activeTab = 'tree')}
            class="cursor-pointer border-b-2 py-3 text-[10px] font-black tracking-[0.22em] uppercase transition {activeTab === 'tree'
              ? 'bg-white/6 text-white'
              : 'border-transparent text-zinc-500 hover:text-zinc-200'}"
            style:border-bottom-color={activeTab === 'tree' ? selected.accentHex : 'transparent'}
          >
            Skill Tree
          </button>
        </div>

        <!-- Tab Body -->
        <div class="flex-1 overflow-y-auto {activeTab === 'tree' ? 'p-3' : 'p-5'}">
          {#if activeTab === 'overview'}
            <!-- Base Stat Bars -->
            <div class="mb-5">
              <div class="mb-2.5 text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
                Base Combat Profile
              </div>
              <div class="space-y-2">
                {#each statBars as bar (bar.label)}
                  <div class="grid grid-cols-[88px_1fr_54px] items-center gap-3">
                    <span class="text-[11px] font-semibold text-zinc-400">{bar.label}</span>
                    <div class="h-1.5 overflow-hidden bg-zinc-900">
                      <div
                        class="h-full transition-[width] duration-300"
                        style:width={`${bar.pct}%`}
                        style:background-color={selected.accentHex}
                      ></div>
                    </div>
                    <span class="text-right font-mono text-[11px] font-bold text-white tabular-nums">
                      {bar.value}
                    </span>
                  </div>
                {/each}
              </div>
            </div>

            <!-- Passive -->
            <div class="mb-4 border-t border-white/10 pt-4">
              <div class="flex items-center gap-2 text-[10px] font-bold tracking-[0.22em] uppercase" style:color={selected.passive.accentHex}>
                <Zap size={12} />
                <span>Passive · {selected.passive.name}</span>
              </div>
              <p class="mt-1.5 text-xs leading-relaxed text-zinc-300">
                {selected.passive.description}
              </p>
            </div>

            <!-- 2 Active Abilities -->
            <div class="border-t border-white/10 pt-4">
              <div class="mb-2.5 text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
                Active Abilities
              </div>
              <div class="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
                {#each selected.abilities as ab (ab.id)}
                  <div
                    class="vk-chamfer-sm border border-white/10 bg-black/40 p-3"
                    style:border-left-width="3px"
                    style:border-left-color={ab.accentHex}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <span class="border border-white/20 bg-white/8 px-1.5 py-0.5 font-mono text-[9px] font-black text-white">
                          {ab.keyLabel}
                        </span>
                        <span class="text-xs font-black tracking-wide text-white uppercase">{ab.name}</span>
                      </div>
                      <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">
                        {ab.cooldown.toFixed(1)}s CD
                      </span>
                    </div>
                    <p class="mt-1.5 text-[11.5px] leading-snug text-zinc-300">
                      {ab.description}
                    </p>
                  </div>
                {/each}
              </div>
            </div>
          {:else if activeTab === 'mutations'}
            <div class="mb-3 text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
              Signature {weapon.name} Mutations
            </div>
            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
              {#each charMutations as mut (mut.id)}
                <div class="vk-chamfer-sm flex items-start gap-3 border border-white/10 bg-black/38 p-3">
                  <div
                    class="flex h-10 w-10 shrink-0 items-center justify-center border bg-black/50"
                    style:border-color={`${mut.accentColor}55`}
                  >
                    <UpgradeIcon id={mut.id} size={24} color={mut.accentColor} />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-black text-white">{mut.name}</span>
                      <span class="font-mono text-[9px] font-bold text-zinc-400">MAX {mut.maxStacks}</span>
                    </div>
                    <p class="mt-1 text-[11.5px] leading-snug text-zinc-300">{mut.description}</p>
                  </div>
                </div>
              {/each}
            </div>
            <p class="mt-4 border-t border-white/10 pt-3 text-[11px] text-zinc-400">
              Plus universal mutations (<strong class="text-zinc-200">Twin Cadence</strong>, <strong class="text-zinc-200">Mark of Ruin</strong>) and all 16 universal Items from World Chests.
            </p>
          {:else}
            <div class="mb-3 flex items-center justify-between gap-2">
              <span class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
                {tree.name} · {tree.branches.length} Branches
              </span>
              <span class="font-mono text-[9px] font-bold tracking-[0.18em] text-amber-300/90 uppercase">
                Preview
              </span>
            </div>
            <div class="overflow-hidden border border-white/12 bg-[#06090f]">
              <SkillTreeGraph
                branches={previewBranches}
                originX={tree.originX}
                originY={tree.originY}
                originName={tree.originName}
                accentHex={selected.accentHex}
                skillPoints={0}
                interactive={false}
                compact={false}
              />
            </div>
            <p class="mt-3 text-[11px] leading-relaxed text-zinc-400">
              This is the real mastery graph — hover or tap any node to inspect its bonuses and
              prerequisites. Nodes unlock in a run with Skill Points earned from levels and Elite kills.
            </p>
          {/if}
        </div>
      </div>
    </div>

    <!-- Bottom Deploy Bar -->
    <div class="flex flex-wrap items-center justify-between gap-4 border-t border-white/12 pt-4">
      <div class="text-[11px] font-medium tracking-[0.18em] text-zinc-400 uppercase">
        Ready: <strong class="text-white">{selected.name}</strong> · <span style:color={selected.accentHex}>{weapon.name}</span>
      </div>

      <button
        type="button"
        onclick={() => hudStore.startGame(selected.id)}
        class="vk-chamfer-btn flex min-w-[260px] cursor-pointer items-center justify-between bg-red-500 px-8 py-4 text-sm font-black tracking-[0.26em] text-white uppercase shadow-[0_14px_40px_rgba(239,68,68,0.38)] transition hover:bg-red-400 active:scale-[0.98]"
      >
        <span>Deploy {selected.name}</span>
        <ChevronRight size={18} />
      </button>
    </div>
  </div>
</div>
