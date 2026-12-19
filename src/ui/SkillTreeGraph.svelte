<script lang="ts">
  import { Check, Lock, Sparkles, Zap } from '@lucide/svelte';
  import type { HudSkillBranch, HudSkillNode } from '../data/types';
  import { hudStore } from '../state/hudStore.svelte';

  interface Props {
    branches: HudSkillBranch[];
    originX: number;
    originY: number;
    originName: string;
    accentHex: string;
    skillPoints?: number;
    /** True in a live run (clicking a lit node invests); false for character-select previews. */
    interactive?: boolean;
    /** Stacked, shrunk layout for narrow panels (character select dossier). */
    compact?: boolean;
  }

  let {
    branches,
    originX,
    originY,
    originName,
    accentHex,
    skillPoints = 0,
    interactive = true,
    compact = false,
  }: Props = $props();

  const allNodes = $derived(branches.flatMap((b) => b.nodes));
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
    activeNode ? branches.find((b) => b.id === activeNode.branchId) ?? null : null,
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
          x1: originX,
          y1: originY,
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

  let investedId = $state('');

  function handleNodeClick(node: HudSkillNode): void {
    selectedId = node.id;
    if (interactive && node.canUnlock) {
      investedId = node.id;
      hudStore.unlockSkill(node.id);
    }
  }

  // Node boxes scale with the graph canvas width (cqw), clamped to the design sizes.
  function nodeSizeCss(shape: HudSkillNode['shape']): string {
    if (shape === 'keystone') return 'clamp(30px, 6.6cqw, 58px)';
    if (shape === 'major') return 'clamp(27px, 5.7cqw, 50px)';
    return 'clamp(24px, 5cqw, 44px)';
  }

  function shapeLabel(node: HudSkillNode): string {
    if (node.isKeystone) return 'Keystone · Tier IV';
    if (node.tier === 2) return 'Mastery · Tier III';
    if (node.tier === 1) return 'Style · Tier II';
    return 'Core · Tier I';
  }

  /** Preview root nodes glow like available nodes so the paths read at a glance. */
  const isLit = (node: HudSkillNode): boolean =>
    node.canUnlock || (!interactive && node.prereqIds.length === 0);
</script>

