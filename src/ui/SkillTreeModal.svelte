<script lang="ts">
  import { Check, Lock, Sparkles, User, X, Zap } from '@lucide/svelte';
  import type { HudSkillNode } from '../data/types';
  import { hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);
  const allNodes = $derived(hud.skillBranches.flatMap((b) => b.nodes));
  const nodeById = $derived(new Map(allNodes.map((n) => [n.id, n])));

  let selectedId = $state<string | null>(null);

  const activeNode = $derived.by<HudSkillNode | null>(() => {
    if (selectedId) {
      const found = nodeById.get(selectedId);
      if (found) return found;
    }
    return allNodes.find((n) => n.canUnlock) ?? allNodes[0] ?? null;
  });

  const activeBranch = $derived(
    activeNode ? hud.skillBranches.find((b) => b.id === activeNode.branchId) ?? null : null,
  );

  interface EdgeLine {
    key: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    state: 'locked' | 'available' | 'active' | 'maxed';
    isBridge: boolean;
  }

  const edges = $derived.by<EdgeLine[]>(() => {
    const out: EdgeLine[] = [];
    for (const n of allNodes) {
      if (n.prereqIds.length === 0) {
        out.push({
          key: `origin-${n.id}`,
          x1: hud.skillTreeOriginX,
          y1: hud.skillTreeOriginY,
          x2: n.x,
          y2: n.y,
          color: n.accentHex,
          state: n.maxed ? 'maxed' : n.unlocked ? 'active' : n.canUnlock ? 'available' : 'locked',
          isBridge: false,
        });
      } else {
        for (const pid of n.prereqIds) {
          const parent = nodeById.get(pid);
          if (!parent) continue;
          const isBridge = n.branchId === 'synergy';
          const state =
            parent.unlocked && n.maxed
              ? 'maxed'
              : parent.unlocked && n.unlocked
                ? 'active'
                : parent.unlocked && n.canUnlock
                  ? 'available'
                  : 'locked';
          out.push({
            key: `${pid}-${n.id}`,
            x1: parent.x,
            y1: parent.y,
            x2: n.x,
            y2: n.y,
            color: state === 'available' ? '#fbbf24' : isBridge ? n.accentHex : parent.accentHex,
            state,
            isBridge,
          });
        }
      }
    }
    return out;
  });

  function curvePath(x1: number, y1: number, x2: number, y2: number): string {
    const midY = (y1 + y2) * 0.5;
    return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
  }

  function handleNodeClick(node: HudSkillNode): void {
    selectedId = node.id;
    if (node.canUnlock) {
      hudStore.unlockSkill(node.id);
    }
  }

  function nodeSizePx(shape: HudSkillNode['shape']): number {
    if (shape === 'keystone') return 58;
    if (shape === 'major') return 50;
    return 44;
  }

  function shapeLabel(node: HudSkillNode): string {
    if (node.isKeystone) return 'Keystone';
    if (node.branchId === 'synergy') return 'Bridge Node';
    if (node.shape === 'major') return 'Major Node';
    return 'Passive Node';
  }
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in absolute inset-0 flex items-center justify-center p-3 backdrop-blur-md sm:p-5">
  <div class="vk-modal-in flex max-h-[94vh] w-full max-w-[1220px] flex-col overflow-hidden border border-white/14 bg-[#070a11]/97 shadow-[0_28px_90px_rgba(0,0,0,0.92)]">
    <!-- Top Header -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 bg-[#0a0f18]/90 px-5 py-3.5 sm:px-6">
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
          <h2 class="mt-0.5 text-2xl font-black tracking-tight text-white uppercase sm:text-3xl">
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
          onclick={() => hudStore.toggleCharacterSheet()}
          class="vk-chamfer-sm flex cursor-pointer items-center gap-1.5 border border-white/14 bg-black/40 px-3 py-2 text-[11px] font-black tracking-[0.16em] text-zinc-300 uppercase transition hover:border-white/35 hover:text-white"
        >
          <User size={13} />
          <span>Sheet</span>
          <span class="border border-white/20 bg-black/40 px-1 font-mono text-[9px] text-zinc-300">C</span>
        </button>

        <div class="vk-chamfer-sm flex items-center gap-2 border border-amber-400/50 bg-amber-950/55 px-3.5 py-1.5">
          <Sparkles size={15} class="text-amber-300" />
          <span class="font-mono text-lg font-black text-amber-200 tabular-nums">{hud.skillPoints}</span>
          <span class="text-[10px] font-bold tracking-[0.18em] text-amber-300/90 uppercase">
            {hud.skillPoints === 1 ? 'SP' : 'SP'}
          </span>
        </div>

        <button
          type="button"
          class="vk-chamfer-sm flex h-9 w-9 cursor-pointer items-center justify-center border border-white/15 bg-white/5 text-zinc-300 transition hover:border-white/40 hover:text-white"
          onclick={() => hudStore.toggleSkillTree()}
          aria-label="Close skill tree"
        >
          <X size={18} />
        </button>
      </div>
    </div>

    <!-- Main Split: Interactive Constellation Graph + Inspector Panel -->
    <div class="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_300px]">
      <!-- Interactive Skill Graph Canvas -->
      <div
        class="relative min-h-[460px] overflow-hidden border-b border-white/10 lg:border-r lg:border-b-0"
        style:background="radial-gradient(ellipse at 50% 10%, {hud.passiveAccentHex}18 0%, transparent 45%), radial-gradient(ellipse at 18% 65%, rgba(56,189,248,0.08) 0%, transparent 45%), radial-gradient(ellipse at 82% 65%, rgba(244,63,94,0.08) 0%, transparent 45%), #06090f"
      >
        <!-- Subtle graph grid -->
        <div
          class="pointer-events-none absolute inset-0 opacity-20"
          style:background-image="linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)"
          style:background-size="40px 40px"
        ></div>

        <!-- 4 Kit Path Column Headers -->
        <div class="pointer-events-none absolute top-2.5 right-0 left-0 grid grid-cols-4 px-4 text-center">
          {#each hud.skillBranches as branch (branch.id)}
            <div class="flex flex-col items-center gap-0.5">
              <span class="font-mono text-[8.5px] font-black tracking-[0.26em] text-zinc-400 uppercase">{branch.slotLabel}</span>
              <span class="text-[10px] font-black tracking-[0.18em] uppercase opacity-90" style:color={branch.accentHex}>
                {branch.name}
              </span>
            </div>
          {/each}
        </div>

        <!-- Responsive SVG Wire Layer + HTML Interactive Nodes -->
        <div class="relative mx-auto aspect-[1000/595] h-full w-full max-w-[920px] select-none">
          <svg
            viewBox="0 0 1000 595"
            class="pointer-events-none absolute inset-0 h-full w-full"
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <filter id="vk-node-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <!-- Subtle tier rings centered on origin -->
            <ellipse cx={hud.skillTreeOriginX} cy={hud.skillTreeOriginY} rx="310" ry="120" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="1" stroke-dasharray="6 8" />
            <ellipse cx={hud.skillTreeOriginX} cy={hud.skillTreeOriginY} rx="420" ry="260" fill="none" stroke="rgba(255,255,255,0.035)" stroke-width="1" stroke-dasharray="6 10" />

            <!-- Connection Edges -->
            {#each edges as edge (edge.key)}
              {#if edge.state === 'maxed'}
                <path
                  d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
                  fill="none"
                  stroke={edge.color}
                  stroke-width="6"
                  stroke-opacity="0.28"
                  filter="url(#vk-node-glow)"
                />
                <path
                  d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
                  fill="none"
                  stroke={edge.color}
                  stroke-width="3"
                  stroke-opacity="0.98"
                />
              {:else if edge.state === 'active'}
                <path
                  d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
                  fill="none"
                  stroke={edge.color}
                  stroke-width="2.6"
                  stroke-opacity="0.88"
                  filter="url(#vk-node-glow)"
                />
              {:else if edge.state === 'available'}
                <path
                  d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
                  fill="none"
                  stroke="#fbbf24"
                  stroke-width="2.2"
                  stroke-dasharray="7 5"
                  stroke-opacity="0.82"
                />
              {:else}
                <path
                  d={curvePath(edge.x1, edge.y1, edge.x2, edge.y2)}
                  fill="none"
                  stroke="rgba(148,163,184,0.22)"
                  stroke-width={edge.isBridge ? '1.5' : '2'}
                  stroke-dasharray={edge.isBridge ? '4 6' : 'none'}
                />
              {/if}
            {/each}
          </svg>

          <!-- Root Origin Core Emblem -->
          <div
            class="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
            style:left="{(hud.skillTreeOriginX / 1000) * 100}%"
            style:top="{(hud.skillTreeOriginY / 595) * 100}%"
          >
            <div
              class="flex h-12 w-12 rotate-45 items-center justify-center border-2 bg-[#0b1220] shadow-[0_0_24px_rgba(56,189,248,0.35)]"
              style:border-color={hud.passiveAccentHex}
            >
              <Zap size={18} class="-rotate-45 text-white" style="color: {hud.passiveAccentHex}" />
            </div>
            <span class="mt-2 bg-[#06090f]/85 px-1.5 text-[9px] font-black tracking-[0.2em] text-zinc-300 uppercase">
              {hud.skillTreeOriginName}
            </span>
          </div>

          <!-- Skill Graph Nodes -->
          {#each allNodes as node (node.id)}
            {@const size = nodeSizePx(node.shape)}
            {@const isSelected = activeNode?.id === node.id}
            {@const borderCol = node.maxed
              ? node.accentHex
              : node.unlocked
                ? node.accentHex
                : node.canUnlock
                  ? '#fbbf24'
                  : 'rgba(148,163,184,0.35)'}
            <button
              type="button"
              onclick={() => handleNodeClick(node)}
              onmouseenter={() => (selectedId = node.id)}
              onfocus={() => (selectedId = node.id)}
              class="group absolute flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center focus:outline-none"
              style:left="{(node.x / 1000) * 100}%"
              style:top="{(node.y / 595) * 100}%"
              aria-label="{node.name} ({node.rank}/{node.maxRank})"
            >
              <!-- Outer halo ring when selected or unlockable -->
              <div
                class="relative flex items-center justify-center transition duration-150 group-hover:scale-110 {node.isKeystone
                  ? 'rotate-45'
                  : node.shape === 'major'
                    ? 'vk-chamfer-sm'
                    : 'rounded-full'}"
                style:width="{size}px"
                style:height="{size}px"
                style:border="2.5px solid {borderCol}"
                style:background={node.unlocked
                  ? `radial-gradient(circle, ${node.accentHex}44 0%, #0d1422 85%)`
                  : node.canUnlock
                    ? 'radial-gradient(circle, rgba(251,191,36,0.22) 0%, #0e131e 85%)'
                    : '#0a0e17'}
                style:box-shadow={isSelected
                  ? `0 0 0 3px ${borderCol}55, 0 0 22px ${borderCol}66`
                  : node.unlocked
                    ? `0 0 14px ${node.accentHex}55`
                    : node.canUnlock
                      ? '0 0 16px rgba(251,191,36,0.38)'
                      : 'none'}
              >
                <div class="flex flex-col items-center justify-center {node.isKeystone ? '-rotate-45' : ''}">
                  {#if node.maxed}
                    <Check size={node.isKeystone ? 20 : 17} style="color: {node.accentHex}" />
                  {:else if node.unlocked}
                    <span class="font-mono text-sm font-black text-white">{node.rank}/{node.maxRank}</span>
                  {:else if node.canUnlock}
                    <Sparkles size={node.isKeystone ? 18 : 15} class="text-amber-300" />
                  {:else}
                    <Lock size={14} class="text-zinc-500" />
                  {/if}
                </div>
              </div>

              <!-- Compact Rank Pips & Node Name -->
              {#if node.maxRank > 1}
                <div class="mt-1 flex items-center gap-0.5">
                  {#each Array(node.maxRank) as _, pipIdx}
                    <span
                      class="h-1.5 w-3 rounded-[1px] border border-black/40"
                      style:background-color={pipIdx < node.rank ? node.accentHex : 'rgba(255,255,255,0.16)'}
                    ></span>
                  {/each}
                </div>
              {/if}

              <span
                class="mt-1 whitespace-nowrap rounded-sm bg-[#05080f]/88 px-1.5 py-0.5 text-[9px] font-black tracking-wide uppercase transition {node.unlocked
                  ? 'text-white'
                  : node.canUnlock
                    ? 'text-amber-200'
                    : 'text-zinc-400 group-hover:text-zinc-200'}"
              >
                {node.name}
              </span>
            </button>
          {/each}
        </div>
      </div>

      <!-- Right Node Inspector Panel -->
      <aside class="flex flex-col justify-between bg-[#0a0f18]/95 p-5">
        {#if activeNode}
          <div class="flex flex-col gap-4">
            <div class="border-b border-white/10 pb-3.5">
              <div class="flex items-center justify-between">
                <span
                  class="text-[10px] font-black tracking-[0.22em] uppercase"
                  style:color={activeNode.accentHex}
                >
                  {shapeLabel(activeNode)}
                </span>
                <span class="font-mono text-xs font-black text-zinc-200">
                  RANK {activeNode.rank} / {activeNode.maxRank}
                </span>
              </div>
              <h3 class="mt-1 text-xl font-black tracking-tight text-white">
                {activeNode.name}
              </h3>
              {#if activeBranch}
                <div class="mt-0.5 text-[11px] font-semibold text-zinc-400">
                  {activeBranch.name}
                </div>
              {/if}
            </div>

            <p class="text-xs leading-relaxed text-zinc-300">
              {activeNode.description}
            </p>

            {#if activeNode.currentEffect}
              <div class="vk-chamfer-sm border border-white/12 bg-white/5 p-3">
                <div class="text-[9px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
                  Current Bonus
                </div>
                <div class="mt-1 font-mono text-xs font-bold" style:color={activeNode.accentHex}>
                  {activeNode.currentEffect}
                </div>
              </div>
            {/if}

            {#if activeNode.nextEffect}
              <div class="vk-chamfer-sm border border-amber-400/30 bg-amber-500/8 p-3">
                <div class="text-[9px] font-bold tracking-[0.22em] text-amber-300/90 uppercase">
                  {activeNode.rank === 0 ? 'Unlock Bonus' : `Next Rank (${activeNode.rank + 1}/${activeNode.maxRank})`}
                </div>
                <div class="mt-1 font-mono text-xs font-bold text-amber-200">
                  {activeNode.nextEffect}
                </div>
              </div>
            {/if}

            {#if activeNode.prereqIds.length > 0}
              <div>
                <div class="mb-1.5 text-[9px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
                  Requires ({activeNode.prereqMode === 'all' ? 'All' : 'Any'})
                </div>
                <div class="flex flex-col gap-1">
                  {#each activeNode.prereqIds as pid (pid)}
                    {@const req = nodeById.get(pid)}
                    {#if req}
                      <div class="flex items-center gap-2 text-[11px]">
                        {#if req.unlocked}
                          <Check size={12} style="color: {req.accentHex}" />
                          <span class="font-semibold text-zinc-200">{req.name}</span>
                        {:else}
                          <Lock size={12} class="text-zinc-500" />
                          <span class="text-zinc-400">{req.name}</span>
                        {/if}
                      </div>
                    {/if}
                  {/each}
                </div>
              </div>
            {/if}
          </div>

          <div class="mt-6 flex flex-col gap-2.5 border-t border-white/10 pt-4">
            {#if activeNode.maxed}
              <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/20 bg-white/8 py-2.5 text-xs font-black tracking-[0.2em] uppercase" style:color={activeNode.accentHex}>
                <Check size={14} />
                Maxed Out
              </div>
            {:else if activeNode.canUnlock}
              <button
                type="button"
                onclick={() => hudStore.unlockSkill(activeNode.id)}
                class="vk-chamfer-sm flex cursor-pointer items-center justify-center gap-2 border border-amber-300 bg-amber-400/20 py-2.5 text-xs font-black tracking-[0.2em] text-amber-100 uppercase shadow-[0_0_20px_rgba(251,191,36,0.28)] transition hover:bg-amber-400/30"
              >
                <Sparkles size={14} />
                {activeNode.rank === 0 ? 'Unlock Node (1 SP)' : `Invest Rank ${activeNode.rank + 1} (1 SP)`}
              </button>
            {:else}
              <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/12 bg-black/40 py-2.5 text-xs font-bold tracking-[0.18em] text-zinc-500 uppercase">
                <Lock size={13} />
                {hud.skillPoints <= 0 ? 'No Skill Points' : 'Unlock Prerequisite'}
              </div>
            {/if}

            <div class="text-center text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
              Click any lit node to invest directly
            </div>
          </div>
        {/if}
      </aside>
    </div>

    <!-- Footer -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0a0f18]/90 px-5 py-2.5 text-[10px] font-semibold tracking-[0.22em] text-zinc-400 uppercase sm:px-6">
      <span>Earn +1 Skill Point every level &amp; every Elite kill</span>
      <span class="flex items-center gap-2">
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">T</span>
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">ESC</span>
        Resume
      </span>
    </div>
  </div>
</div>
