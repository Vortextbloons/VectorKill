<script lang="ts">
  import { ArrowLeft, ChevronRight, Swords, Zap } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { CHARACTERS } from '../data/characters';
  import { ITEMS, RARITY_COLORS } from '../data/items';
  import { MUTATIONS, type MutationDefinition } from '../data/mutations';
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
  const kitMutations = $derived(MUTATIONS.filter((m) => m.characterId === selected.id));
  const universalMutations = $derived(MUTATIONS.filter((m) => !m.weaponId && !m.characterId));
  const mutationPoolCount = $derived(
    charMutations.length + kitMutations.length + universalMutations.length,
  );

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

  // Normalize comparative stat bars against the roster maxima from the registries (0..100%)
  const statBars = $derived.by(() => {
    const rosterStats = CHARACTERS.map((c) => getWeaponConfig(c.weaponId).stats);
    const dpsOf = (st: (typeof rosterStats)[number]): number =>
      st.damage *
      st.projectileCount *
      (1 / Math.max(0.05, st.cooldown)) *
      (1 + st.critChance * (st.critMultiplier - 1));
    const max = {
      damage: Math.max(...rosterStats.map((st) => st.damage)),
      rate: Math.max(...rosterStats.map((st) => 1 / Math.max(0.05, st.cooldown))),
      dps: Math.max(...rosterStats.map(dpsOf)),
      range: Math.max(...rosterStats.map((st) => st.range)),
      crit: Math.max(...rosterStats.map((st) => st.critChance)),
      hp: Math.max(...CHARACTERS.map((c) => c.maxHp)),
      speed: Math.max(...CHARACTERS.map((c) => c.moveSpeed)),
    };
    const pctOf = (value: number, ceiling: number): number =>
      Math.min(100, (value / Math.max(0.0001, ceiling)) * 100);

    const s = weapon.stats;
    const rate = 1 / Math.max(0.05, s.cooldown);
    const dps = dpsOf(s);
    return [
      { label: 'Damage', value: `${s.damage}`, pct: pctOf(s.damage, max.damage) },
      { label: 'Fire Rate', value: `${rate.toFixed(2)}/s`, pct: pctOf(rate, max.rate) },
      { label: 'Est. DPS', value: `${Math.round(dps)}`, pct: pctOf(dps, max.dps) },
      { label: 'Range', value: `${s.range}`, pct: pctOf(s.range, max.range) },
      { label: 'Crit Chance', value: `${Math.round(s.critChance * 100)}%`, pct: pctOf(s.critChance, max.crit) },
      { label: 'Health', value: `${selected.maxHp}`, pct: pctOf(selected.maxHp, max.hp) },
      { label: 'Mobility', value: `${selected.moveSpeed}`, pct: pctOf(selected.moveSpeed, max.speed) },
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

  {#snippet mutationCard(mut: MutationDefinition)}
    <div
      class="vk-chamfer-sm flex min-h-[112px] items-start gap-4 border border-white/10 bg-black/38 p-4"
      style:border-left-width="3px"
      style:border-left-color={mut.accentColor}
    >
      <div
        class="flex h-14 w-14 shrink-0 items-center justify-center border bg-black/50"
        style:border-color={`${mut.accentColor}55`}
      >
        <UpgradeIcon id={mut.id} size={36} color={mut.accentColor} />
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-black text-white">{mut.name}</span>
          <span class="font-mono text-[10px] font-bold whitespace-nowrap text-zinc-400">MAX {mut.maxStacks}</span>
        </div>
        {#if mut.slotBadge}
          <div class="mt-0.5 font-mono text-[9px] font-bold tracking-[0.18em] uppercase" style:color={mut.accentColor}>
            {mut.slotBadge}
          </div>
        {/if}
        <p class="mt-1.5 text-[12.5px] leading-relaxed text-zinc-300">{mut.description}</p>
        {#if mut.locksOut}
          <p class="mt-1.5 text-[10.5px] font-bold tracking-wider text-rose-300/90 uppercase">Locks out {mut.locksOut}</p>
        {/if}
      </div>
    </div>
  {/snippet}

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
      class="my-4 grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[284px_minmax(300px,0.45fr)_1.9fr] lg:gap-5"
    >
      <!-- Column 1: Roster List -->
      <div class="flex flex-col gap-3.5 overflow-y-auto pr-1">
        {#each CHARACTERS as char (char.id)}
          {@const active = char.id === selectedId}
          {@const cw = getWeaponConfig(char.weaponId)}
          <button
            type="button"
            onclick={() => choose(char.id)}
            class="vk-chamfer-sm group relative flex cursor-pointer items-center gap-4 border p-4 text-left transition duration-150 {active
              ? 'border-white/40 bg-[#131824]/95 shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
              : 'border-white/10 bg-[#0b0e16]/80 hover:border-white/25 hover:bg-[#111622]/90'}"
            style:border-left-width="3px"
            style:border-left-color={active ? char.accentHex : 'rgba(255,255,255,0.14)'}
          >
            <div
              class="vk-chamfer-sm relative flex h-20 w-20 shrink-0 items-center justify-center border bg-black/50"
              style:border-color={active ? `${char.accentHex}75` : 'rgba(255,255,255,0.12)'}
            >
              <CharacterPortrait characterId={char.id} size={68} />
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="truncate text-lg font-black tracking-wide text-white uppercase">
                  {char.name}
                </span>
                <span class="font-mono text-[10px] font-bold tracking-wider uppercase" style:color={char.accentHex}>
                  {cw.kind}
                </span>
              </div>
              <div class="truncate text-xs font-medium text-zinc-400">
                {char.title}
              </div>
              <div class="mt-2.5 flex items-center gap-4 font-mono text-[11px] text-zinc-400 tabular-nums">
                <span>HP <strong class="text-white">{char.maxHp}</strong></span>
                <span>SPD <strong class="text-white">{char.moveSpeed}</strong></span>
              </div>
            </div>
          </button>
        {/each}
      </div>

      <!-- Column 2: Hero Spotlight -->
      <div class="relative flex flex-col items-center justify-between overflow-hidden border border-white/10 bg-[#0a0d14]/45 p-7 backdrop-blur-[2px]">
        <div
          class="pointer-events-none absolute inset-x-0 top-[26%] mx-auto h-72 w-72 rounded-full blur-3xl opacity-20"
          style:background-color={selected.accentHex}
        ></div>

        <div class="relative z-10 w-full">
          <div class="flex flex-wrap items-center gap-2">
            {#each weapon.tags as tag (tag)}
              <span
                class="border px-2.5 py-1 font-mono text-[10px] font-bold tracking-[0.2em] uppercase"
                style:border-color={`${selected.accentHex}55`}
                style:color={selected.accentHex}
              >
                {tag}
              </span>
            {/each}
          </div>

          <h1 class="mt-3 text-5xl leading-none font-black tracking-tight text-white uppercase sm:text-6xl">
            {selected.name}
          </h1>
          <div class="mt-1.5 text-sm font-bold tracking-[0.22em] uppercase" style:color={selected.accentHex}>
            {selected.title}
          </div>
          <p class="mt-3.5 max-w-md text-sm leading-relaxed text-zinc-300/95">
            {selected.description}
          </p>
        </div>

        <div class="relative z-10 flex flex-1 items-center justify-center py-4">
          <CharacterPortrait characterId={selected.id} size={212} />
        </div>

        <div class="relative z-10 flex w-full items-center justify-between gap-3 border-t border-white/12 pt-4 text-xs">
          <div class="flex items-center gap-2">
            <Swords size={16} style="color: {selected.accentHex}" />
            <span class="font-bold whitespace-nowrap tracking-wider text-white uppercase">{weapon.name}</span>
          </div>
          <span class="max-w-[60%] truncate text-right text-xs text-zinc-400">
            {weapon.description}
          </span>
        </div>
      </div>

      <!-- Column 3: Detailed Dossier Panel -->
      <div class="vk-chamfer vk-grid-surface @container flex min-h-0 flex-col border border-white/12 bg-[#0b0f17]/95">
        <!-- Tab Bar -->
        <div class="grid grid-cols-3 border-b border-white/12">
          <button
            type="button"
            onclick={() => (activeTab = 'overview')}
            class="cursor-pointer border-b-2 py-4 text-xs font-black tracking-[0.22em] uppercase transition {activeTab === 'overview'
              ? 'bg-white/6 text-white'
              : 'border-transparent text-zinc-500 hover:text-zinc-200'}"
            style:border-bottom-color={activeTab === 'overview' ? selected.accentHex : 'transparent'}
          >
            Overview
          </button>
          <button
            type="button"
            onclick={() => (activeTab = 'mutations')}
            class="cursor-pointer border-b-2 py-4 text-xs font-black tracking-[0.22em] uppercase transition {activeTab === 'mutations'
              ? 'bg-white/6 text-white'
              : 'border-transparent text-zinc-500 hover:text-zinc-200'}"
            style:border-bottom-color={activeTab === 'mutations' ? selected.accentHex : 'transparent'}
          >
            Mutations ({mutationPoolCount})
          </button>
          <button
            type="button"
            onclick={() => (activeTab = 'tree')}
            class="cursor-pointer border-b-2 py-4 text-xs font-black tracking-[0.22em] uppercase transition {activeTab === 'tree'
              ? 'bg-white/6 text-white'
              : 'border-transparent text-zinc-500 hover:text-zinc-200'}"
            style:border-bottom-color={activeTab === 'tree' ? selected.accentHex : 'transparent'}
          >
            Skill Tree
          </button>
        </div>

        <!-- Tab Body -->
        <div class="flex-1 overflow-y-auto {activeTab === 'tree' ? 'p-4' : 'p-6'}">
          {#if activeTab === 'overview'}
            <!-- Base Stat Bars -->
            <div class="mb-6">
              <div class="mb-3.5 text-[11px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
                Base Combat Profile
              </div>
              <div class="space-y-3">
                {#each statBars as bar (bar.label)}
                  <div class="grid grid-cols-[104px_1fr_64px] items-center gap-3">
                    <span class="text-xs font-semibold text-zinc-400">{bar.label}</span>
                    <div class="h-2.5 overflow-hidden bg-zinc-900">
                      <div
                        class="h-full transition-[width] duration-300"
                        style:width={`${bar.pct}%`}
                        style:background-color={selected.accentHex}
                      ></div>
                    </div>
                    <span class="text-right font-mono text-xs font-bold text-white tabular-nums">
                      {bar.value}
                    </span>
                  </div>
                {/each}
              </div>
            </div>

            <!-- Passive -->
            <div class="mb-5 border-t border-white/10 pt-5">
              <div class="flex items-center gap-2 text-[11px] font-bold tracking-[0.22em] uppercase" style:color={selected.passive.accentHex}>
                <Zap size={15} />
                <span>Passive · {selected.passive.name}</span>
              </div>
              <p class="mt-2 text-sm leading-relaxed text-zinc-300">
                {selected.passive.description}
              </p>
            </div>

            <!-- 2 Active Abilities -->
            <div class="border-t border-white/10 pt-5">
              <div class="mb-3.5 text-[11px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
                Active Abilities
              </div>
              <div class="grid grid-cols-1 gap-3.5 @xl:grid-cols-2 2xl:grid-cols-2">
                {#each selected.abilities as ab (ab.id)}
                  <div
                    class="vk-chamfer-sm border border-white/10 bg-black/40 p-4"
                    style:border-left-width="3px"
                    style:border-left-color={ab.accentHex}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <span class="border border-white/20 bg-white/8 px-2 py-1 font-mono text-[10px] font-black text-white">
                          {ab.keyLabel}
                        </span>
                        <span class="text-sm font-black tracking-wide text-white uppercase">{ab.name}</span>
                      </div>
                      <span class="font-mono text-[11px] font-bold whitespace-nowrap text-zinc-400 tabular-nums">
                        {ab.cooldown.toFixed(1)}s CD{#if ab.maxCharges > 1} · {ab.maxCharges} charges{/if}
                      </span>
                    </div>
                    <p class="mt-2 text-[13px] leading-relaxed text-zinc-300">
                      {ab.description}
                    </p>
                  </div>
                {/each}
              </div>
            </div>
          {:else if activeTab === 'mutations'}
            <div class="mb-3.5 text-[11px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
              Signature {weapon.name} Mutations ({charMutations.length})
            </div>
            <div class="grid grid-cols-1 gap-3.5 @xl:grid-cols-2 2xl:grid-cols-2">
              {#each charMutations as mut (mut.id)}
                {@render mutationCard(mut)}
              {/each}
            </div>

            <div class="mt-7 mb-3.5 border-t border-white/10 pt-5 text-[11px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
              {selected.name} Kit Mutations ({kitMutations.length}) · Passive &amp; Abilities
            </div>
            <div class="grid grid-cols-1 gap-3.5 @xl:grid-cols-2 2xl:grid-cols-2">
              {#each kitMutations as mut (mut.id)}
                {@render mutationCard(mut)}
              {/each}
            </div>

            <div class="mt-7 mb-3.5 border-t border-white/10 pt-5 text-[11px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
              Universal Mutations ({universalMutations.length})
            </div>
            <div class="grid grid-cols-1 gap-3.5 @xl:grid-cols-2 2xl:grid-cols-2">
              {#each universalMutations as mut (mut.id)}
                {@render mutationCard(mut)}
              {/each}
            </div>

            <div class="mt-7 mb-3.5 border-t border-white/10 pt-5 text-[11px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
              Universal Items from World Chests ({ITEMS.length})
            </div>
            <div class="grid grid-cols-1 gap-3.5 @xl:grid-cols-2 2xl:grid-cols-2">
              {#each ITEMS as item (item.id)}
                <div
                  class="vk-chamfer-sm flex min-h-[112px] items-start gap-4 border bg-[#10141f]/90 p-4"
                  style:border-color={`${item.accentColor}40`}
                  style:border-left-width="3px"
                  style:border-left-color={item.accentColor}
                >
                  <div
                    class="flex h-14 w-14 shrink-0 items-center justify-center border bg-black/50"
                    style:border-color={`${item.accentColor}60`}
                  >
                    <UpgradeIcon id={item.id} size={36} color={item.accentColor} />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-black text-white">{item.name}</span>
                      <span class="font-mono text-[10px] font-bold tracking-wider uppercase" style:color={item.accentColor}>
                        {RARITY_COLORS[item.rarity].label}
                      </span>
                    </div>
                    <p class="mt-1.5 text-[12.5px] leading-relaxed text-zinc-300">{item.description}</p>
                    {#if item.synergyHint}
                      <p class="mt-1.5 text-[11px] italic text-zinc-400">{item.synergyHint}</p>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <div class="mb-3.5 flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
                {tree.name} · {tree.branches.length} Branches
              </span>
              <span class="font-mono text-[10px] font-bold tracking-[0.18em] text-amber-300/90 uppercase">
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
            <p class="mt-3.5 text-xs leading-relaxed text-zinc-400">
              This is the real mastery graph — hover or tap any node to inspect its bonuses and
              prerequisites. Nodes unlock in a run with Skill Points earned every 3 levels.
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