<div class="@container flex min-h-0 flex-1 flex-col">
<div class="grid min-h-0 flex-1 grid-cols-1 {compact ? '' : '@min-[720px]:grid-cols-[1fr_300px]'}">
  <!-- Interactive Skill Graph Canvas -->
  <div
    class="relative flex items-center justify-center overflow-hidden {compact
      ? 'border-b border-white/10'
      : 'min-h-[300px] border-b border-white/10 @min-[720px]:min-h-[460px] @min-[720px]:border-r @min-[720px]:border-b-0'}"
    style:background="radial-gradient(ellipse at 50% 10%, {accentHex}18 0%, transparent 45%), radial-gradient(ellipse at 18% 65%, rgba(56,189,248,0.08) 0%, transparent 45%), radial-gradient(ellipse at 82% 65%, rgba(244,63,94,0.08) 0%, transparent 45%), #06090f"
  >
    <!-- Subtle graph grid -->
    <div
      class="pointer-events-none absolute inset-0 opacity-20"
      style:background-image="linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)"
      style:background-size="40px 40px"
    ></div>

    <!-- 4 Kit Path Column Headers -->
    <div class="pointer-events-none absolute top-2.5 right-0 left-0 grid grid-cols-4 px-4 text-center">
      {#each branches as branch (branch.id)}
        <div class="flex flex-col items-center gap-0.5">
          <span class="font-mono text-[8.5px] font-black tracking-[0.26em] text-zinc-400 uppercase">{branch.slotLabel}</span>
          <span class="text-[10px] font-black tracking-[0.18em] uppercase opacity-90" style:color={branch.accentHex}>
            {branch.name}
          </span>
        </div>
      {/each}
    </div>

    <!-- Responsive SVG Wire Layer + HTML Interactive Nodes (exact 1000/595 box keeps nodes on the wires) -->
    <div
      class="relative mx-auto aspect-[1000/595] max-h-full w-full max-w-[920px] select-none"
      style="container-type: inline-size"
    >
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
        <ellipse cx={originX} cy={originY} rx="310" ry="120" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="1" stroke-dasharray="6 8" />
        <ellipse cx={originX} cy={originY} rx="420" ry="260" fill="none" stroke="rgba(255,255,255,0.035)" stroke-width="1" stroke-dasharray="6 10" />

        <!-- Horizontal Tier Guide Lines + Labels -->
        {#each [
          { y: 175, label: 'TIER I · CORE', opacity: 0.28 },
          { y: 300, label: 'TIER II · STYLE', opacity: 0.36 },
          { y: 422, label: 'TIER III · MASTERY', opacity: 0.45 },
          { y: 530, label: 'KEYSTONE', opacity: 0.6 },
        ] as row (row.y)}
          <line
            x1="18"
            y1={row.y}
            x2="982"
            y2={row.y}
            stroke={row.label === 'KEYSTONE' ? 'rgba(251,191,36,0.16)' : 'rgba(255,255,255,0.05)'}
            stroke-width="1"
            stroke-dasharray="4 10"
          />
          <text
            x="14"
            y={row.y - 8}
            fill={row.label === 'KEYSTONE' ? '#fbbf24' : '#94a3b8'}
            fill-opacity={row.opacity}
            font-size="9"
            font-weight="900"
            letter-spacing="2"
          >
            {row.label}
          </text>
        {/each}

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
              stroke={interactive ? 'rgba(148,163,184,0.22)' : edge.color}
              stroke-opacity={interactive ? 1 : 0.45}
              stroke-width={edge.isBridge ? '1.5' : '2'}
              stroke-dasharray={edge.isBridge ? '4 6' : 'none'}
            />
          {/if}
        {/each}
      </svg>

      <!-- Root Origin Core Emblem -->
      <div
        class="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        style:left="{(originX / 1000) * 100}%"
        style:top="{(originY / 595) * 100}%"
      >
        <div
          class="flex rotate-45 items-center justify-center border-2 bg-[#0b1220] shadow-[0_0_24px_rgba(56,189,248,0.35)] {compact
            ? 'h-8 w-8'
            : 'h-12 w-12'}"
          style:border-color={accentHex}
        >
          <Zap size={compact ? 13 : 18} class="-rotate-45 text-white" style="color: {accentHex}" />
        </div>
        <span class="mt-2 bg-[#06090f]/85 px-1.5 text-[9px] font-black tracking-[0.2em] text-zinc-300 uppercase">
          {originName}
        </span>
      </div>

      <!-- Skill Graph Nodes -->
      {#each allNodes as node (node.id)}
        {@const size = nodeSizeCss(node.shape)}
        {@const isSelected = activeNode?.id === node.id}
        {@const lit = isLit(node)}
        {@const borderCol = node.maxed
          ? node.accentHex
          : node.unlocked
            ? node.accentHex
            : lit
              ? node.accentHex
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
          {#if investedId === node.id && node.rank > 0}
            {#key node.rank}
              <span class="rank-wave pointer-events-none absolute rounded-full border-2"
                class:mastered={node.maxed}
                style:width={size} style:height={size} style:color={node.accentHex}></span>
            {/key}
          {/if}
          <!-- Outer halo ring when selected or unlockable -->
          <div
            class="relative flex items-center justify-center transition duration-150 group-hover:scale-110 {node.isKeystone
              ? 'rotate-45'
              : node.shape === 'major'
                ? 'vk-chamfer-sm'
                : 'rounded-full'}"
            style:width={size}
            style:height={size}
            style:border="2.5px solid {borderCol}"
            style:background={node.unlocked
              ? `radial-gradient(circle, ${node.accentHex}44 0%, #0d1422 85%)`
              : lit
                ? `radial-gradient(circle, ${node.accentHex}33 0%, #0e131e 85%)`
                : '#0a0e17'}
            style:box-shadow={isSelected
              ? `0 0 0 3px ${borderCol}55, 0 0 22px ${borderCol}66`
              : node.unlocked
                ? `0 0 14px ${node.accentHex}55`
                : node.canUnlock
                  ? '0 0 16px rgba(251,191,36,0.38)'
                  : lit
                    ? `0 0 14px ${node.accentHex}55`
                    : 'none'}
          >
            <div class="flex flex-col items-center justify-center {node.isKeystone ? '-rotate-45' : ''}">
              {#if node.maxed}
                <Check size={node.isKeystone ? 20 : 17} style="color: {node.accentHex}" />
              {:else if node.unlocked}
                <span class="font-mono font-black text-white" style="font-size: clamp(9px, 1.6cqw, 14px)">{node.rank}/{node.maxRank}</span>
              {:else if lit}
                <Sparkles
                  size={node.isKeystone ? 18 : 15}
                  style="color: {node.canUnlock ? '#fcd34d' : node.accentHex}"
                />
              {:else}
                <Lock size={14} class="text-zinc-500" />
              {/if}
            </div>
          </div>

          <!-- Compact Rank Pips & Node Name -->
          {#if node.maxRank > 1}
            <div class="mt-1 flex items-center gap-0.5">
              {#each Array(node.maxRank) as _, pipIdx (pipIdx)}
                <span
                  class="border border-black/40 {compact ? 'h-1 w-2' : 'h-1.5 w-3'}"
                  style:background-color={pipIdx < node.rank ? node.accentHex : 'rgba(255,255,255,0.16)'}
                ></span>
              {/each}
            </div>
          {/if}

          <span
            class="mt-1 whitespace-nowrap rounded-sm bg-[#05080f]/88 px-1.5 py-0.5 font-black tracking-wide uppercase transition {node.unlocked
              ? 'text-white'
              : lit
                ? 'text-amber-200'
                : 'text-zinc-400 group-hover:text-zinc-200'}"
            style="font-size: clamp(7px, 1.15cqw, 9px)"
          >
            {node.name}
          </span>
        </button>
      {/each}
    </div>
  </div>

  <!-- Right Node Inspector Panel -->
  <aside class="flex flex-col justify-between bg-[#0a0f18]/95 {compact ? 'p-4' : 'p-5'}">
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
        {#if !interactive}
          <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/12 bg-black/40 py-2.5 text-xs font-bold tracking-[0.18em] text-zinc-300 uppercase">
            <Sparkles size={13} />
            Preview · Earn SP in a run to unlock
          </div>
          <div class="text-center text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
            Hover or tap a node to inspect its bonuses
          </div>
        {:else if activeNode.maxed}
          <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/20 bg-white/8 py-2.5 text-xs font-black tracking-[0.2em] uppercase" style:color={activeNode.accentHex}>
            <Check size={14} />
            Maxed Out
          </div>
        {:else if activeNode.canUnlock}
          <button
            type="button"
            onclick={() => handleNodeClick(activeNode)}
            class="vk-chamfer-sm flex cursor-pointer items-center justify-center gap-2 border border-amber-300 bg-amber-400/20 py-2.5 text-xs font-black tracking-[0.2em] text-amber-100 uppercase shadow-[0_0_20px_rgba(251,191,36,0.28)] transition hover:bg-amber-400/30"
          >
            <Sparkles size={14} />
            {activeNode.rank === 0 ? 'Unlock Node (1 SP)' : `Invest Rank ${activeNode.rank + 1} (1 SP)`}
          </button>
        {:else}
          <div class="vk-chamfer-sm flex items-center justify-center gap-2 border border-white/12 bg-black/40 py-2.5 text-xs font-bold tracking-[0.18em] text-zinc-500 uppercase">
            <Lock size={13} />
            {skillPoints <= 0 ? 'No Skill Points' : 'Unlock Prerequisite'}
          </div>
        {/if}

        {#if interactive}
          <div class="text-center text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
            Click any lit node to invest directly
          </div>
        {/if}
      </div>
    {/if}
  </aside>
</div>
</div>

<style>
  .rank-wave {
    opacity: 0;
    box-shadow: 0 0 12px currentColor, inset 0 0 12px currentColor;
  }
  @media (prefers-reduced-motion: no-preference) {
    .rank-wave { animation: invest 480ms ease-out; }
    .mastered { animation-iteration-count: 2; }
    @keyframes invest {
      from { opacity: 1; transform: scale(0.75); }
      to { opacity: 0; transform: scale(1.95); }
    }
  }
</style>
